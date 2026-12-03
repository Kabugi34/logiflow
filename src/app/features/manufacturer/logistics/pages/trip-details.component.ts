import { Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { LogisticsMapComponent } from '../components/logistics-map/logistics-map.component';
import { TripStatusComponent } from '../components/trip-status/trip-status.component';
import { ManufacturerLogisticsService } from '../logistics.service';
import { finalize } from 'rxjs';

@Component({
  selector: 'app-trip-details',
  standalone: true,
  imports: [RouterLink, LogisticsMapComponent, TripStatusComponent],
  templateUrl: './trip-details.component.html'
})
export class TripDetailsComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly logisticsService = inject(ManufacturerLogisticsService);
  private readonly routeParams = toSignal(this.route.paramMap, { initialValue: this.route.snapshot.paramMap });
  protected readonly trip = computed(() => this.logisticsService.findTripById(this.routeParams().get('id') ?? ''));
  protected readonly driverId = signal('');
  protected readonly vehicleId = signal('');
  protected readonly busy = signal(false);
  protected readonly feedback = signal('');
  protected readonly availableDrivers = computed(() => { const trip = this.trip(); return trip ? this.logisticsService.driversForTrip(trip) : []; });
  protected readonly availableVehicles = computed(() => { const trip = this.trip(); return trip ? this.logisticsService.vehiclesForTrip(trip, this.driverId()) : []; });
  protected readonly canAssign = computed(() => ['SCHEDULED', 'DELAYED'].includes(this.trip()?.status ?? ''));
  protected readonly assignmentSaved = computed(() => {
    const trip = this.trip();
    return !!trip?.driverId && !!trip.vehicleId && trip.driverId === this.driverId() && trip.vehicleId === this.vehicleId();
  });
  protected readonly canDispatch = computed(() => this.trip()?.status === 'SCHEDULED' && this.assignmentSaved());

  constructor() {
    effect(() => {
      const trip = this.trip();
      this.driverId.set(trip?.driverId ?? '');
      this.vehicleId.set(trip?.vehicleId ?? '');
    });
  }

  protected assignAndStart(): void {
    const trip = this.trip();
    const driverId = this.driverId();
    const vehicleId = this.vehicleId();
    if (!trip || !driverId || !vehicleId || this.busy()) return;
    this.busy.set(true);
    this.feedback.set('Saving driver and vehicle assignment…');
    this.logisticsService.assignResources(trip.id, driverId, vehicleId).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        this.logisticsService.refresh();
        this.feedback.set('Driver and vehicle saved. Dispatch the trip to put it in transit.');
      },
      error: error => this.feedback.set(error?.error?.message ?? 'Assignment failed. Confirm the driver and vehicle are available, then try again.'),
    });
  }

  protected startTrip(): void {
    const trip = this.trip();
    if (!trip || !this.canDispatch() || this.busy()) return;
    this.busy.set(true);
    this.feedback.set('Dispatching trip…');
    this.logisticsService.dispatch(trip.id).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => { this.logisticsService.refresh(); this.feedback.set('Trip is in transit. The route is on the map, the driver has it on the phone, and the distributor has the delivery code. The driver and vehicle stay unavailable until the trip is completed.'); },
      error: error => this.feedback.set(error?.error?.message ?? 'Trip could not be dispatched.'),
    });
  }
}
