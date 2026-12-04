import { FormValidationSummaryComponent } from '../../../../shared/forms/form-validation-summary.component';
import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { InboundLogisticsOrder } from '../../../../core/logistics/logistics.models';
import { DistributorPurchaseOrder } from '../../procurement/procurement.models';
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
  private readonly route = inject(ActivatedRoute);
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
  protected readonly pickReady = signal(false);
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
        manufacturerLocation: order.manufacturerLocation,
        distributorName: '',
        orderDate: order.orderDate,
        expectedDelivery: '',
        status: this.inboundStatus(order),
        destination: order.destination,
        logisticsCost: order.logisticsCost,
        lines: order.lines.map((line) => ({
          sku: line.sku,
          productName: line.productName,
          quantity: line.quantity,
          unit: line.unit,
          unitCost: line.unitCost,
        })),
        timeline: [],
        shipmentId: order.shipmentId,
        tripId: order.tripNumber ?? order.tripId,
        driverName: order.driverName,
        vehicleLabel: order.vehicleLabel,
        route: order.route,
        currentRouteIndex: order.currentRouteIndex,
      }))
        .filter((order) => !['CANCELLED', 'REJECTED'].includes(order.status)),
  );

  readonly outboundOrders = computed(() =>
    this.orderService
      .activeOrders()
      .filter((order) => order.status !== 'COMPLETED')
      .slice(0, 4),
  );

  readonly outboundShipments = computed(() => this.orderService.groupOrdersByRoute());

  readonly selectedInboundId = signal('');

  constructor() {
    this.procurementService.refreshOrders();
    effect(() => {
      const orders = this.inboundOrders();
      const requested = this.route.snapshot.queryParamMap.get('purchaseOrder');
      const current = this.selectedInboundId();
      if (current && orders.some((order) => order.id === current)) return;
      const next = orders.find((order) => order.id === requested)
        ?? orders.find((order) => order.status === 'IN_TRANSIT')
        ?? orders[0];
      if (next) this.selectedInboundId.set(next.id);
    });
  }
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

  protected readonly places = DELIVERY_PLACES;
  protected readonly pickupPlaceId = signal('');
  protected readonly dropoffPlaceId = signal('');

  protected usePlace(kind: 'origin' | 'destination', placeId: string): void {
    const place = DELIVERY_PLACES.find((item) => item.id === placeId);
    if (kind === 'origin') this.pickupPlaceId.set(placeId);
    else this.dropoffPlaceId.set(placeId);
    if (!place) return;
    if (kind === 'origin') {
      this.tripForm.patchValue({
        originName: place.name,
        originAddress: place.address,
        originLat: place.latitude,
        originLng: place.longitude,
      });
      return;
    }
    this.tripForm.patchValue({
      destinationName: this.tripForm.controls.destinationName.value.trim() || place.name,
      destinationAddress: place.address,
      destinationLat: place.latitude,
      destinationLng: place.longitude,
    });
  }

  protected useOrder(orderId: string): void {
    const order = this.orderService.findById(orderId);
    if (!order) {
      this.tripForm.patchValue({ orderId: '' });
      return;
    }
    this.pickReady.set(order.status === 'READY_TO_PACK' || order.status === 'AWAITING_DISPATCH' || order.status === 'IN_TRANSIT');
    this.packReady.set(order.status === 'AWAITING_DISPATCH' || order.status === 'IN_TRANSIT');
    this.dropoffPlaceId.set('');
    this.tripForm.patchValue({
      type: 'DELIVERY',
      orderId: order.id,
      destinationName: order.orderNumber || 'Customer',
      destinationAddress: order.destinationAddress || order.destinationName,
      destinationLat: null,
      destinationLng: null,
    });
  }

  protected pickSelectedOrder(): void {
    if (this.pendingTripAction()) return;
    const orderId = this.tripForm.controls.orderId.value;
    if (!orderId) {
      this.tripFormError.set('Choose the paid order before picking it.');
      return;
    }
    this.tripFormError.set('');
    this.pendingTripAction.set('pick');
    this.orderService
      .pickForDriver(orderId)
      .pipe(finalize(() => this.pendingTripAction.set('')))
      .subscribe({
        next: status => {
          const picked = status === 'READY_TO_PACK' || status === 'AWAITING_DISPATCH' || status === 'IN_TRANSIT';
          this.pickReady.set(picked);
          this.tripFormError.set(picked ? '' : 'Not every line was picked.');
        },
        error: (error) =>
          this.tripFormError.set(
            error?.error?.message ?? error?.message ?? 'The order could not be picked.',
          ),
      });
  }

  protected packSelectedOrder(): void {
    if (this.pendingTripAction()) return;
    const orderId = this.tripForm.controls.orderId.value;
    if (!orderId) {
      this.tripFormError.set('Choose the paid order before packing it.');
      return;
    }
    if (!this.pickReady()) {
      this.tripFormError.set('Pick the order before packing it.');
      return;
    }
    this.tripFormError.set('');
    this.pendingTripAction.set('pack');
    this.orderService
      .packForDriver(orderId)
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
    if (this.tripForm.controls.type.value === 'DELIVERY' && !this.packReady()) {
      this.tripFormError.set('Pick and pack the order before creating the trip.');
      return;
    }
    const value = this.tripForm.getRawValue();
    if (this.pin(value.originLat) == null || this.pin(value.originLng) == null) {
      this.tripFormError.set('Choose a pickup place. The map pin is filled from that place.');
      return;
    }
    if (this.pin(value.destinationLat) == null || this.pin(value.destinationLng) == null) {
      this.tripFormError.set('Choose a drop-off place. The map pin is filled from that place.');
      return;
    }
    this.tripFormError.set('');
    this.pendingTripAction.set('create');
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
    const hiring = this.fleetService.assignableDrivers().length === 0;
    if (!tripId || !driverId || (!hiring && !vehicleId)) {
      this.assignmentMessage.set(
        hiring
          ? 'Choose a MyDistro driver to hire.'
          : 'Select a trip, an available driver, and an available vehicle.',
      );
      return;
    }
    this.pendingTripAction.set('assign');
    this.tripService
      .assignDriver(tripId, driverId, hiring ? '' : vehicleId)
      .pipe(finalize(() => this.pendingTripAction.set('')))
      .subscribe({
        next: () => {
          this.tripService.refresh();
          this.assignmentMessage.set(
            this.fleetService.assignableDrivers().length === 0
              ? 'MyDistro driver hired. The super admin was notified to assign a vehicle, which dispatches this trip.'
              : 'Driver and vehicle assignment updated.',
          );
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
    const ownDrivers = this.fleetService.assignableDrivers().length > 0;
    if (!tripId || !trip?.driverId || (ownDrivers && !trip.vehicleId) || this.pendingTripAction()) {
      this.assignmentMessage.set(
        ownDrivers
          ? 'Assign an available driver and vehicle before dispatch.'
          : 'Hire a MyDistro driver before dispatch.',
      );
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

  private inboundStatus(order: DistributorPurchaseOrder): InboundLogisticsOrder['status'] {
    if (order.status === 'FULFILLED' || order.fulfilmentStatus === 'FULFILLED'
      || order.tripStatus === 'COMPLETED'
      || order.shipmentStatus === 'DELIVERED' || order.shipmentStatus === 'RECEIVED'
      || order.fulfilmentStatus === 'DELIVERED' || order.fulfilmentStatus === 'RECEIVED') {
      return 'FULFILLED';
    }
    if (order.tripStatus === 'ONGOING' || order.tripStatus === 'DELAYED' || order.shipmentStatus === 'IN_TRANSIT' || order.fulfilmentStatus === 'IN_TRANSIT') {
      return 'IN_TRANSIT';
    }
    if (order.status === 'SUBMITTED' || order.status === 'APPROVED' || order.status === 'CANCELLED' || order.status === 'REJECTED') {
      return order.status;
    }
    return 'UNKNOWN';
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
      case 'RECEIVED':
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

interface DeliveryPlace {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
}

const DELIVERY_PLACES: DeliveryPlace[] = [
  { id: 'mamboleo', name: 'Mamboleo warehouse', address: 'Mamboleo, Nairobi', latitude: -1.2195, longitude: 36.8864 },
  { id: 'stamford', name: 'Stamford Bridge warehouse', address: 'Kasarani, Nairobi', latitude: -1.2258, longitude: 36.8985 },
  { id: 'cbd', name: 'Nairobi CBD', address: 'City centre, Nairobi', latitude: -1.2864, longitude: 36.8172 },
  { id: 'westlands', name: 'Westlands', address: 'Westlands, Nairobi', latitude: -1.2674, longitude: 36.8065 },
  { id: 'kilimani', name: 'Kilimani', address: 'Kilimani, Nairobi', latitude: -1.2886, longitude: 36.7826 },
  { id: 'ngong-road', name: 'Ngong Road', address: 'Ngong Road, Nairobi', latitude: -1.3008, longitude: 36.7832 },
  { id: 'ngong-town', name: 'Ngong town', address: 'Ngong, Kajiado', latitude: -1.3571, longitude: 36.6566 },
  { id: 'eastleigh', name: 'Eastleigh', address: 'Eastleigh, Nairobi', latitude: -1.2716, longitude: 36.848 },
  { id: 'industrial', name: 'Industrial Area', address: 'Industrial Area, Nairobi', latitude: -1.3077, longitude: 36.8588 },
  { id: 'upper-hill', name: 'Upper Hill', address: 'Upper Hill, Nairobi', latitude: -1.2994, longitude: 36.8148 },
  { id: 'karen', name: 'Karen', address: 'Karen, Nairobi', latitude: -1.3194, longitude: 36.7088 },
  { id: 'langata', name: 'Langata', address: 'Langata, Nairobi', latitude: -1.366, longitude: 36.738 },
  { id: 'embakasi', name: 'Embakasi', address: 'Embakasi, Nairobi', latitude: -1.323, longitude: 36.894 },
  { id: 'mombasa-road', name: 'Mombasa Road', address: 'Mombasa Road, Nairobi', latitude: -1.3235, longitude: 36.851 },
];
