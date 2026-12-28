import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { supabase } from '../api/supabase';

const TASK = 'GAIA_DRIVER_LOCATION';

if (!TaskManager.isTaskDefined(TASK)) {
  TaskManager.defineTask(TASK, async ({ data, error }: any) => {
    if (error) return;
    if (!data?.locations?.length) return;
    const { data: session } = await supabase.auth.getSession();
    const userId = session?.session?.user?.id;
    if (!userId) return;

    for (const l of data.locations) {
      const recordedAt = new Date(l.timestamp).toISOString();
      const lat = Number(l.coords.latitude);
      const lon = Number(l.coords.longitude);
      const accuracy = l.coords.accuracy == null ? null : Number(l.coords.accuracy);
      const eventId = `${userId}:${Math.round(l.timestamp)}:${lat.toFixed(6)}:${lon.toFixed(6)}`;
      const { error: locationError } = await supabase.rpc('gaia_record_driver_location', {
        p_lat: lat,
        p_lon: lon,
        p_accuracy_m: accuracy,
        p_speed_kmh: l.coords.speed != null ? Number(l.coords.speed) * 3.6 : null,
        p_heading_deg: l.coords.heading != null ? Number(l.coords.heading) : null,
        p_recorded_at: recordedAt,
        p_client_event_id: eventId,
      });
      if (locationError) {
        // Never fall back to direct table writes; the server RPC is the authorization boundary.
        console.warn('[GAIA Driver] Location point rejected:', locationError.message);
      }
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
