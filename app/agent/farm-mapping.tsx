import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View, Text, StyleSheet, Pressable, Alert, ActivityIndicator, Modal, ScrollView, Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import MapView, {
  Marker, Polygon, Polyline,
  PROVIDER_GOOGLE, PROVIDER_DEFAULT,
  type Region,
} from 'react-native-maps';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { useTheme } from '../../src/theme';
import { useAuth } from '../../src/store/auth';
import { supabase } from '../../src/api/supabase';
import {
  P, polygonArea, polygonPerimeter, polygonCentroid,
  validatePolygon, toGeoJSON, parseBoundary, haversineDistance,
} from '../../src/utils/geo';
import { enqueueRpc, syncQueue, getQueuedRpcStatus } from '../../src/utils/offlineQueue';

const createEventUuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
  const r = Math.floor(Math.random() * 16);
  return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
});

const DRAFT_KEY = (f: string) => `farm_boundary_draft_${f}`;
const EVIDENCE_INTENT_KEY = (farmId: string) => `farm_boundary_evidence_intent_v1:${farmId}`;

type FarmEvidenceArgs = {
  p_farm_id: string;
  p_gps_lat: number;
  p_gps_lon: number;
  p_gps_accuracy_m: number;
  p_gps_captured_at: string;
  p_client_event_id: string;
};

/**
 * Persist the exact evidence payload before sending it. If the request reaches
 * the server but its response is lost, a retry must replay the same event ID
 * and GPS payload rather than manufacturing a second evidence event.
 */
async function getOrCreateEvidenceIntent(
  farmId: string,
  location: { latitude: number; longitude: number; accuracy: number; timestamp: number },
): Promise<FarmEvidenceArgs> {
  const key = EVIDENCE_INTENT_KEY(farmId);
  const raw = await AsyncStorage.getItem(key);
  if (raw) {
    try {
      const existing = JSON.parse(raw) as FarmEvidenceArgs;
      if (
        existing?.p_farm_id === farmId &&
        typeof existing.p_client_event_id === 'string' &&
        typeof existing.p_gps_captured_at === 'string'
      ) return existing;
    } catch {
      // Corrupt intent is not silently reused; replace it with a fresh capture.
    }
  }
  const intent: FarmEvidenceArgs = {
    p_farm_id: farmId,
    p_gps_lat: location.latitude,
    p_gps_lon: location.longitude,
    p_gps_accuracy_m: location.accuracy,
    p_gps_captured_at: new Date(location.timestamp).toISOString(),
    p_client_event_id: createEventUuid(),
  };
  await AsyncStorage.setItem(key, JSON.stringify(intent));
  return intent;
}

async function clearEvidenceIntent(farmId: string) {
  await AsyncStorage.removeItem(EVIDENCE_INTENT_KEY(farmId));
}
type MapType = 'satellite' | 'hybrid' | 'terrain' | 'standard';
type SyncStatus = 'live' | 'pending' | 'syncing' | 'failed';
type Mode = 'walk' | 'draw' | 'manual';
type SheetTab = 'boundary' | 'gps' | 'intelligence';

// Platform-aware provider: Apple Maps on iOS, Google Maps on Android
const MAP_PROVIDER = Platform.OS === 'android' ? PROVIDER_GOOGLE : PROVIDER_DEFAULT;

// react-native-maps mapType map — iOS Apple Maps has no 'terrain', fall back to hybrid
function nativeMapType(t: MapType): any {
  if (Platform.OS === 'ios') {
    if (t === 'terrain') return 'hybrid';
    return t;  // standard | satellite | hybrid all valid on Apple Maps
  }
  return t;  // Android Google Maps supports all four
}

const MAP_MODES: { id: MapType; icon: string; label: string }[] = [
  { id: 'satellite', icon: '🛰️', label: 'Sat' },
  { id: 'hybrid',    icon: '🗺️', label: 'Hybrid' },
  { id: 'terrain',   icon: '⛰️', label: 'Terrain' },
  { id: 'standard',  icon: '📍', label: 'Street' },
];
const SYNC_COLORS: Record<SyncStatus, string> = { live: '#00ff88', pending: '#ffb300', syncing: '#3b82f6', failed: '#ff3b5c' };
const MODE_INFO: Record<Mode, { icon: string; label: string; hint: string }> = {
  walk:   { icon: '🚶', label: 'Walk',   hint: 'GPS auto-captures every 5m you move' },
  draw:   { icon: '✏️', label: 'Draw',   hint: 'Drag a finger on the map to trace the boundary' },
  manual: { icon: '📍', label: 'Manual', hint: 'Tap the map to add a vertex' },
};

function gpsTier(m: number | null) {
  if (m == null) return { color: '#8899a6', label: 'NO SIGNAL', short: '—', status: 'none' as const };
  if (m <= 10)   return { color: '#00ff88', label: 'EXCELLENT', short: `±${Math.round(m)}m`, status: 'good' as const };
  if (m <= 20)   return { color: '#ffb300', label: 'GOOD',      short: `±${Math.round(m)}m`, status: 'ok' as const };
  return           { color: '#ff3b5c', label: 'POOR',          short: `±${Math.round(m)}m`, status: 'poor' as const };
}

export default function FarmMapping() {
  const router = useRouter();
  const params = useLocalSearchParams<{ farmerId?: string; farmId?: string }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const user = useAuth((s: any) => s.user);
  const mapRef = useRef<MapView>(null);
  const hasCenteredRef = useRef(false);

  // ─── Core boundary ───
  const [points, setPoints] = useState<P[]>([]);
  const [redoStack, setRedoStack] = useState<P[]>([]);
  const [mapType, setMapType] = useState<MapType>('satellite');
  const [mode, setMode] = useState<Mode>('manual');
  const [walkRunning, setWalkRunning] = useState(false);
  const [boundaryLocked, setBoundaryLocked] = useState(false);
  const [serverBoundaryStatus, setServerBoundaryStatus] = useState<string>('not_submitted');
  const [boundaryVisible, setBoundaryVisible] = useState(true);
  const [removeMode, setRemoveMode] = useState(false);
  const lastWalkRef = useRef<P | null>(null);
  const lastDrawRef = useRef<P | null>(null);
  const lastMarkerTapRef = useRef(0);

  // ─── Location ───
  const [liveLocation, setLiveLocation] = useState<{ latitude: number; longitude: number; accuracy: number; timestamp: number } | null>(null);
  const [locating, setLocating] = useState(true);
  const watchSubRef = useRef<Location.LocationSubscription | null>(null);
  const [accuracyHistory, setAccuracyHistory] = useState<number[]>([]);

  // ─── Region (for react-native-maps) ───
  const [region, setRegion] = useState<Region>({
    latitude: 9.0765,
    longitude: 8.6753,
    latitudeDelta: 0.005,
    longitudeDelta: 0.005,
  });

  // ─── Persistence ───
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('live');
  const [savedSignature, setSavedSignature] = useState('');
  const [farmerCard, setFarmerCard] = useState<any>(null);
  const [overlap, setOverlap] = useState<any>(null);
  const [versions, setVersions] = useState<any[]>([]);
  const [evidenceReconciliation, setEvidenceReconciliation] = useState<{ loading: boolean; label: string; detail: string; checkedAt: string | null; }>({ loading: true, label: 'Checking evidence state', detail: 'Reading authoritative farm and evidence records.', checkedAt: null });

  const reconcileFarmEvidence = useCallback(async () => {
    if (!params.farmId || !user?.id) {
      setEvidenceReconciliation({ loading: false, label: 'Boundary mapping only', detail: 'No specific farm record is attached to this mapping session.', checkedAt: new Date().toISOString() });
      return;
    }
    setEvidenceReconciliation(prev => ({ ...prev, loading: true }));
    try {
      const [{ data: farm, error: farmError }, { data: events, error: eventsError }, rawIntent, queued] = await Promise.all([
        supabase.from('farmer_farms').select('id,polygon_geojson,boundary_status,boundary_submitted_at,boundary_verified_at,boundary_rejection_reason,gps_accuracy_m').eq('id', params.farmId).maybeSingle(),
        supabase.from('gaia_farm_boundary_events').select('id,event_type,status,created_at,client_event_id,notes').eq('farm_id', params.farmId).order('created_at', { ascending: false }).limit(1),
        AsyncStorage.getItem(EVIDENCE_INTENT_KEY(params.farmId)),
        getQueuedRpcStatus('agent_submit_farm_boundary_evidence', params.farmId),
      ]);
      if (farmError) throw farmError;
      if (eventsError) throw eventsError;
      if (!farm) throw new Error('Farm record is not visible to this agent account.');
      const latest = Array.isArray(events) ? events[0] : null;
      let intent: FarmEvidenceArgs | null = null;
      if (rawIntent) { try { intent = JSON.parse(rawIntent) as FarmEvidenceArgs; } catch { /* preserve malformed intent */ } }
      setServerBoundaryStatus(farm.boundary_status || 'not_submitted');
      if (farm.boundary_status === 'approved') setBoundaryLocked(true);
      else if (serverBoundaryStatus === 'approved') setBoundaryLocked(false);
      const polygonSaved = !!farm.polygon_geojson;
      let label = 'Boundary not submitted';
      let detail = polygonSaved ? 'Polygon is saved, but no server-accepted GPS evidence event is visible.' : 'No saved polygon or accepted GPS evidence is visible.';
      if (farm.boundary_status === 'approved') {
        label = 'Ministry approved';
        detail = 'Server farm record confirms approval' + (farm.boundary_verified_at ? ' at ' + new Date(farm.boundary_verified_at).toLocaleString() : '') + '.';
      } else if (farm.boundary_status === 'rejected') {
        label = 'Evidence rejected';
        detail = farm.boundary_rejection_reason || latest?.notes || 'Ministry rejected the submitted boundary. Review the reason before resubmission.';
      } else if (farm.boundary_status === 'invalidated') {
        label = 'Boundary invalidated · fresh evidence required';
        detail = latest?.notes || 'Ministry revoked the previous approval. Update the geometry if required, capture fresh GPS evidence and submit for review.';
      } else if (farm.boundary_status === 'pending' && latest) {
        label = 'Server accepted · Ministry review pending';
        detail = latest.event_type + ' evidence recorded ' + new Date(latest.created_at).toLocaleString() + (latest.client_event_id ? ' · Event ' + latest.client_event_id.slice(0, 8) : '') + '.';
      } else if (queued.pending) {
        label = 'Evidence queued on this device';
        detail = queued.pending + ' queued operation(s). This is not server acceptance; synchronization is still required.';
      } else if (intent) {
        label = 'GPS evidence captured locally · retry required';
        detail = 'A persisted evidence intent exists, but no matching server event or queued operation is visible.';
      } else if (polygonSaved) {
        label = 'Polygon saved · GPS evidence missing';
        detail = 'Geometry exists on the server, but evidence submission is not confirmed.';
      }
      setEvidenceReconciliation({ loading: false, label, detail, checkedAt: new Date().toISOString() });
    } catch (error: any) {
      setEvidenceReconciliation({ loading: false, label: 'Evidence state unavailable', detail: String(error?.message || error || 'Could not reconcile farm evidence.'), checkedAt: new Date().toISOString() });
    }
  }, [params.farmId, user?.id, serverBoundaryStatus]);

  // ─── UI state ───
  const [satOpen, setSatOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState<SheetTab>('boundary');
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);

  // ─── Derived ───
  const area = useMemo(() => polygonArea(points), [points]);
  const perimeter = useMemo(() => polygonPerimeter(points), [points]);
  const centroid = useMemo(() => polygonCentroid(points), [points]);
  const gps = useMemo(() => gpsTier(liveLocation?.accuracy ?? null), [liveLocation]);
  const areaUncertaintyHa = useMemo(() => (!liveLocation || perimeter <= 0) ? null : (perimeter * liveLocation.accuracy) / 10000, [perimeter, liveLocation]);
  const signature = useMemo(() => JSON.stringify(points), [points]);
  const hasUnsaved = useMemo(() => signature !== savedSignature && points.length > 0, [signature, savedSignature, points.length]);

  const mappingStatus = useMemo(() => {
    if (points.length === 0) return 'Not started';
    if (points.length < 3) return 'In progress';
    if (!hasUnsaved) return 'Complete';
    return 'Ready to save';
  }, [points.length, hasUnsaved]);

  // ─── Network ───
  useEffect(() => {
    let mounted = true;
    const syncWhenOnline = async (connected: boolean | null) => {
      if (!connected) {
        if (mounted) setSyncStatus('pending');
        return;
      }
      try {
        await syncQueue();
        await reconcileFarmEvidence();
      } catch (error) {
        console.warn('[farm-boundary] offline evidence sync deferred:', error);
      }
    };
    const unsub = NetInfo.addEventListener(state => {
      const connected = !!state.isConnected;
      if (mounted) setIsOnline(connected);
      void syncWhenOnline(state.isConnected);
    });
    void NetInfo.fetch().then(state => syncWhenOnline(state.isConnected)).catch(() => {});
    return () => { mounted = false; unsub(); };
  }, [reconcileFarmEvidence]);

  useEffect(() => {
    void reconcileFarmEvidence();
  }, [reconcileFarmEvidence]);

  useEffect(() => {
    if (saving) return;
    if (!isOnline) setSyncStatus('pending');
    else if (hasUnsaved) setSyncStatus('pending');
    else setSyncStatus('live');
  }, [hasUnsaved, isOnline, saving]);

  // ─── Farmer card + saved boundary + draft ───
  useEffect(() => {
    (async () => {
      if (!params.farmerId) { setLoading(false); return; }
      try {
        const { data } = await supabase.rpc('get_farmer_card', { p_farmer_id: params.farmerId });
        if (data) setFarmerCard(data);
      } catch {}
      // Load farms-specific polygon if farmId provided, else primary
      try {
        if (params.farmId) {
          const { data } = await supabase.from('farmer_farms')
            .select('polygon_geojson,boundary_status').eq('id', params.farmId).maybeSingle();
          if (data) {
            setServerBoundaryStatus(data.boundary_status || 'not_submitted');
            if (data.boundary_status === 'approved') setBoundaryLocked(true);
            const parsed = parseBoundary(data.polygon_geojson);
            if (parsed.length > 0) { setPoints(parsed); setSavedSignature(JSON.stringify(parsed)); }
          }
        } else {
          const { data } = await supabase.rpc('get_farm_polygon', { p_farmer_id: params.farmerId });
          if (data?.geojson) {
            const parsed = parseBoundary(data.geojson);
            if (parsed.length > 0) { setPoints(parsed); setSavedSignature(JSON.stringify(parsed)); }
          }
        }
      } catch {}
      try {
        const raw = await AsyncStorage.getItem(DRAFT_KEY(params.farmerId));
        if (raw) {
          const draft = parseBoundary(raw);
          if (draft.length > 0) {
            Alert.alert('Restore draft?', `${draft.length} points from earlier.`, [
              { text: 'Discard', style: 'destructive', onPress: () => AsyncStorage.removeItem(DRAFT_KEY(params.farmerId!)) },
              { text: 'Restore', onPress: () => setPoints(draft) },
            ]);
          }
        }
      } catch {}
      setLoading(false);
    })();
  }, [params.farmerId, params.farmId]);

  // ─── GPS watch ───
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') { Alert.alert('Location needed'); setLocating(false); return; }
        const first = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        if (cancelled) return;
        setLiveLocation({
          latitude: first.coords.latitude, longitude: first.coords.longitude,
          accuracy: first.coords.accuracy ?? 0, timestamp: first.timestamp,
        });
        const sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: 2000, distanceInterval: 1 },
          (loc) => {
            if (cancelled) return;
            const acc = loc.coords.accuracy ?? 0;
            setLiveLocation({ latitude: loc.coords.latitude, longitude: loc.coords.longitude, accuracy: acc, timestamp: loc.timestamp });
            if (acc > 0 && Number.isFinite(acc)) setAccuracyHistory(prev => [...prev, acc].slice(-30));
          },
        );
        watchSubRef.current = sub;
      } catch (e: any) { console.warn('GPS error:', e); }
      finally { if (!cancelled) setLocating(false); }
    })();
    return () => { cancelled = true; watchSubRef.current?.remove(); watchSubRef.current = null; };
  }, []);

  // ─── First-time recenter to live GPS ───
  useEffect(() => {
    if (liveLocation && !hasCenteredRef.current && mapRef.current) {
      mapRef.current.animateToRegion({
        latitude: liveLocation.latitude,
        longitude: liveLocation.longitude,
        latitudeDelta: 0.003,
        longitudeDelta: 0.003,
      }, 500);
      hasCenteredRef.current = true;
    }
  }, [liveLocation]);

  // ─── WALK auto-capture ───
  useEffect(() => {
    if (mode !== 'walk' || !walkRunning || !liveLocation || boundaryLocked) return;
    if (lastWalkRef.current) {
      const d = haversineDistance(lastWalkRef.current, liveLocation as any);
      if (d < 5) return;
    }
    const coord = { latitude: liveLocation.latitude, longitude: liveLocation.longitude };
    setPoints(prev => [...prev, coord]);
    lastWalkRef.current = coord;
  }, [liveLocation, mode, walkRunning, boundaryLocked]);

  // ─── Draft autosave ───
  useEffect(() => {
    if (!params.farmerId || points.length === 0) return;
    const t = setTimeout(() => {
      AsyncStorage.setItem(DRAFT_KEY(params.farmerId!), JSON.stringify(points)).catch(() => {});
    }, 1000);
    return () => clearTimeout(t);
  }, [points, params.farmerId]);

  // ─── Handlers ───
  const pushPoint = useCallback((coord: P) => {
    if (boundaryLocked) return;
    setPoints(prev => [...prev, coord]);
    setRedoStack([]);
  }, [boundaryLocked]);

  const removePoint = useCallback((idx: number) => {
    if (boundaryLocked) return;
    Alert.alert(`Remove point ${idx + 1}?`, '', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => {
        setPoints(prev => prev.filter((_, i) => i !== idx));
        setRemoveMode(false);
      }},
    ]);
  }, [boundaryLocked]);

  // ─── Map gesture handlers ───
  const onMapPress = useCallback((e: any) => {
    // ignore if user just tapped a marker
    if (Date.now() - lastMarkerTapRef.current < 250) return;
    if (mode !== 'manual' || removeMode || boundaryLocked) return;
    const { latitude, longitude } = e.nativeEvent.coordinate;
    pushPoint({ latitude, longitude });
  }, [mode, removeMode, boundaryLocked, pushPoint]);

  const onPanDrag = useCallback((e: any) => {
    if (mode !== 'draw' || boundaryLocked) return;
    const coord = e.nativeEvent?.coordinate;
    if (!coord) return;
    if (lastDrawRef.current) {
      const d = haversineDistance(lastDrawRef.current, { latitude: coord.latitude, longitude: coord.longitude });
      if (d < 5) return;
    }
    lastDrawRef.current = { latitude: coord.latitude, longitude: coord.longitude };
    pushPoint({ latitude: coord.latitude, longitude: coord.longitude });
  }, [mode, boundaryLocked, pushPoint]);

  const addAtMe = () => {
    if (!liveLocation) return Alert.alert('Waiting for GPS');
    if (liveLocation.accuracy > 20) {
      Alert.alert('Poor GPS', `${gps.short}. Continue?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Continue', onPress: () => pushPoint({ latitude: liveLocation.latitude, longitude: liveLocation.longitude }) },
      ]);
      return;
    }
    pushPoint({ latitude: liveLocation.latitude, longitude: liveLocation.longitude });
  };

  const undo = () => {
    if (!points.length || boundaryLocked) return;
    const last = points[points.length - 1];
    setPoints(prev => prev.slice(0, -1));
    setRedoStack(prev => [...prev, last]);
  };

  const redo = () => {
    if (!redoStack.length || boundaryLocked) return;
    const c = redoStack[redoStack.length - 1];
    setRedoStack(prev => prev.slice(0, -1));
    setPoints(prev => [...prev, c]);
  };

  const clearAll = () => {
    if (boundaryLocked) return;
    Alert.alert('Clear boundary?', 'Removes every point.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => {
        setPoints([]); setRedoStack([]);
        if (params.farmerId) AsyncStorage.removeItem(DRAFT_KEY(params.farmerId));
      }},
    ]);
  };

  const closePolygon = () => {
    if (points.length < 3) return Alert.alert('Need 3+ points');
    const gap = haversineDistance(points[0], points[points.length - 1]);
    if (gap < 2) return Alert.alert('Already closed');
    setPoints(prev => { const c = [...prev]; c[c.length - 1] = prev[0]; return c; });
  };

  const saveDraft = async () => {
    if (!params.farmerId) return;
    await AsyncStorage.setItem(DRAFT_KEY(params.farmerId), JSON.stringify(points));
    Alert.alert('Draft saved');
  };

  const checkOverlap = async (poly: P[]) => {
    if (poly.length < 3 || !params.farmerId) return;
    try {
      const geojson = toGeoJSON(poly);
      if (!geojson) return;
      const { data } = await supabase.rpc('check_polygon_overlap', { p_farmer_id: params.farmerId, p_polygon: geojson });
      setOverlap(data);
    } catch { setOverlap(null); }
  };

  const loadVersions = async () => {
    if (!params.farmerId) return;
    try {
      const { data } = await supabase.rpc('get_farm_polygon_versions', { p_farmer_id: params.farmerId });
      if (Array.isArray(data)) setVersions(data);
    } catch {}
  };

  const buildReport = () => {
    const errors: string[] = [];
    const warnings: string[] = [];
    if (points.length < 3) errors.push(`Only ${points.length} points — need at least 3`);
    else { const v = validatePolygon(points); if (v) errors.push(v); }
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        if (haversineDistance(points[i], points[j]) < 0.5) warnings.push(`Points ${i + 1} & ${j + 1} within 0.5m`);
      }
    }
    if (!liveLocation) warnings.push('No live GPS — manual placement only');
    else if (liveLocation.accuracy > 20) warnings.push(`GPS ${gps.short} — boundaries may be off 20m+`);
    for (const p of points) {
      if (!Number.isFinite(p.latitude) || !Number.isFinite(p.longitude) || Math.abs(p.latitude) > 90 || Math.abs(p.longitude) > 180) {
        errors.push('Invalid coordinate'); break;
      }
    }
    const closingGap = points.length >= 3 ? haversineDistance(points[0], points[points.length - 1]) : 0;
    return { valid: errors.length === 0, errors, warnings, area, perimeter, vertices: points.length, centroid, closingGap, gpsStatus: gps.status, gpsShort: gps.short };
  };

  const doSave = async () => {
    if (!params.farmerId) return;
    if (serverBoundaryStatus === 'approved') {
      Alert.alert('Approved boundary locked', 'Only Ministry administrators can invalidate an approved boundary before geometry changes.');
      return;
    }
    setSaving(true); setSyncStatus('syncing');
    try {
      const geojson = toGeoJSON(points);
      if (!geojson) throw new Error('Could not build polygon');
      await checkOverlap(points);
      try {
        // If a specific farmId is passed, save via farmer_farms RPC
        if (params.farmId) {
          const { error } = await supabase.rpc('agent_save_farm_polygon', {
            p_farmer_id: params.farmerId,
            p_farm_id: params.farmId,
            p_polygon_geojson: geojson,
            p_area_hectares: area,
            p_perimeter_meters: perimeter,
            p_vertices_count: points.length,
            p_centroid_lat: centroid.latitude,
            p_centroid_lon: centroid.longitude,
            p_is_primary: false,
          });
          if (error) throw error;
          // Boundary geometry is not verification. Submit a separate GPS evidence event;
          // Ministry approval is required before this farm can appear as verified on the national map.
        } else {
          const { error } = await supabase.rpc('update_farm_polygon', {
            p_farmer_id: params.farmerId, p_polygon: geojson, p_area: area,
            p_centroid_lat: centroid.latitude, p_centroid_lon: centroid.longitude,
            p_perimeter: perimeter, p_vertices: points.length,
          });
          if (error) throw error;
        }
      } catch (e: any) {
        const isNetwork = /network|fetch|Failed|timeout/i.test(e.message || '');
        if (isNetwork) {
          if (params.farmId) {
            await enqueueRpc('agent_save_farm_polygon', {
              p_farmer_id: params.farmerId,
              p_farm_id: params.farmId,
              p_polygon_geojson: geojson,
              p_area_hectares: area,
              p_perimeter_meters: perimeter,
              p_vertices_count: points.length,
              p_centroid_lat: centroid.latitude,
              p_centroid_lon: centroid.longitude,
              p_is_primary: false,
            });
            if (liveLocation && liveLocation.accuracy > 0 && liveLocation.accuracy <= 20) {
              const evidenceArgs = await getOrCreateEvidenceIntent(params.farmId, liveLocation);
              await enqueueRpc('agent_submit_farm_boundary_evidence', evidenceArgs);
            }
          } else {
            await enqueueRpc('update_farm_polygon', {
              p_farmer_id: params.farmerId,
              p_polygon: geojson,
              p_area: area,
              p_centroid_lat: centroid.latitude,
              p_centroid_lon: centroid.longitude,
              p_perimeter: perimeter,
              p_vertices: points.length,
            });
          }
          await AsyncStorage.removeItem(DRAFT_KEY(params.farmerId));
          setVerifyOpen(false); setSyncStatus('pending');
          Alert.alert('Saved offline', 'Will sync when online.');
          router.back();
          return;
        }
        throw e;
      }
      let verificationMessage = 'Boundary geometry saved. Ministry verification is still required.';
      let evidenceQueued = false;
      let evidenceConfirmed = !params.farmId;
      if (params.farmId && liveLocation && liveLocation.accuracy > 0 && liveLocation.accuracy <= 20) {
        const evidenceArgs = await getOrCreateEvidenceIntent(params.farmId, liveLocation);
        try {
          const { data: evidence, error: evidenceError } = await supabase.rpc('agent_submit_farm_boundary_evidence', evidenceArgs);
          if (evidenceError) throw evidenceError;
          if (evidence?.ok === true && typeof evidence?.event_id === 'string') {
            evidenceConfirmed = true;
            await clearEvidenceIntent(params.farmId);
            verificationMessage = 'Evidence submitted. Farm status: PENDING MINISTRY REVIEW.';
          } else {
            verificationMessage = 'Boundary saved, but the server did not confirm evidence submission. Retry evidence capture.';
          }
        } catch (evidenceFailure: any) {
          const message = String(evidenceFailure?.message || evidenceFailure || 'Unknown error');
          const isNetwork = /network|fetch|failed|timeout|offline|connection/i.test(message);
          if (isNetwork) {
            try {
              await enqueueRpc('agent_submit_farm_boundary_evidence', evidenceArgs);
              evidenceQueued = true;
              verificationMessage = 'Boundary saved. GPS evidence is safely queued and will sync when connectivity returns. Ministry review is still required.';
            } catch (queueFailure: any) {
              verificationMessage = 'Boundary saved, but GPS evidence could not be queued on this device: ' +
                String(queueFailure?.message || queueFailure) + '. Keep this screen open and retry evidence submission when possible.';
            }
          } else {
            // A definitive server rejection means this payload will not be
            // accepted on replay. Clear it so the next attempt captures fresh GPS.
            await clearEvidenceIntent(params.farmId);
            verificationMessage = 'Boundary saved, but GPS evidence was rejected: ' + message + '. Correct the issue and capture fresh GPS.';
          }
        }
      } else if (params.farmId) {
        verificationMessage = 'Boundary saved, but GPS accuracy is not sufficient. Capture GPS at 20m accuracy or better and resubmit.';
      }
      await AsyncStorage.removeItem(DRAFT_KEY(params.farmerId));
      setSavedSignature(JSON.stringify(points));
      const evidenceComplete = evidenceConfirmed || evidenceQueued || !params.farmId;
      setVerifyOpen(!evidenceComplete);
      setSyncStatus(evidenceQueued ? 'pending' : evidenceComplete ? 'live' : 'failed');
      await reconcileFarmEvidence();
      Alert.alert(
        evidenceComplete ? 'Boundary saved' : 'GPS evidence still required',
        `${area.toFixed(2)} ha · ${perimeter.toFixed(0)} m · ${points.length} vertices\n\n${verificationMessage}`,
        evidenceComplete
          ? [{ text: 'OK', onPress: () => router.back() }]
          : [{ text: 'KEEP WORKING', style: 'cancel' }],
      );
    } catch (e: any) {
      setSyncStatus('failed'); Alert.alert('Save failed', e.message);
    } finally { setSaving(false); }
  };

  // ─── Recenter / zoom via MapView ref ───
  const recenter = () => {
    if (liveLocation && mapRef.current) {
      mapRef.current.animateToRegion({
        latitude: liveLocation.latitude,
        longitude: liveLocation.longitude,
        latitudeDelta: 0.003,
        longitudeDelta: 0.003,
      }, 400);
    }
  };
  const zoomIn = () => {
    if (mapRef.current) {
      mapRef.current.animateToRegion({
        ...region,
        latitudeDelta: Math.max(region.latitudeDelta / 2, 0.0005),
        longitudeDelta: Math.max(region.longitudeDelta / 2, 0.0005),
      }, 200);
    }
  };
  const zoomOut = () => {
    if (mapRef.current) {
      mapRef.current.animateToRegion({
        ...region,
        latitudeDelta: region.latitudeDelta * 2,
        longitudeDelta: region.longitudeDelta * 2,
      }, 200);
    }
  };

  const handleBack = () => {
    if (hasUnsaved) {
      Alert.alert('Unsaved boundary', 'Leave without saving?', [
        { text: 'Stay', style: 'cancel' },
        { text: 'Leave', style: 'destructive', onPress: () => router.back() },
      ]);
    } else router.back();
  };

  if (loading) return <View style={styles.center}><ActivityIndicator color={palette.neon} size="large" /></View>;

  const report = verifyOpen ? buildReport() : null;
  const farmName = farmerCard?.unique_farmer_id ? `Farm ${farmerCard.unique_farmer_id.slice(-6)}` : 'Farm Boundary';
  const farmerName = farmerCard?.full_name || 'Farmer';

  // Coords to render: strip duplicate closing point (Polygon auto-closes)
  const renderCoords = (points.length >= 3
    && points[0].latitude === points[points.length - 1].latitude
    && points[0].longitude === points[points.length - 1].longitude)
    ? points.slice(0, -1)
    : points;

  return (
    <View style={styles.container}>
      {/* HEADER */}
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Pressable onPress={handleBack} hitSlop={10}><Text style={styles.backBtn}>‹</Text></Pressable>
          <View style={{ flex: 1, marginLeft: 8 }}>
            <Text style={styles.farmName} numberOfLines={1}>{farmName}</Text>
            <Text style={styles.farmerName} numberOfLines={1}>Farmer: {farmerName}</Text>
          </View>
          <View style={styles.headerRight}>
            <View style={[styles.gpsPill, { borderColor: gps.color }]}>
              <View style={[styles.dot, { backgroundColor: gps.color }]} />
              <Text style={[styles.gpsPillTxt, { color: gps.color }]}>{gps.short}</Text>
            </View>
            <Pressable onPress={() => setSettingsOpen(true)} style={styles.settingsBtn} hitSlop={6}>
              <Text style={styles.settingsIcon}>⚙</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* MAP — native Apple Maps (iOS) / Google Maps (Android) */}
      <View style={styles.mapArea}>
        <MapView
          ref={mapRef}
          provider={MAP_PROVIDER}
          style={StyleSheet.absoluteFill}
          initialRegion={region}
          mapType={nativeMapType(mapType)}
          onRegionChangeComplete={(r) => setRegion(r)}
          onPress={onMapPress}
          onPanDrag={onPanDrag}
          showsUserLocation={false}
          showsMyLocationButton={false}
          showsCompass={false}
          showsScale={false}
          toolbarEnabled={false}
          pitchEnabled={false}
          rotateEnabled
          scrollEnabled
          zoomEnabled
          moveOnMarkerPress={false}
        >
          {/* Boundary: Polyline preview for 2 pts, Polygon for 3+ */}
          {boundaryVisible && renderCoords.length >= 3 ? (
            <Polygon
              coordinates={renderCoords}
              strokeColor={boundaryLocked ? '#3b82f6' : '#00ff88'}
              fillColor="rgba(0,255,136,0.18)"
              strokeWidth={3}
            />
          ) : boundaryVisible && renderCoords.length === 2 ? (
            <Polyline
              coordinates={renderCoords}
              strokeColor="#ffb300"
              strokeWidth={3}
            />
          ) : null}

          {/* Vertices */}
          {renderCoords.map((p, i) => (
            <Marker
              key={`pt-${i}`}
              coordinate={p}
              anchor={{ x: 0.5, y: 0.5 }}
              draggable={mode === 'manual' && !removeMode && !boundaryLocked}
              onDragEnd={(e) => {
                if (boundaryLocked) return;
                const { latitude, longitude } = e.nativeEvent.coordinate;
                setPoints(prev => prev.map((pt, idx) => idx === i ? { latitude, longitude } : pt));
              }}
              onPress={(e) => {
                e.stopPropagation?.();
                lastMarkerTapRef.current = Date.now();
                if (removeMode) removePoint(i);
              }}
            >
              <View style={{
                width: 26, height: 26, borderRadius: 13,
                backgroundColor: removeMode ? '#ff3b5c' : boundaryLocked ? '#3b82f6' : '#00ff88',
                borderWidth: 2, borderColor: '#000',
                alignItems: 'center', justifyContent: 'center',
                shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.5, shadowRadius: 2, elevation: 4,
              }}>
                <Text style={{ fontSize: 11, fontWeight: '900', color: removeMode ? '#fff' : '#000' }}>
                  {i + 1}
                </Text>
              </View>
            </Marker>
          ))}

          {/* Live location dot */}
          {liveLocation && (
            <Marker
              coordinate={{ latitude: liveLocation.latitude, longitude: liveLocation.longitude }}
              anchor={{ x: 0.5, y: 0.5 }}
              tracksViewChanges={false}
            >
              <View style={{
                width: 26, height: 26, borderRadius: 13,
                backgroundColor: gps.color + '40',
                borderWidth: 2, borderColor: gps.color,
                alignItems: 'center', justifyContent: 'center',
              }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: gps.color }} />
              </View>
            </Marker>
          )}
        </MapView>

        {/* INTELLIGENCE CARD */}
        <View style={styles.intelCard} pointerEvents="box-none">
          <View style={styles.intelRow}>
            <View style={styles.intelCell}><Text style={styles.intelVal}>{area > 0 ? area.toFixed(2) : '0.00'}</Text><Text style={styles.intelLbl}>HECTARES</Text></View>
            <View style={styles.intelDivider} />
            <View style={styles.intelCell}><Text style={styles.intelVal}>{points.length}</Text><Text style={styles.intelLbl}>POINTS</Text></View>
            <View style={styles.intelDivider} />
            <View style={styles.intelCell}><Text style={[styles.intelVal, { color: gps.color }]}>{gps.short}</Text><Text style={styles.intelLbl}>ACCURACY</Text></View>
          </View>
          <View style={styles.intelMeta}>
            <Text style={styles.intelMetaTxt}>{mappingStatus}</Text>
            <Text style={styles.intelMetaDot}>·</Text>
            <View style={[styles.dot, { backgroundColor: SYNC_COLORS[syncStatus], width: 5, height: 5 }]} />
            <Text style={[styles.intelMetaTxt, { color: SYNC_COLORS[syncStatus] }]}>
              {syncStatus === 'live' ? 'Synced' : syncStatus === 'pending' ? 'Offline' : syncStatus === 'syncing' ? 'Syncing' : 'Failed'}
            </Text>
            <Text style={styles.attribTxt}>· {Platform.OS === 'ios' ? 'Apple Maps' : 'Google Maps'}</Text>
          </View>
          {params.farmId ? (
            <View style={{ marginTop: 7, paddingTop: 7, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)' }}>
              <Text style={{ color: palette.neon, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 }}>
                {evidenceReconciliation.loading ? 'RECONCILING FARM EVIDENCE…' : evidenceReconciliation.label.toUpperCase()}
              </Text>
              <Text style={{ color: '#ccc', fontSize: 9, lineHeight: 13, marginTop: 3 }}>{evidenceReconciliation.detail}</Text>
              {evidenceReconciliation.checkedAt ? <Text style={{ color: '#777', fontSize: 8, marginTop: 2 }}>SERVER CHECK · {new Date(evidenceReconciliation.checkedAt).toLocaleTimeString()}</Text> : null}
            </View>
          ) : null}
        </View>

        {/* CONTROLS */}
        <View style={styles.ctrlRail}>
          <Pressable onPress={() => setSatOpen(v => !v)} style={styles.ctrlBtn}>
            <Text style={styles.ctrlIcon}>{MAP_MODES.find(m => m.id === mapType)?.icon}</Text>
          </Pressable>
          <Pressable onPress={recenter} style={styles.ctrlBtn}><Text style={styles.ctrlIcon}>◎</Text></Pressable>
          <Pressable onPress={zoomIn} style={styles.ctrlBtn}><Text style={styles.ctrlIcon}>＋</Text></Pressable>
          <Pressable onPress={zoomOut} style={styles.ctrlBtn}><Text style={styles.ctrlIcon}>－</Text></Pressable>
          <Pressable onPress={() => setBoundaryVisible(v => !v)} style={[styles.ctrlBtn, !boundaryVisible && styles.ctrlBtnOff]}>
            <Text style={styles.ctrlIcon}>{boundaryVisible ? '👁' : '◌'}</Text>
          </Pressable>
        </View>

        {satOpen ? (
          <View style={styles.satMenu}>
            {MAP_MODES.map(m => (
              <Pressable key={m.id} onPress={() => { setMapType(m.id); setSatOpen(false); }}
                style={[styles.satItem, mapType === m.id && { backgroundColor: 'rgba(0,255,136,0.15)' }]}>
                <Text style={styles.satItemIcon}>{m.icon}</Text>
                <Text style={[styles.satItemLbl, mapType === m.id && { color: '#00ff88' }]}>{m.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {/* MODE SELECTOR */}
        <View style={styles.modeFloat}>
          {(['walk', 'draw', 'manual'] as Mode[]).map(m => (
            <Pressable key={m} onPress={() => {
              setMode(m); setRemoveMode(false);
              lastDrawRef.current = null;
              if (m !== 'walk') { setWalkRunning(false); lastWalkRef.current = null; }
            }} style={[styles.modeBtn, mode === m && styles.modeBtnOn]}>
              <Text style={styles.modeIcon}>{MODE_INFO[m].icon}</Text>
              <Text style={[styles.modeLbl, mode === m && { color: '#000' }]}>{MODE_INFO[m].label}</Text>
            </Pressable>
          ))}
        </View>

        {mode === 'walk' ? (
          <Pressable onPress={() => { setWalkRunning(r => !r); lastWalkRef.current = null; }}
            style={[styles.walkCta, walkRunning && { backgroundColor: '#ff3b5c' }]}>
            <Text style={[styles.walkCtaTxt, walkRunning && { color: '#fff' }]}>
              {walkRunning ? '⏸ STOP WALK' : '▶ START WALK'}
            </Text>
          </Pressable>
        ) : mode === 'manual' ? (
          <Pressable onPress={addAtMe} style={styles.atMeBtn}>
            <Text style={styles.atMeTxt}>＋ ADD AT ME</Text>
          </Pressable>
        ) : null}

        {removeMode ? (
          <View style={styles.removeBanner}>
            <Text style={styles.removeBannerTxt}>Tap a marker to remove · tap EDIT again to exit</Text>
          </View>
        ) : null}

        {!liveLocation && locating ? (
          <View style={styles.gpsOverlay}><ActivityIndicator color={palette.neon} /><Text style={styles.gpsOverlayTxt}>Acquiring GPS…</Text></View>
        ) : null}

        {/* BOTTOM SHEET */}
        <View style={[styles.sheet, { height: sheetExpanded ? 280 : 56 }]}>
          <Pressable onPress={() => setSheetExpanded(v => !v)} style={styles.sheetHandle}>
            <View style={styles.sheetHandleBar} />
          </Pressable>
          <View style={styles.sheetTabs}>
            {(['boundary', 'gps', 'intelligence'] as SheetTab[]).map(t => (
              <Pressable key={t} onPress={() => { setSheetTab(t); if (!sheetExpanded) setSheetExpanded(true); }}
                style={[styles.sheetTab, sheetTab === t && styles.sheetTabOn]}>
                <Text style={[styles.sheetTabTxt, sheetTab === t && { color: '#000' }]}>
                  {t === 'boundary' ? 'BOUNDARY' : t === 'gps' ? 'GPS' : 'INTEL'}
                </Text>
              </Pressable>
            ))}
          </View>
          {sheetExpanded ? (
            <ScrollView style={styles.sheetBody} contentContainerStyle={{ padding: 12, paddingBottom: 24 }}>
              {sheetTab === 'boundary' ? (
                <View style={styles.actionGrid}>
                  <ActionBtn icon="📍" label="Add point" onPress={addAtMe} disabled={!liveLocation || boundaryLocked} styles={styles} />
                  <ActionBtn icon="↶" label="Undo" onPress={undo} disabled={!points.length || boundaryLocked} styles={styles} />
                  <ActionBtn icon="↷" label="Redo" onPress={redo} disabled={!redoStack.length || boundaryLocked} styles={styles} />
                  <ActionBtn icon="✏️" label={removeMode ? 'Cancel remove' : 'Remove point'} onPress={() => setRemoveMode(m => !m)} active={removeMode} disabled={!points.length || boundaryLocked} styles={styles} />
                  <ActionBtn icon="🔗" label="Close boundary" onPress={closePolygon} disabled={points.length < 3 || boundaryLocked} styles={styles} />
                  <ActionBtn icon="🗑️" label="Clear boundary" onPress={clearAll} disabled={!points.length || boundaryLocked} styles={styles} danger />
                  <ActionBtn icon="💾" label="Save draft" onPress={saveDraft} disabled={!points.length} styles={styles} />
                  <ActionBtn icon={boundaryLocked ? '🔓' : '🔒'} label={boundaryLocked ? 'Unlock' : 'Lock'} onPress={() => setBoundaryLocked(l => !l)} active={boundaryLocked} disabled={serverBoundaryStatus === 'approved'} styles={styles} />
                </View>
              ) : null}
              {sheetTab === 'gps' ? (
                <>
                  <ConsoleRow label="Accuracy" value={gps.short} color={gps.color} />
                  <ConsoleRow label="Signal" value={gps.label} color={gps.color} />
                  <ConsoleRow label="Latitude" value={liveLocation ? liveLocation.latitude.toFixed(6) : '—'} mono />
                  <ConsoleRow label="Longitude" value={liveLocation ? liveLocation.longitude.toFixed(6) : '—'} mono />
                  <ConsoleRow label="Vertices" value={String(points.length)} />
                  <ConsoleRow label="Perimeter" value={`${perimeter.toFixed(1)} m`} />
                  <ConsoleRow label="Uncertainty" value={areaUncertaintyHa != null ? `±${areaUncertaintyHa.toFixed(2)} ha` : '—'} color={areaUncertaintyHa != null && areaUncertaintyHa > area * 0.15 ? '#ffb300' : '#00ff88'} />
                  <Text style={styles.sectionLbl}>ACCURACY HISTORY (last {accuracyHistory.length})</Text>
                  <View style={styles.sparkRow}>
                    {accuracyHistory.length === 0 ? <Text style={styles.hint}>Waiting…</Text> :
                      accuracyHistory.map((a, i) => {
                        const pct = Math.max(8, Math.min(100, (a / 30) * 100));
                        const c = a <= 10 ? '#00ff88' : a <= 20 ? '#ffb300' : '#ff3b5c';
                        return <View key={i} style={{ flex: 1, height: `${pct}%`, backgroundColor: c, borderRadius: 1, minHeight: 3 }} />;
                      })}
                  </View>
                </>
              ) : null}
              {sheetTab === 'intelligence' ? (
                <>
                  <ConsoleRow label="Area" value={`${area.toFixed(3)} ha · ${(area * 2.471).toFixed(2)} ac`} />
                  <ConsoleRow label="Perimeter" value={`${perimeter.toFixed(1)} m`} />
                  <ConsoleRow label="Centroid" value={points.length >= 3 ? `${centroid.latitude.toFixed(5)}, ${centroid.longitude.toFixed(5)}` : '—'} mono />
                  <ConsoleRow label="Validity" value={validatePolygon(points) ? `❌ ${validatePolygon(points)}` : points.length >= 3 ? '✅ Valid' : '⏳ Need 3+ points'} color={validatePolygon(points) ? '#ff3b5c' : points.length >= 3 ? '#00ff88' : '#8899a6'} />
                  {overlap?.has_overlap ? (
                    <View style={styles.warnBox}>
                      <Text style={styles.warnTxt}>⚠ Overlaps with {overlap.count} other farm(s)</Text>
                    </View>
                  ) : null}
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                    <Pressable onPress={() => checkOverlap(points)} style={[styles.miniBtn, { flex: 1 }]}>
                      <Text style={styles.miniBtnTxt}>CHECK OVERLAP</Text>
                    </Pressable>
                    <Pressable onPress={async () => { await loadVersions(); setVersionsOpen(true); }} style={[styles.miniBtn, { flex: 1 }]}>
                      <Text style={styles.miniBtnTxt}>HISTORY</Text>
                    </Pressable>
                  </View>
                  <ConsoleRow label="Last NDVI" value={farmerCard?.last_ndvi != null ? Number(farmerCard.last_ndvi).toFixed(2) : '—'} />
                </>
              ) : null}
            </ScrollView>
          ) : null}
        </View>
      </View>

      {/* FOOTER */}
      <View style={styles.footer}>
        <Pressable
          onPress={() => {
            const r = buildReport();
            if (r.errors.length > 0) return Alert.alert('Cannot save', r.errors.join('\n'));
            setVerifyOpen(true);
          }}
          disabled={saving || points.length < 3 || boundaryLocked || serverBoundaryStatus === 'approved'}
          style={[styles.saveCta, (saving || points.length < 3 || boundaryLocked || serverBoundaryStatus === 'approved') && { opacity: 0.5 }]}>
          {saving ? <ActivityIndicator color="#000" /> :
            <Text style={styles.saveCtaTxt}>
              {serverBoundaryStatus === 'approved' || boundaryLocked ? '🔒 BOUNDARY LOCKED' :
               points.length < 3 ? `ADD ${3 - points.length} MORE POINT${3 - points.length > 1 ? 'S' : ''}` :
               `SAVE FARM BOUNDARY (${area.toFixed(2)} ha)`}
            </Text>}
        </Pressable>
      </View>

      {/* SETTINGS MODAL */}
      <Modal visible={settingsOpen} transparent animationType="fade" onRequestClose={() => setSettingsOpen(false)}>
        <Pressable style={styles.modalBg} onPress={() => setSettingsOpen(false)}>
          <View style={styles.settingsCard}>
            <Text style={styles.settingsTitle}>Settings</Text>
            <Pressable onPress={() => { setSettingsOpen(false); clearAll(); }} style={styles.settingsItem}>
              <Text style={styles.settingsItemTxt}>🗑️ Clear boundary</Text>
            </Pressable>
            <Pressable onPress={() => { setSettingsOpen(false); saveDraft(); }} style={styles.settingsItem}>
              <Text style={styles.settingsItemTxt}>💾 Save draft</Text>
            </Pressable>
            <Pressable onPress={() => setSettingsOpen(false)} style={styles.settingsItem}>
              <Text style={styles.settingsItemTxt}>✕ Close</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      {/* VERIFY MODAL */}
      <Modal visible={verifyOpen} transparent animationType="slide" onRequestClose={() => setVerifyOpen(false)}>
        <View style={styles.verifyBg}>
          <View style={styles.verifyCard}>
            <ScrollView>
              <Text style={styles.verifyTitle}>Verify Boundary</Text>
              <Text style={styles.verifySub}>Review before saving.</Text>
              {report ? (
                <>
                  <CheckRow ok={report.errors.length === 0} text={`Polygon validity — ${report.errors.length === 0 ? 'passed' : 'failed'}`} styles={styles} />
                  <CheckRow ok={report.warnings.filter(w => w.includes('within 0.5m')).length === 0} text={`Duplicate points — ${report.warnings.filter(w => w.includes('within 0.5m')).length === 0 ? 'none' : 'see warnings'}`} styles={styles} />
                  <CheckRow ok={report.gpsStatus === 'good'} text={`GPS accuracy — ${report.gpsShort}`} styles={styles} />
                  <CheckRow ok={true} text={`Area — ${report.area.toFixed(3)} ha · ${report.perimeter.toFixed(0)} m`} styles={styles} />
                  <CheckRow ok={true} text={`Vertices — ${report.vertices}`} styles={styles} />
                  {report.errors.length > 0 ? (
                    <View style={styles.errBox}><Text style={styles.errTitle}>ERRORS</Text>
                      {report.errors.map((e, i) => <Text key={i} style={styles.errTxt}>• {e}</Text>)}
                    </View>
                  ) : null}
                  {report.warnings.length > 0 ? (
                    <View style={styles.warnBox}><Text style={styles.warnTitle}>WARNINGS</Text>
                      {report.warnings.map((w, i) => <Text key={i} style={styles.warnTxt}>• {w}</Text>)}
                    </View>
                  ) : null}
                </>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 20 }}>
                <Pressable onPress={() => setVerifyOpen(false)} style={[styles.modalBtn, { borderColor: palette.border }]}>
                  <Text style={[styles.modalBtnTxt, { color: palette.text }]}>CANCEL</Text>
                </Pressable>
                <Pressable onPress={doSave} disabled={saving || (report?.errors.length ?? 0) > 0}
                  style={[styles.modalBtn, { backgroundColor: palette.neon, borderColor: palette.neon }, (saving || (report?.errors.length ?? 0) > 0) && { opacity: 0.5 }]}>
                  {saving ? <ActivityIndicator color="#000" /> : <Text style={[styles.modalBtnTxt, { color: '#000' }]}>SAVE</Text>}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* VERSIONS MODAL */}
      <Modal visible={versionsOpen} transparent animationType="slide" onRequestClose={() => setVersionsOpen(false)}>
        <View style={styles.verifyBg}>
          <View style={styles.verifyCard}>
            <Text style={styles.verifyTitle}>Boundary History</Text>
            <ScrollView style={{ maxHeight: 400 }}>
              {versions.length === 0 ? <Text style={styles.hint}>No previous versions.</Text> : versions.map((v, i) => (
                <View key={i} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#fff' }}>{Number(v.area_hectares || 0).toFixed(2)} ha</Text>
                  <Text style={{ fontSize: 10, color: '#888' }}>{v.created_at ? new Date(v.created_at).toLocaleString() : '—'}</Text>
                </View>
              ))}
            </ScrollView>
            <Pressable onPress={() => setVersionsOpen(false)} style={[styles.modalBtn, { marginTop: 16 }]}>
              <Text style={styles.modalBtnTxt}>CLOSE</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function ActionBtn({ icon, label, onPress, disabled, active, danger, styles }: any) {
  return (
    <Pressable onPress={onPress} disabled={disabled}
      style={[styles.actionBtn, active && { backgroundColor: 'rgba(0,255,136,0.2)', borderColor: '#00ff88' },
              danger && { borderColor: '#ff3b5c' }, disabled && { opacity: 0.35 }]}>
      <Text style={styles.actionIcon}>{icon}</Text>
      <Text style={[styles.actionLbl, danger && { color: '#ff3b5c' }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

function ConsoleRow({ label, value, mono, color }: any) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)' }}>
      <Text style={{ fontSize: 11, color: '#888' }}>{label}</Text>
      <Text style={[{ fontSize: 12, fontWeight: '600', color: '#fff' }, mono && { fontFamily: 'monospace', fontSize: 11 }, color && { color }]}>{value}</Text>
    </View>
  );
}

function CheckRow({ ok, text, styles }: any) {
  return (
    <View style={styles.checkRow}>
      <Text style={styles.checkIcon}>{ok ? '✅' : '❌'}</Text>
      <Text style={styles.checkTxt}>{text}</Text>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  header: { paddingTop: 56, paddingHorizontal: 14, paddingBottom: 10, backgroundColor: p.obsidian, borderBottomWidth: 1, borderBottomColor: p.border },
  headerRow: { flexDirection: 'row', alignItems: 'center' },
  backBtn: { fontSize: 30, fontWeight: '300', color: p.neon, width: 32, textAlign: 'center' },
  farmName: { fontSize: 15, fontWeight: '900', color: p.text, letterSpacing: 0.3 },
  farmerName: { fontSize: 11, color: p.textMuted, marginTop: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  gpsPill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  gpsPillTxt: { fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  settingsBtn: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: p.border, alignItems: 'center', justifyContent: 'center' },
  settingsIcon: { fontSize: 16, color: p.textMuted },
  mapArea: { flex: 1, position: 'relative' },
  intelCard: { position: 'absolute', top: 10, left: 10, right: 10, backgroundColor: 'rgba(0,0,0,0.82)', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', paddingVertical: 10, paddingHorizontal: 12 },
  intelRow: { flexDirection: 'row', alignItems: 'center' },
  intelCell: { flex: 1, alignItems: 'center' },
  intelVal: { fontSize: 16, fontWeight: '900', color: '#fff', letterSpacing: -0.3 },
  intelLbl: { fontSize: 8, fontWeight: '800', color: '#888', letterSpacing: 1, marginTop: 2 },
  intelDivider: { width: 1, height: 22, backgroundColor: 'rgba(255,255,255,0.08)' },
  intelMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)' },
  intelMetaTxt: { fontSize: 10, fontWeight: '800', color: '#ccc', letterSpacing: 0.3 },
  intelMetaDot: { fontSize: 10, color: '#555' },
  attribTxt: { fontSize: 9, color: '#666', marginLeft: 4 },
  ctrlRail: { position: 'absolute', top: 90, right: 10, gap: 6 },
  ctrlBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.82)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  ctrlBtnOff: { opacity: 0.4 },
  ctrlIcon: { fontSize: 18, color: '#fff', fontWeight: '900' },
  satMenu: { position: 'absolute', top: 132, right: 58, backgroundColor: 'rgba(0,0,0,0.95)', borderRadius: 10, paddingVertical: 4, borderWidth: 1, borderColor: 'rgba(0,255,136,0.3)' },
  satItem: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  satItemIcon: { fontSize: 14 },
  satItemLbl: { fontSize: 11, fontWeight: '700', color: '#ccc' },
  modeFloat: { position: 'absolute', left: 10, right: 10, bottom: 66, flexDirection: 'row', gap: 6 },
  modeBtn: { flex: 1, paddingVertical: 10, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.85)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.15)', alignItems: 'center' },
  modeBtnOn: { backgroundColor: p.neon, borderColor: p.neon },
  modeIcon: { fontSize: 16 },
  modeLbl: { fontSize: 10, fontWeight: '900', color: '#ccc', letterSpacing: 1, marginTop: 2 },
  walkCta: { position: 'absolute', left: 10, right: 10, bottom: 118, paddingVertical: 12, borderRadius: 12, backgroundColor: p.neon, alignItems: 'center' },
  walkCtaTxt: { fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 },
  atMeBtn: { position: 'absolute', left: 10, bottom: 118, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12, backgroundColor: p.neon, alignItems: 'center' },
  atMeTxt: { fontSize: 11, fontWeight: '900', color: '#000', letterSpacing: 1 },
  removeBanner: { position: 'absolute', left: 10, right: 10, bottom: 118, backgroundColor: 'rgba(255,59,92,0.9)', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10 },
  removeBannerTxt: { fontSize: 11, fontWeight: '800', color: '#fff', textAlign: 'center' },
  gpsOverlay: { position: 'absolute', top: '50%', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.75)', marginTop: -20 },
  gpsOverlayTxt: { fontSize: 11, color: '#fff', fontWeight: '700' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(6,11,24,0.98)', borderTopLeftRadius: 18, borderTopRightRadius: 18, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  sheetHandle: { alignItems: 'center', paddingVertical: 8 },
  sheetHandleBar: { width: 36, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)' },
  sheetTabs: { flexDirection: 'row', gap: 4, paddingHorizontal: 10, paddingBottom: 8 },
  sheetTab: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', alignItems: 'center' },
  sheetTabOn: { backgroundColor: p.neon, borderColor: p.neon },
  sheetTabTxt: { fontSize: 9, fontWeight: '900', color: '#aaa', letterSpacing: 1 },
  sheetBody: { flex: 1, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.06)' },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actionBtn: { width: '32%', paddingVertical: 12, paddingHorizontal: 6, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', alignItems: 'center' },
  actionIcon: { fontSize: 18, marginBottom: 4 },
  actionLbl: { fontSize: 9, fontWeight: '900', color: p.text, letterSpacing: 0.5, textAlign: 'center' },
  sectionLbl: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1.5, marginTop: 10, marginBottom: 6 },
  sparkRow: { flexDirection: 'row', alignItems: 'flex-end', height: 40, gap: 2, marginTop: 4, backgroundColor: 'rgba(255,255,255,0.03)', paddingHorizontal: 4, paddingVertical: 4, borderRadius: 6 },
  hint: { fontSize: 11, color: p.textMuted, fontStyle: 'italic' },
  warnBox: { marginTop: 10, padding: 10, borderRadius: 8, backgroundColor: 'rgba(255,59,92,0.1)', borderWidth: 1, borderColor: '#ff3b5c' },
  warnTitle: { fontSize: 10, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1.2, marginBottom: 4 },
  warnTxt: { fontSize: 11, color: p.text, lineHeight: 16 },
  errBox: { marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: 'rgba(255,59,92,0.1)', borderWidth: 1, borderColor: '#ff3b5c' },
  errTitle: { fontSize: 10, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1.2, marginBottom: 6 },
  errTxt: { fontSize: 12, color: p.text, lineHeight: 18 },
  miniBtn: { paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: p.neon, alignItems: 'center' },
  miniBtnTxt: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  footer: { padding: 12, paddingBottom: 20, backgroundColor: p.obsidian, borderTopWidth: 1, borderTopColor: p.border },
  saveCta: { backgroundColor: p.neon, paddingVertical: 16, borderRadius: 14, alignItems: 'center' },
  saveCtaTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
  verifyBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  verifyCard: { backgroundColor: p.obsidian, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '85%' },
  verifyTitle: { fontSize: 22, fontWeight: '900', color: p.text, marginBottom: 4 },
  verifySub: { fontSize: 12, color: p.textMuted, marginBottom: 16 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  checkIcon: { fontSize: 16 },
  checkTxt: { fontSize: 12, color: p.text, flex: 1 },
  modalBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, borderWidth: 1.5, alignItems: 'center' },
  modalBtnTxt: { fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 32 },
  settingsCard: { backgroundColor: p.surface, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: p.border },
  settingsTitle: { fontSize: 18, fontWeight: '900', color: p.text, marginBottom: 12 },
  settingsItem: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  settingsItemTxt: { fontSize: 14, color: p.text },
});
