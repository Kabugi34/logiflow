import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { asBeneficiaryOptions, BeneficiaryOption, BeneficiaryService, OrganizationBeneficiary, payoutRequestMessage, ResolvedBankAccount } from './beneficiary.service';

@Component({
  selector: 'app-beneficiaries-page',
  standalone: true,
  imports: [CurrencyPipe],
  templateUrl: './beneficiaries-page.component.html',
})
export class BeneficiariesPageComponent {
  private readonly api = inject(BeneficiaryService);
  private readonly auth = inject(AuthService);
  protected readonly isManufacturer = computed(() => this.auth.user()?.organization.type === 'MANUFACTURER');
  protected readonly isAdmin = computed(() => this.isManufacturer()
    ? this.auth.hasRole('MANUFACTURER_ADMIN')
    : this.auth.hasRole('DISTRIBUTOR_ADMIN'));
  protected readonly banks = signal<BeneficiaryOption[]>([]);
  protected readonly banksStatus = signal<'loading' | 'ready' | 'empty' | 'error'>('loading');
  protected readonly banksError = signal('');
  protected readonly providers = signal<BeneficiaryOption[]>([]);
  protected readonly providersStatus = signal<'loading' | 'ready' | 'empty' | 'error'>('loading');
  protected readonly providersError = signal('');
  protected readonly beneficiaries = signal<OrganizationBeneficiary[]>([]);
  protected readonly ledger = signal<{ currency?: string; payableBalance?: number; balance?: number } | null>(null);
  protected readonly resolved = signal<ResolvedBankAccount | null>(null);
  protected readonly selectedBank = signal('');
  protected readonly accountNumber = signal('');
  protected readonly accountName = signal('');
  protected readonly mobileNumber = signal('');
  protected readonly selectedProvider = signal('');
  protected readonly method = signal<'BANK_ACCOUNT' | 'MOBILE_MONEY'>('BANK_ACCOUNT');
  protected readonly mobileConfirmation = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly message = signal('');

  constructor() {
    if (!this.isAdmin()) return;
    this.loadBanks();
    this.loadProviders();
    this.refresh();
  }

  private loadBanks(): void {
    this.banksStatus.set('loading');
    this.banksError.set('');
    this.api.banks().subscribe({
      next: (rows) => this.applyOptions(rows, this.banks, this.banksStatus, this.banksError, 'Supported banks could not be loaded.'),
      error: (error) => this.failOptions(error, this.banks, this.banksStatus, this.banksError, 'Supported banks could not be loaded.'),
    });
  }

  private loadProviders(): void {
    this.providersStatus.set('loading');
    this.providersError.set('');
    this.api.mobileMoneyProviders().subscribe({
      next: (rows) => this.applyOptions(rows, this.providers, this.providersStatus, this.providersError, 'Mobile-money providers could not be loaded.'),
      error: (error) => this.failOptions(error, this.providers, this.providersStatus, this.providersError, 'Mobile-money providers could not be loaded.'),
    });
  }

  private applyOptions(
    rows: unknown,
    target: { set: (value: BeneficiaryOption[]) => void },
    status: { set: (value: 'ready' | 'empty' | 'error') => void },
    error: { set: (value: string) => void },
    fallback: string,
  ): void {
    try {
      const options = asBeneficiaryOptions(rows);
      target.set(options);
      status.set(options.length ? 'ready' : 'empty');
    } catch (cause) {
      this.failOptions(cause, target, status, error, fallback);
    }
  }

  private failOptions(
    cause: unknown,
    target: { set: (value: BeneficiaryOption[]) => void },
    status: { set: (value: 'error') => void },
    error: { set: (value: string) => void },
    fallback: string,
  ): void {
    target.set([]);
    status.set('error');
    error.set(payoutRequestMessage(cause, fallback, this.accountNumber()));
  }

  protected refresh(): void {
    this.api.list().subscribe({ next: (result) => this.beneficiaries.set(Array.isArray(result) ? result : result.content ?? []), error: (e) => this.showError(e, 'Payout destinations could not be loaded.') });
    this.api.ledgerBalance().subscribe({ next: (result) => this.ledger.set(result), error: () => this.ledger.set(null) });
  }
  protected setMethod(value: string): void { this.method.set(value === 'MOBILE_MONEY' ? 'MOBILE_MONEY' : 'BANK_ACCOUNT'); this.resolved.set(null); this.mobileConfirmation.set(false); this.message.set(''); this.error.set(''); }
  protected resolve(): void {
    const number = this.accountNumber().trim();
    if (this.banksStatus() !== 'ready' || !this.selectedBank() || !/^\d{5,20}$/.test(number)) { this.error.set('Choose a returned bank and enter a valid account number.'); return; }
    this.error.set(''); this.message.set(''); this.busy.set(true);
    this.api.resolveBankAccount(number, this.selectedBank()).subscribe({
      next: (result) => { this.resolved.set(result); this.busy.set(false); },
      error: (e) => { this.busy.set(false); this.showError(e, 'The account could not be resolved. Check the bank and account number, then try again.'); },
    });
  }
  protected confirmBank(): void {
    const resolved = this.resolved();
    if (!resolved || this.busy()) return;
    this.busy.set(true); this.error.set('');
    this.api.create({ method: 'BANK_ACCOUNT', accountName: resolved.accountName, currency: resolved.currency || 'KES', accountNumber: this.accountNumber().trim(), bankCode: resolved.bankCode || this.selectedBank(), detailsConfirmed: true }).subscribe({
      next: (result) => { this.busy.set(false); this.accountNumber.set(''); this.resolved.set(null); this.message.set(this.beneficiaryMessage(result)); this.refresh(); },
      error: (e) => { this.busy.set(false); this.resolved.set(null); this.showError(e, 'The payout destination was not registered. Resolve the account again and confirm the current details.'); },
    });
  }
  protected reviewMobile(): void {
    const number = this.mobileNumber().trim().replace(/[\s()-]/g, '');
    const name = this.accountName().trim();
    if (this.providersStatus() !== 'ready' || !name || !/^\+254[17]\d{8}$/.test(number) || !this.selectedProvider()) { this.error.set('Choose a returned provider, enter a recipient name and a valid Kenyan mobile number.'); return; }
    this.error.set(''); this.mobileConfirmation.set(true);
  }
  protected confirmMobile(): void {
    if (!this.mobileConfirmation()) return;
    const number = this.mobileNumber().trim().replace(/[\s()-]/g, '');
    const name = this.accountName().trim();
    this.error.set(''); this.message.set(''); this.busy.set(true);
    this.api.create({ method: 'MOBILE_MONEY', accountName: name, currency: 'KES', mobileNumber: number, bankCode: this.selectedProvider(), detailsConfirmed: true }).subscribe({
      next: (result) => { this.busy.set(false); this.accountName.set(''); this.mobileNumber.set(''); this.mobileConfirmation.set(false); this.message.set(this.beneficiaryMessage(result)); this.refresh(); },
      error: (e) => { this.busy.set(false); this.showError(e, 'The mobile-money destination could not be registered.'); },
    });
  }
  private beneficiaryMessage(result: OrganizationBeneficiary): string {
    return result.status?.toUpperCase() === 'PENDING_REVIEW'
      ? 'Destination submitted for review. It cannot be selected for payouts until approved.'
      : 'Destination is active and may be selected for a future eligible payout.';
  }
  private showError(error: any, fallback: string): void {
    this.error.set(payoutRequestMessage(error, fallback, this.accountNumber()));
  }
}
