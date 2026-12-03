import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_ENDPOINTS } from '../../../core/api/api-endpoints';
import { ManufacturerPurchaseOrderService } from './purchase-order.service';

describe('ManufacturerPurchaseOrderService', () => {
  let service: ManufacturerPurchaseOrderService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ManufacturerPurchaseOrderService);
    httpTesting = TestBed.inject(HttpTestingController);

    httpTesting.expectOne(API_ENDPOINTS.manufacturer.purchaseOrders).flush({
      content: [
        {
          id: 'paid-po',
          purchaseOrderNumber: 'MPO-1',
          buyerOrganizationId: 'distributor-1',
          status: 'APPROVED',
          paymentStatus: 'SUCCEEDED',
          destinationWarehouseId: 'distributor-warehouse-1',
          submittedAt: '2026-10-28T09:00:00Z',
          items: [],
        },
        {
          id: 'unknown-po',
          purchaseOrderNumber: 'MPO-2',
          buyerOrganizationId: 'distributor-1',
          status: 'APPROVED',
          submittedAt: '2026-10-28T09:00:00Z',
          items: [],
        },
        {
          id: 'failed-po',
          purchaseOrderNumber: 'MPO-3',
          buyerOrganizationId: 'distributor-1',
          status: 'APPROVED',
          paymentStatus: 'FAILED',
          submittedAt: '2026-10-28T09:00:00Z',
          items: [],
        },
        {
          id: 'unknown-status-po',
          purchaseOrderNumber: 'MPO-4',
          buyerOrganizationId: 'distributor-1',
          status: 'PROCESSING',
          submittedAt: '2026-10-28T09:00:00Z',
          items: [],
        },
      ],
    });
    httpTesting
      .expectOne(`${API_ENDPOINTS.manufacturer.stockItems}?size=100`)
      .flush({ content: [] });
  });

  afterEach(() => {
    httpTesting.verify();
    TestBed.resetTestingModule();
  });

  it('distinguishes verified, failed, and missing supplier payment status', () => {
    expect(service.orders().map((order) => order.paymentStatus)).toEqual([
      'PAID',
      'UNKNOWN',
      'FAILED',
      'UNKNOWN',
    ]);
    expect(service.orders()[0]).toMatchObject({
      destinationWarehouseId: 'distributor-warehouse-1',
      destinationHub: 'distributor-warehouse-1',
    });
    expect(service.orders()[0].paymentDetails).toBeUndefined();
  });

  it('does not coerce an unrecognized purchase-order state to pending approval', () => {
    expect(service.findById('unknown-status-po')?.status).toBe('UNKNOWN');
  });

  function flushRefresh(orders: unknown[]): void {
    httpTesting.expectOne(API_ENDPOINTS.manufacturer.purchaseOrders).flush({ content: orders });
    httpTesting
      .expectOne(`${API_ENDPOINTS.manufacturer.stockItems}?size=100`)
      .flush({ content: [] });
  }

  it('maps amounts and settlement payments embedded in the purchase-order response', () => {
    service.refresh();
    flushRefresh([
      {
        id: 'credit-po',
        purchaseOrderNumber: 'MPO-9',
        buyerOrganizationId: 'distributor-9',
        status: 'APPROVED',
        paymentTerms: 'CREDIT',
        totalAmount: 1000,
        amountPaid: 400,
        amountOutstanding: 600,
        dueAt: '2026-12-24T00:00:00Z',
        overdue: false,
        submittedAt: '2026-11-24T09:00:00Z',
        items: [],
        settlements: [
          {
            id: 's1',
            status: 'PENDING',
            method: 'BANK_TRANSFER',
            totalDue: 1000,
            amountPaid: 400,
            amountOutstanding: 600,
            amount: 1000,
            currency: 'KES',
            note: null,
            settledAt: null,
            payments: [
              {
                id: 'p1',
                method: 'BANK_TRANSFER',
                payerReference: 'REF-1',
                amount: 400,
                status: 'CONFIRMED',
                proofDocumentId: 'doc-1',
                submittedAt: '2026-11-24T10:00:00Z',
                confirmedAt: '2026-11-24T11:00:00Z',
              },
            ],
          },
        ],
      },
      {
        id: 'plain-po',
        purchaseOrderNumber: 'MPO-10',
        buyerOrganizationId: 'distributor-9',
        status: 'APPROVED',
        totalAmount: 250,
        submittedAt: '2026-11-24T09:00:00Z',
        items: [],
      },
      {
        id: 'card-po',
        purchaseOrderNumber: 'PO-23',
        buyerOrganizationId: 'distributor-9',
        status: 'APPROVED',
        paymentStatus: 'SUCCESS',
        fulfilmentStatus: 'DISTRIBUTOR_OFFER_EXCEPTION',
        totalAmount: 1500000,
        amountPaid: 0,
        paidAmount: 1500000,
        amountOutstanding: 1500000,
        submittedAt: '2026-12-03T13:05:00Z',
        items: [],
      },
    ]);

    const [credit, plain, card] = service.orders();
    expect(credit.paymentTerms).toBe('PAY_NOW');
    expect(credit.distributorId).toBe('distributor-9');
    expect(credit.amountPaid).toBe(400);
    expect(credit.amountOutstanding).toBe(600);
    expect(credit.settlements?.[0].payments[0].payerReference).toBe('REF-1');
    // Orders from an older API shape default to pay-now with the whole total outstanding.
    expect(plain.paymentTerms).toBe('PAY_NOW');
    expect(plain.amountOutstanding).toBe(250);
    expect(card.paymentStatus).toBe('PAID');
    expect(card.amountPaid).toBe(1500000);
    expect(card.amountOutstanding).toBe(0);
    expect(card.fulfilmentStatus).toBe('INVENTORY_EXCEPTION');
  });

  it('confirms a bank payment with the reference and the amount received', () => {
    let done = false;
    service.confirmBankPayment('po-1', 'REF-1', 400).subscribe(() => (done = true));

    const request = httpTesting.expectOne(API_ENDPOINTS.manufacturer.purchaseOrderConfirmPayment('po-1'));
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ reference: 'REF-1', amountReceived: 400 });
    request.flush({});
    flushRefresh([]);
    expect(done).toBe(true);
  });

  it('downloads proof as a blob with the session, not through a public URL', () => {
    service.downloadProof('po-3', 'doc-9').subscribe();

    const request = httpTesting.expectOne(API_ENDPOINTS.manufacturer.purchaseOrderProof('po-3', 'doc-9'));
    expect(request.request.responseType).toBe('blob');
    request.flush(new Blob(['x']));
  });

});
