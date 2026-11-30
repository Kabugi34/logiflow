import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/api/api-endpoints';

export type CheckoutStatus = 'PAYMENT_PENDING' | 'PAID' | 'PAYMENT_FAILED' | 'CANCELLED' | 'UNKNOWN';
export type CheckoutPaymentMethod = 'MPESA' | 'PAYSTACK_CARD' | 'PAYSTACK_MOBILE_MONEY' | 'DEMO' | 'MPESA_SANDBOX' | 'PAYSTACK' | 'PAYSTACK_MPESA';
export type CheckoutPaymentStatus =
  | 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'TIMED_OUT' | 'UNKNOWN';

export interface CheckoutResponse {
  id: string;
  checkoutReference: string;
  status: CheckoutStatus;
  totalAmount: number;
  currency: string;
  demo: boolean;
  demoLabel: string;
  payment: null | {
    id: string;
    method: CheckoutPaymentMethod;
    status: CheckoutPaymentStatus;
    demo: boolean;
    demoLabel: string;
    providerReference?: string | null;
    checkoutReference?: string | null;
    initiatedAt?: string | null;
    confirmedAt?: string | null;
    updatedAt?: string | null;
    terminal: boolean;
    retryAllowed: boolean;
    userMessage?: string | null;
    provider?: string | null;
    providerMode?: 'TEST' | 'LIVE' | string | null;
    authorizationUrl?: string | null;
    accessCode?: string | null;
    // Retained as optional aliases for older checkout deployments.
    paymentReference?: string | null;
    reference?: string | null;
    customerMessage?: string | null;
    failureReason?: string | null;
  };
  supplierOrders?: {
    purchaseOrderId: string;
    purchaseOrderNumber: string;
    supplierOrganizationId: string;
    supplierOrganizationName: string;
    destinationWarehouseId: string;
    status: string;
    totalAmount: number;
    currency: string;
    items: { productId: string; productName: string; sku: string; quantity: number; unitPrice: number; lineTotal: number }[];
  }[];
  allocations?: { purchaseOrderId?: string; supplierOrganizationName?: string; grossAmount?: number; providerFee?: number; commission?: number; supplierAmount?: number; currency?: string; settlementStatus?: string; settlementNote?: string; note?: string }[];
}

interface CreateCheckoutRequest {
  supplierOrders: { supplierOrganizationId: string; destinationWarehouseId: string; items: { stockItemId: string; quantity: number; distributorOfferId?: string | null }[] }[];
}

@Injectable({ providedIn: 'root' })
export class CentralizedCheckoutService {
  private readonly http = inject(HttpClient);
  create(request: CreateCheckoutRequest, idempotencyKey: string): Observable<CheckoutResponse> {
    return this.http.post<CheckoutResponse>(API_ENDPOINTS.distributor.checkouts, request, {
      headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }),
    }).pipe(switchMap((checkout) => this.withDetails(checkout)));
  }

  initiatePayment(id: string, method: CheckoutPaymentMethod, idempotencyKey: string, phoneNumber?: string): Observable<CheckoutResponse> {
    const normalizedPhone = phoneNumber?.trim().replace(/[\s()-]/g, '').replace(/^\+/, '');
    const providerMethod = method === 'MPESA_SANDBOX' ? 'MPESA' : method === 'PAYSTACK' ? 'PAYSTACK_CARD' : method;
    const body = providerMethod === 'MPESA'
      ? { method: providerMethod, phoneNumber: normalizedPhone, idempotencyKey }
      : { method: providerMethod, ...(providerMethod === 'PAYSTACK_CARD' ? { channel: 'card' } : {}), idempotencyKey };
    return this.http.post<CheckoutResponse>(API_ENDPOINTS.distributor.checkoutPayment(id), body, {
      headers: new HttpHeaders({ 'Idempotency-Key': idempotencyKey }),
    });
  }

  get(id: string): Observable<CheckoutResponse> {
    return forkJoin({
      checkout: this.http.get<CheckoutResponse>(API_ENDPOINTS.distributor.checkout(id)),
      payment: this.payment(id),
    }).pipe(switchMap(({ checkout, payment }) => this.withDetails({ ...checkout, payment: payment ?? checkout.payment })));
  }

  payment(id: string): Observable<CheckoutResponse['payment']> {
    return this.http.get<CheckoutResponse['payment']>(API_ENDPOINTS.distributor.checkoutPaymentState(id));
  }

  orders(id: string): Observable<CheckoutResponse['supplierOrders']> {
    return this.http.get<CheckoutResponse['supplierOrders']>(API_ENDPOINTS.distributor.checkoutOrders(id));
  }

  allocations(id: string): Observable<CheckoutResponse['allocations']> {
    return this.http.get<CheckoutResponse['allocations']>(API_ENDPOINTS.distributor.checkoutAllocations(id));
  }

  history(page = 0, size = 20): Observable<{ content?: CheckoutResponse[] } | CheckoutResponse[]> {
    return this.http.get<{ content?: CheckoutResponse[] } | CheckoutResponse[]>(API_ENDPOINTS.distributor.checkouts, {
      params: new HttpParams().set('page', page).set('size', size),
    });
  }

  cancel(id: string): Observable<CheckoutResponse> {
    return this.http.post<CheckoutResponse>(API_ENDPOINTS.distributor.checkoutCancel(id), {})
      .pipe(switchMap((checkout) => this.withDetails(checkout)));
  }

  private withDetails(checkout: CheckoutResponse): Observable<CheckoutResponse> {
    const orders = Array.isArray(checkout.supplierOrders) ? of(checkout.supplierOrders) : this.orders(checkout.id);
    const allocations = Array.isArray(checkout.allocations) ? of(checkout.allocations) : this.allocations(checkout.id);
    return forkJoin({ orders, allocations }).pipe(map(({ orders: supplierOrders, allocations: checkoutAllocations }) => ({
      ...checkout,
      supplierOrders,
      allocations: checkoutAllocations,
    })));
  }
}
