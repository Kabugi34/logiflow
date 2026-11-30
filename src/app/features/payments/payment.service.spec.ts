import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_ENDPOINTS } from '../../core/api/api-endpoints';
import { PaymentService } from './payment.service';

describe('PaymentService', () => {
  let service: PaymentService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(PaymentService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  it('deduplicates concurrent requests and never treats initiation as payment confirmation', () => {
    const request = {
      orderId: 'order-42',
      orderType: 'CUSTOMER_ORDER' as const,
      provider: 'DARAJA' as const,
      phoneNumber: '+254712345678',
    };
    const results: unknown[] = [];
    service.initiate(request).subscribe((result) => results.push(result));
    service.initiate(request).subscribe((result) => results.push(result));

    const req = http.expectOne(API_ENDPOINTS.payments.initiate);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Idempotency-Key')).toBeTruthy();
    expect(req.request.body).toEqual({ ...request, idempotencyKey: req.request.headers.get('Idempotency-Key') });
    req.flush({
      paymentId: 'payment-42',
      paymentReference: 'MPESA-REQ-42',
      provider: 'DARAJA',
      status: 'SUCCEEDED',
    });

    expect(results).toEqual([
      {
        paymentId: 'payment-42',
        paymentReference: 'MPESA-REQ-42',
        provider: 'DARAJA',
        customerMessage: null,
        status: 'SUCCEEDED',
        authorizationUrl: null,
        providerMode: null,
      },
      {
        paymentId: 'payment-42',
        paymentReference: 'MPESA-REQ-42',
        provider: 'DARAJA',
        customerMessage: null,
        status: 'SUCCEEDED',
        authorizationUrl: null,
        providerMode: null,
      },
    ]);

    let duplicateError = '';
    service
      .initiate(request)
      .subscribe({ error: (error: Error) => (duplicateError = error.message) });
    expect(duplicateError).toContain('pending');
  });

  it('verifies customer order status from the server status endpoint', () => {
    let verifiedStatus = '';
    service.verifyOrderPayment('CUSTOMER_ORDER', 'order-7').subscribe((result) => {
      verifiedStatus = result.status;
      expect(result.paymentExists).toBe(true);
    });

    http.expectOne(API_ENDPOINTS.distributor.paymentStatus('order-7')).flush({
      orderId: 'order-7',
      paymentId: 'payment-7',
      status: 'SUCCEEDED',
      amount: 125,
      mpesaReceiptNumber: 'RCP-7',
      failureReason: null,
    });

    expect(verifiedStatus).toBe('PAID');
  });

  it('allows a new attempt only after the backend verifies the previous attempt failed', () => {
    const request = {
      orderId: 'order-retry',
      orderType: 'CUSTOMER_ORDER' as const,
      provider: 'DARAJA' as const,
      phoneNumber: '+254712345678',
    };
    service.initiate(request).subscribe();
    http.expectOne(API_ENDPOINTS.payments.initiate).flush({ paymentId: 'payment-first' });

    let status = '';
    service.verifyOrderPayment('CUSTOMER_ORDER', 'order-retry').subscribe((result) => {
      status = result.status;
    });
    http.expectOne(API_ENDPOINTS.distributor.paymentStatus('order-retry')).flush({
      orderId: 'order-retry', paymentId: 'payment-first', status: 'FAILED', amount: 125,
      mpesaReceiptNumber: null, failureReason: 'Declined',
    });

    expect(status).toBe('FAILED');
    service.initiate(request).subscribe();
    http.expectOne(API_ENDPOINTS.payments.initiate).flush({ paymentId: 'payment-second' });
  });

  it('loads supplier payment history without trusting local or initiation state', () => {
    service.refreshTransactions('PURCHASE_ORDER');

    http.expectOne(API_ENDPOINTS.distributor.purchaseOrders).flush({ content: [{ id: 'po-1' }] });

    http
      .expectOne(
        (request) =>
          request.url === API_ENDPOINTS.payments.transactions &&
          request.params.get('orderType') === 'PURCHASE_ORDER' &&
          request.params.get('orderId') === 'po-1',
      )
      .flush([{
        id: 'settlement-1', status: 'SETTLED', amount: 300, currency: 'KES',
        providerReference: 'SETTLE-1', createdAt: '2026-10-28T09:00:00Z', settledAt: '2026-10-28T10:00:00Z',
      }]);

    expect(service.transactions()[0]).toMatchObject({
      paymentReference: 'SETTLE-1',
      orderReference: 'po-1',
      amount: 300,
      status: 'SUCCEEDED',
      direction: 'OUTGOING',
      provider: '—',
      reconciliationStatus: 'NOT_PROVIDED',
    });
    expect(service.loading()).toBe(false);
    expect(service.error()).toBe('');
  });

  it('adapts the customer PaymentResponse page without inventing reconciliation details', () => {
    service.refreshTransactions('CUSTOMER_ORDER');
    http.expectOne((request) => request.url === API_ENDPOINTS.payments.transactions
      && request.params.get('orderType') === 'CUSTOMER_ORDER'
      && !request.params.has('orderId')).flush({ content: [{
      id: 'customer-payment-1', orderId: 'order-1', amount: 750, method: 'PAYSTACK',
      status: 'CONFIRMED', initiatedAt: '2026-10-28T09:00:00Z', confirmedAt: null,
      orderType: 'CUSTOMER_ORDER', provider: 'PAYSTACK', currency: 'KES',
      providerMode: 'TEST', paymentReference: 'PAY-1',
    }] });

    expect(service.transactions()[0]).toMatchObject({
      id: 'customer-payment-1', orderReference: 'order-1', direction: 'INCOMING',
      provider: 'PAYSTACK', providerMode: 'TEST', status: 'SUCCEEDED',
      createdAt: '2026-10-28T09:00:00Z', updatedAt: '2026-10-28T09:00:00Z',
      counterpartyName: 'Customer order · order-1', reconciliationStatus: 'NOT_PROVIDED',
      reconciliationReference: null,
    });
  });

  it('adapts manufacturer purchase order settlements and empty settlement arrays', () => {
    service.refreshTransactions('PURCHASE_ORDER', 'MANUFACTURER');
    http.expectOne(API_ENDPOINTS.manufacturer.purchaseOrders).flush({ content: [{ id: 'po-in' }] });
    http.expectOne((request) => request.url === API_ENDPOINTS.payments.transactions
      && request.params.get('orderType') === 'PURCHASE_ORDER'
      && request.params.get('orderId') === 'po-in').flush([{
      id: 'settlement-in', status: 'PENDING', amount: 125, currency: 'KES',
      providerReference: 'REF-IN', createdAt: '2026-10-28T09:00:00Z', settledAt: null,
    }]);

    expect(service.transactions()[0]).toMatchObject({
      orderId: 'po-in', direction: 'INCOMING', status: 'PENDING', provider: '—',
      mpesaReceiptNumber: null, reconciliationStatus: 'NOT_PROVIDED',
      createdAt: '2026-10-28T09:00:00Z', updatedAt: '2026-10-28T09:00:00Z',
    });
    expect(service.transactions()[0]).not.toHaveProperty('providerMode');

    service.refreshTransactions('PURCHASE_ORDER', 'MANUFACTURER');
    http.expectOne(API_ENDPOINTS.manufacturer.purchaseOrders).flush({ content: [] });
    expect(service.transactions()).toEqual([]);
  });

  it('initiates Paystack card payment without collecting a phone number', () => {
    let authorizationUrl: string | null | undefined;
    service.initiate({ orderId: 'order-paystack', orderType: 'CUSTOMER_ORDER', provider: 'PAYSTACK' })
      .subscribe((result) => authorizationUrl = result.authorizationUrl);
    const request = http.expectOne(API_ENDPOINTS.payments.initiate);
    expect(request.request.body).toMatchObject({ orderId: 'order-paystack', orderType: 'CUSTOMER_ORDER', provider: 'PAYSTACK' });
    expect(request.request.body.phoneNumber).toBeUndefined();
    expect(request.request.body.idempotencyKey).toBe(request.request.headers.get('Idempotency-Key'));
    request.flush({ paymentId: 'payment-paystack', status: 'PENDING', authorizationUrl: 'https://checkout.paystack.com/abc', providerMode: 'TEST' });
    expect(authorizationUrl).toBe('https://checkout.paystack.com/abc');
  });
});
