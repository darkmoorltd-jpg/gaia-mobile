export type P = { latitude: number; longitude: number };

const EARTH_RADIUS_M = 6371000;

export function haversineDistance(a: P, b: P): number {
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

function metersPerDegree(latRad: number) {
  const mLat =
    111132.92 -
    559.82 * Math.cos(2 * latRad) +
    1.175 * Math.cos(4 * latRad) -
    0.0023 * Math.cos(6 * latRad);
  const mLon =
    111412.84 * Math.cos(latRad) -
    93.5 * Math.cos(3 * latRad) +
    0.118 * Math.cos(5 * latRad);
  return { mLat, mLon };
}

export function polygonArea(points: P[]): number {
  if (points.length < 3) return 0;
  const cLat = points.reduce((s, p) => s + p.latitude, 0) / points.length;
  const cLon = points.reduce((s, p) => s + p.longitude, 0) / points.length;
  const { mLat, mLon } = metersPerDegree((cLat * Math.PI) / 180);
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    const x1 = (p1.longitude - cLon) * mLon;
    const y1 = (p1.latitude - cLat) * mLat;
    const x2 = (p2.longitude - cLon) * mLon;
    const y2 = (p2.latitude - cLat) * mLat;
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area / 2) / 10000;
}

export function polygonPerimeter(points: P[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    total += haversineDistance(a, b);
  }
  return total;
}

export function polygonCentroid(points: P[]): P {
  if (points.length === 0) return { latitude: 0, longitude: 0 };
  if (points.length < 3) {
    return {
      latitude: points.reduce((s, p) => s + p.latitude, 0) / points.length,
      longitude: points.reduce((s, p) => s + p.longitude, 0) / points.length,
    };
  }
  const cLat = points.reduce((s, p) => s + p.latitude, 0) / points.length;
  const cLon = points.reduce((s, p) => s + p.longitude, 0) / points.length;
  const { mLat, mLon } = metersPerDegree((cLat * Math.PI) / 180);
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    const x1 = (p1.longitude - cLon) * mLon;
    const y1 = (p1.latitude - cLat) * mLat;
    const x2 = (p2.longitude - cLon) * mLon;
    const y2 = (p2.latitude - cLat) * mLat;
    const cross = x1 * y2 - x2 * y1;
    area += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  area /= 2;
  if (Math.abs(area) < 1e-9) return { latitude: cLat, longitude: cLon };
  cx /= 6 * area;
  cy /= 6 * area;
  return { latitude: cLat + cy / mLat, longitude: cLon + cx / mLon };
}

export function segmentsIntersect(a: P, b: P, c: P, d: P): boolean {
  const orient = (p: P, q: P, r: P): 0 | 1 | 2 => {
    const val =
      (q.longitude - p.longitude) * (r.latitude - p.latitude) -
      (q.latitude - p.latitude) * (r.longitude - p.longitude);
    if (Math.abs(val) < 1e-12) return 0;
    return val > 0 ? 1 : 2;
  };
  const onSegment = (p: P, q: P, r: P): boolean =>
    q.longitude <= Math.max(p.longitude, r.longitude) &&
    q.longitude >= Math.min(p.longitude, r.longitude) &&
    q.latitude <= Math.max(p.latitude, r.latitude) &&
    q.latitude >= Math.min(p.latitude, r.latitude);
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(a, c, b)) return true;
  if (o2 === 0 && onSegment(a, d, b)) return true;
  if (o3 === 0 && onSegment(c, a, d)) return true;
  if (o4 === 0 && onSegment(c, b, d)) return true;
  return false;
}

export function validatePolygon(points: P[]): string | null {
  if (points.length < 3) return 'Need at least 3 points';
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const d = haversineDistance(points[i], points[j]);
      if (d < 0.5) return `Points ${i + 1} & ${j + 1} too close (${d.toFixed(1)}m)`;
    }
  }
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      if (segmentsIntersect(points[i], points[(i + 1) % points.length],
        points[j], points[(j + 1) % points.length])) {
        return `Boundary crosses itself (edge ${i + 1} ↔ edge ${j + 1})`;
      }
    }
  }
  const area = polygonArea(points);
  if (area < 0.01) return `Too small (${area.toFixed(4)} ha) — min 0.01 ha`;
  if (area > 10000) return `Too large (${area.toFixed(0)} ha) — max 10,000 ha`;
  return null;
}

export function toGeoJSON(points: P[]) {
  if (points.length < 3) return null;
  const ring = points.map((p) => [p.longitude, p.latitude]);
  ring.push([points[0].longitude, points[0].latitude]);
  return { type: 'Polygon' as const, coordinates: [ring] };
}

export function parseBoundary(raw: any): P[] {
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (parsed?.type === 'Polygon' && Array.isArray(parsed.coordinates?.[0])) {
      const ring = parsed.coordinates[0].map(([lon, lat]: [number, number]) => ({
        latitude: Number(lat),
        longitude: Number(lon),
      }));
      if (ring.length > 1) {
        const first = ring[0];
        const last = ring[ring.length - 1];
        if (first.latitude === last.latitude && first.longitude === last.longitude) ring.pop();
      }
      return ring.filter((p: P) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
    }
    if (Array.isArray(parsed)) {
      if (parsed.length === 0) return [];
      if (Array.isArray(parsed[0])) {
        return parsed.map((p: any) => ({ latitude: Number(p[0]), longitude: Number(p[1]) }))
          .filter((p: P) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
      }
      return parsed.map((p: any) => ({ latitude: Number(p.latitude), longitude: Number(p.longitude) }))
        .filter((p: P) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
    }
  } catch {}
  return [];
}

// Douglas-Peucker polyline simplification — used by walk mode
export function douglasPeucker(points: P[], toleranceMeters: number): P[] {
  if (points.length <= 2) return points;

  const perpendicularDistance = (p: P, a: P, b: P): number => {
    if (a.latitude === b.latitude && a.longitude === b.longitude) {
      return haversineDistance(p, a);
    }
    const latMid = (a.latitude + b.latitude) / 2;
    const { mLat, mLon } = metersPerDegree((latMid * Math.PI) / 180);
    const ax = (a.longitude - b.longitude) * mLon;
    const ay = (a.latitude - b.latitude) * mLat;
    const px = (p.longitude - b.longitude) * mLon;
    const py = (p.latitude - b.latitude) * mLat;
    const lenSq = ax * ax + ay * ay;
    if (lenSq < 1e-9) return Math.hypot(px, py);
    const t = Math.max(0, Math.min(1, (px * ax + py * ay) / lenSq));
    const dx = px - t * ax;
    const dy = py - t * ay;
    return Math.hypot(dx, dy);
  };

  const simplify = (pts: P[], start: number, end: number, keep: boolean[]): void => {
    let maxDist = 0;
    let maxIdx = -1;
    for (let i = start + 1; i < end; i++) {
      const d = perpendicularDistance(pts[i], pts[start], pts[end]);
      if (d > maxDist) { maxDist = d; maxIdx = i; }
    }
    if (maxDist > toleranceMeters) {
      keep[maxIdx] = true;
      simplify(pts, start, maxIdx, keep);
      simplify(pts, maxIdx, end, keep);
    }
  };

  const keep = new Array(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  simplify(points, 0, points.length - 1, keep);
  return points.filter((_, i) => keep[i]);
}


export interface BoundingBox {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  centerLat: number;
  centerLon: number;
  latDelta: number;
  lonDelta: number;
}

export function boundingBox(points: P[]): BoundingBox | null {
  if (!points.length) return null;
  const lats = points.map(point => point.latitude);
  const lons = points.map(point => point.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  return {
    minLat, maxLat, minLon, maxLon,
    centerLat: (minLat + maxLat) / 2,
    centerLon: (minLon + maxLon) / 2,
    latDelta: Math.max((maxLat - minLat) * 1.5, 0.002),
    lonDelta: Math.max((maxLon - minLon) * 1.5, 0.002),
  };
}

function initialBearingDegrees(from: P, to: P): number {
  const lat1 = from.latitude * Math.PI / 180;
  const lat2 = to.latitude * Math.PI / 180;
  const deltaLon = (to.longitude - from.longitude) * Math.PI / 180;
  const y = Math.sin(deltaLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLon);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

function bearingDMS(bearing: number): string {
  const quadrant = bearing < 90 ? ['N', 'E'] : bearing < 180 ? ['S', 'E'] :
    bearing < 270 ? ['S', 'W'] : ['N', 'W'];
  const angle = bearing <= 90 ? bearing : bearing <= 180 ? 180 - bearing :
    bearing <= 270 ? bearing - 180 : 360 - bearing;
  const degrees = Math.floor(angle);
  const minutesFloat = (angle - degrees) * 60;
  const minutes = Math.floor(minutesFloat);
  const seconds = Math.round((minutesFloat - minutes) * 60);
  return `${quadrant[0]} ${degrees}°${String(minutes).padStart(2, '0')}'${String(seconds).padStart(2, '0')}” ${quadrant[1]}`;
}

function localXY(point: P, origin: P): { x: number; y: number } {
  const scale = metersPerDegree(origin.latitude * Math.PI / 180);
  return {
    x: (point.longitude - origin.longitude) * scale.mLon,
    y: (point.latitude - origin.latitude) * scale.mLat,
  };
}

export interface SurveyEdge {
  index: number;
  fromLabel: string;
  toLabel: string;
  midpoint: P;
  bearingDeg: number;
  bearingDMS: string;
  lengthM: number;
  lengthFt: number;
}

export interface SurveyCorner {
  label: string;
  point: P;
  interiorAngle: number;
}

export interface SurveyMetrics {
  areaHa: number;
  areaAc: number;
  areaSqm: number;
  areaSqft: number;
  perimeterM: number;
  perimeterFt: number;
  edges: SurveyEdge[];
  corners: SurveyCorner[];
}

export function computeSurvey(points: P[]): SurveyMetrics {
  if (points.length < 3) {
    return {
      areaHa: 0, areaAc: 0, areaSqm: 0, areaSqft: 0,
      perimeterM: 0, perimeterFt: 0, edges: [], corners: [],
    };
  }

  const areaHa = polygonArea(points);
  const edges: SurveyEdge[] = points.map((point, index) => {
    const next = points[(index + 1) % points.length];
    const bearingDeg = initialBearingDegrees(point, next);
    return {
      index: index + 1,
      fromLabel: String.fromCharCode(65 + (index % 26)),
      toLabel: String.fromCharCode(65 + ((index + 1) % 26)),
      midpoint: {
        latitude: (point.latitude + next.latitude) / 2,
        longitude: (point.longitude + next.longitude) / 2,
      },
      bearingDeg,
      bearingDMS: bearingDMS(bearingDeg),
      lengthM: haversineDistance(point, next),
      lengthFt: haversineDistance(point, next) * 3.280839895,
    };
  });

  const signedArea = points.reduce((sum, point, index) => {
    const next = points[(index + 1) % points.length];
    return sum + point.longitude * next.latitude - next.longitude * point.latitude;
  }, 0);
  const orientation = signedArea >= 0 ? 1 : -1;

  const corners: SurveyCorner[] = points.map((point, index) => {
    const previous = points[(index - 1 + points.length) % points.length];
    const next = points[(index + 1) % points.length];
    const a = localXY(previous, point);
    const b = localXY(next, point);
    const incoming = { x: -a.x, y: -a.y };
    const dot = incoming.x * b.x + incoming.y * b.y;
    const cross = incoming.x * b.y - incoming.y * b.x;
    const turn = Math.atan2(cross, dot) * 180 / Math.PI;
    const interiorAngle = Math.max(0, Math.min(360, 180 - orientation * turn));
    return { label: String.fromCharCode(65 + (index % 26)), point, interiorAngle };
  });

  const perimeterM = edges.reduce((sum, edge) => sum + edge.lengthM, 0);
  const areaSqm = areaHa * 10000;
  return {
    areaHa,
    areaAc: areaHa * 2.4710538147,
    areaSqm,
    areaSqft: areaSqm * 10.763910417,
    perimeterM,
    perimeterFt: perimeterM * 3.280839895,
    edges,
    corners,
  };
}

export function readableRotation(bearingDegrees: number): number {
  const normalized = ((bearingDegrees % 360) + 360) % 360;
  return normalized > 90 && normalized < 270 ? normalized - 180 : normalized;
}
