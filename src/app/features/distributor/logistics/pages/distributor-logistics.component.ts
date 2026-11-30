import { FormValidationSummaryComponent } from '../../../../shared/forms/form-validation-summary.component';
import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { InboundLogisticsOrder } from '../../../../core/logistics/logistics.models';
import { DistributorProcurementService } from '../../procurement/procurement.service';
import { LogisticsRouteMapComponent } from '../../../../shared/maps/logistics-route-map.component';
import { DistributorOrderService } from '../../orders/order.service';
import { DistributorTripService } from '../trip.service';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DistributorFleetService } from '../../fleet/fleet.service';
import { finalize } from 'rxjs';
import {
  internationalPhone,
  personName,
  trimmedRequired,
} from '../../../../core/forms/form-validators';

@Component({
  selector: 'app-distributor-logistics',
  standalone: true,
  imports: [
    FormValidationSummaryComponent,
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    LogisticsRouteMapComponent,
  ],
  templateUrl: './distributor-logistics.component.html',
})
export class DistributorLogisticsComponent {
  private readonly procurementService = inject(DistributorProcurementService);
  private readonly orderService = inject(DistributorOrderService);
  private readonly fb = inject(FormBuilder);
  protected readonly fleetService = inject(DistributorFleetService);
  protected readonly tripService = inject(DistributorTripService);
  protected readonly selectedTripId = signal('');
  protected readonly selectedTrip = computed(() =>
    this.tripService.findById(this.selectedTripId()),
  );
  protected readonly createTripOpen = signal(false);
  protected readonly tripFormError = signal('');
  protected readonly packReady = signal(false);
  protected readonly selectedRiderId = signal('');
  protected readonly selectedVehicleId = signal('');
  protected readonly assignmentMessage = signal('');
  protected readonly pendingTripAction = signal('');
  protected readonly tripForm = this.fb.nonNullable.group({
    type: ['DELIVERY' as 'DELIVERY' | 'RESTOCK', Validators.required],
    originName: ['', [trimmedRequired, Validators.maxLength(100)]],
    originAddress: ['', [trimmedRequired, Validators.maxLength(200)]],
    originLat: [null as number | null, [Validators.min(-90), Validators.max(90)]],
    originLng: [null as number | null, [Validators.min(-180), Validators.max(180)]],
    destinationName: ['', [trimmedRequired, Validators.maxLength(100)]],
    destinationAddress: ['', [trimmedRequired, Validators.maxLength(200)]],
    destinationLat: [null as number | null, [Validators.min(-90), Validators.max(90)]],
    destinationLng: [null as number | null, [Validators.min(-180), Validators.max(180)]],
    scheduledStartLabel: ['', Validators.pattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/)],
    contactName: ['', [personName, Validators.maxLength(80)]],
    contactPhone: ['', [internationalPhone, Validators.maxLength(32)]],
    orderId: ['', Validators.maxLength(80)],
  });
  protected readonly selectedTripPings = computed(
    () => this.tripService.tracking()[this.selectedTripId()] ?? [],
  );
  protected readonly selectedTripRoute = computed(() => {
    const trip = this.selectedTrip();
    if (!trip) return [];
    const route = [trip.origin, ...trip.stops.map((stop) => stop.location)]
      .filter((point) => point.latitude != null && point.longitude != null)
      .map((point) => ({
        latitude: point.latitude as number,
        longitude: point.longitude as number,
        label: point.name,
      }));
    const latest = this.selectedTripPings().at(-1);
    return latest
      ? [...route, { latitude: latest.lat, longitude: latest.lng, label: 'Live location' }]
      : route;
  });

  readonly inboundOrders = computed<InboundLogisticsOrder[]>(() =>
    this.procurementService
      .orders()
      .map((order) => ({
        id: order.id,
        manufacturerId: order.manufacturerId,
        manufacturerName: order.manufacturerName,
        manufacturerLocation: '',
        distributorName: '',
        orderDate: order.orderDate,
        expectedDelivery: '',
        status: order.status,
        destination: '',
        logisticsCost: order.logisticsCost,
        lines: order.lines.map((line) => ({
          sku: line.sku,
          productName: line.productName,
          quantity: line.quantity,
          unit: line.unit,
          unitCost: line.unitCost,
        })),
        timeline: [],
        route: [],
        currentRouteIndex: 0,
      }))
      .filter((order) => !['FULFILLED', 'CANCELLED', 'REJECTED'].includes(order.status)),
  );

  readonly outboundOrders = computed(() =>
    this.orderService
      .activeOrders()
      .filter((order) => order.status !== 'COMPLETED')
      .slice(0, 4),
  );

  readonly outboundShipments = computed(() => this.orderService.groupOrdersByRoute());

  readonly selectedInboundId = signal('');
  readonly selectedOutboundId = signal('SHP-001');

  readonly selectedInbound = computed(
    () =>
      this.inboundOrders().find((order) => order.id === this.selectedInboundId()) ??
      this.inboundOrders()[0],
  );

  readonly selectedOutboundShipment = computed(
    () =>
      this.outboundShipments().find((shipment) => shipment.id === this.selectedOutboundId()) ??
      this.outboundShipments()[0],
  );

  readonly selectedOutbound = computed(
    () =>
      this.selectedOutboundShipment()?.orders[0] ??
      this.outboundOrders().find((order) => order.id === this.selectedOutboundId()) ??
      this.outboundOrders()[0],
  );

  readonly inboundRoute = computed(() => this.selectedInbound()?.route ?? []);

  readonly outboundRoute = computed(() => this.selectedOutboundShipment()?.route ?? []);

  readonly inboundShipmentsInMotion = computed(
    () => this.inboundOrders().filter((order) => order.status === 'IN_TRANSIT').length,
  );

  readonly outboundDeliveriesInMotion = computed(
    () =>
      this.outboundShipments().filter(
        (shipment) => shipment.tripStatus === 'ONGOING' || shipment.tripStatus === 'DELAYED',
      ).length,
  );

  readonly onTimeInboundRate = computed<number | null>(() => null);

  protected loadTripTracking(id: string): void {
    this.selectedTripId.set(id);
    this.tripService.loadTracking(id);
  }

  protected readonly dispatchableOrders = computed(() =>
    this.orderService.orders().filter((order) =>
      ['CONFIRMED', 'PROCESSING', 'READY_TO_PACK', 'AWAITING_DISPATCH'].includes(order.status),
    ),
  );

  protected useOrder(orderId: string): void {
    const order = this.orderService.findById(orderId);
    if (!order) {
      this.tripForm.patchValue({ orderId: '' });
      return;
    }
    this.packReady.set(order.status === 'AWAITING_DISPATCH' || order.status === 'IN_TRANSIT');
    this.tripForm.patchValue({
      type: 'DELIVERY',
      orderId: order.id,
      originName: this.tripForm.controls.originName.value.trim() || 'ngong 002',
      originAddress: this.tripForm.controls.originAddress.value.trim() || 'P.O. Box 57511',
      destinationName: order.orderNumber || 'Customer',
      destinationAddress: order.destinationAddress || order.destinationName,
    });
  }

  protected packSelectedOrder(): void {
    if (this.pendingTripAction()) return;
    const orderId = this.tripForm.controls.orderId.value;
    if (!orderId) {
      this.tripFormError.set('Choose the paid order before packing it.');
      return;
    }
    this.tripFormError.set('');
    this.pendingTripAction.set('pack');
    this.orderService
      .prepareForDriver(orderId)
      .pipe(finalize(() => this.pendingTripAction.set('')))
      .subscribe({
        next: () => {
          this.packReady.set(true);
          this.tripFormError.set('');
        },
        error: (error) =>
          this.tripFormError.set(
            error?.error?.message ?? error?.message ?? 'The order could not be packed.',
          ),
      });
  }

  private pin(value: number | null): number | null {
    return value == null || Number.isNaN(Number(value)) ? null : Number(value);
  }

  protected createTrip(): void {
    if (this.pendingTripAction()) return;
    if (this.tripForm.invalid) {
      this.tripForm.markAllAsTouched();
      return;
    }
    if (this.tripForm.controls.type.value === 'DELIVERY' && !this.tripForm.controls.orderId.value) {
      this.tripFormError.set('Choose the paid customer order for this delivery.');
      return;
    }
    this.tripFormError.set('');
    this.pendingTripAction.set('create');
    const value = this.tripForm.getRawValue();
    this.tripService
      .create({
        tripType: value.type,
        origin: {
          name: value.originName,
          address: value.originAddress,
          latitude: this.pin(value.originLat),
          longitude: this.pin(value.originLng),
        },
        scheduledStartLabel: value.scheduledStartLabel || undefined,
        stops: [
          {
            sequence: 1,
            location: {
              name: value.destinationName,
              address: value.destinationAddress,
              latitude: this.pin(value.destinationLat),
              longitude: this.pin(value.destinationLng),
            },
            contactName: value.contactName || undefined,
            contactPhone: value.contactPhone || undefined,
            orderId: value.orderId || undefined,
          },
        ],
      })
      .pipe(finalize(() => this.pendingTripAction.set('')))
      .subscribe({
        next: (trip) => {
          this.tripService.refresh();
          this.selectedTripId.set(trip.id);
          this.createTripOpen.set(false);
        },
        error: (error) =>
          this.tripFormError.set(
            error?.error?.message ??
              'Trip could not be created. Check the trip API and required fields.',
          ),
      });
  }

  protected assignSelectedDriver(): void {
    if (this.pendingTripAction()) return;
    const tripId = this.selectedTripId();
    const driverId = this.selectedRiderId();
    const vehicleId = this.selectedVehicleId();
    if (!tripId || !driverId || !vehicleId) {
      this.assignmentMessage.set('Select a trip, an available driver, and an available vehicle.');
      return;
    }
    this.pendingTripAction.set('assign');
    this.tripService
      .assignDriver(tripId, driverId, vehicleId)
      .pipe(finalize(() => this.pendingTripAction.set('')))
      .subscribe({
        next: () => {
          this.tripService.refresh();
          this.assignmentMessage.set('Driver and vehicle assignment updated.');
        },
        error: (error) =>
          this.assignmentMessage.set(
            error?.error?.message ?? 'Driver assignment could not be saved.',
          ),
      });
  }

  protected dispatchSelectedTrip(): void {
    const tripId = this.selectedTripId();
    const trip = this.tripService.findById(tripId);
    if (!tripId || !trip?.driverId || !trip.vehicleId || this.pendingTripAction()) {
      this.assignmentMessage.set('Assign an available driver and vehicle before dispatch.');
      return;
    }
    if (
      trip.type === 'DELIVERY' &&
      trip.stops
        .map((stop) => stop.orderNumber)
        .filter((orderNumber): orderNumber is string => !!orderNumber)
        .some((orderNumber) => {
          const order = this.orderService
            .orders()
            .find((row) => row.orderNumber === orderNumber || row.id === orderNumber);
          if (!order) return false;
          if (
            ['CONFIRMED', 'PROCESSING', 'READY_TO_PACK', 'AWAITING_DISPATCH', 'IN_TRANSIT'].includes(
              order.status,
            )
          ) {
            return false;
          }
          return order.paymentStatus !== 'PAID';
        })
    ) {
      this.assignmentMessage.set(
        'Every customer order on a delivery trip must have backend-confirmed payment before dispatch.',
      );
      return;
    }
    this.pendingTripAction.set('dispatch');
    this.assignmentMessage.set('');
    this.tripService
      .dispatch(tripId)
      .pipe(finalize(() => this.pendingTripAction.set('')))
      .subscribe({
        next: () => {
          this.tripService.refresh();
          this.assignmentMessage.set('Trip dispatch was accepted by the backend.');
        },
        error: (error) =>
          this.assignmentMessage.set(
            error?.error?.message ?? 'Trip dispatch could not be completed.',
          ),
      });
  }

  selectInbound(id: string): void {
    this.selectedInboundId.set(id);
  }

  selectOutbound(id: string): void {
    this.selectedOutboundId.set(id);
    this.tripService.loadTracking(id);
  }

  inboundStatusClass(status: string): string {
    switch (status) {
      case 'IN_TRANSIT':
        return 'border border-blue-200 bg-blue-50 text-blue-700';
      case 'PROCESSING':
        return 'border border-amber-200 bg-amber-50 text-amber-700';
      case 'PENDING':
      case 'SUBMITTED':
        return 'border border-slate-200 bg-slate-100 text-slate-700';
      case 'APPROVED':
        return 'border border-amber-200 bg-amber-50 text-amber-700';
      case 'CANCELLED':
      case 'FULFILLED':
        return 'border border-slate-200 bg-slate-100 text-slate-700';
      case 'DELIVERED':
        return 'border border-emerald-200 bg-emerald-50 text-emerald-700';
      default:
        return 'border border-slate-200 bg-slate-100 text-slate-700';
    }
  }

  outboundStatusClass(status: string): string {
    switch (status) {
      case 'IN_TRANSIT':
        return 'border border-blue-200 bg-blue-50 text-blue-700';
      case 'REROUTED':
        return 'border border-orange-200 bg-orange-50 text-orange-700';
      case 'PREPARING':
        return 'border border-slate-200 bg-slate-100 text-slate-700';
      case 'COMPLETED':
        return 'border border-emerald-200 bg-emerald-50 text-emerald-700';
      default:
        return 'border border-slate-200 bg-slate-100 text-slate-700';
    }
  }
}
