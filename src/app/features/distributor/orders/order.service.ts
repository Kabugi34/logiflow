import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { forkJoin, map, Observable, of, switchMap, tap, throwError } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/api/api-endpoints';
import { normalizePaymentStatus } from '../../../core/models/payment.model';
import { PaymentService } from '../../payments/payment.service';
import { DistributorTripService } from '../logistics/trip.service';
import {
  CustomerOrder,
  CustomerOrderLine,
  DistributorShipmentGroup,
  NewCustomerOrder,
  PaymentStatus,
} from './order.models';
interface ApiOrder {
  id: string;
  orderNumber: string;
  customerId: string;
  organizationId: string;
  status: string;
  deliveryAddress: string;
  subtotalAmount: number;
  totalAmount: number;
  placedAt: string;
  paymentStatus?: string;
  items?: {
    id: string;
    stockItemId: string;
    quantity: number;
    pickedQuantity?: number;
    packedQuantity?: number;
    unitPrice: number;
  }[];
}
interface ApiPage<T> {
  content?: T[];
}
interface ApiStockItem {
  id: string;
  sku: string;
  name: string;
  category: string | null;
}
@Injectable({ providedIn: 'root' })
export class DistributorOrderService {
  private readonly http = inject(HttpClient);
  private readonly tripService = inject(DistributorTripService);
  private readonly payments = inject(PaymentService);
  private readonly orderRecords = signal<CustomerOrder[]>([]);
  readonly orders = this.orderRecords.asReadonly();
  readonly loading = signal(false);
  readonly error = signal('');
  readonly activeOrders = computed(() =>
    this.orderRecords().filter(
      (order) =>
        !['COMPLETED', 'DELIVERED', 'CANCELLED', 'REFUNDED', 'FAILED'].includes(order.status),
    ),
  );
  readonly groupedShipments = computed<DistributorShipmentGroup[]>(() => this.groupOrdersByRoute());
  groupOrdersByRoute(): DistributorShipmentGroup[] {
    return this.tripService
      .trips()
      .filter((trip) => trip.type === 'DELIVERY')
      .map((trip) => {
        const orderNumbers = new Set(
          trip.stops.map((stop) => stop.orderNumber).filter((value): value is string => !!value),
        );
        const orders = this.orderRecords().filter(
          (order) => !!order.orderNumber && orderNumbers.has(order.orderNumber),
        );
        const route = [trip.origin, ...trip.stops.map((stop) => stop.location)].map((point) => ({
          latitude: point.latitude,
          longitude: point.longitude,
          label: point.name,
        }));
        const latest = (this.tripService.tracking()[trip.id] ?? []).at(-1);
        if (latest)
          route.push({ latitude: latest.lat, longitude: latest.lng, label: 'Live location' });
        const deliveredCount = orders.filter(
          (order) => order.status === 'DELIVERED' || order.status === 'COMPLETED',
        ).length;
        const status: CustomerOrder['status'] =
          orders.length === 0
            ? 'PREPARING'
            : deliveredCount === orders.length
              ? 'DELIVERED'
              : deliveredCount > 0
                ? 'PARTIALLY_DELIVERED'
                : orders.some((order) => order.status === 'IN_TRANSIT')
                  ? 'IN_TRANSIT'
                  : orders[0].status;
        return {
          id: trip.id,
          routeKey: trip.tripNumber,
          routeLabel: trip.stops.at(-1)?.location.name ?? trip.tripNumber,
          status,
          tripStatus: trip.status,
          orderIds: orders.map((order) => order.id),
          orders,
          driverId: trip.driverId,
          vehicleId: trip.vehicleId,
          vehicleRegistration: trip.vehicleRegistration,
          totalValue: orders.reduce((sum, order) => sum + this.total(order), 0),
          route,
          currentRouteIndex: Math.max(0, route.length - 1),
        };
      })
      // A scheduled DELIVERY trip can exist without any customer orders. Keep it
      // in Organization trips, but do not present it as an outbound delivery.
      .filter((shipment) => shipment.orders.length > 0);
  }
  findShipmentForOrder(orderId: string): DistributorShipmentGroup | undefined {
    return this.groupOrdersByRoute().find((group) => group.orderIds.includes(orderId));
  }
  constructor() {
    this.refresh();
  }
  refresh(): void {
    this.loading.set(true);
    this.http.get<ApiPage<ApiOrder> | ApiOrder[]>(API_ENDPOINTS.distributor.orders).subscribe({
      next: (result) => {
        const rows = Array.isArray(result) ? result : (result.content ?? []);
        this.orderRecords.set(rows.map((row) => this.toOrder(row)));
        this.enrichOrderProducts(rows);
        this.error.set('');
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Orders could not be loaded from the API.');
        this.loading.set(false);
      },
    });
  }
  findById(id: string): CustomerOrder | undefined {
    return this.orderRecords().find((order) => order.id === id);
  }
  total(order: { lines: CustomerOrderLine[] }): number {
    return order.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
  }
  itemSummary(order: CustomerOrder): string {
    const [first, ...rest] = order.lines;
    return first
      ? `${first.quantity} ${first.productName}${rest.length ? ` +${rest.length} more` : ''}`
      : '';
  }
  create(_newOrder: NewCustomerOrder): never {
    throw new Error('Customer order creation is available to customer accounts only.');
  }
  updateStatus(
    id: string,
    status:
      'CONFIRMED' | 'PROCESSING' | 'AWAITING_DISPATCH' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED',
  ) {
    const order = this.findById(id);
    if (
      ['CONFIRMED', 'PROCESSING', 'AWAITING_DISPATCH', 'IN_TRANSIT', 'DELIVERED'].includes(
        status,
      ) &&
      order?.paymentStatus !== 'PAID'
    ) {
      return throwError(
        () => new Error('Backend-confirmed payment is required before fulfillment can proceed.'),
      );
    }
    return this.http.patch<ApiOrder>(API_ENDPOINTS.distributor.orderStatus(id), { status });
  }
  initiatePayment(orderId: string, phoneNumber: string) {
    return this.payments.initiate({
      orderId,
      orderType: 'CUSTOMER_ORDER',
      provider: 'DARAJA',
      phoneNumber,
    });
  }
  /**
   * Picks every line. Packing is a separate step once the order is ready to pack.
   */
  pickForDriver(orderId: string): Observable<void> {
    const order = this.findById(orderId);
    if (!order) return throwError(() => new Error('Order not found.'));
    if (order.status === 'READY_TO_PACK' || order.status === 'AWAITING_DISPATCH' || order.status === 'IN_TRANSIT') {
      return of(undefined);
    }
    const lines = order.lines.filter((line) => line.orderItemId && line.quantity > 0);
    if (!lines.length) {
      return throwError(() => new Error('This order has no lines that can be picked.'));
    }
    return forkJoin(
      lines.map((line) =>
        this.http.post(API_ENDPOINTS.warehouseOperations.orderPick(order.id), {
          orderItemId: line.orderItemId,
          pickedQuantity: line.quantity,
        }),
      ),
    ).pipe(
      tap(() => this.refresh()),
      map(() => undefined),
    );
  }

  /** Packs an order whose lines are already picked. */
  packForDriver(orderId: string): Observable<void> {
    const order = this.findById(orderId);
    if (!order) return throwError(() => new Error('Order not found.'));
    if (order.status === 'AWAITING_DISPATCH' || order.status === 'IN_TRANSIT') {
      return of(undefined);
    }
    return this.http.post(API_ENDPOINTS.warehouseOperations.orderPack(order.id), { packageCount: 1 }).pipe(
      tap(() => this.refresh()),
      map(() => undefined),
    );
  }

  /**
   * Picks every line and packs the order into one package so a delivery trip
   * can be dispatched. An order already waiting for a driver is left as it is.
   */
  prepareForDriver(orderId: string): Observable<void> {
    const order = this.findById(orderId);
    if (!order) return throwError(() => new Error('Order not found.'));
    if (order.status === 'AWAITING_DISPATCH' || order.status === 'IN_TRANSIT') {
      return of(undefined);
    }
    const lines = order.lines.filter((line) => line.orderItemId && line.quantity > 0);
    if (!lines.length) {
      return throwError(() => new Error('This order has no lines that can be packed.'));
    }
    const picked: Observable<unknown> = order.status === 'READY_TO_PACK'
      ? of(null)
      : forkJoin(
          lines.map((line) =>
            this.http.post(API_ENDPOINTS.warehouseOperations.orderPick(order.id), {
              orderItemId: line.orderItemId,
              pickedQuantity: line.quantity,
            }),
          ),
        );
    return picked.pipe(
      switchMap(() =>
        this.http.post(API_ENDPOINTS.warehouseOperations.orderPack(order.id), { packageCount: 1 }),
      ),
      tap(() => this.refresh()),
      map(() => undefined),
    );
  }
  getPaymentStatus(orderId: string) {
    return this.payments.verifyOrderPayment('CUSTOMER_ORDER', orderId);
  }
  recordPaymentStatus(orderId: string, status: string): void {
    const mapped = this.mapPaymentStatus(status);
    this.orderRecords.update((rows) =>
      rows.map((order) => (order.id === orderId ? { ...order, paymentStatus: mapped } : order)),
    );
  }
  dispatch(_id: string, _vehicleId: string, _driverId: string): never {
    throw new Error(
      'Fleet assignment is not available until the backend exposes fleet assignment APIs.',
    );
  }
  confirmDelivery(_id: string): never {
    throw new Error('Delivery confirmation requires the backend delivery workflow.');
  }
  private enrichOrderProducts(rows: ApiOrder[]): void {
    const productIds = [
      ...new Set(rows.flatMap((row) => (row.items ?? []).map((item) => item.stockItemId))),
    ];
    for (const productId of productIds) {
      this.http.get<ApiStockItem>(API_ENDPOINTS.distributor.stockItem(productId)).subscribe({
        next: (product) =>
          this.orderRecords.update((orders) =>
            orders.map((order) => ({
              ...order,
              lines: order.lines.map((line) =>
                line.sku === productId
                  ? { ...line, sku: product.sku, productName: product.name }
                  : line,
              ),
            })),
          ),
      });
    }
  }
  private toOrder(row: ApiOrder): CustomerOrder {
    const knownStatuses: CustomerOrder['status'][] = [
      'PREPARING', 'IN_TRANSIT', 'REROUTED', 'COMPLETED', 'PENDING', 'CONFIRMED',
      'PROCESSING', 'READY_TO_PACK', 'AWAITING_DISPATCH', 'DELIVERED', 'PARTIALLY_DELIVERED',
      'CANCELLED', 'REFUNDED', 'FAILED',
    ];
    const status = knownStatuses.includes(row.status as CustomerOrder['status'])
      ? row.status as CustomerOrder['status']
      : 'UNKNOWN';
    const lines = (row.items ?? []).map((item) => ({
      orderItemId: item.id,
      stockItemId: item.stockItemId,
      pickedQuantity: item.pickedQuantity ?? 0,
      packedQuantity: item.packedQuantity ?? 0,
      sku: item.stockItemId,
      productName: item.stockItemId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      unit: '—',
    }));
    return {
      id: row.id,
      orderNumber: row.orderNumber,
      customerId: row.customerId,
      customerName: row.customerId,
      destinationName: row.deliveryAddress,
      destinationAddress: row.deliveryAddress,
      orderDate: row.placedAt,
      paymentStatus: normalizePaymentStatus(row.paymentStatus),
      status,
      deliveryStatus:
        status === 'DELIVERED' ? 'DELIVERED' : status === 'IN_TRANSIT' ? 'ON_ROUTE' : 'UNKNOWN',
      lines,
      log: [],
    };
  }

  private mapPaymentStatus(status: string | null | undefined): PaymentStatus {
    return normalizePaymentStatus(status);
  }
}
