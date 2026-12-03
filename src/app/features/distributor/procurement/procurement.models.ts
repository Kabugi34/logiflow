import { LogisticsRoutePoint } from '../../../core/logistics/logistics.models';
import { PaymentStatus } from '../../../core/models/payment.model';
import { PurchasePaymentTerms } from '../../../core/models/purchase-order-settlement.model';

export type ProcurementStatus = 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'FULFILLED' | 'UNKNOWN';

export interface ProcurementManufacturer {
  id: string;
  name: string;
  productBrand: string;
  location: string;
}

export interface ProcurementOrderLine {
  sku: string;
  productName: string;
  quantity: number;
  unit: string;
  unitCost: number;
  shippedQuantity?: number;
}

export interface ProcurementTimelineEvent {
  title: string;
  detail: string;
  state: 'COMPLETE' | 'CURRENT' | 'UPCOMING';
}

export interface DistributorPurchaseOrder {
  id: string;
  manufacturerId: string;
  manufacturerName: string;
  manufacturerLocation: string;
  orderDate: string;
  expectedDelivery: string;
  status: ProcurementStatus;
  paymentStatus: PaymentStatus;
  paymentTerms?: PurchasePaymentTerms;
  dueAt?: string | null;
  overdue?: boolean;
  amountPaid?: number;
  amountOutstanding?: number;
  destination: string;
  logisticsCost: number;
  lines: ProcurementOrderLine[];
  timeline: ProcurementTimelineEvent[];
  shipmentId?: string;
  shipmentStatus?: string;
  fulfilmentStatus?: string;
  tripId?: string;
  tripNumber?: string;
  tripStatus?: string;
  driverName?: string;
  vehicleLabel?: string;
  route: LogisticsRoutePoint[];
  currentRouteIndex: number;
}

export interface DraftProcurementLine {
  sku: string;
  quantity: number;
}
