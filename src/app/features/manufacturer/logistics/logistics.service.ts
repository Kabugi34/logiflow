import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/api/api-endpoints';
import { ManufacturerFleetService } from '../fleet/fleet.service';
import { FleetDriver, FleetVehicle } from '../fleet/fleet.models';
import { LogisticsTrip, LogisticsTripStatus } from './logistics.models';
import { ShipmentRoutePoint } from '../shipments/shipment.models';

interface TripDto {
  id: string;
  tripNumber?: string;
  type?: string;
  tripType?: string;
  status?: string;
  driverId?: string | null;
  vehicleId?: string | null;
  driver?: { id?: string; fullName?: string } | string | null;
  vehicle?: { id?: string; registrationNumber?: string; plate?: string } | string | null;
  origin?: { name?: string; address?: string; latitude?: number; longitude?: number };
  riderId?: string | null;
  driverName?: string | null;
  vehicleRegistration?: string | null;
  stops?: Array<{ id?: string; sequence?: number; location?: { name?: string; address?: string; latitude?: number; longitude?: number }; status?: string; purchaseOrderNumbers?: string[] }>;
  shipmentIds?: string[];
  itemsOnBoard?: unknown[];
  [key: string]: unknown;
}
export interface ManufacturerTripDraft {
  tripType: 'DELIVERY';
  origin: { name: string; address: string; latitude: number; longitude: number };
  stops: Array<{ sequence: number; location: { name: string; address: string; latitude: number; longitude: number }; purchaseOrderIds: string[] }>;
}
interface ApiPage<T> { content?: T[]; }

@Injectable({ providedIn: 'root' })
export class ManufacturerLogisticsService {
  private readonly http = inject(HttpClient);
  private readonly fleetService = inject(ManufacturerFleetService);
  private readonly tripRecords = signal<LogisticsTrip[]>([]);
  readonly trips = this.tripRecords.asReadonly();
  readonly loading = signal(false);
  readonly error = signal('');

  constructor() { this.refresh(); }

  refresh(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.http.get<ApiPage<TripDto> | TripDto[]>(`${API_ENDPOINTS.manufacturer.trips}?size=100`).subscribe({
      next: response => {
        const rows = Array.isArray(response) ? response : response.content ?? [];
        this.tripRecords.set(rows.map(row => this.mapTrip(row)));
        this.error.set('');
        this.loading.set(false);
        this.fleetService.refresh();
      },
      error: error => {
        this.error.set(error?.error?.message ?? 'Trips could not be loaded.');
        this.loading.set(false);
      },
    });
  }

  private mapTrip(row: TripDto): LogisticsTrip {
    const driverId = row.driverId ?? row.riderId ?? (typeof row.driver === 'object' ? row.driver?.id : null) ?? null;
    const vehicleId = row.vehicleId ?? (typeof row.vehicle === 'object' ? row.vehicle?.id : null) ?? null;
    const driver = this.fleetService.findDriver(driverId ?? '');
    const vehicle = this.fleetService.findVehicle(vehicleId ?? '');
    const origin = row.origin;
    const route: ShipmentRoutePoint[] = [
      ...(origin ? [{ latitude: Number(origin.latitude ?? 0), longitude: Number(origin.longitude ?? 0), label: origin.name ?? origin.address ?? 'Origin' }] : []),
      ...(row.stops ?? []).map(stop => ({ latitude: Number(stop.location?.latitude ?? 0), longitude: Number(stop.location?.longitude ?? 0), label: stop.location?.name ?? stop.location?.address ?? `Stop ${stop.sequence ?? ''}`.trim() })),
    ];
    const status = String(row.status ?? 'UNKNOWN').toUpperCase();
    const logisticsStatus: LogisticsTripStatus = ['SCHEDULED', 'ONGOING', 'IN_TRANSIT', 'DELIVERED', 'COMPLETED', 'DELAYED', 'CANCELLED'].includes(status) ? status as LogisticsTripStatus : 'UNKNOWN';
    return {
      id: row.id,
      tripNumber: row.tripNumber ?? row.id,
      type: row.tripType ?? row.type ?? 'DELIVERY',
      driverId,
      vehicleId,
      driver: driver?.name ?? row.driverName ?? (typeof row.driver === 'string' ? row.driver : 'Unassigned'),
      vehicle: vehicle?.plate ?? row.vehicleRegistration ?? vehicle?.type ?? (typeof row.vehicle === 'string' ? row.vehicle : 'Unassigned'),
      shipmentIds: row.shipmentIds ?? [],
      purchaseOrderNumbers: (row.stops ?? []).flatMap(stop => stop.purchaseOrderNumbers ?? []),
      totalStops: row.stops?.length ?? 0,
      completedStops: row.stops?.filter(stop => ['COMPLETED', 'DELIVERED'].includes(String(stop.status).toUpperCase())).length ?? 0,
      status: logisticsStatus,
      currentLocation: route[0]?.label ?? '—',
      route,
    };
  }

  readonly metrics = computed(() => ({
    activeTrips: this.trips().filter(trip => ['SCHEDULED', 'ONGOING', 'IN_TRANSIT', 'DELAYED'].includes(trip.status)).length,
    availableDrivers: this.fleetService.drivers().filter(driver =>
      driver.accountStatus === 'ACTIVE' && driver.operationalStatus === 'AVAILABLE'
      && !driver.currentTripId && !this.hasActiveTrip(driver.id)).length,
    delayedTrips: this.trips().filter(trip => trip.status === 'DELAYED').length,
  }));

  findTripById(id: string): LogisticsTrip | undefined { return this.trips().find(trip => trip.id === id); }
  private hasActiveTrip(driverId: string, exceptTripId?: string): boolean {
    return this.trips().some(trip => trip.id !== exceptTripId
      && trip.driverId === driverId
      && ['SCHEDULED', 'ONGOING', 'IN_TRANSIT', 'DELAYED'].includes(trip.status));
  }

  driversForTrip(trip: LogisticsTrip): FleetDriver[] {
    const busy = new Set(this.trips()
      .filter(other => other.id !== trip.id && ['SCHEDULED', 'ONGOING', 'IN_TRANSIT', 'DELAYED'].includes(other.status))
      .map(other => other.driverId)
      .filter((id): id is string => !!id));
    return this.fleetService.drivers().filter(driver =>
      driver.id === trip.driverId
      || (driver.accountStatus === 'ACTIVE' && driver.operationalStatus === 'AVAILABLE'
        && !busy.has(driver.id) && !driver.currentTripId));
  }
  vehiclesForTrip(trip: LogisticsTrip, driverId: string): FleetVehicle[] {
    const busy = new Set(this.trips()
      .filter(other => other.id !== trip.id && ['SCHEDULED', 'ONGOING', 'IN_TRANSIT', 'DELAYED'].includes(other.status))
      .map(other => other.vehicleId)
      .filter((id): id is string => !!id));
    return this.fleetService.vehicles().filter(vehicle =>
      vehicle.id === trip.vehicleId
      || (vehicle.condition === 'READY' && !busy.has(vehicle.id) && !vehicle.currentTripId
        && (!vehicle.assignedDriverId || vehicle.assignedDriverId === driverId)));
  }

  assignResources(tripId: string, driverId: string, vehicleId: string): Observable<TripDto> {
    return this.http.patch<TripDto>(API_ENDPOINTS.manufacturer.tripAssignment(tripId), { driverId, vehicleId });
  }
  createTrip(draft: ManufacturerTripDraft): Observable<TripDto> {
    return this.http.post<TripDto>(API_ENDPOINTS.manufacturer.trips, draft);
  }
  dispatch(tripId: string): Observable<TripDto> {
    return this.http.post<TripDto>(API_ENDPOINTS.manufacturer.tripDispatch(tripId), {}).pipe(
      tap(() => this.fleetService.refresh()),
    );
  }
  pingDriver(tripId: string): Observable<unknown> { return this.http.post(API_ENDPOINTS.manufacturer.tripDriverPing(tripId), {}); }
  proposeReroute(tripId: string): Observable<unknown> { return this.http.post(API_ENDPOINTS.manufacturer.tripRerouteProposals(tripId), {}); }
}
