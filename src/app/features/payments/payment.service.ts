import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Observable, catchError, finalize, forkJoin, map, of, shareReplay, switchMap, tap, throwError, timeout } from 'rxjs';
import { API_ENDPOINTS } from '../../core/api/api-endpoints';
import { OrganizationType } from '../../core/models/organization.model';
import {
  normalizePaymentStatus,
  PaymentInitiationRequest,
  PaymentInitiationResult,
  PaymentOrderType,
  PaymentStatus,
  PaymentTransaction,
  PaymentVerification,
} from '../../core/models/payment.model';

interface ApiCustomerPayment {
  id?: string;
  paymentReference?: string | null;
  orderId: string;
  amount: number;
  currency?: string;
  method?: string | null;
  provider?: string | null;
  providerMode?: string | null;
  status: string;
  initiatedAt?: string | null;
  confirmedAt?: string | null;
  mpesaReceiptNumber?: string | null;
  failureReason?: string | null;
}

interface ApiCustomerPaymentPage {
  content?: ApiCustomerPayment[];
}

interface ApiPurchaseOrderSettlement {
  id?: string;
  status: string;
  amount: number;
  currency?: string;
  providerReference?: string | null;
  note?: string | null;
  settledAt?: string | null;
  createdAt?: string | null;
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
  status?: string | null;
  authorizationUrl?: string | null;
  providerMode?: string | null;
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
  readonly walletCollected = signal<number | null>(null);
  readonly walletFee = signal<number | null>(null);
  readonly walletCurrency = signal('KES');

  loadWallet(): void {
    this.http
      .get<{
        payableBalance?: number | string;
        collected?: number | string;
        platformFee?: number | string;
        currency?: string;
      }>(
        API_ENDPOINTS.payments.ledgerBalance,
      )
      .subscribe({
        next: (row) => {
          const amount = Number(row.payableBalance);
          const collected = Number(row.collected);
          const fee = Number(row.platformFee);
          this.walletBalance.set(Number.isFinite(amount) ? amount : null);
          this.walletCollected.set(Number.isFinite(collected) ? collected : null);
          this.walletFee.set(Number.isFinite(fee) ? fee : null);
          if (row.currency?.trim()) this.walletCurrency.set(row.currency.trim());
        },
        error: () => this.walletBalance.set(null),
      });
  }

  refreshTransactions(
    orderType: PaymentOrderType,
    organizationType: OrganizationType = 'DISTRIBUTOR',
  ): void {
    // A history load can fan out into one request per purchase order. Ignore
    // repeat refreshes until that batch settles instead of duplicating it.
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    this.fetchTransactions(orderType, undefined, organizationType).subscribe({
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

  initiate(request: PaymentInitiationRequest): Observable<PaymentInitiationResult> {
    const orderId = request.orderId.trim();
    const phoneNumber = request.phoneNumber?.trim() ?? '';
    if (!orderId) {
      return throwError(() => new Error('An order reference is required to initiate payment.'));
    }
    if (request.provider === 'DARAJA' && !/^\+?[0-9]{9,15}$/.test(phoneNumber)) {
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
          idempotencyKey,
          ...(request.provider === 'DARAJA' ? { phoneNumber } : {}),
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
            status: response.status ?? null,
            authorizationUrl: response.authorizationUrl ?? null,
            providerMode: response.providerMode ?? null,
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
    orderType: 'CUSTOMER_ORDER',
    orderId: string,
  ): Observable<PaymentVerification> {
    const verification: Observable<PaymentVerification> = this.http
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
          ? forkJoin(ids.map((id) => this.fetchTransactions(orderType, id, organizationType))).pipe(
              map((groups) => groups.flat().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))),
            )
          : of([])),
      );
    }

    let params = new HttpParams().set('orderType', orderType);
    if (orderId) params = params.set('orderId', orderId);
    return this.http
      .get<ApiCustomerPaymentPage | ApiCustomerPayment[] | ApiPurchaseOrderSettlement[]>(API_ENDPOINTS.payments.transactions, {
        params,
      })
      .pipe(
        map((result) => {
          if (orderType === 'PURCHASE_ORDER') {
            if (!orderId || !Array.isArray(result)) throw new Error('The payment service returned an invalid settlement list.');
            return result.flatMap((row) => {
              try { return [this.mapSettlement(row, orderId, organizationType)]; } catch { return []; }
            });
          }
          const rows = Array.isArray(result) ? result : result.content;
          if (!rows) throw new Error('The payment service returned an invalid transaction list.');
          return (rows as ApiCustomerPayment[]).flatMap((row) => {
            try { return [this.mapCustomerPayment(row, organizationType)]; } catch { return []; }
          });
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

  private mapCustomerPayment(row: ApiCustomerPayment, organizationType: OrganizationType): PaymentTransaction {
    const createdAt = row.initiatedAt?.trim();
    if (!row.id?.trim() || !row.orderId?.trim() || !Number.isFinite(row.amount) || row.amount < 0 || !createdAt || Number.isNaN(Date.parse(createdAt))) {
      throw new Error('The payment service returned an incomplete transaction record.');
    }
    return {
      id: row.id,
      paymentReference: row.paymentReference?.trim() || row.id,
      orderId: row.orderId,
      orderReference: row.orderId,
      orderType: 'CUSTOMER_ORDER',
      direction: 'INCOMING',
      counterpartyName: `Customer order · ${row.orderId}`,
      amount: row.amount,
      currency: row.currency?.trim() || 'KES',
      provider: row.provider?.trim() || row.method?.trim() || '—',
      status: this.customerStatus(row.status),
      createdAt,
      updatedAt: row.confirmedAt?.trim() || createdAt,
      reconciledAt: null,
      reconciliationStatus: 'NOT_PROVIDED',
      reconciliationReference: null,
      mpesaReceiptNumber: row.mpesaReceiptNumber ?? null,
      failureReason: row.failureReason ?? null,
      providerMode: row.providerMode ?? null,
      rawStatus: row.status,
    };
  }

  private mapSettlement(row: ApiPurchaseOrderSettlement, orderId: string, organizationType: OrganizationType): PaymentTransaction {
    const createdAt = row.createdAt?.trim() || row.settledAt?.trim();
    if (!row.id?.trim() || !Number.isFinite(row.amount) || row.amount < 0 || !createdAt || Number.isNaN(Date.parse(createdAt))) {
      throw new Error('The payment service returned an incomplete settlement record.');
    }
    return {
      id: row.id,
      paymentReference: row.providerReference?.trim() || row.id,
      orderId,
      orderReference: orderId,
      orderType: 'PURCHASE_ORDER',
      direction: organizationType === 'MANUFACTURER' ? 'INCOMING' : 'OUTGOING',
      counterpartyName: `Supplier order · ${orderId}`,
      amount: row.amount,
      currency: row.currency?.trim() || 'KES',
      provider: '—',
      status: this.settlementStatus(row.status),
      createdAt,
      updatedAt: row.settledAt?.trim() || createdAt,
      reconciledAt: null,
      reconciliationStatus: 'NOT_PROVIDED',
      reconciliationReference: null,
      mpesaReceiptNumber: null,
      failureReason: row.status?.toUpperCase() === 'FAILED' ? row.note ?? null : null,
      rawStatus: row.status,
    };
  }

  private customerStatus(raw: string): PaymentTransaction['status'] {
    switch (raw?.trim().toUpperCase()) {
      case 'INITIATING': case 'PENDING': return 'PENDING';
      case 'CONFIRMED': case 'RECONCILED': return 'SUCCEEDED';
      case 'FAILED': return 'FAILED';
      case 'REVERSED': return 'REVERSED';
      default: return 'UNKNOWN';
    }
  }

  private settlementStatus(raw: string): PaymentTransaction['status'] {
    switch (raw?.trim().toUpperCase()) {
      case 'PENDING': return 'PENDING';
      case 'SETTLED': return 'SUCCEEDED';
      case 'FAILED': return 'FAILED';
      case 'REVERSED': return 'REVERSED';
      default: return 'UNKNOWN';
    }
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
