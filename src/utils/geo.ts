export type P = { latitude: number; longitude: number };

const EARTH_RADIUS_M = 6371000;

// Haversine distance between two coordinates (meters)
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

// WGS84-corrected meters-per-degree at a given latitude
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

// Proper polygon area — shoelace on local tangent plane at centroid latitude
export function polygonArea(points: P[]): number {
  if (points.length < 3) return 0;
  const cLat =
    points.reduce((s, p) => s + p.latitude, 0) / points.length;
  const cLon =
    points.reduce((s, p) => s + p.longitude, 0) / points.length;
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
  return Math.abs(area / 2) / 10000; // m² → hectares
}

// Area-weighted centroid — true polygon centroid, not vertex average
export function polygonCentroid(points: P[]): P {
  if (points.length === 0) return { latitude: 0, longitude: 0 };
  if (points.length < 3) {
    return {
      latitude:
        points.reduce((s, p) => s + p.latitude, 0) / points.length,
      longitude:
        points.reduce((s, p) => s + p.longitude, 0) / points.length,
    };
  }

  const cLat =
    points.reduce((s, p) => s + p.latitude, 0) / points.length;
  const cLon =
    points.reduce((s, p) => s + p.longitude, 0) / points.length;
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
  if (Math.abs(area) < 1e-9) {
    return { latitude: cLat, longitude: cLon };
  }
  cx /= 6 * area;
  cy /= 6 * area;

  return {
    latitude: cLat + cy / mLat,
    longitude: cLon + cx / mLon,
  };
}

// Robust segment-intersection — all 4 orientations + collinear overlap handling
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

// Full validation: point count, duplicates, self-intersection, area bounds
export function validatePolygon(points: P[]): string | null {
  if (points.length < 3) return 'Need at least 3 points';

  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const d = haversineDistance(points[i], points[j]);
      if (d < 0.5) {
        return `Points ${i + 1} and ${j + 1} are too close (${d.toFixed(1)}m)`;
      }
    }
  }

  for (let i = 0; i < points.length; i++) {
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const c = points[j];
      const d = points[(j + 1) % points.length];
      if (segmentsIntersect(a, b, c, d)) {
        return `Boundary crosses itself (edge ${i + 1} ↔ edge ${j + 1})`;
      }
    }
  }

  const area = polygonArea(points);
  if (area < 0.01) return `Too small (${area.toFixed(4)} ha) — min 0.01 ha`;
  if (area > 10000) return `Too large (${area.toFixed(0)} ha) — max 10,000 ha`;

  return null;
}

// Build GeoJSON Polygon from points
export function toGeoJSON(points: P[]) {
  if (points.length < 3) return null;
  const ring = points.map((p) => [p.longitude, p.latitude]);
  ring.push([points[0].longitude, points[0].latitude]);
  return { type: 'Polygon' as const, coordinates: [ring] };
}

// Parse boundary in any of 3 formats: GeoJSON, [lat,lon][] pairs, {latitude,longitude}[] objects
export function parseBoundary(raw: any): P[] {
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;

    if (
      parsed?.type === 'Polygon' &&
      Array.isArray(parsed.coordinates?.[0])
    ) {
      const ring = parsed.coordinates[0].map(([lon, lat]: [number, number]) => ({
        latitude: Number(lat),
        longitude: Number(lon),
      }));
      if (ring.length > 1) {
        const first = ring[0];
        const last = ring[ring.length - 1];
        if (
          first.latitude === last.latitude &&
          first.longitude === last.longitude
        ) {
          ring.pop();
        }
      }
      return ring.filter(
        (p: P) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude),
      );
    }

    if (Array.isArray(parsed)) {
      if (parsed.length === 0) return [];
      if (Array.isArray(parsed[0])) {
        return parsed
          .map((p: any) => ({
            latitude: Number(p[0]),
            longitude: Number(p[1]),
          }))
          .filter(
            (p: P) =>
              Number.isFinite(p.latitude) && Number.isFinite(p.longitude),
          );
      }
      return parsed
        .map((p: any) => ({
          latitude: Number(p.latitude),
          longitude: Number(p.longitude),
        }))
        .filter(
          (p: P) =>
            Number.isFinite(p.latitude) && Number.isFinite(p.longitude),
        );
    }
  } catch {}
  return [];
}


// Fit-to-view region for a polygon
export function boundingBox(points: P[]): {
  minLat: number; maxLat: number; minLon: number; maxLon: number;
  centerLat: number; centerLon: number; latDelta: number; lonDelta: number;
} | null {
  if (!points || points.length === 0) return null;
  let minLat = points[0].latitude;
  let maxLat = points[0].latitude;
  let minLon = points[0].longitude;
  let maxLon = points[0].longitude;
  for (const p of points) {
    if (p.latitude < minLat) minLat = p.latitude;
    if (p.latitude > maxLat) maxLat = p.latitude;
    if (p.longitude < minLon) minLon = p.longitude;
    if (p.longitude > maxLon) maxLon = p.longitude;
  }
  const latDelta = Math.max(maxLat - minLat, 0.001) * 1.4;
  const lonDelta = Math.max(maxLon - minLon, 0.001) * 1.4;
  return {
    minLat, maxLat, minLon, maxLon,
    centerLat: (minLat + maxLat) / 2,
    centerLon: (minLon + maxLon) / 2,
    latDelta, lonDelta,
  };
}


// ═══════════════════════════════════════════════════════════════
// SURVEY PLAN MATH
// ═══════════════════════════════════════════════════════════════

export const METERS_PER_FOOT = 0.3048;
export const SQ_M_PER_HA = 10000;
export const SQ_M_PER_ACRE = 4046.86;
export const SQ_FT_PER_SQ_M = 10.7639;

// Total walking distance around the polygon
export function polygonPerimeter(points: P[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    total += haversineDistance(points[i], points[(i + 1) % points.length]);
  }
  return total;
}

// Azimuth from point A to B (0=North, 90=East, 180=South, 270=West)
export function bearingDegrees(from: P, to: P): number {
  const dLon = ((to.longitude - from.longitude) * Math.PI) / 180;
  const lat1 = (from.latitude * Math.PI) / 180;
  const lat2 = (to.latitude * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (brng + 360) % 360;
}

// Surveyor-style quadrant bearing: "N 45° 23' 14" E"
export function bearingDMS(from: P, to: P): string {
  const deg = bearingDegrees(from, to);
  let ns: string;
  let ew: string;
  let angle: number;

  if (deg < 90) {
    ns = 'N'; ew = 'E'; angle = deg;
  } else if (deg < 180) {
    ns = 'S'; ew = 'E'; angle = 180 - deg;
  } else if (deg < 270) {
    ns = 'S'; ew = 'W'; angle = deg - 180;
  } else {
    ns = 'N'; ew = 'W'; angle = 360 - deg;
  }

  const d = Math.floor(angle);
  const mFloat = (angle - d) * 60;
  const m = Math.floor(mFloat);
  const s = Math.round((mFloat - m) * 60);
  const s2 = s === 60 ? 0 : s;
  const m2 = s === 60 ? (m + 1) % 60 : m;

  const minStr = String(m2).padStart(2, '0');
  const secStr = String(s2).padStart(2, '0');
  const degSym = String.fromCharCode(176);
  const minSym = String.fromCharCode(39);
  const secSym = String.fromCharCode(34);

  return ns + ' ' + String(d) + degSym + ' ' + minStr + minSym + ' ' + secStr + secSym + ' ' + ew;
}

// Interior angle at a vertex (prev, curr, next)
export function interiorAngle(prev: P, curr: P, next: P): number {
  const v1 = {
    x: prev.longitude - curr.longitude,
    y: prev.latitude - curr.latitude,
  };
  const v2 = {
    x: next.longitude - curr.longitude,
    y: next.latitude - curr.latitude,
  };
  const dot = v1.x * v2.x + v1.y * v2.y;
  const m1 = Math.sqrt(v1.x * v1.x + v1.y * v1.y);
  const m2 = Math.sqrt(v2.x * v2.x + v2.y * v2.y);
  if (m1 === 0 || m2 === 0) return 0;
  const cos = Math.max(-1, Math.min(1, dot / (m1 * m2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

// A, B, C ... Z, AA, AB
export function cornerLabel(idx: number): string {
  let s = '';
  let n = idx;
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

export interface EdgeDetail {
  index: number;
  fromLabel: string;
  toLabel: string;
  from: P;
  to: P;
  midpoint: P;
  lengthM: number;
  lengthFt: number;
  bearingDeg: number;
  bearingDMS: string;
}

export interface CornerDetail {
  label: string;
  point: P;
  interiorAngle: number;
}

export interface SurveySummary {
  areaHa: number;
  areaAc: number;
  areaSqm: number;
  areaSqft: number;
  perimeterM: number;
  perimeterFt: number;
  edges: EdgeDetail[];
  corners: CornerDetail[];
  centroid: P;
}

export function computeSurvey(points: P[]): SurveySummary {
  const empty: SurveySummary = {
    areaHa: 0, areaAc: 0, areaSqm: 0, areaSqft: 0,
    perimeterM: 0, perimeterFt: 0,
    edges: [], corners: [],
    centroid: { latitude: 0, longitude: 0 },
  };
  if (points.length < 3) return empty;

  const areaHa = polygonArea(points);
  const areaSqm = areaHa * SQ_M_PER_HA;
  const areaAc = areaSqm / SQ_M_PER_ACRE;
  const areaSqft = areaSqm * SQ_FT_PER_SQ_M;
  const perimeterM = polygonPerimeter(points);
  const perimeterFt = perimeterM / METERS_PER_FOOT;
  const centroid = polygonCentroid(points);

  const edges: EdgeDetail[] = [];
  for (let i = 0; i < points.length; i++) {
    const from = points[i];
    const to = points[(i + 1) % points.length];
    const lengthM = haversineDistance(from, to);
    edges.push({
      index: i,
      fromLabel: cornerLabel(i),
      toLabel: cornerLabel((i + 1) % points.length),
      from,
      to,
      midpoint: {
        latitude: (from.latitude + to.latitude) / 2,
        longitude: (from.longitude + to.longitude) / 2,
      },
      lengthM,
      lengthFt: lengthM / METERS_PER_FOOT,
      bearingDeg: bearingDegrees(from, to),
      bearingDMS: bearingDMS(from, to),
    });
  }

  const corners: CornerDetail[] = [];
  for (let i = 0; i < points.length; i++) {
    const prev = points[(i - 1 + points.length) % points.length];
    const curr = points[i];
    const next = points[(i + 1) % points.length];
    corners.push({
      label: cornerLabel(i),
      point: curr,
      interiorAngle: interiorAngle(prev, curr, next),
    });
  }

  return {
    areaHa, areaAc, areaSqm, areaSqft,
    perimeterM, perimeterFt,
    edges, corners, centroid,
  };
}

// Font-rotation for edge label so text never reads upside-down
export function readableRotation(bearingDeg: number): number {
  let r = bearingDeg;
  if (r > 90 && r < 270) r -= 180;
  if (r > 180) r -= 360;
  return r;
}


// ────────────────────────────────────────────────────────────
// Douglas-Peucker simplification
// Reduces dense GPS traces to essential corner vertices.
// tolerance is in meters — 3-10m works well for farm boundaries.
// ────────────────────────────────────────────────────────────

function perpDistanceMeters(p: P, a: P, b: P): number {
  const dLon = b.longitude - a.longitude;
  const dLat = b.latitude - a.latitude;
  const mag = Math.sqrt(dLon * dLon + dLat * dLat);
  if (mag < 1e-12) return haversineDistance(p, a);

  // Project p onto line a→b (in degree-space approximation)
  const u =
    ((p.longitude - a.longitude) * dLon + (p.latitude - a.latitude) * dLat) /
    (mag * mag);

  const projLon = a.longitude + u * dLon;
  const projLat = a.latitude + u * dLat;

  return haversineDistance(p, { latitude: projLat, longitude: projLon });
}

export function douglasPeucker(points: P[], toleranceMeters: number): P[] {
  if (points.length <= 2) return points.slice();

  let maxDist = 0;
  let maxIdx = 0;
  const first = points[0];
  const last = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const d = perpDistanceMeters(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }

  if (maxDist > toleranceMeters) {
    const left = douglasPeucker(points.slice(0, maxIdx + 1), toleranceMeters);
    const right = douglasPeucker(points.slice(maxIdx), toleranceMeters);
    return [...left.slice(0, -1), ...right];
  }

  return [first, last];
}
