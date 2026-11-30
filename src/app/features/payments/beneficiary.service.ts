import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_ENDPOINTS } from '../../core/api/api-endpoints';

export interface BeneficiaryOption {
  code: string;
  name: string;
  currency?: string;
  type?: string;
  active?: boolean;
}

export interface ResolvedBankAccount {
  accountName: string;
  bankCode: string;
  bankName: string;
  currency: string;
  maskedAccountNumber: string;
}

export interface OrganizationBeneficiary {
  id: string;
  method: string;
  accountName: string;
  currency: string;
  accountMask: string;
  status: string;
  provider?: string;
  providerMode?: string;
  bankName?: string;
  createdAt?: string;
}

@Injectable({ providedIn: 'root' })
export class BeneficiaryService {
  private readonly http = inject(HttpClient);
  private currencyParams(): HttpParams { return new HttpParams().set('currency', 'KES'); }

  banks(): Observable<BeneficiaryOption[] | { content?: BeneficiaryOption[] }> {
    return this.http.get<BeneficiaryOption[] | { content?: BeneficiaryOption[] }>(API_ENDPOINTS.finance.banks, { params: this.currencyParams() });
  }
  mobileMoneyProviders(): Observable<BeneficiaryOption[] | { content?: BeneficiaryOption[] }> {
    return this.http.get<BeneficiaryOption[] | { content?: BeneficiaryOption[] }>(API_ENDPOINTS.finance.mobileMoneyProviders, { params: this.currencyParams() });
  }
  resolveBankAccount(accountNumber: string, bankCode: string): Observable<ResolvedBankAccount> {
    return this.http.post<ResolvedBankAccount>(API_ENDPOINTS.finance.resolveBankAccount, { accountNumber, bankCode, currency: 'KES' });
  }
  create(body: Record<string, unknown>): Observable<OrganizationBeneficiary> {
    return this.http.post<OrganizationBeneficiary>(API_ENDPOINTS.finance.beneficiaries, body);
  }
  list(page = 0, size = 20): Observable<{ content?: OrganizationBeneficiary[] } | OrganizationBeneficiary[]> {
    return this.http.get<{ content?: OrganizationBeneficiary[] } | OrganizationBeneficiary[]>(API_ENDPOINTS.finance.beneficiaries, { params: new HttpParams().set('page', page).set('size', size) });
  }
  ledgerBalance(): Observable<{ currency?: string; payableBalance?: number; balance?: number }> {
    return this.http.get<{ currency?: string; payableBalance?: number; balance?: number }>(API_ENDPOINTS.finance.ledgerBalance, { params: this.currencyParams() });
  }
}
