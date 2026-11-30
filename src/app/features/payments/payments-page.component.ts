import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { PaymentOrderType, PaymentTransaction, PaymentTransactionStatus } from '../../core/models/payment.model';
import { RouterLink } from '@angular/router';
import { LoadingSkeletonComponent } from '../../shared/loading/loading-skeleton.component';
import { PaymentService } from './payment.service';

@Component({
  selector: 'app-payments-page',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, LoadingSkeletonComponent, RouterLink],
  templateUrl: './payments-page.component.html',
})
export class PaymentsPageComponent {
  protected readonly payments = inject(PaymentService);
  private readonly auth = inject(AuthService);
  protected readonly organizationType = computed(() => this.auth.user()?.organization.type ?? null);
  protected readonly isManufacturer = computed(() => this.organizationType() === 'MANUFACTURER');
  protected readonly orderType = signal<PaymentOrderType>(
    this.organizationType() === 'DISTRIBUTOR' ? 'CUSTOMER_ORDER' : 'PURCHASE_ORDER',
  );
  protected readonly statusFilter = signal<'ALL' | PaymentTransactionStatus>('ALL');
  protected readonly statuses: { value: 'ALL' | PaymentTransactionStatus; label: string }[] = [
    { value: 'ALL', label: 'All statuses' },
    { value: 'PENDING', label: 'Pending' },
    { value: 'SUCCEEDED', label: 'Successful' },
    { value: 'FAILED', label: 'Failed' },
    { value: 'EXPIRED', label: 'Expired' },
    { value: 'REVERSED', label: 'Reversed' },
    { value: 'UNKNOWN', label: 'Unknown' },
  ];
  protected readonly filteredTransactions = computed(() =>
    this.payments
      .transactions()
      .filter((payment) => this.statusFilter() === 'ALL' || payment.status === this.statusFilter()),
  );

  constructor() {
    if (this.organizationType() === 'MANUFACTURER' || this.organizationType() === 'DISTRIBUTOR') {
      this.refreshTransactions();
      if (this.organizationType() === 'DISTRIBUTOR') this.payments.loadWallet();
    }
  }

  protected refreshTransactions(): void {
    const organizationType = this.organizationType();
    if (organizationType) {
      this.payments.refreshTransactions(this.orderType(), organizationType);
      if (organizationType === 'DISTRIBUTOR') this.payments.loadWallet();
    }
  }

  protected selectOrderType(orderType: PaymentOrderType): void {
    if (this.isManufacturer() && orderType !== 'PURCHASE_ORDER') return;
    this.orderType.set(orderType);
    this.statusFilter.set('ALL');
    this.refreshTransactions();
  }

  protected updateStatus(event: Event): void {
    this.statusFilter.set(
      (event.target as HTMLSelectElement).value as 'ALL' | PaymentTransactionStatus,
    );
  }

  protected statusClass(status: PaymentTransactionStatus): string {
    switch (status) {
      case 'SUCCEEDED':
        return 'border-emerald-200 bg-emerald-50 text-emerald-700';
      case 'PENDING':
        return 'border-amber-200 bg-amber-50 text-amber-700';
      case 'FAILED':
      case 'EXPIRED':
        return 'border-red-200 bg-red-50 text-red-700';
      case 'REVERSED':
      case 'REFUNDED':
      case 'UNKNOWN':
        return 'border-slate-200 bg-slate-50 text-slate-600';
    }
  }

  protected statusLabel(status: PaymentTransactionStatus, rawStatus?: string): string {
    return status === 'UNKNOWN' ? `Needs review${rawStatus ? ` (${rawStatus})` : ''}` : status;
  }
  protected recordStatusLabel(payment: PaymentTransaction): string {
    const raw = payment.rawStatus?.toUpperCase();
    if (payment.orderType === 'PURCHASE_ORDER') {
      if (raw === 'SETTLED') return 'Settlement settled';
      return raw === 'PENDING' || raw === 'FAILED' || raw === 'REVERSED'
        ? `Settlement ${raw.toLowerCase()}`
        : `Needs review${raw ? ` (${raw})` : ''}`;
    }
    if (raw === 'CONFIRMED' || raw === 'RECONCILED') return raw === 'CONFIRMED' ? 'Confirmed' : 'Reconciled';
    return this.statusLabel(payment.status, payment.rawStatus);
  }
}
