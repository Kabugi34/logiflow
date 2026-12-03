import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_ENDPOINTS } from '../../core/api/api-endpoints';
import { HttpErrorResponse } from '@angular/common/http';
import { asBeneficiaryOptions, BeneficiaryService, payoutRequestMessage } from './beneficiary.service';

describe('BeneficiaryService', () => {
  let service: BeneficiaryService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(BeneficiaryService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  it('loads bank and mobile provider choices from the API for KES', () => {
    service.banks().subscribe();
    service.mobileMoneyProviders().subscribe();
    http.expectOne((request) => request.url === API_ENDPOINTS.finance.banks && request.params.get('currency') === 'KES')
      .flush([{ name: 'Example Bank', code: '001', currency: 'KES', type: 'nuban', active: true }]);
    http.expectOne((request) => request.url === API_ENDPOINTS.finance.mobileMoneyProviders && request.params.get('currency') === 'KES')
      .flush([{ name: 'Wallet', code: 'WALLET', currency: 'KES', active: true }]);
  });

  it('resolves a bank account and creates it only with explicit confirmation', () => {
    service.resolveBankAccount('0123456789', '001').subscribe((resolved) => {
      expect(resolved.maskedAccountNumber).toBe('******6789');
    });
    const resolve = http.expectOne(API_ENDPOINTS.finance.resolveBankAccount);
    expect(resolve.request.body).toEqual({ accountNumber: '0123456789', bankCode: '001', currency: 'KES' });
    resolve.flush({ accountName: 'Example Recipient', bankCode: '001', bankName: 'Example Bank', currency: 'KES', maskedAccountNumber: '******6789' });

    service.create({ method: 'BANK_ACCOUNT', accountName: 'Example Recipient', currency: 'KES', accountNumber: '0123456789', bankCode: '001', detailsConfirmed: true }).subscribe();
    const create = http.expectOne(API_ENDPOINTS.finance.beneficiaries);
    expect(create.request.body.detailsConfirmed).toBe(true);
    create.flush({ id: 'beneficiary-1', method: 'BANK_ACCOUNT', accountName: 'Example Recipient', currency: 'KES', accountMask: '******6789', status: 'PENDING_REVIEW' });
  });

  it('keeps a plain bank array and rejects a wrapped or empty-looking payload', () => {
    expect(asBeneficiaryOptions([{ name: 'Equity Bank', code: '68', currency: 'KES', type: 'kepss', active: true }])).toEqual([
      { name: 'Equity Bank', code: '68', currency: 'KES', type: 'kepss', active: true },
    ]);
    expect(asBeneficiaryOptions([])).toEqual([]);
    expect(() => asBeneficiaryOptions({ data: [{ name: 'Equity Bank', code: '68' }] })).toThrowError('The payout option response was not a list.');
  });

  it('reports auth, missing, and provider failures without keeping the account number', () => {
    expect(payoutRequestMessage(new HttpErrorResponse({ status: 401, error: {} }), 'fallback', '0123456789')).toBe('Sign in again to manage payout accounts.');
    expect(payoutRequestMessage(new HttpErrorResponse({ status: 404, error: {} }), 'fallback')).toBe('The payout account service was not found.');
    expect(payoutRequestMessage(new HttpErrorResponse({ status: 503, error: { message: 'Paystack transfers are disabled for account 0123456789' } }), 'fallback', '0123456789'))
      .toBe('Paystack transfers are disabled for account the account number');
  });

  it('registers a mobile-money destination with the selected provider and confirmed user-entered name', () => {
    service.create({ method: 'MOBILE_MONEY', accountName: 'Recipient Name', currency: 'KES', mobileNumber: '+254700000001', bankCode: 'WALLET', detailsConfirmed: true }).subscribe();
    const request = http.expectOne(API_ENDPOINTS.finance.beneficiaries);
    expect(request.request.body).toMatchObject({ method: 'MOBILE_MONEY', accountName: 'Recipient Name', mobileNumber: '+254700000001', bankCode: 'WALLET', detailsConfirmed: true });
    request.flush({ id: 'beneficiary-2', method: 'MOBILE_MONEY', accountName: 'Recipient Name', currency: 'KES', accountMask: '*******0001', status: 'ACTIVE' });
  });
});
