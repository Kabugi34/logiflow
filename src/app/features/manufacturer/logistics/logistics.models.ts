import { ShipmentRoutePoint } from '../shipments/shipment.models';

export type LogisticsTripStatus = 'SCHEDULED' | 'ONGOING' | 'IN_TRANSIT' | 'DELIVERED' | 'COMPLETED' | 'DELAYED' | 'CANCELLED' | 'UNKNOWN';

export interface LogisticsTrip {
  id: string;
  driver: string;
  vehicle: string;
  shipmentIds: string[];
  totalStops: number;
  completedStops: number;
  status: LogisticsTripStatus;
  currentLocation: string;
  route: ShipmentRoutePoint[];
  tripNumber: string;
  driverId: string | null;
  vehicleId: string | null;
  type: string;
  purchaseOrderNumbers: string[];
}
