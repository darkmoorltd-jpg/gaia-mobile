/**
 * UAIA Gate 3.5.2 — repeatable spatial sampling.
 *
 * Creates deterministic observation stations from a verified farm boundary.
 * A frame is comparable only when it is confidently matched to the same
 * boundary-versioned station under the same sampling protocol.
 */
export const FARM_SAMPLING_PROTOCOL_VERSION = 'uaia-grid-3x3-v1';
export const MAX_STATION_GPS_ACCURACY_M = 15;
export const DEFAULT_STATION_MATCH_RADIUS_M = 25;

export type SamplingStationId = string;
export interface SamplingPoint { latitude: number; longitude: number; accuracyM: number | null; }
export interface SamplingStation {
  id: SamplingStationId;
  row: number;
  column: number;
  latitude: number;
  longitude: number;
}
export interface SamplingPlan {
  protocolVersion: string;
  boundarySignature: string;
  planSignature: string;
  stations: SamplingStation[];
  excludedCells: number;
}
export type StationMatchStatus = 'matched' | 'unlocated' | 'weak_gps' | 'outside_boundary' | 'ambiguous' | 'off_station' | 'plan_unavailable';
export interface StationMatch {
  status: StationMatchStatus;
  stationId: SamplingStationId | null;
  distanceM: number | null;
  reason: string;
  protocolVersion: string;
  boundarySignature: string | null;
  planSignature: string | null;
}

type Position = [number, number];
type Ring = Position[];
type Polygon = Ring[];
type Geometry = { type: 'Polygon'; coordinates: Polygon } | { type: 'MultiPolygon'; coordinates: Polygon[] } | { type: string; coordinates?: unknown };

function parseGeometry(value: unknown): Polygon[] | null {
  let raw = value;
  if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { return null; } }
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Geometry;
  if (item.type === 'Feature') return parseGeometry((raw as { geometry?: unknown }).geometry);
  const polygons = item.type === 'Polygon' ? [item.coordinates] : item.type === 'MultiPolygon' ? item.coordinates : null;
  if (!Array.isArray(polygons) || !polygons.length) return null;
  const valid = polygons.every((polygon: any) => Array.isArray(polygon) && polygon.length > 0
    && polygon.every((ring: any) => Array.isArray(ring) && ring.length >= 4
      && ring.every((p: any) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])
        && p[0] >= -180 && p[0] <= 180 && p[1] >= -90 && p[1] <= 90)));
  return valid ? polygons as Polygon[] : null;
}
function pointOnSegment(p: Position, a: Position, b: Position): boolean {
  const cross = (p[1]-a[1])*(b[0]-a[0])-(p[0]-a[0])*(b[1]-a[1]);
  if (Math.abs(cross) > 1e-10) return false;
  return p[0] >= Math.min(a[0],b[0])-1e-10 && p[0] <= Math.max(a[0],b[0])+1e-10
    && p[1] >= Math.min(a[1],b[1])-1e-10 && p[1] <= Math.max(a[1],b[1])+1e-10;
}
function inRing(p: Position, ring: Ring): boolean {
  let inside = false;
  for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const a=ring[j], b=ring[i];
    if (pointOnSegment(p,a,b)) return true;
    if (((b[1]>p[1]) !== (a[1]>p[1])) && p[0] < ((a[0]-b[0])*(p[1]-b[1]))/(a[1]-b[1])+b[0]) inside=!inside;
  }
  return inside;
}
function inPolygon(p: Position, polygon: Polygon): boolean {
  if (!inRing(p,polygon[0])) return false;
  for (let i=1;i<polygon.length;i++) if (inRing(p,polygon[i])) return false;
  return true;
}
function inGeometry(p: Position, polygons: Polygon[]): boolean { return polygons.some(poly=>inPolygon(p,poly)); }
function distanceM(p: Position, q: Position): number {
  const lat=(p[1]+q[1])*Math.PI/360, x=(p[0]-q[0])*111320*Math.cos(lat), y=(p[1]-q[1])*111320;
  return Math.hypot(x,y);
}
function stableBoundarySignature(polygons: Polygon[]): string {
  // Deterministic geometry signature. This is an identifier, not a cryptographic digest.
  return polygons.map(poly=>poly.map(ring=>ring.map(p=>p.map(v=>Number(v).toFixed(6)).join(',')).join(';')).join('|')).join('||');
}
function unavailable(reason: string, status: StationMatchStatus = 'plan_unavailable'): StationMatch {
  return { status, stationId:null, distanceM:null, reason, protocolVersion:FARM_SAMPLING_PROTOCOL_VERSION, boundarySignature:null, planSignature:null };
}

/** Generates up to nine fixed grid stations. A cell is excluded when its centre falls outside the polygon or in a hole. */
export function createFarmSamplingPlan(geometry: unknown, boundaryStatus: string | null | undefined): SamplingPlan | null {
  if ((boundaryStatus ?? '').toLowerCase() !== 'verified') return null;
  const polygons=parseGeometry(geometry); if (!polygons) return null;
  const outer=polygons.flatMap(poly=>poly[0]);
  const minLon=Math.min(...outer.map(p=>p[0])), maxLon=Math.max(...outer.map(p=>p[0]));
  const minLat=Math.min(...outer.map(p=>p[1])), maxLat=Math.max(...outer.map(p=>p[1]));
  if (!(maxLon>minLon && maxLat>minLat)) return null;
  const stations: SamplingStation[]=[];
  let excludedCells=0;
  for (let row=0;row<3;row++) for (let column=0;column<3;column++) {
    const point: Position=[minLon+(column+0.5)*(maxLon-minLon)/3,minLat+(row+0.5)*(maxLat-minLat)/3];
    if (!inGeometry(point,polygons)) { excludedCells++; continue; }
    stations.push({ id:`r${row+1}c${column+1}`,row:row+1,column:column+1,longitude:point[0],latitude:point[1] });
  }
  const boundarySignature=stableBoundarySignature(polygons);
  return {
    protocolVersion:FARM_SAMPLING_PROTOCOL_VERSION,boundarySignature,
    planSignature:`${FARM_SAMPLING_PROTOCOL_VERSION}|${boundarySignature}`,
    stations,excludedCells,
  };
}

/** Match a fresh GPS fix to exactly one pre-defined station; never silently assign a nearest station outside tolerance. */
export function matchPointToSamplingStation(
  plan: SamplingPlan | null, point: SamplingPoint | null | undefined,
  radiusM = DEFAULT_STATION_MATCH_RADIUS_M,
): StationMatch {
  if (!plan || !plan.stations.length) return unavailable('No valid sampling plan exists for this verified farm boundary.');
  const base={protocolVersion:plan.protocolVersion,boundarySignature:plan.boundarySignature,planSignature:plan.planSignature};
  if (!point || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) {
    return {...unavailable('No GPS fix; evidence remains unlocated.','unlocated'),...base};
  }
  if (point.accuracyM == null || !Number.isFinite(point.accuracyM) || point.accuracyM<0 || point.accuracyM>MAX_STATION_GPS_ACCURACY_M) {
    return {...unavailable('GPS accuracy is missing or worse than 15 m; station matching withheld.','weak_gps'),...base};
  }
  if (!Number.isFinite(radiusM) || radiusM<=0) return {...unavailable('Station match radius is invalid.'),...base};
  const distances=plan.stations.map(station=>({station,distance:distanceM([point.longitude,point.latitude],[station.longitude,station.latitude])}))
    .sort((a,b)=>a.distance-b.distance);
  const nearest=distances[0];
  if (!nearest || nearest.distance>radiusM) return {...unavailable('GPS fix is not within the station match radius.','off_station'),...base};
  if (distances[1] && distances[1].distance-nearest.distance <= point.accuracyM*2) {
    return {...unavailable('GPS uncertainty makes the nearest station ambiguous.','ambiguous'),...base};
  }
  return {status:'matched',stationId:nearest.station.id,distanceM:Number(nearest.distance.toFixed(2)),
    reason:'GPS fix is within the station radius and uniquely resolves to this protocol station.',...base};
}

/** Comparability requires identical protocol and boundary signatures, not merely similar GPS coordinates. */
export function areSamplingPlansComparable(a: SamplingPlan | null, b: SamplingPlan | null): boolean {
  return !!a && !!b && a.protocolVersion===b.protocolVersion && a.boundarySignature===b.boundarySignature
    && a.planSignature===b.planSignature;
}
