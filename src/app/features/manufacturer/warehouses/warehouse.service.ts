import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, map, throwError } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/api/api-endpoints';
import { MAPBOX_ACCESS_TOKEN } from '../../../core/maps/map.utils';
import { ManufacturerWarehouse } from './warehouse.models';

interface WarehouseDto {
  id: string; code?: string; name: string; address: string; city?: string | null; postalCode?: string | null;
  siteManager?: string | null; status?: 'ACTIVE' | 'INACTIVE'; active?: boolean;
  stockUnits?: number; staffCount?: number;
  latitude?: number | null; longitude?: number | null; locationDescription?: string | null;
}
interface Page<T> { content?: T[]; }
interface MapboxGeocodingResponse {
  features?: Array<{ geometry?: { coordinates?: [number, number] } }>;
}

export interface WarehouseCreateRequest {
  code: string; name: string; address: string; city: string; postalCode: string; siteManager: string;
  latitude?: number; longitude?: number; locationDescription?: string;
}

@Injectable({ providedIn: 'root' })
export class ManufacturerWarehouseService {
  private readonly http = inject(HttpClient);
  private readonly warehouseRecords = signal<ManufacturerWarehouse[]>([]);
  readonly warehouses = this.warehouseRecords.asReadonly();
  readonly loading = signal(false);
  readonly error = signal('');

  constructor() { this.refresh(); }

  refresh(): void {
    this.loading.set(true); this.error.set('');
    this.http.get<Page<WarehouseDto> | WarehouseDto[]>(`${API_ENDPOINTS.manufacturer.warehouses}?size=100`).subscribe({
      next: result => {
        const rows = Array.isArray(result) ? result : result.content ?? [];
        this.warehouseRecords.set(rows.map(row => this.mapWarehouse(row)));
        this.loading.set(false);
      },
      error: error => {
        this.error.set(error?.error?.message ?? 'Manufacturer warehouses could not be loaded.');
        this.loading.set(false);
      }
    });
  }

  findById(id: string): ManufacturerWarehouse | undefined {
    return this.warehouseRecords().find(warehouse => warehouse.id === id);
  }

  geocodeAddress(address: string): Observable<{ latitude: number; longitude: number }> {
    if (!MAPBOX_ACCESS_TOKEN) {
      return throwError(() => new Error('Map address lookup is not configured. Add the Mapbox access token to the app configuration.'));
    }
    const params = new HttpParams()
      .set('q', address)
      .set('country', 'ke')
      .set('limit', '1')
      .set('autocomplete', 'false')
      .set('access_token', MAPBOX_ACCESS_TOKEN);
    return this.http.get<MapboxGeocodingResponse>('https://api.mapbox.com/search/geocode/v6/forward', { params }).pipe(
      map(response => {
        const coordinates = response.features?.[0]?.geometry?.coordinates;
        if (!coordinates || !Number.isFinite(coordinates[0]) || !Number.isFinite(coordinates[1])) {
          throw new Error('No map coordinates were found for the saved warehouse address. Check the street address and city.');
        }
        return { latitude: coordinates[1], longitude: coordinates[0] };
      }),
    );
  }

  createWarehouse(details: WarehouseCreateRequest) {
    if ((details.latitude == null) !== (details.longitude == null)) throw new Error('Latitude and longitude must be supplied together.');
    return this.http.post<WarehouseDto>(API_ENDPOINTS.manufacturer.warehouses, details);
  }

  updateStatus(id: string, status: 'ACTIVE' | 'INACTIVE') {
    return this.http.patch<WarehouseDto>(API_ENDPOINTS.manufacturer.warehouse(id), { status });
  }

  private mapWarehouse(row: WarehouseDto): ManufacturerWarehouse {
    return {
      id: row.id, name: row.name, address: row.address, city: row.city ?? '', postalCode: row.postalCode ?? '',
      status: row.status ?? (row.active === false ? 'INACTIVE' : 'ACTIVE'), stockUnits: row.stockUnits ?? 0,
      staffCount: row.staffCount ?? 0, siteManager: row.siteManager ?? 'Not assigned', managerRole: 'Site Manager',
      latitude: row.latitude ?? null, longitude: row.longitude ?? null, locationDescription: row.locationDescription ?? null,
      activities: [], staff: []
    };
  }
}
