import { AfterViewInit, Component, ElementRef, OnDestroy, input, output, viewChild } from '@angular/core';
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
  private resizeObserver?: ResizeObserver;

  ngAfterViewInit(): void {
    this.map = Leaflet.map(this.mapElement().nativeElement, { zoomControl: false, scrollWheelZoom: true });
    this.resizeObserver = new ResizeObserver(() => this.map?.invalidateSize());
    this.resizeObserver.observe(this.mapElement().nativeElement);
    Leaflet.control.zoom({ position: 'topright' }).addTo(this.map);
    addMapBaseLayer(this.map);
    addCurrentLocationControl(this.map);

    const allPoints: Leaflet.LatLngTuple[] = [];
    for (const trip of this.trips()) {
      const route = trip.route.map(point => [point.latitude, point.longitude] as Leaflet.LatLngTuple);
      if (!route.length) continue;
      allPoints.push(...route);
      const routeColor = trip.status === 'DELIVERED' ? '#10b981' : trip.status === 'DELAYED' ? '#f97316' : '#2563eb';
      if (route.length > 1) {
        Leaflet.polyline(route, { color: routeColor, weight: trip.id === this.selectedTripId() ? 4 : 2.5, opacity: 0.82 }).addTo(this.map);
      }
      const markerPoint = route[0];
      const marker = Leaflet.circleMarker(markerPoint, {
        radius: trip.id === this.selectedTripId() ? 7 : 5,
        color: '#ffffff',
        weight: 2,
        fillColor: routeColor,
        fillOpacity: 1
      }).bindPopup(`<strong>${trip.driver}</strong><br>${trip.id}<br>${trip.currentLocation}`);
      marker.on('click', () => this.selectTrip.emit(trip.id));
      marker.addTo(this.map);
    }

    this.map.setView(KENYA_MAP_CENTER, 7);
    if (allPoints.length > 0 && this.trips().length < 2) {
      this.map.fitBounds(Leaflet.latLngBounds(allPoints), { padding: [30, 30], maxZoom: 5 });
    }
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.map?.remove();
  }
}
