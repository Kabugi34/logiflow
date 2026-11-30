import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Observable, catchError, finalize, forkJoin, map, of, shareReplay, switchMap, tap, throwError, timeout } from 'rxjs';
import { API_ENDPOINTS } from '../../core/api/api-endpoints';
import { OrganizationType } from '../../core/models/organization.model';
import {
  normalizePaymentStatus,
  normalizePaymentTransactionStatus,
  PaymentInitiationRequest,
  PaymentInitiationResult,
  PaymentOrderType,
  PaymentStatus,
  PaymentTransaction,
  PaymentVerification,
} from '../../core/models/payment.model';

interface ApiPaymentTransaction {
  id?: string;
  paymentId?: string | null;
  paymentReference?: string | null;
  orderId?: string;
  orderReference?: string | null;
  orderNumber?: string | null;
  orderType?: PaymentOrderType;
  direction?: 'INCOMING' | 'OUTGOING';
  counterpartyName?: string | null;
  amount?: number | string;
  currency?: string;
  provider?: string;
  method?: string;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
  initiatedAt?: string;
  confirmedAt?: string;
  reconciledAt?: string | null;
  reconciliationStatus?: string | null;
  reconciliationReference?: string | null;
  mpesaReceiptNumber?: string | null;
  failureReason?: string | null;
}

interface ApiPaymentPage {
  content?: ApiPaymentTransaction[];
}

interface ApiPurchaseOrderReference {
  id?: string;
  purchaseOrderId?: string;
}

interface ApiPurchaseOrderPage {
  content?: ApiPurchaseOrderReference[];
}

interface ApiPaymentInitiation {
  paymentId: string;
  paymentReference?: string | null;
  provider?: string;
  customerMessage?: string | null;
}

interface ApiCustomerPaymentStatus {
  orderId: string;
  paymentId: string | null;
  status: string;
  amount: number;
  mpesaReceiptNumber: string | null;
  failureReason: string | null;
}

@Injectable({ providedIn: 'root' })
export class PaymentService {
  private readonly http = inject(HttpClient);
  private readonly records = signal<PaymentTransaction[]>([]);
  private readonly requests = new Map<string, Observable<PaymentInitiationResult>>();
  private readonly pendingOrders = new Set<string>();
  readonly transactions = this.records.asReadonly();
  readonly loading = signal(false);
  readonly error = signal('');
  readonly walletBalance = signal<number | null>(null);
  readonly walletCurrency = signal('KES');

  refreshTransactions(
    orderType: PaymentOrderType,
    organizationType: OrganizationType = 'DISTRIBUTOR',
  ): void {
    // A history load can fan out into one request per purchase order. Ignore
    // repeat refreshes until that batch settles instead of duplicating it.
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    this.fetchTransactions(orderType, undefined, organizationType)
      .pipe(switchMap((rows) => orderType === 'CUSTOMER_ORDER' ? this.withCustomerNames(rows) : of(rows)))
      .subscribe({
      next: (rows) => {
        this.records.set(rows);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.error.set(
          this.errorMessage(error, 'Payment transactions could not be loaded from the API.'),
        );
        this.loading.set(false);
      },
    });
  }

  loadWallet(): void {
    this.http
      .get<{ payableBalance?: number | string; currency?: string }>(API_ENDPOINTS.payments.ledgerBalance)
      .subscribe({
        next: (row) => {
          const amount = typeof row.payableBalance === 'number'
            ? row.payableBalance
            : Number(row.payableBalance);
          this.walletBalance.set(Number.isFinite(amount) ? amount : null);
          if (row.currency?.trim()) this.walletCurrency.set(row.currency.trim());
        },
        error: () => this.walletBalance.set(null),
      });
  }

  initiate(request: PaymentInitiationRequest): Observable<PaymentInitiationResult> {
    const orderId = request.orderId.trim();
    const phoneNumber = request.phoneNumber.trim();
    if (!orderId) {
      return throwError(() => new Error('An order reference is required to initiate payment.'));
    }
    if (!/^\+?[0-9]{9,15}$/.test(phoneNumber)) {
      return throwError(() => new Error('Enter a valid phone number in international format.'));
    }

    const requestKey = `${request.orderType}:${orderId}`;
    const activeRequest = this.requests.get(requestKey);
    if (activeRequest) return activeRequest;
    if (this.pendingOrders.has(requestKey)) {
      return throwError(
        () => new Error('A payment attempt is pending. Verify its status before retrying.'),
      );
    }

    const idempotencyKey = globalThis.crypto.randomUUID();
    const request$ = this.http
      .post<ApiPaymentInitiation>(
        API_ENDPOINTS.payments.initiate,
        {
          orderId,
          orderType: request.orderType,
          provider: request.provider,
          phoneNumber,
        },
        { headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }) },
      )
      .pipe(
        timeout({ first: 30_000 }),
        map((response) => {
          if (!response.paymentId?.trim()) {
            throw new Error('The payment service returned no payment reference.');
          }
          return {
            paymentId: response.paymentId,
            paymentReference: response.paymentReference ?? null,
            provider: response.provider ?? request.provider,
            customerMessage: response.customerMessage ?? null,
          };
        }),
        tap(() => this.pendingOrders.add(requestKey)),
        finalize(() => this.requests.delete(requestKey)),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    this.requests.set(requestKey, request$);
    return request$;
  }

  verifyOrderPayment(
    orderType: PaymentOrderType,
    orderId: string,
  ): Observable<PaymentVerification> {
    const verification: Observable<PaymentVerification> = orderType === 'PURCHASE_ORDER'
      ? this.fetchTransactions(orderType, orderId).pipe(
          map((transactions): PaymentVerification => {
            const transaction = transactions[0];
            return transaction
              ? {
                  paymentExists: true,
                  status: normalizePaymentStatus(transaction.status),
                  transaction,
                  failureReason: transaction.failureReason,
                  mpesaReceiptNumber: transaction.mpesaReceiptNumber,
                }
              : { paymentExists: false, status: 'UNKNOWN' };
          }),
        )
      : this.http
          .get<ApiCustomerPaymentStatus>(API_ENDPOINTS.distributor.paymentStatus(orderId))
          .pipe(
            map((response): PaymentVerification => ({
              paymentExists: Boolean(response.paymentId),
              status: normalizePaymentStatus(response.status),
              failureReason: response.failureReason,
              mpesaReceiptNumber: response.mpesaReceiptNumber,
            })),
          );

    return verification.pipe(
      tap((result) => this.updatePendingAttempt(orderType, orderId, result)),
    );
  }

  private updatePendingAttempt(
    orderType: PaymentOrderType,
    orderId: string,
    verification: PaymentVerification,
  ): void {
    const key = `${orderType}:${orderId}`;
    if (
      !verification.paymentExists ||
      verification.status === 'PAID' ||
      verification.status === 'FAILED' ||
      verification.status === 'EXPIRED' ||
      verification.status === 'REVERSED' ||
      verification.status === 'REFUNDED'
    ) {
      this.pendingOrders.delete(key);
    } else {
      this.pendingOrders.add(key);
    }
  }

  private fetchTransactions(
    orderType: PaymentOrderType,
    orderId?: string,
    organizationType: OrganizationType = 'DISTRIBUTOR',
  ): Observable<PaymentTransaction[]> {
    if (orderType === 'PURCHASE_ORDER' && !orderId) {
      return this.purchaseOrderIds(organizationType).pipe(
        switchMap((ids) => ids.length
          ? forkJoin(ids.map((id) => this.fetchTransactions(orderType, id))).pipe(
              map((groups) => groups.flat().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))),
            )
          : of([])),
      );
    }

    let params = new HttpParams().set('orderType', orderType);
    if (orderId) params = params.set('orderId', orderId);
    return this.http
      .get<ApiPaymentPage | ApiPaymentTransaction[]>(API_ENDPOINTS.payments.transactions, {
        params,
      })
      .pipe(
        map((result) => {
          const rows = Array.isArray(result) ? result : result.content;
          if (!rows) throw new Error('The payment service returned an invalid transaction list.');
          return rows.map((row) => this.mapTransaction(row));
        }),
        map((rows) => rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))),
        catchError((error: unknown) =>
          error instanceof HttpErrorResponse && error.status === 404
            ? of([])
            : throwError(() => error),
        ),
      );
  }

  private purchaseOrderIds(organizationType: OrganizationType): Observable<string[]> {
    const endpoint = organizationType === 'MANUFACTURER'
      ? API_ENDPOINTS.manufacturer.purchaseOrders
      : API_ENDPOINTS.distributor.purchaseOrders;
    return this.http.get<ApiPurchaseOrderPage | ApiPurchaseOrderReference[]>(endpoint).pipe(
      map((result) => {
        const rows = Array.isArray(result) ? result : result.content ?? [];
        return [...new Set(rows.map((row) => row.id ?? row.purchaseOrderId).filter(
          (id): id is string => typeof id === 'string' && id.trim().length > 0,
        ))];
      }),
    );
  }

  private withCustomerNames(rows: PaymentTransaction[]): Observable<PaymentTransaction[]> {
    interface NamedOrder { id?: string; orderNumber?: string; customerId?: string }
    interface NamedCustomer { id?: string; storeName?: string; destinationName?: string }
    return forkJoin({
      orders: this.http
        .get<{ content?: NamedOrder[] } | NamedOrder[]>(
          `${API_ENDPOINTS.distributor.orders}?size=100`,
        )
        .pipe(catchError(() => of({ content: [] as NamedOrder[] }))),
      customers: this.http
        .get<NamedCustomer[]>(API_ENDPOINTS.organizationCustomers)
        .pipe(catchError(() => of([] as NamedCustomer[]))),
    }).pipe(
      map(({ orders, customers }) => {
        const orderRows = Array.isArray(orders) ? orders : orders.content ?? [];
        const names = new Map(
          customers
            .filter((customer) => customer.id)
            .map((customer) => [customer.id!, customer.storeName?.trim() || customer.destinationName?.trim() || 'Customer']),
        );
        const ordersById = new Map(
          orderRows.filter((order) => order.id).map((order) => [order.id!, order]),
        );
        return rows.map((row) => {
          const order = ordersById.get(row.orderId);
          const name = order?.customerId ? names.get(order.customerId) : undefined;
          return {
            ...row,
            counterpartyName: name || row.counterpartyName,
            orderReference: order?.orderNumber?.trim() || row.orderReference,
          };
        });
      }),
    );
  }

  private mapTransaction(row: ApiPaymentTransaction): PaymentTransaction {
    const id = (row.id ?? row.paymentId)?.trim() ?? '';
    const orderId = row.orderId?.trim() ?? '';
    const amount = typeof row.amount === 'number' ? row.amount : Number(row.amount);
    const orderType = row.orderType ?? 'CUSTOMER_ORDER';
    const createdAt = (row.createdAt || row.initiatedAt || row.confirmedAt || '').trim();
    const updatedAt = (row.updatedAt || row.confirmedAt || createdAt).trim();
    const provider = (row.provider || row.method || '').trim();
    if (
      !id ||
      !orderId ||
      !['PURCHASE_ORDER', 'CUSTOMER_ORDER'].includes(orderType) ||
      !Number.isFinite(amount) ||
      amount < 0 ||
      !createdAt ||
      !provider
    ) {
      throw new Error('The payment service returned an incomplete transaction record.');
    }
    const direction = row.direction ?? (orderType === 'CUSTOMER_ORDER' ? 'INCOMING' : 'OUTGOING');
    return {
      id,
      paymentReference: row.paymentReference?.trim() || row.mpesaReceiptNumber?.trim() || id,
      orderId,
      orderReference: row.orderReference?.trim() || row.orderNumber?.trim() || orderId,
      orderType,
      direction,
      counterpartyName: row.counterpartyName?.trim() || 'Customer',
      amount,
      currency: row.currency?.trim() || 'KES',
      provider,
      status: normalizePaymentTransactionStatus(row.status),
      createdAt,
      updatedAt,
      reconciledAt: row.reconciledAt ?? row.confirmedAt ?? null,
      reconciliationStatus: row.reconciliationStatus?.trim() || row.status?.trim() || 'UNKNOWN',
      reconciliationReference: row.reconciliationReference ?? null,
      mpesaReceiptNumber: row.mpesaReceiptNumber ?? null,
      failureReason: row.failureReason ?? null,
    };
  }

  private errorMessage(error: unknown, fallback: string): string {
    if (
      typeof error === 'object' &&
      error !== null &&
      'error' in error &&
      typeof error.error === 'object' &&
      error.error !== null &&
      'message' in error.error &&
      typeof error.error.message === 'string'
    ) {
      return error.error.message;
    }
    return error instanceof Error ? error.message : fallback;
  }
}
