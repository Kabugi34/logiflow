import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_ENDPOINTS } from '../../../core/api/api-endpoints';
import { CentralizedCheckoutService, CheckoutResponse } from './checkout.service';

describe('CentralizedCheckoutService', () => {
  let service: CentralizedCheckoutService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(CentralizedCheckoutService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  it('creates a multi-supplier checkout with the stable idempotency key and selected warehouses', () => {
    const body = {
      supplierOrders: [
        { supplierOrganizationId: 'supplier-a', destinationWarehouseId: 'warehouse-a', items: [{ stockItemId: 'stock-a', quantity: 3, distributorOfferId: null }] },
        { supplierOrganizationId: 'supplier-b', destinationWarehouseId: 'warehouse-b', items: [{ stockItemId: 'stock-b', quantity: 2, distributorOfferId: null }] },
      ],
    };
    service.create(body, 'stable-checkout-key').subscribe();
    const req = http.expectOne(API_ENDPOINTS.distributor.checkouts);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Idempotency-Key')).toBe('stable-checkout-key');
    expect(req.request.body).toEqual(body);
    req.flush({ supplierOrders: [], allocations: [] } as unknown as CheckoutResponse);
  });

  it('creates a single-supplier checkout through the same centralized endpoint', () => {
    const body = { supplierOrders: [{ supplierOrganizationId: 'supplier-a', destinationWarehouseId: 'warehouse-a', items: [{ stockItemId: 'stock-a', quantity: 1, distributorOfferId: null }] }] };
    service.create(body, 'single-supplier-key').subscribe();
    const req = http.expectOne(API_ENDPOINTS.distributor.checkouts);
    expect(req.request.body).toEqual(body);
    req.flush({ supplierOrders: [], allocations: [] } as unknown as CheckoutResponse);
  });

  it('sends the Daraja method, phone number, and same idempotency key in body and header', () => {
    service.initiatePayment('checkout-1', 'MPESA_SANDBOX', 'stable-mpesa-key', '+254712345678').subscribe();
    const req = http.expectOne(API_ENDPOINTS.distributor.checkoutPayment('checkout-1'));
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Idempotency-Key')).toBe('stable-mpesa-key');
    expect(req.request.body).toEqual({ method: 'MPESA', phoneNumber: '254712345678', idempotencyKey: 'stable-mpesa-key' });
    req.flush({ id: 'checkout-1', status: 'PAYMENT_PENDING', payment: { id: 'payment-1', method: 'MPESA_SANDBOX', status: 'PENDING', demo: true, demoLabel: 'Sandbox', paymentReference: 'MPESA-REF-1' } } as CheckoutResponse);
  });

  it('sends exactly DEMO for demo checkout and accepts a large server-calculated total', () => {
    service.initiatePayment('checkout-1', 'DEMO', 'stable-demo-key').subscribe((result) => {
      expect(result.totalAmount).toBe(9_999_999_999);
      expect(result.payment?.paymentReference).toBe('DEMO-REF-1');
    });
    const req = http.expectOne(API_ENDPOINTS.distributor.checkoutPayment('checkout-1'));
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Idempotency-Key')).toBe('stable-demo-key');
    expect(req.request.body).toEqual({ method: 'DEMO', idempotencyKey: 'stable-demo-key' });
    req.flush({
      id: 'checkout-1', status: 'PAYMENT_PENDING', totalAmount: 9_999_999_999,
      payment: { id: 'payment-1', method: 'DEMO', status: 'SUCCESS', demo: true, demoLabel: 'DEMO — NO MONEY TRANSFERRED', paymentReference: 'DEMO-REF-1' },
    } as unknown as CheckoutResponse);
  });

  it('starts hosted Paystack card checkout with the card channel and accepts the server URL and mode', () => {
    let result: CheckoutResponse | undefined;
    service.initiatePayment('checkout-card', 'PAYSTACK_CARD', 'stable-card-key').subscribe((value) => result = value);
    const request = http.expectOne(API_ENDPOINTS.distributor.checkoutPayment('checkout-card'));
    expect(request.request.body).toEqual({ method: 'PAYSTACK_CARD', channel: 'card', idempotencyKey: 'stable-card-key' });
    expect(request.request.headers.get('Idempotency-Key')).toBe('stable-card-key');
    request.flush({
      id: 'checkout-card', status: 'PAYMENT_PENDING', totalAmount: 1500, currency: 'KES',
      payment: { id: 'attempt-card', method: 'PAYSTACK_CARD', status: 'PENDING', demo: false, demoLabel: '', providerMode: 'TEST', authorizationUrl: 'https://checkout.paystack.com/abc', terminal: false, retryAllowed: false },
    } as CheckoutResponse);
    expect(result?.payment?.providerMode).toBe('TEST');
    expect(result?.payment?.authorizationUrl).toBe('https://checkout.paystack.com/abc');
  });

  it('reads backend-confirmed failed payment states without marking the checkout paid', () => {
    service.get('checkout-1').subscribe((result) => {
      expect(result.status).toBe('PAYMENT_FAILED');
      expect(result.payment?.status).toBe('FAILED');
    });
    http.expectOne(API_ENDPOINTS.distributor.checkout('checkout-1')).flush({
      id: 'checkout-1', status: 'PAYMENT_FAILED', supplierOrders: [], allocations: [], payment: { id: 'payment-1', method: 'DEMO', status: 'FAILED', demo: true, demoLabel: 'DEMO', failureReason: 'Rejected' },
    } as unknown as CheckoutResponse);
    http.expectOne(API_ENDPOINTS.distributor.checkoutPaymentState('checkout-1')).flush({ id: 'payment-1', method: 'DEMO', status: 'FAILED', demo: true, demoLabel: 'DEMO', failureReason: 'Rejected' });
  });
});
