export type FarmZoneId = 'north_west' | 'north_east' | 'south_west' | 'south_east';
export type SpatialAssignmentStatus = 'assigned' | 'unlocated' | 'outside_boundary' | 'boundary_uncertain' | 'boundary_unverified' | 'invalid_boundary';

export interface GeoPoint { latitude: number; longitude: number; accuracyM: number | null; }
export interface SpatialAssignment {
  status: SpatialAssignmentStatus;
  zoneId: FarmZoneId | null;
  zoneLabel: string | null;
  reason: string;
  boundaryStatus: string;
}

type Position = [number, number]; // GeoJSON longitude, latitude
type PolygonCoordinates = Position[][];
type GeoJsonGeometry =
  | { type: 'Polygon'; coordinates: PolygonCoordinates }
  | { type: 'MultiPolygon'; coordinates: PolygonCoordinates[] }
  | { type: string; coordinates?: unknown };

const ZONES: Record<FarmZoneId, string> = {
  north_west: 'North-west',
  north_east: 'North-east',
  south_west: 'South-west',
  south_east: 'South-east',
};

function parsePolygons(value: unknown): PolygonCoordinates[] | null {
  let raw = value;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch { return null; }
  }
  if (!raw || typeof raw !== 'object') return null;
  const geometry = raw as GeoJsonGeometry;
  let polygons: unknown;
  if (geometry.type === 'Feature') {
    return parsePolygons((raw as { geometry?: unknown }).geometry);
  }
  if (geometry.type === 'Polygon') polygons = [geometry.coordinates];
  else if (geometry.type === 'MultiPolygon') polygons = geometry.coordinates;
  else return null;
  if (!Array.isArray(polygons) || polygons.length === 0) return null;
  const valid = polygons.every((polygon: any) =>
    Array.isArray(polygon) && polygon.length > 0 && Array.isArray(polygon[0])
    && polygon[0].length >= 4 && polygon[0].every((p: any) =>
      Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])
      && p[0] >= -180 && p[0] <= 180 && p[1] >= -90 && p[1] <= 90));
  return valid ? polygons as PolygonCoordinates[] : null;
}

function pointOnSegment(point: Position, a: Position, b: Position, epsilon = 1e-10): boolean {
  const cross = (point[1] - a[1]) * (b[0] - a[0]) - (point[0] - a[0]) * (b[1] - a[1]);
  if (Math.abs(cross) > epsilon) return false;
  return point[0] >= Math.min(a[0], b[0]) - epsilon && point[0] <= Math.max(a[0], b[0]) + epsilon
    && point[1] >= Math.min(a[1], b[1]) - epsilon && point[1] <= Math.max(a[1], b[1]) + epsilon;
}

function inRing(point: Position, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    if (pointOnSegment(point, a, b)) return true;
    const intersects = ((b[1] > point[1]) !== (a[1] > point[1]))
      && point[0] < ((a[0] - b[0]) * (point[1] - b[1])) / (a[1] - b[1]) + b[0];
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInPolygon(point: Position, polygon: PolygonCoordinates): boolean {
  if (!inRing(point, polygon[0])) return false;
  for (let i = 1; i < polygon.length; i += 1) {
    if (inRing(point, polygon[i])) return false;
  }
  return true;
}

function distanceToSegmentMeters(point: Position, a: Position, b: Position): number {
  const latitudeScale = 111_320;
  const longitudeScale = latitudeScale * Math.cos(point[1] * Math.PI / 180);
  const px = point[0] * longitudeScale, py = point[1] * latitudeScale;
  const ax = a[0] * longitudeScale, ay = a[1] * latitudeScale;
  const bx = b[0] * longitudeScale, by = b[1] * latitudeScale;
  const dx = bx - ax, dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function boundaryDistanceMeters(point: Position, polygons: PolygonCoordinates[]): number {
  let minimum = Number.POSITIVE_INFINITY;
  for (const polygon of polygons) for (const ring of polygon) {
    for (let i = 0; i < ring.length - 1; i += 1) {
      minimum = Math.min(minimum, distanceToSegmentMeters(point, ring[i], ring[i + 1]));
    }
  }
  return minimum;
}

/**
 * A deterministic four-sector observation grid over the verified farm polygon's
 * bounding box. These are spatial sampling sectors, not agronomic management zones.
 * GPS accuracy must fit wholly inside the boundary before a sector is assigned.
 */
export function assignFarmObservationZone(
  geometry: unknown,
  boundaryStatus: string | null | undefined,
  point: GeoPoint | null | undefined,
): SpatialAssignment {
  const status = boundaryStatus ?? 'unknown';
  const result = (assignmentStatus: SpatialAssignmentStatus, reason: string, zoneId: FarmZoneId | null = null): SpatialAssignment => ({
    status: assignmentStatus, zoneId, zoneLabel: zoneId ? ZONES[zoneId] : null, reason, boundaryStatus: status,
  });
  if (!point || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) {
    return result('unlocated', 'No valid GPS fix was supplied; evidence remains unlocated.');
  }
  if (point.accuracyM == null || !Number.isFinite(point.accuracyM) || point.accuracyM < 0 || point.accuracyM > 30) {
    return result('unlocated', 'GPS accuracy is missing or worse than 30 m; no zone was assigned.');
  }
  if (status.toLowerCase() !== 'verified') {
    return result('boundary_unverified', 'Farm boundary is not verified; no spatial zone was assigned.');
  }
  const polygons = parsePolygons(geometry);
  if (!polygons) return result('invalid_boundary', 'Farm boundary is missing or is not a valid GeoJSON Polygon/MultiPolygon.');
  const coordinate: Position = [point.longitude, point.latitude];
  const inside = polygons.some(polygon => pointInPolygon(coordinate, polygon));
  if (!inside) return result('outside_boundary', 'GPS fix is outside the verified farm boundary.');
  const edgeDistance = boundaryDistanceMeters(coordinate, polygons);
  if (edgeDistance <= point.accuracyM) {
    return result('boundary_uncertain', 'GPS uncertainty overlaps the farm boundary; zone assignment withheld.');
  }
  const outer = polygons.flatMap(polygon => polygon[0]);
  const minLon = Math.min(...outer.map(p => p[0])), maxLon = Math.max(...outer.map(p => p[0]));
  const minLat = Math.min(...outer.map(p => p[1])), maxLat = Math.max(...outer.map(p => p[1]));
  if (maxLon <= minLon || maxLat <= minLat) return result('invalid_boundary', 'Farm boundary has no usable spatial extent.');
  const east = point.longitude >= (minLon + maxLon) / 2;
  const north = point.latitude >= (minLat + maxLat) / 2;
  const zone: FarmZoneId = north ? (east ? 'north_east' : 'north_west') : (east ? 'south_east' : 'south_west');
  return result('assigned', 'GPS fix is inside the verified boundary and clear of its edge by more than its reported accuracy.', zone);
}
