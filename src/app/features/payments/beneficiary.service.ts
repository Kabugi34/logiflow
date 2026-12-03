import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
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

/** The bank and provider endpoints return a plain array. A wrapper is an error, not an empty list. */
export function asBeneficiaryOptions(body: unknown): BeneficiaryOption[] {
  if (!Array.isArray(body)) {
    throw new Error('The payout option response was not a list.');
  }
  return body.filter((row): row is BeneficiaryOption => {
    if (!row || typeof row !== 'object') return false;
    const option = row as BeneficiaryOption;
    return typeof option.code === 'string' && option.code.length > 0 && typeof option.name === 'string' && option.name.length > 0;
  }).filter((option) => option.active !== false);
}

/** Status-specific message. The account number is removed so it is not kept in the error text. */
export function payoutRequestMessage(error: unknown, fallback: string, accountNumber = ''): string {
  let message = fallback;
  if (error instanceof HttpErrorResponse) {
    const serverMessage = typeof error.error?.message === 'string' ? error.error.message : '';
    if (error.status === 401) message = 'Sign in again to manage payout accounts.';
    else if (error.status === 403) message = serverMessage || 'You do not have permission to manage payout accounts.';
    else if (error.status === 404) message = 'The payout account service was not found.';
    else if (error.status === 503 || error.status === 502) message = serverMessage || 'Paystack could not provide payout options.';
    else message = serverMessage || fallback;
  } else if (error instanceof Error && error.message) {
    message = error.message;
  }
  const secret = accountNumber.trim();
  return secret ? message.split(secret).join('the account number') : message;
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
