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
      const trips = this.trips();
      const selectedTripId = this.selectedTripId();
      if (this.map) this.draw(trips, selectedTripId);
    });
  }

  ngAfterViewInit(): void {
    this.map = Leaflet.map(this.mapElement().nativeElement, { zoomControl: false, scrollWheelZoom: true });
    this.resizeObserver = new ResizeObserver(() => this.map?.invalidateSize());
    this.resizeObserver.observe(this.mapElement().nativeElement);
    Leaflet.control.zoom({ position: 'topright' }).addTo(this.map);
    addMapBaseLayer(this.map);
    addCurrentLocationControl(this.map, false);
    this.tripLayers = Leaflet.layerGroup().addTo(this.map);
    this.draw(this.trips(), this.selectedTripId());
  }

  private draw(trips: LogisticsTrip[], selectedTripId: string | null): void {
    if (!this.map || !this.tripLayers) return;
    this.tripLayers.clearLayers();
    const allPoints: Leaflet.LatLngTuple[] = [];
    for (const trip of trips) {
      const points = this.validRoute(trip.route);
      if (!points.length) continue;
      const route = points.map(point => [point.latitude, point.longitude] as Leaflet.LatLngTuple);
      allPoints.push(...route);
      const inTransit = trip.status === 'ONGOING' || trip.status === 'IN_TRANSIT';
      const routeColor = trip.status === 'DELIVERED' || trip.status === 'COMPLETED'
        ? '#10b981'
        : trip.status === 'DELAYED' ? '#f97316' : inTransit ? '#0f766e' : '#2563eb';
      if (route.length > 1) {
        Leaflet.polyline(route, { color: routeColor, weight: trip.id === selectedTripId ? 5 : 3, opacity: 0.9 }).addTo(this.tripLayers);
      }
      const marker = Leaflet.circleMarker(route[0], {
        radius: trip.id === selectedTripId ? 7 : 5,
        color: '#ffffff',
        weight: 2,
        fillColor: routeColor,
        fillOpacity: 1
      }).bindPopup(`<strong>${trip.driver}</strong><br>${inTransit ? 'In transit' : trip.status}<br>${points.map(point => point.label).filter(Boolean).join(' → ')}`);
      marker.on('click', () => this.selectTrip.emit(trip.id));
      marker.addTo(this.tripLayers);
    }

    const selectedRoute = trips.find(trip => trip.id === selectedTripId);
    const selectedPoints: Leaflet.LatLngTuple[] = selectedRoute
      ? this.validRoute(selectedRoute.route).map(point => [point.latitude, point.longitude])
      : [];
    const livePoints = trips
      .filter(trip => trip.status === 'ONGOING' || trip.status === 'IN_TRANSIT' || trip.status === 'DELAYED')
      .flatMap(trip => this.validRoute(trip.route).map(point => [point.latitude, point.longitude] as Leaflet.LatLngTuple));
    const pointsToFrame = selectedPoints.length ? selectedPoints : livePoints.length ? livePoints : allPoints;
    if (pointsToFrame.length > 1) {
      this.map.fitBounds(Leaflet.latLngBounds(pointsToFrame), { padding: [30, 30], maxZoom: 12 });
    } else if (pointsToFrame.length === 1) {
      this.map.setView(pointsToFrame[0], 12);
    } else {
      this.map.setView(KENYA_MAP_CENTER, 7);
    }
    this.map.invalidateSize();
  }

  private validRoute(route: LogisticsTrip['route']): LogisticsTrip['route'] {
    return route.filter(point => Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
      && Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180
      && (point.latitude !== 0 || point.longitude !== 0));
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.tripLayers?.clearLayers();
    this.map?.remove();
  }
}
