import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { supabase } from '../api/supabase';

const TASK = 'GAIA_DRIVER_LOCATION';
const QUEUE_PREFIX = 'gaia_driver_location_queue_v1:';
const MAX_POINTS = 300;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_ACCURACY_M = 200;
const RETRY_LOCK = new Set();

type DriverLocationPoint = {
  clientEventId: string;
  latitude: number;
  longitude: number;
  accuracyM: number;
  speedKmh: number | null;
  headingDeg: number | null;
  recordedAt: string;
  capturedAtMs: number;
};

function queueKey(userId: string) { return QUEUE_PREFIX + userId; }

function makePoint(userId: string, location: any): DriverLocationPoint | null {
  const timestamp = Number(location?.timestamp);
  const latitude = Number(location?.coords?.latitude);
  const longitude = Number(location?.coords?.longitude);
  const accuracyM = Number(location?.coords?.accuracy);
  if (!Number.isFinite(timestamp) || !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      !Number.isFinite(accuracyM) || accuracyM < 0 || accuracyM > MAX_ACCURACY_M ||
      latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  const capturedAtMs = Math.trunc(timestamp);
  const speed = location?.coords?.speed == null ? null : Number(location.coords.speed) * 3.6;
  const heading = location?.coords?.heading == null ? null : Number(location.coords.heading);
  return {
    clientEventId: `${userId}:${capturedAtMs}:${latitude.toFixed(6)}:${longitude.toFixed(6)}`,
    latitude, longitude, accuracyM,
    speedKmh: Number.isFinite(speed) && speed! >= 0 && speed! <= 250 ? speed : null,
    headingDeg: Number.isFinite(heading) && heading! >= 0 && heading! < 360 ? heading : null,
    recordedAt: new Date(capturedAtMs).toISOString(),
    capturedAtMs,
  };
}

async function readQueue(userId: string): Promise<DriverLocationPoint[]> {
  const raw = await AsyncStorage.getItem(queueKey(userId));
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Driver location queue is malformed; refusing to overwrite it.');
  return parsed.filter((p: any) => p && typeof p.clientEventId === 'string' &&
    Number.isFinite(p.capturedAtMs) && Number.isFinite(p.latitude) && Number.isFinite(p.longitude)) as DriverLocationPoint[];
}

async function saveQueue(userId: string, points: DriverLocationPoint[]) {
  await AsyncStorage.setItem(queueKey(userId), JSON.stringify(points));
}

/** Store first, then send. A process kill or network drop cannot erase an unacknowledged point. */
export async function flushDriverLocationQueue(expectedUserId?: string): Promise<void> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const userId = sessionData.session?.user?.id;
  if (!userId || (expectedUserId && userId !== expectedUserId) || RETRY_LOCK.has(userId)) return;
  const network = await NetInfo.fetch();
  if (!network.isConnected) return;
  RETRY_LOCK.add(userId);
  try {
    const now = Date.now();
    const queued = (await readQueue(userId)).filter(p =>
      p.capturedAtMs <= now + 2 * 60_000 && now - p.capturedAtMs <= MAX_AGE_MS
    ).sort((a, b) => a.capturedAtMs - b.capturedAtMs);
    await saveQueue(userId, queued);
    const remaining: DriverLocationPoint[] = [];
    for (let i = 0; i < queued.length; i++) {
      const { data: current } = await supabase.auth.getSession();
      if (current.session?.user?.id !== userId) {
        remaining.push(...queued.slice(i));
        break;
      }
      const p = queued[i];
      const { data, error } = await supabase.rpc('gaia_record_driver_location', {
        p_lat: p.latitude,
        p_lon: p.longitude,
        p_accuracy_m: p.accuracyM,
        p_speed_kmh: p.speedKmh,
        p_heading_deg: p.headingDeg,
        p_recorded_at: p.recordedAt,
        p_client_event_id: p.clientEventId,
      });
      if (error || !data || data.ok !== true) {
        console.warn('[GAIA Driver] Location recovery paused; point retained:', error?.message || 'No server acknowledgement');
        remaining.push(...queued.slice(i));
        break;
      }
      // Trajectory assessment is a separate server-side operation. Failure here does not
      // replay the already-acknowledged location or invent a route result.
      const { data: assessment, error: assessmentError } = await supabase.rpc('gaia_assess_driver_trajectory', {
        p_client_event_id: p.clientEventId,
      });
      if (assessmentError) {
        console.warn('[GAIA Driver] Trajectory assessment unavailable:', assessmentError.message);
      } else if (assessment?.route_deviation || assessment?.implausible_speed) {
        console.warn('[GAIA Driver] Trajectory anomaly recorded:', assessment);
      }
      if (data.delayed_evidence) {
        // Historical points are custody evidence only; never use them to declare arrival.
        console.info('[GAIA Driver] Delayed location accepted as historical evidence.');
      }
      if (data.geofence_candidate) {
        // Advisory only. Independent warehouse receiver acceptance remains mandatory.
        console.info('[GAIA Driver] Driver is within the configured warehouse geofence; receiver confirmation is still required.');
      }
    }
    await saveQueue(userId, remaining);
  } finally {
    RETRY_LOCK.delete(userId);
  }
}

async function persistAndFlush(userId: string, locations: any[]) {
  const incoming = locations.map(l => makePoint(userId, l)).filter(Boolean) as DriverLocationPoint[];
  if (!incoming.length) return;
  const existing = await readQueue(userId);
  const byId = new Map(existing.map(p => [p.clientEventId, p]));
  for (const point of incoming) byId.set(point.clientEventId, point);
  const cutoff = Date.now() - MAX_AGE_MS;
  const bounded = [...byId.values()]
    .filter(p => p.capturedAtMs >= cutoff && p.capturedAtMs <= Date.now() + 2 * 60_000)
    .sort((a, b) => a.capturedAtMs - b.capturedAtMs)
    .slice(-MAX_POINTS);
  await saveQueue(userId, bounded);
  await flushDriverLocationQueue(userId);
}

if (!TaskManager.isTaskDefined(TASK)) {
  TaskManager.defineTask(TASK, async ({ data, error }: any) => {
    if (error || !data?.locations?.length) return;
    const { data: session } = await supabase.auth.getSession();
    const userId = session?.session?.user?.id;
    if (!userId) return;
    try {
      await persistAndFlush(userId, data.locations);
    } catch (e: any) {
      console.warn('[GAIA Driver] Offline location queue retained:', e?.message || e);
    }
  });
}

export async function startBackgroundTracking(): Promise<boolean> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return false;
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== 'granted') return false;
  const already = await Location.hasStartedLocationUpdatesAsync(TASK);
  if (already) return true;
  await Location.startLocationUpdatesAsync(TASK, {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: 20000,
    distanceInterval: 30,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'GAIA Driver',
      notificationBody: 'Tracking your location while you are online.',
      notificationColor: '#00ff88',
    },
  });
  return true;
}

export async function stopBackgroundTracking(): Promise<void> {
  try {
    const started = await Location.hasStartedLocationUpdatesAsync(TASK);
    if (started) await Location.stopLocationUpdatesAsync(TASK);
  } catch {}
}
