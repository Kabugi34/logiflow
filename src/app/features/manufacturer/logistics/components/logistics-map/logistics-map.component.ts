import { AfterViewInit, Component, ElementRef, OnDestroy, effect, input, output, viewChild } from '@angular/core';
import * as Leaflet from 'leaflet';
import { addCurrentLocationControl, addMapBaseLayer, KENYA_MAP_CENTER } from '../../../../../core/maps/map.utils';
import { LogisticsTrip } from '../../logistics.models';

@Component({
  selector: 'app-logistics-map',
  standalone: true,
  templateUrl: './logistics-map.component.html'
})
export class LogisticsMapComponent implements AfterViewInit, OnDestroy {
  readonly trips = input.required<LogisticsTrip[]>();
  readonly selectedTripId = input<string | null>(null);
  readonly selectTrip = output<string>();
  private readonly mapElement = viewChild.required<ElementRef<HTMLDivElement>>('mapElement');
  private map?: Leaflet.Map;
  private tripLayers?: Leaflet.LayerGroup;
  private resizeObserver?: ResizeObserver;

  constructor() {
    effect(() => {
      this.trips();
      this.selectedTripId();
      this.renderTrips();
    });
  }

  ngAfterViewInit(): void {
    this.map = Leaflet.map(this.mapElement().nativeElement, { zoomControl: false, scrollWheelZoom: true });
    this.resizeObserver = new ResizeObserver(() => this.map?.invalidateSize());
    this.resizeObserver.observe(this.mapElement().nativeElement);
    Leaflet.control.zoom({ position: 'topright' }).addTo(this.map);
    addMapBaseLayer(this.map);
    addCurrentLocationControl(this.map);
    this.tripLayers = Leaflet.layerGroup().addTo(this.map);
    this.renderTrips();
  }

  private renderTrips(): void {
    if (!this.map || !this.tripLayers) return;
    this.tripLayers.clearLayers();
    const trips = this.trips();
    const selectedId = this.selectedTripId();
    const selectedTrip = trips.find(trip => trip.id === selectedId);
    const allPoints: Leaflet.LatLngTuple[] = [];
    for (const trip of trips) {
      const route = this.validRoute(trip.route);
      if (!route.length) continue;
      allPoints.push(...route);
      const routeColor = trip.status === 'DELIVERED' ? '#10b981' : trip.status === 'DELAYED' ? '#f97316' : '#2563eb';
      if (route.length > 1) {
        Leaflet.polyline(route, { color: routeColor, weight: trip.id === selectedId ? 4 : 2.5, opacity: 0.82 }).addTo(this.tripLayers);
      }
      const marker = Leaflet.circleMarker(route[0], {
        radius: trip.id === selectedId ? 7 : 5,
        color: '#ffffff',
        weight: 2,
        fillColor: routeColor,
        fillOpacity: 1
      }).bindPopup(`<strong>${trip.driver}</strong><br>${trip.id}<br>${trip.currentLocation}`);
      marker.on('click', () => this.selectTrip.emit(trip.id));
      marker.addTo(this.tripLayers);
    }

    this.map.setView(KENYA_MAP_CENTER, 7);
    const pointsToFrame = selectedTrip ? this.validRoute(selectedTrip.route) : allPoints;
    if (pointsToFrame.length > 1) {
      this.map.fitBounds(Leaflet.latLngBounds(pointsToFrame), { padding: [30, 30], maxZoom: 12 });
    } else if (pointsToFrame.length === 1) {
      this.map.setView(pointsToFrame[0], 12);
    }
    this.map.invalidateSize();
  }

  private validRoute(route: LogisticsTrip['route']): Leaflet.LatLngTuple[] {
    return route
      .filter(point => Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
        && Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180
        && (point.latitude !== 0 || point.longitude !== 0))
      .map(point => [point.latitude, point.longitude] as Leaflet.LatLngTuple);
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.tripLayers?.clearLayers();
    this.map?.remove();
  }
}
