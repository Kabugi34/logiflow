import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ManufacturerLogisticsService } from '../logistics.service';
import { TripStatusComponent } from '../components/trip-status/trip-status.component';
import { ManufacturerPurchaseOrderService } from '../../purchase-orders/purchase-order.service';
import { ManufacturerWarehouseService } from '../../warehouses/warehouse.service';
import { ManufacturerInventoryService } from '../../inventory/inventory.service';
import { EMPTY, catchError, concatMap, finalize, from, last, of, switchMap, throwError } from 'rxjs';

@Component({
  selector: 'app-logistics-overview',
  standalone: true,
  imports: [RouterLink, TripStatusComponent],
  templateUrl: './logistics-overview.component.html'
})
export class LogisticsOverviewComponent {
  private readonly route = inject(ActivatedRoute);
  protected readonly logisticsService = inject(ManufacturerLogisticsService);
  protected readonly trips = this.logisticsService.trips;
  protected readonly metrics = this.logisticsService.metrics;
  protected readonly shipmentContext = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  private readonly orders = inject(ManufacturerPurchaseOrderService);
  private readonly inventory = inject(ManufacturerInventoryService);
  protected readonly warehouses = inject(ManufacturerWarehouseService);
  protected readonly createOpen = signal(false);
  protected readonly destinationId = signal('');
  protected readonly destinationAddressInput = signal('');
  protected readonly createBusy = signal(false);
  protected readonly createMessage = signal('');
  protected readonly readyGroups = computed(() => {
    const alreadyOnATrip = new Set(this.logisticsService.trips()
      .filter(trip => !['CANCELLED', 'COMPLETED', 'DELIVERED'].includes(trip.status))
      .flatMap(trip => trip.purchaseOrderNumbers));
    const eligible = this.orders.orders().filter(order => order.status === 'ACCEPTED' && order.paymentStatus === 'PAID' && !!order.destinationWarehouseId && ['READY_FOR_PICKING', 'PICKING', 'READY_FOR_DISPATCH'].includes(order.fulfilmentStatus) && !alreadyOnATrip.has(order.purchaseOrderNumber ?? ''));
    const groups = new Map<string, { destinationId: string; originId: string; orders: typeof eligible }>();
    for (const order of eligible) {
      const destination = order.destinationWarehouseId!;
      const stockWarehouses = [...new Set(order.lines.map(line => line.stockItemId
        ? this.inventory.warehouseIdForStockItem(line.stockItemId)
        : this.inventory.warehouseIdForSku(line.sku)).filter((id): id is string => !!id))];
      if (stockWarehouses.length !== 1 || order.lines.some(line => !(line.stockItemId
        ? this.inventory.warehouseIdForStockItem(line.stockItemId)
        : this.inventory.warehouseIdForSku(line.sku)))) continue;
      const originId = stockWarehouses[0];
      const key = `${destination}:${originId}`;
      if (!groups.has(key)) groups.set(key, { destinationId: destination, originId, orders: [] });
      groups.get(key)!.orders.push(order);
    }
    return [...groups.entries()].map(([key, group]) => ({ key, ...group, label: this.warehouses.findById(group.destinationId)?.name ?? group.orders[0].destinationHub ?? group.destinationId, originLabel: this.warehouses.findById(group.originId)?.name ?? group.originId }));
  });
  protected readonly selectedGroup = computed(() => this.readyGroups().find(group => group.key === this.destinationId()));
  protected readonly selectedGroupPacked = computed(() => {
    const group = this.selectedGroup();
    return !!group && group.orders.every(order => order.fulfilmentStatus === 'READY_FOR_DISPATCH');
  });

  constructor() {
    effect(() => {
      const context = this.shipmentContext();
      if (context.get('shipmentId')) untracked(() => {
        if (!this.createOpen()) this.openCreateTrip();
      });
    });
  }

  protected openCreateTrip(): void {
    const shipmentOrderId = this.shipmentContext().get('purchaseOrderId');
    const order = shipmentOrderId ? this.orders.findById(shipmentOrderId) : undefined;
    const matchingGroup = this.readyGroups().find(group => group.destinationId === order?.destinationWarehouseId);
    const initialGroup = matchingGroup ?? this.readyGroups()[0];
    this.destinationId.set(initialGroup?.key ?? '');
    const initialOrder = initialGroup?.orders[0];
    const initialWarehouse = initialGroup ? this.warehouses.findById(initialGroup.destinationId) : undefined;
    this.destinationAddressInput.set([
      initialWarehouse?.address ?? initialOrder?.destinationWarehouse?.address,
      initialWarehouse?.city ?? initialOrder?.destinationWarehouse?.city,
      initialWarehouse?.postalCode ?? initialOrder?.destinationWarehouse?.postalCode,
    ].filter(Boolean).join(', '));
    this.createMessage.set('');
    this.createOpen.set(true);
  }

  protected selectDestination(key: string): void {
    this.destinationId.set(key);
    const group = this.readyGroups().find(item => item.key === key);
    const order = group?.orders[0];
    const warehouse = group ? this.warehouses.findById(group.destinationId) : undefined;
    this.destinationAddressInput.set([
      warehouse?.address ?? order?.destinationWarehouse?.address,
      warehouse?.city ?? order?.destinationWarehouse?.city,
      warehouse?.postalCode ?? order?.destinationWarehouse?.postalCode,
    ].filter(Boolean).join(', '));
  }

  protected packSelected(): void {
    const group = this.selectedGroup();
    if (!group || this.createBusy()) return;
    const pending = group.orders.filter(order => order.fulfilmentStatus !== 'READY_FOR_DISPATCH');
    if (!pending.length) {
      this.createMessage.set('Packed. Create the trip, then assign a driver and dispatch.');
      return;
    }
    this.createBusy.set(true);
    this.createMessage.set('');
    from(pending).pipe(
      concatMap(order => {
        const lines = order.lines.filter(line => line.purchaseOrderItemId);
        if (!lines.length) {
          return throwError(() => new Error('This purchase order has no lines that can be packed.'));
        }
        const packedLines = lines.map(line => ({
          purchaseOrderItemId: line.purchaseOrderItemId!,
          packedQuantity: line.requestedQuantity,
        }));
        const packageCount = Math.max(1, order.packageCount ?? 1);
        if (order.fulfilmentStatus === 'PICKING') {
          return this.orders.packOrder(order.id, packageCount, packedLines);
        }
        return from(lines).pipe(
          concatMap(line => this.orders.pickLine(order.id, line.purchaseOrderItemId!, line.requestedQuantity)),
          last(),
          switchMap(() => this.orders.packOrder(order.id, packageCount, packedLines)),
        );
      }),
      finalize(() => this.createBusy.set(false)),
    ).subscribe({
      complete: () => {
        this.orders.refresh();
        this.createMessage.set('Packed. Create the trip, then assign a driver and dispatch.');
      },
      error: error => this.createMessage.set(error?.error?.message ?? error?.message ?? 'The order could not be packed.'),
    });
  }

  protected createTrip(): void {
    const group = this.selectedGroup();
    if (!group) {
      this.createMessage.set('Choose a destination for the ready orders.');
      return;
    }
    if (this.createBusy()) return;
    const alreadyOnATrip = new Set(this.logisticsService.trips()
      .filter(trip => !['CANCELLED', 'COMPLETED', 'DELIVERED'].includes(trip.status))
      .flatMap(trip => trip.purchaseOrderNumbers));
    const repeat = group.orders.find(order => order.purchaseOrderNumber && alreadyOnATrip.has(order.purchaseOrderNumber));
    if (repeat) {
      this.createMessage.set(`${repeat.purchaseOrderNumber} is already on a trip. Open that trip and dispatch it.`);
      return;
    }
    const origin = this.warehouses.findById(group.originId);
    if (!origin) {
      this.createMessage.set('The origin warehouse linked to these goods could not be found.');
      return;
    }
    const destinationWarehouse = this.warehouses.findById(group.destinationId);
    const destinationFromOrder = group.orders[0].destinationWarehouse;
    const destination = {
      name: destinationWarehouse?.name ?? destinationFromOrder?.name,
      address: destinationWarehouse?.address ?? destinationFromOrder?.address,
      city: destinationWarehouse?.city ?? destinationFromOrder?.city,
      postalCode: destinationWarehouse?.postalCode ?? destinationFromOrder?.postalCode,
      latitude: destinationWarehouse?.latitude ?? destinationFromOrder?.latitude,
      longitude: destinationWarehouse?.longitude ?? destinationFromOrder?.longitude,
    };
    this.createBusy.set(true);
    const originAddress = [origin.address, origin.city, origin.postalCode, 'Kenya'].filter(Boolean).join(', ');
    const originLocation$ = origin.latitude != null && origin.longitude != null
      ? of({ latitude: origin.latitude, longitude: origin.longitude })
      : this.warehouses.geocodeAddress(originAddress);
    const enteredDestinationAddress = this.destinationAddressInput().trim();
    const destinationStreetAddress = enteredDestinationAddress || destination.address?.trim() || '';
    const destinationAddress = [
      destinationStreetAddress,
      enteredDestinationAddress ? '' : destination.city,
      enteredDestinationAddress ? '' : destination.postalCode,
      'Kenya',
    ].filter(Boolean).join(', ');
    originLocation$.pipe(
      switchMap(originLocation => {
        if ((destination.latitude == null || destination.longitude == null) && !destinationStreetAddress) {
          return throwError(() => new Error('Enter the delivery destination address to create this trip.'));
        }
        const destinationLocation$ = destination.latitude != null && destination.longitude != null
          ? of({ latitude: destination.latitude, longitude: destination.longitude })
          : this.warehouses.geocodeAddress(destinationAddress);
        return destinationLocation$.pipe(switchMap(destinationLocation => this.logisticsService.createTrip({
          tripType: 'DELIVERY',
          origin: { name: origin.name, address: origin.address, ...originLocation },
          stops: [{
            sequence: 1,
            location: { name: destination.name ?? group.label, address: destinationStreetAddress, ...destinationLocation },
            purchaseOrderIds: group.orders.map(order => order.id),
          }],
        })));
      }),
      catchError(error => {
        this.createMessage.set(error?.error?.message ?? error?.message ?? 'Warehouse locations could not be found.');
        return EMPTY;
      }),
      finalize(() => this.createBusy.set(false)),
    ).subscribe({
      next: trip => {
        this.createOpen.set(false);
        this.logisticsService.refresh();
        this.createMessage.set(`Trip ${trip.tripNumber ?? trip.id} created. Open it, assign a driver, then dispatch.`);
      },
      error: error => this.createMessage.set(error?.error?.message ?? 'Trip could not be created.'),
    });
  }
}
