import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { downloadPurchaseOrderPdf } from '../purchase-order-pdf';
import { DistributorProcurementService } from '../procurement.service';
import { DistributorPurchaseOrder, ProcurementStatus } from '../procurement.models';
import { LoadingSkeletonComponent } from '../../../../shared/loading/loading-skeleton.component';

@Component({
  selector: 'app-procurement-center',
  imports: [CurrencyPipe, DatePipe, LoadingSkeletonComponent, RouterLink],
  templateUrl: './procurement-center.component.html',
})
export class ProcurementCenterComponent implements OnInit {
  protected readonly procurement = inject(DistributorProcurementService);
  protected readonly searchTerm = signal('');
  protected readonly selectedStatus = signal<'ALL' | ProcurementStatus>('ALL');
  protected readonly exportError = signal('');

  ngOnInit(): void {
    this.procurement.refreshOrders();
  }
  protected readonly filteredOrders = computed(() => {
    const query = this.searchTerm().trim().toLowerCase();
    return this.procurement.orders().filter((order) => {
      const matchesQuery =
        !query ||
        [
          order.id,
          order.manufacturerName,
          order.lines.map((line) => line.productName).join(' '),
        ].some((value) => value.toLowerCase().includes(query));
      const matchesStatus =
        this.selectedStatus() === 'ALL' || order.status === this.selectedStatus();
      return matchesQuery && matchesStatus;
    });
  });
  protected readonly submittedCount = computed(() => this.procurement.orders().filter((order) => order.status === 'SUBMITTED').length);

  protected updateSearch(event: Event): void {
    this.searchTerm.set((event.target as HTMLInputElement).value);
  }

  protected updateStatus(status: 'ALL' | ProcurementStatus): void {
    this.selectedStatus.set(status);
  }

  protected orderStatusClass(order: DistributorPurchaseOrder): string {
    switch (this.movementStatus(order)) {
      case 'IN_TRANSIT':
        return 'border-blue-200 bg-blue-50 text-blue-700';
      case 'DELIVERED':
      case 'RECEIVED':
        return 'border-emerald-200 bg-emerald-50 text-emerald-700';
      case 'APPROVED':
        return 'border-amber-200 bg-amber-50 text-amber-700';
      case 'SUBMITTED':
        return 'border-orange-200 bg-orange-50 text-orange-700';
      case 'FULFILLED':
        return 'border-emerald-200 bg-emerald-50 text-emerald-700';
      case 'CANCELLED':
        return 'border-slate-200 bg-slate-50 text-slate-600';
      case 'REJECTED':
        return 'border-red-200 bg-red-50 text-red-700';
      default:
        return 'border-slate-200 bg-slate-50 text-slate-600';
    }
  }

  protected orderStatusLabel(order: DistributorPurchaseOrder): string {
    const movement = this.movementStatus(order);
    if (movement === 'FULFILLED') return 'Fulfilled';
    if (movement === 'IN_TRANSIT') return 'Incoming shipment';
    if (movement === 'DELIVERED') return 'Delivered — enter the delivery code';
    if (movement === 'RECEIVED') return 'Goods received — enter the delivery code';
    if (order.status === 'REJECTED' || order.status === 'CANCELLED') return order.status;
    if (order.paymentStatus === 'PAID') return 'Paid — Awaiting Fulfilment';
    if (order.paymentStatus === 'PENDING') return 'Payment pending';
    if (order.status === 'SUBMITTED') return 'Awaiting manufacturer review';
    if (order.status === 'APPROVED') return `Awaiting payment · ${order.paymentStatus}`;
    return 'Purchase status unavailable';
  }

  private movementStatus(order: DistributorPurchaseOrder): string {
    if (order.status === 'FULFILLED' || order.fulfilmentStatus === 'FULFILLED') return 'FULFILLED';
    if (order.tripStatus === 'ONGOING' || order.tripStatus === 'DELAYED' || order.shipmentStatus === 'IN_TRANSIT' || order.fulfilmentStatus === 'IN_TRANSIT') {
      return 'IN_TRANSIT';
    }
    if (order.shipmentStatus === 'DELIVERED' || order.fulfilmentStatus === 'DELIVERED') return 'DELIVERED';
    if (order.shipmentStatus === 'RECEIVED' || order.fulfilmentStatus === 'RECEIVED') return 'RECEIVED';
    return order.status;
  }

  protected itemSummary(order: { lines: { quantity: number; productName: string }[] }): string {
    const first = order.lines[0];
    if (!first) return 'No items';
    return order.lines.length === 1
      ? `${first.quantity} ${first.productName}`
      : `${first.quantity} ${first.productName} + ${order.lines.length - 1} more`;
  }

  protected exportPdf(order: DistributorPurchaseOrder): void {
    this.exportError.set('');
    downloadPurchaseOrderPdf(order, this.procurement.total(order));
  }
}
