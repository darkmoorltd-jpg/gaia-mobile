import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View, Text, StyleSheet, Pressable, Alert, ActivityIndicator, Modal, ScrollView,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import MapView, { Marker, Polygon } from 'react-native-maps';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';
import {
  P, polygonArea, polygonPerimeter, polygonCentroid,
  validatePolygon, toGeoJSON, parseBoundary, haversineDistance,
} from '../src/utils/geo';
import { enqueueScan as enqueue } from '../src/utils/offlineQueue';

const DRAFT_KEY = (farmerId: string) => `farm_boundary_draft_${farmerId}`;
type MapType = 'satellite' | 'hybrid' | 'terrain' | 'standard';
type SyncStatus = 'live' | 'pending' | 'syncing' | 'failed';
type Tab = 'boundary' | 'gps' | 'analytics';

const MAP_MODES: { id: MapType; icon: string; label: string }[] = [
  { id: 'satellite', icon: '🛰️', label: 'Satellite' },
  { id: 'hybrid',    icon: '🗺️', label: 'Hybrid' },
  { id: 'terrain',   icon: '⛰️', label: 'Terrain' },
  { id: 'standard',  icon: '📍', label: 'Street' },
];

const SYNC_COLORS: Record<SyncStatus, string> = {
  live: '#00ff88', pending: '#ffb300', syncing: '#3b82f6', failed: '#ff3b5c',
};
const SYNC_LABELS: Record<SyncStatus, string> = {
  live: 'LIVE', pending: 'PENDING', syncing: 'SYNCING', failed: 'FAILED',
};

function gpsTier(m: number | null) {
  if (m == null) return { color: '#8899a6', label: 'NO SIGNAL', short: '—', status: 'none' as const };
  if (m <= 10)   return { color: '#00ff88', label: 'EXCELLENT', short: `±${Math.round(m)}m`, status: 'good' as const };
  if (m <= 20)   return { color: '#ffb300', label: 'GOOD',      short: `±${Math.round(m)}m`, status: 'ok' as const };
  return           { color: '#ff3b5c', label: 'POOR',          short: `±${Math.round(m)}m`, status: 'poor' as const };
}

function mappingQuality(points: P[], gpsAcc: number | null) {
  if (points.length < 3) return { label: 'INCOMPLETE', color: '#8899a6' };
  if (validatePolygon(points)) return { label: 'INVALID', color: '#ff3b5c' };
  if (gpsAcc == null) return { label: 'UNVERIFIED', color: '#ffb300' };
  if (gpsAcc <= 10) return { label: 'GOOD', color: '#00ff88' };
  if (gpsAcc <= 20) return { label: 'ACCEPTABLE', color: '#ffb300' };
  return { label: 'LOW ACCURACY', color: '#ff3b5c' };
}

export default function FarmMapping() {
  const router = useRouter();
  const params = useLocalSearchParams<{ farmerId?: string }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const user = useAuth((s: any) => s.user);
  const mapRef = useRef<MapView>(null);

  // Core boundary state
  const [points, setPoints] = useState<P[]>([]);
  const [redoStack, setRedoStack] = useState<P[]>([]);
  const [mapType, setMapType] = useState<MapType>('satellite');
  const [satOpen, setSatOpen] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [removeMode, setRemoveMode] = useState(false);
  const [boundaryLocked, setBoundaryLocked] = useState(false);
  const [mappingMode, setMappingMode] = useState<'walk' | 'manual' | 'draw'>('draw');
  const [walkRunning, setWalkRunning] = useState(false);
  const [lastWalkPoint, setLastWalkPoint] = useState<P | null>(null);
  const [overlap, setOverlap] = useState<any>(null);
  const [versions, setVersions] = useState<any[]>([]);

  // Location
  const [liveLocation, setLiveLocation] = useState<{ latitude: number; longitude: number; accuracy: number; timestamp: number } | null>(null);
  const [locating, setLocating] = useState(true);
  const watchSubRef = useRef<Location.LocationSubscription | null>(null);
  const [accuracyHistory, setAccuracyHistory] = useState<number[]>([]);

  // Persistence / sync
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('live');
  const [savedSignature, setSavedSignature] = useState<string>('');

  // Farmer intel
  const [farmerCard, setFarmerCard] = useState<any>(null);

  // UI
  const [tab, setTab] = useState<Tab>('boundary');
  const [verifyOpen, setVerifyOpen] = useState(false);

  // Derived
  const area = useMemo(() => polygonArea(points), [points]);
  const perimeter = useMemo(() => polygonPerimeter(points), [points]);
  const centroid = useMemo(() => polygonCentroid(points), [points]);
  const gps = useMemo(() => gpsTier(liveLocation?.accuracy ?? null), [liveLocation]);
  const quality = useMemo(() => mappingQuality(points, liveLocation?.accuracy ?? null), [points, liveLocation]);
  const areaUncertaintyHa = useMemo(() => {
    if (!liveLocation || perimeter <= 0) return null;
    return (perimeter * liveLocation.accuracy) / 10000;
  }, [perimeter, liveLocation]);
  const completionPct = useMemo(() => Math.min(100, Math.round((points.length / 4) * 100)), [points.length]);
  const signature = useMemo(() => JSON.stringify(points), [points]);
  const hasUnsaved = useMemo(() => signature !== savedSignature && points.length > 0, [signature, savedSignature, points.length]);

  // ── Network listener ──
  useEffect(() => {
    const unsub = NetInfo.addEventListener(state => {
      const connected = !!state.isConnected;
      setIsOnline(connected);
      if (!connected) setSyncStatus('pending');
      else if (syncStatus === 'pending') setSyncStatus(hasUnsaved ? 'pending' : 'live');
    });
    return () => unsub();
  }, [syncStatus, hasUnsaved]);

  // Reflect unsaved state in sync status
  useEffect(() => {
    if (saving) return;
    if (!isOnline) setSyncStatus('pending');
    else if (hasUnsaved) setSyncStatus('pending');
    else setSyncStatus('live');
  }, [hasUnsaved, isOnline, saving]);

  // ── Farmer card ──
  useEffect(() => {
    (async () => {
      if (!params.farmerId) return;
      try {
        const { data, error } = await supabase.rpc('get_farmer_card', { p_farmer_id: params.farmerId });
        if (!error && data) setFarmerCard(data);
      } catch {}
    })();
  }, [params.farmerId]);

  // ── Load saved boundary + draft ──
  useEffect(() => {
    (async () => {
      if (!params.farmerId) { setLoading(false); return; }
      try {
        const { data, error } = await supabase.rpc('get_farm_polygon', { p_farmer_id: params.farmerId });
        if (!error && data?.geojson) {
          const parsed = parseBoundary(data.geojson);
          if (parsed.length > 0) {
            setPoints(parsed);
            setSavedSignature(JSON.stringify(parsed));
          }
        }
      } catch {}
      try {
        const raw = await AsyncStorage.getItem(DRAFT_KEY(params.farmerId));
        if (raw) {
          const draft = parseBoundary(raw);
          if (draft.length > 0) {
            Alert.alert(
              'Restore unfinished boundary?',
              `You have a draft with ${draft.length} points from earlier.`,
              [
                { text: 'Discard', style: 'destructive', onPress: () => AsyncStorage.removeItem(DRAFT_KEY(params.farmerId!)) },
                { text: 'Restore', onPress: () => setPoints(draft) },
              ],
            );
          }
        }
      } catch {}
      setLoading(false);
    })();
  }, [params.farmerId]);

  // ── GPS tracking ──
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') {
          Alert.alert('Location needed', 'Farm mapping requires location permission.');
          setLocating(false); return;
        }
        const first = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        if (cancelled) return;
        setLiveLocation({
          latitude: first.coords.latitude, longitude: first.coords.longitude,
          accuracy: first.coords.accuracy ?? 0, timestamp: Date.now(),
        });
        mapRef.current?.animateToRegion({
          latitude: first.coords.latitude, longitude: first.coords.longitude,
          latitudeDelta: 0.004, longitudeDelta: 0.004,
        }, 800);
        const sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: 2000, distanceInterval: 1 },
          (loc) => {
            if (cancelled) return;
            const acc = loc.coords.accuracy ?? 0;
            setLiveLocation({
              latitude: loc.coords.latitude, longitude: loc.coords.longitude,
              accuracy: acc, timestamp: Date.now(),
            });
            if (acc > 0 && Number.isFinite(acc)) {
              setAccuracyHistory(prev => [...prev, acc].slice(-30));
            }
          },
        );
        watchSubRef.current = sub;
      } catch (e: any) { console.warn('GPS error:', e); }
      finally { if (!cancelled) setLocating(false); }
    })();
    return () => { cancelled = true; watchSubRef.current?.remove(); watchSubRef.current = null; };
  }, []);

  // ── Walk-mode auto-capture ── walk-auto-capture
  useEffect(() => {
    if (mappingMode !== 'walk' || !walkRunning || !liveLocation || boundaryLocked) return;
    const MIN_DISTANCE_M = 5;
    if (lastWalkPoint) {
      const d = haversineDistance(lastWalkPoint, liveLocation as any);
      if (d < MIN_DISTANCE_M) return;
    }
    setPoints(prev => [...prev, { latitude: liveLocation.latitude, longitude: liveLocation.longitude }]);
    setLastWalkPoint({ latitude: liveLocation.latitude, longitude: liveLocation.longitude });
  }, [liveLocation, mappingMode, walkRunning, boundaryLocked, lastWalkPoint]);

  // ── Overlap check — run on each save ──
  const checkOverlap = async (poly: P[]) => {
    if (poly.length < 3 || !params.farmerId) return;
    try {
      const geojson = toGeoJSON(poly);
      if (!geojson) return;
      const { data } = await supabase.rpc('check_polygon_overlap', {
        p_farmer_id: params.farmerId,
        p_polygon: geojson,
      });
      setOverlap(data);
    } catch { setOverlap(null); }
  };

  // ── Version history fetch ──
  const loadVersions = async () => {
    if (!params.farmerId) return;
    try {
      const { data } = await supabase.rpc('get_farm_polygon_versions', { p_farmer_id: params.farmerId });
      if (Array.isArray(data)) setVersions(data);
    } catch {}
  };

  // ── Draft auto-save ──
  useEffect(() => {
    if (!params.farmerId || points.length === 0) return;
    const t = setTimeout(() => {
      AsyncStorage.setItem(DRAFT_KEY(params.farmerId!), JSON.stringify(points)).catch(() => {});
    }, 1000);
    return () => clearTimeout(t);
  }, [points, params.farmerId]);

  // ── Actions ──
  const recenter = () => {
    if (!liveLocation) { Alert.alert('Waiting for GPS'); return; }
    mapRef.current?.animateToRegion({
      latitude: liveLocation.latitude, longitude: liveLocation.longitude,
      latitudeDelta: 0.004, longitudeDelta: 0.004,
    }, 600);
  };

  const zoomIn = () => mapRef.current?.getCamera().then(cam => {
    mapRef.current?.animateCamera({ ...cam, zoom: (cam.zoom ?? 15) + 1 }, { duration: 250 });
  });
  const zoomOut = () => mapRef.current?.getCamera().then(cam => {
    mapRef.current?.animateCamera({ ...cam, zoom: Math.max(2, (cam.zoom ?? 15) - 1) }, { duration: 250 });
  });

  const pushPoint = (coord: P) => {
    if (boundaryLocked) return;
    setPoints(prev => [...prev, coord]);
    setRedoStack([]);
  };

  const addPointAtMe = () => {
    if (!liveLocation) { Alert.alert('Waiting for GPS'); return; }
    if (liveLocation.accuracy > 20) {
      Alert.alert('Poor GPS accuracy', `Accuracy ${gps.short}. Continue anyway?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Continue', onPress: () => pushPoint({ latitude: liveLocation.latitude, longitude: liveLocation.longitude }) },
      ]);
      return;
    }
    pushPoint({ latitude: liveLocation.latitude, longitude: liveLocation.longitude });
  };

  const undoLast = () => {
    if (points.length === 0 || boundaryLocked) return;
    const last = points[points.length - 1];
    setPoints(prev => prev.slice(0, -1));
    setRedoStack(prev => [...prev, last]);
  };

  const redoLast = () => {
    if (redoStack.length === 0 || boundaryLocked) return;
    const toRestore = redoStack[redoStack.length - 1];
    setRedoStack(prev => prev.slice(0, -1));
    setPoints(prev => [...prev, toRestore]);
  };

  const clearAll = () => {
    if (boundaryLocked) return;
    Alert.alert('Clear all points?', 'This removes every boundary point.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => {
        setPoints([]); setRedoStack([]);
        if (params.farmerId) AsyncStorage.removeItem(DRAFT_KEY(params.farmerId));
      }},
    ]);
  };

  const closePolygon = () => {
    if (points.length < 3) { Alert.alert('Need 3+ points'); return; }
    const gap = haversineDistance(points[0], points[points.length - 1]);
    if (gap < 2) { Alert.alert('Already closed', 'First and last points are within 2m.'); return; }
    // Nudge last point to match first for a clean closure
    setPoints(prev => {
      const copy = [...prev];
      copy[copy.length - 1] = prev[0];
      return copy;
    });
  };

  const saveDraft = async () => {
    if (!params.farmerId) return;
    await AsyncStorage.setItem(DRAFT_KEY(params.farmerId), JSON.stringify(points));
    Alert.alert('Draft saved', 'You can resume later.');
  };

  const moveMarker = (idx: number, coord: P) => {
    if (boundaryLocked) return;
    setPoints(prev => prev.map((p, i) => (i === idx ? coord : p)));
  };

  const confirmRemovePoint = (idx: number) => {
    if (boundaryLocked) return;
    Alert.alert(`Remove point ${idx + 1}?`, 'The rest of the boundary stays.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => {
        setPoints(prev => prev.filter((_, i) => i !== idx));
        setRemoveMode(false);
      }},
    ]);
  };

  const buildReport = () => {
    const errors: string[] = [];
    const warnings: string[] = [];
    if (points.length < 3) errors.push(`Only ${points.length} points — need at least 3`);
    else { const v = validatePolygon(points); if (v) errors.push(v); }
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        if (haversineDistance(points[i], points[j]) < 0.5) warnings.push(`Points ${i + 1} & ${j + 1} are within 0.5m`);
      }
    }
    if (!liveLocation) warnings.push('No live GPS fix — boundary based on manual placement only');
    else if (liveLocation.accuracy > 20) warnings.push(`GPS accuracy ${gps.short} — boundaries may be off by 20m+`);
    else if (liveLocation.accuracy > 10) warnings.push(`GPS accuracy ${gps.short} — acceptable but not ideal`);
    for (const p of points) {
      if (!Number.isFinite(p.latitude) || !Number.isFinite(p.longitude) ||
          Math.abs(p.latitude) > 90 || Math.abs(p.longitude) > 180) {
        errors.push('Invalid coordinate detected'); break;
      }
    }
    let closingGap = 0;
    if (points.length >= 3) closingGap = haversineDistance(points[0], points[points.length - 1]);
    return { valid: errors.length === 0, errors, warnings, area, perimeter, vertices: points.length, centroid, closingGap, gpsStatus: gps.status, gpsShort: gps.short };
  };

  const doSave = async () => {
    if (!params.farmerId) { Alert.alert('No farm', 'Missing farmerId'); return; }
    setSaving(true);
    setSyncStatus('syncing');
    try {
      const geojson = toGeoJSON(points);
      if (!geojson) throw new Error('Could not build polygon');
      // Check overlap before saving
      await checkOverlap(points);

      try {
        const { error } = await supabase.rpc('update_farm_polygon', {
          p_farmer_id: params.farmerId,
          p_polygon: geojson,
          p_area: area,
          p_centroid_lat: centroid.latitude,
          p_centroid_lon: centroid.longitude,
          p_perimeter: perimeter,
          p_vertices: points.length,
        });
        if (error) throw error;
      } catch (e: any) {
        const isNetwork = /network|fetch|Failed|timeout/i.test(e.message || '');
        if (isNetwork) {
          await enqueue({
            type: 'farm_polygon_update',
            payload: {
              farmer_id: params.farmerId, polygon: geojson, area_hectares: area,
              centroid_lat: centroid.latitude, centroid_lon: centroid.longitude,
              perimeter_meters: perimeter, vertices_count: points.length,
            },
          } as any);
          await AsyncStorage.removeItem(DRAFT_KEY(params.farmerId));
          setVerifyOpen(false);
          setSyncStatus('pending');
          Alert.alert('Saved offline', 'Will sync when network returns.');
          router.back();
          return;
        }
        throw e;
      }
      await AsyncStorage.removeItem(DRAFT_KEY(params.farmerId));
      setSavedSignature(JSON.stringify(points));
      setVerifyOpen(false);
      setSyncStatus('live');
      Alert.alert('Saved ✅', `${area.toFixed(2)} ha · ${perimeter.toFixed(0)} m perimeter · ${points.length} vertices`,
        [{ text: 'OK', onPress: () => router.back() }]);
    } catch (e: any) {
      setSyncStatus('failed');
      Alert.alert('Save failed', e.message);
    } finally { setSaving(false); }
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color={palette.neon} />
      <Text style={styles.loadingTxt}>Loading farm…</Text></View>;
  }

  const report = verifyOpen ? buildReport() : null;

  return (
    <View style={styles.container}>
      {/* ═══════════════ PREMIUM HEADER ═══════════════ */}
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Text style={styles.logo}>GAIA</Text>
          <View style={styles.headerBadges}>
            <View style={[styles.pill, { borderColor: isOnline ? '#00ff88' : '#ff3b5c' }]}>
              <View style={[styles.dot, { backgroundColor: isOnline ? '#00ff88' : '#ff3b5c' }]} />
              <Text style={[styles.pillTxt, { color: isOnline ? '#00ff88' : '#ff3b5c' }]}>{isOnline ? 'ONLINE' : 'OFFLINE'}</Text>
            </View>
            <View style={[styles.pill, { borderColor: SYNC_COLORS[syncStatus] }]}>
              <View style={[styles.dot, { backgroundColor: SYNC_COLORS[syncStatus] }]} />
              <Text style={[styles.pillTxt, { color: SYNC_COLORS[syncStatus] }]}>{SYNC_LABELS[syncStatus]}</Text>
            </View>
          </View>
        </View>
        <Text style={styles.subtitle}>GEOSPATIAL INTELLIGENCE</Text>
        <Text style={styles.title}>Farm Boundary Mapping</Text>
      </View>

      {/* ═══════════════ MODE SELECTOR ═══════════════ */}
      <View style={styles.modeSelWrap}>
        <Text style={styles.modeSelLbl}>MAPPING MODE</Text>
        <View style={styles.modeSelRow}>
          {([
            { id: 'walk' as const, icon: '🚶', label: 'WALK' },
            { id: 'manual' as const, icon: '📍', label: 'MANUAL' },
            { id: 'draw' as const, icon: '🛰️', label: 'DRAW' },
          ]).map(m => (
            <Pressable key={m.id} onPress={() => {
              setMappingMode(m.id);
              setManualMode(m.id === 'draw');
              if (m.id !== 'walk') { setWalkRunning(false); }
            }} style={[styles.modeSelBtn, mappingMode === m.id && styles.modeSelBtnOn]}>
              <Text style={styles.modeSelIcon}>{m.icon}</Text>
              <Text style={[styles.modeSelTxt, mappingMode === m.id && { color: '#000' }]}>{m.label}</Text>
            </Pressable>
          ))}
        </View>
        {mappingMode === 'walk' ? (
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
            <Pressable onPress={() => { setWalkRunning(r => !r); setLastWalkPoint(null); }}
              style={[styles.walkBtn, walkRunning && { backgroundColor: '#ff3b5c', borderColor: '#ff3b5c' }]}>
              <Text style={[styles.walkBtnTxt, walkRunning && { color: '#fff' }]}>{walkRunning ? '⏸ STOP WALK' : '▶ START WALK'}</Text>
            </Pressable>
            {walkRunning ? <Text style={styles.walkHint}>Auto-captures every 5m you move</Text> : null}
          </View>
        ) : null}
        {overlap?.has_overlap ? (
          <View style={styles.overlapWarn}>
            <Text style={styles.overlapTxt}>
              ⚠ Overlaps with {overlap.count} other farm{overlap.count > 1 ? 's' : ''}
              {Array.isArray(overlap.overlapping_farmers) && overlap.overlapping_farmers.length > 0
                ? `: ${overlap.overlapping_farmers.slice(0, 3).map((f: any) => f.full_name || f.unique_farmer_id).join(', ')}` : ''}
            </Text>
          </View>
        ) : null}
      </View>

      {/* ═══════════════ FARMER INTEL CARD ═══════════════ */}
      {farmerCard ? (
        <Pressable
          onPress={() => { if (params.farmerId) router.push(`/admin-farmer-review?id=${params.farmerId}` as any); }}
          style={styles.farmerCard}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.farmerName} numberOfLines={1}>{farmerCard.full_name || 'Unnamed farmer'}</Text>
            <Text style={styles.farmerMeta} numberOfLines={1}>
              {farmerCard.unique_farmer_id || '—'} · {[farmerCard.state, farmerCard.lga].filter(Boolean).join(' / ') || 'no location'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, alignItems: 'center' }}>
              <Text style={[styles.farmerChip, { color: gps.color, borderColor: gps.color }]}>GPS {gps.short}</Text>
              {farmerCard.nin_verified ? <Text style={styles.farmerChipOk}>✅ NIN</Text> : null}
              {farmerCard.has_polygon ? <Text style={styles.farmerChipOk}>🗺️ Mapped</Text> : <Text style={styles.farmerChipWarn}>⏳ Unmapped</Text>}
              {farmerCard.agent_name ? <Text style={styles.farmerMeta}>· {farmerCard.agent_name}</Text> : null}
            </View>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      ) : null}

      {/* ═══════════════ MAP ═══════════════ */}
      <View style={{ flex: 1, position: 'relative' }}>
        <MapView
          ref={mapRef}
          style={{ flex: 1 }}
          initialRegion={{
            latitude: liveLocation?.latitude ?? 9.0765,
            longitude: liveLocation?.longitude ?? 8.6753,
            latitudeDelta: 0.004, longitudeDelta: 0.004,
          }}
          onLongPress={(e) => { if (removeMode || boundaryLocked) return; pushPoint(e.nativeEvent.coordinate); }}
          onPress={(e) => { if (manualMode && !removeMode && !boundaryLocked) pushPoint(e.nativeEvent.coordinate); }}
          mapType={mapType}
          showsUserLocation={false}
          showsMyLocationButton={false}
          showsCompass={false}
        >
          {liveLocation ? (
            <Marker coordinate={{ latitude: liveLocation.latitude, longitude: liveLocation.longitude }} anchor={{ x: 0.5, y: 0.5 }}>
              <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: gps.color + '40', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: gps.color }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: gps.color }} />
              </View>
            </Marker>
          ) : null}
          {points.map((p, i) => (
            <Marker
              key={i}
              coordinate={p}
              draggable={!removeMode && !boundaryLocked}
              onDragEnd={(e) => moveMarker(i, e.nativeEvent.coordinate)}
              onPress={() => { if (removeMode) confirmRemovePoint(i); }}
            >
              <View style={[styles.marker, removeMode && { backgroundColor: '#ff3b5c' }, boundaryLocked && { backgroundColor: '#3b82f6' }]}>
                <Text style={styles.markerTxt}>{i + 1}</Text>
              </View>
            </Marker>
          ))}
          {points.length >= 3 ? (
            <Polygon coordinates={points} strokeColor="#00ff88" fillColor="rgba(0,255,136,0.18)" strokeWidth={3} />
          ) : points.length === 2 ? (
            <Polygon coordinates={points} strokeColor="#ffb300" fillColor="transparent" strokeWidth={2} />
          ) : null}
        </MapView>

        {/* Stats pill */}
        <View style={styles.statsPanel} pointerEvents="box-none">
          <View style={styles.statsInner}>
            <View style={styles.statCell}><Text style={styles.statVal}>{area > 0 ? area.toFixed(2) : '—'}</Text><Text style={styles.statLbl}>HECTARES</Text></View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}><Text style={styles.statVal}>{perimeter > 0 ? perimeter.toFixed(0) : '—'}</Text><Text style={styles.statLbl}>PERIMETER m</Text></View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}><Text style={styles.statVal}>{points.length}</Text><Text style={styles.statLbl}>VERTICES</Text></View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}><Text style={[styles.statVal, { color: gps.color }]}>{gps.short}</Text><Text style={styles.statLbl}>GPS</Text></View>
          </View>
        </View>

        {/* Satellite dropdown */}
        <View style={styles.satWrap}>
          <Pressable onPress={() => setSatOpen(v => !v)} style={styles.satBtn}>
            <Text style={styles.satIcon}>{MAP_MODES.find(m => m.id === mapType)?.icon}</Text>
            <Text style={styles.satLbl}>{MAP_MODES.find(m => m.id === mapType)?.label}</Text>
            <Text style={styles.satChev}>{satOpen ? '▴' : '▾'}</Text>
          </Pressable>
          {satOpen ? (
            <View style={styles.satMenu}>
              {MAP_MODES.map(m => (
                <Pressable key={m.id} onPress={() => { setMapType(m.id); setSatOpen(false); }}
                  style={[styles.satItem, mapType === m.id && { backgroundColor: 'rgba(0,255,136,0.2)' }]}>
                  <Text style={styles.satIcon}>{m.icon}</Text>
                  <Text style={[styles.satItemLbl, mapType === m.id && { color: '#00ff88' }]}>{m.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        {/* Zoom buttons */}
        <View style={styles.zoomDock}>
          <Pressable onPress={zoomIn} style={styles.zoomBtn}><Text style={styles.zoomTxt}>＋</Text></Pressable>
          <Pressable onPress={zoomOut} style={styles.zoomBtn}><Text style={styles.zoomTxt}>－</Text></Pressable>
        </View>

        {/* GPS badge (top-left) */}
        <View style={styles.gpsBadge}>
          <View style={[styles.dot, { backgroundColor: gps.color }]} />
          <Text style={[styles.gpsBadgeTxt, { color: gps.color }]}>{gps.label} {gps.short}</Text>
        </View>

        {/* Toolbar */}
        <View style={styles.dock}>
          <DockBtn icon="📍" label="LOCATE" onPress={recenter} disabled={!liveLocation} />
          <DockBtn icon="＋" label="ADD"    onPress={addPointAtMe} disabled={!liveLocation || boundaryLocked} />
          <DockBtn icon="↶" label="UNDO"   onPress={undoLast} disabled={points.length === 0 || boundaryLocked} />
          <DockBtn icon="↷" label="REDO"   onPress={redoLast} disabled={redoStack.length === 0 || boundaryLocked} />
          <DockBtn icon="✏️" label="EDIT"   onPress={() => setRemoveMode(m => !m)} active={removeMode} disabled={points.length === 0 || boundaryLocked} />
          <DockBtn icon="🔒" label={boundaryLocked ? 'UNLOCK' : 'LOCK'} onPress={() => setBoundaryLocked(l => !l)} active={boundaryLocked} />
          <DockBtn icon="✋" label={manualMode ? 'MANUAL ✓' : 'MANUAL'} onPress={() => setManualMode(m => !m)} active={manualMode} />
        </View>

        {manualMode && !removeMode && !boundaryLocked ? (
          <View style={styles.hint}><Text style={styles.hintTxt}>Tap map to place points · tap MANUAL to exit</Text></View>
        ) : null}
        {removeMode ? (
          <View style={[styles.hint, { backgroundColor: 'rgba(255,59,92,0.9)' }]}>
            <Text style={styles.hintTxt}>Tap a numbered marker to remove it · tap EDIT to exit</Text>
          </View>
        ) : null}
        {boundaryLocked ? (
          <View style={[styles.hint, { backgroundColor: 'rgba(59,130,246,0.9)' }]}>
            <Text style={styles.hintTxt}>🔒 Boundary locked · tap UNLOCK to edit</Text>
          </View>
        ) : null}
        {locating ? (
          <View style={styles.gpsOverlay}><ActivityIndicator color={palette.neon} /><Text style={styles.gpsOverlayTxt}>Acquiring GPS…</Text></View>
        ) : null}
      </View>

      {/* ═══════════════ 3-TAB INTELLIGENCE PANEL ═══════════════ */}
      <View style={styles.tabBar}>
        {(['boundary','gps','analytics'] as Tab[]).map(t => (
          <Pressable key={t} onPress={() => setTab(t)} style={[styles.tabBtn, tab === t && styles.tabOn]}>
            <Text style={[styles.tabTxt, tab === t && { color: '#000' }]}>
              {t === 'boundary' ? '📐 BOUNDARY' : t === 'gps' ? '📡 GPS' : '🌾 ANALYTICS'}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView style={styles.tabBody} contentContainerStyle={{ padding: 14 }}>
        {tab === 'boundary' ? (
          <>
            <ConsoleRow label="Area" value={`${area.toFixed(3)} ha · ${(area * 2.471).toFixed(2)} ac`} />
            <ConsoleRow label="Perimeter" value={`${perimeter.toFixed(1)} m`} />
            <ConsoleRow label="Vertices" value={`${points.length}`} />
            <ConsoleRow label="Quality" value={quality.label} color={quality.color} />
            <ConsoleRow label="Boundary completeness" value={`${completionPct}%`} />
            <ConsoleRow label="Centroid" value={points.length >= 3 ? `${centroid.latitude.toFixed(5)}, ${centroid.longitude.toFixed(5)}` : '—'} mono />
            <ConsoleRow
              label="Measurement uncertainty"
              value={areaUncertaintyHa != null ? `±${areaUncertaintyHa.toFixed(2)} ha` : '—'}
              color={areaUncertaintyHa != null && areaUncertaintyHa > area * 0.15 ? '#ffb300' : '#00ff88'}
            />
            <ConsoleRow
              label="Validation"
              value={validatePolygon(points) ? `❌ ${validatePolygon(points)}` : points.length >= 3 ? '✅ Valid polygon' : '⏳ Not enough points'}
              color={validatePolygon(points) ? '#ff3b5c' : points.length >= 3 ? '#00ff88' : '#8899a6'}
            />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <Pressable onPress={saveDraft} style={styles.miniBtn}><Text style={styles.miniBtnTxt}>💾 SAVE DRAFT</Text></Pressable>
              <Pressable onPress={closePolygon} disabled={points.length < 3 || boundaryLocked} style={[styles.miniBtn, { borderColor: '#3b82f6' }, (points.length < 3 || boundaryLocked) && { opacity: 0.4 }]}>
                <Text style={[styles.miniBtnTxt, { color: '#3b82f6' }]}>🔗 CLOSE POLYGON</Text>
              </Pressable>
            </View>
          </>
        ) : null}

        {tab === 'gps' ? (
          <>
            <ConsoleRow label="Latitude" value={liveLocation ? liveLocation.latitude.toFixed(6) : '—'} mono />
            <ConsoleRow label="Longitude" value={liveLocation ? liveLocation.longitude.toFixed(6) : '—'} mono />
            <ConsoleRow label="Accuracy" value={liveLocation ? gps.short : '—'} color={gps.color} />
            <ConsoleRow label="Signal" value={gps.label} color={gps.color} />
            <ConsoleRow label="Last update" value={liveLocation ? `${Math.round((Date.now() - liveLocation.timestamp) / 1000)}s ago` : '—'} />
            <ConsoleRow label="Coordinate system" value="WGS84 (EPSG:4326)" mono />
            <Text style={styles.tabSectionLbl}>ACCURACY HISTORY (last {accuracyHistory.length})</Text>
            <View style={styles.sparkRow}>
              {accuracyHistory.length === 0 ? (
                <Text style={styles.tabHint}>Waiting for readings…</Text>
              ) : accuracyHistory.map((a, i) => {
                const pct = Math.max(8, Math.min(100, (a / 30) * 100));
                const color = a <= 10 ? '#00ff88' : a <= 20 ? '#ffb300' : '#ff3b5c';
                return <View key={i} style={{ flex: 1, height: `${pct}%`, backgroundColor: color, borderRadius: 1, minHeight: 3 }} />;
              })}
            </View>
            <View style={styles.noteBox}>
              <Text style={styles.noteTxt}>
                ⚠ A ±{liveLocation?.accuracy ? Math.round(liveLocation.accuracy) : '—'}m GPS reading tells you how precise the current fix is — not that every vertex is that precise. Boundary uncertainty on the Boundary tab is computed from total perimeter × average accuracy.
              </Text>
            </View>
          </>
        ) : null}

        {tab === 'analytics' ? (
          <>
            <ConsoleRow label="Farm centroid" value={points.length >= 3 ? `${centroid.latitude.toFixed(5)}, ${centroid.longitude.toFixed(5)}` : '—'} mono />
            <ConsoleRow label="Total mapped area" value={`${area.toFixed(3)} ha`} />
            <ConsoleRow label="Total (acres)" value={`${(area * 2.471).toFixed(2)} ac`} />
            <ConsoleRow
              label="Last NDVI"
              value={farmerCard?.last_ndvi != null
                ? `${Number(farmerCard.last_ndvi).toFixed(2)} (${farmerCard.last_ndvi_date || '—'})`
                : 'No NDVI data on file'}
              color={farmerCard?.last_ndvi != null ? '#00ff88' : '#8899a6'}
            />
            <ConsoleRow
              label="NDVI health"
              value={farmerCard?.last_ndvi != null
                ? (farmerCard.last_ndvi >= 0.6 ? 'HEALTHY' : farmerCard.last_ndvi >= 0.35 ? 'MODERATE' : 'POOR')
                : '—'}
              color={farmerCard?.last_ndvi != null ? (farmerCard.last_ndvi >= 0.6 ? '#00ff88' : farmerCard.last_ndvi >= 0.35 ? '#ffb300' : '#ff3b5c') : '#8899a6'}
            />

            <Text style={styles.tabSectionLbl}>SATELLITE INTELLIGENCE — ROADMAP</Text>
            <View style={styles.roadmapBox}>
              <Text style={styles.roadmapTxt}>
                These metrics need an external satellite API (Sentinel Hub / Planet / Copernicus). The UI is ready — wiring the API fills these in automatically:
              </Text>
              <Text style={styles.roadmapItem}>• NDMI (vegetation water content)</Text>
              <Text style={styles.roadmapItem}>• Soil moisture estimation</Text>
              <Text style={styles.roadmapItem}>• Land cover classification</Text>
              <Text style={styles.roadmapItem}>• Soil classification</Text>
              <Text style={styles.roadmapItem}>• Terrain / elevation / slope</Text>
              <Text style={styles.roadmapItem}>• Yield zones</Text>
              <Text style={styles.roadmapItem}>• Historical imagery comparison</Text>
            </View>
            <View style={styles.noteBox}>
              <Text style={styles.noteTxt}>
                📡 Satellite tiles on the map ARE real (Google/Esri imagery). But NDVI values, soil moisture etc. are processed data, not raw imagery — they require a separate integration.
              </Text>
            </View>
          </>
        ) : null}
      </ScrollView>

      {/* Save CTA */}
      <View style={styles.footer}>
        <Pressable
          onPress={() => {
            const r = buildReport();
            if (r.errors.length > 0) { Alert.alert('Cannot save', r.errors.join('\n')); return; }
            setVerifyOpen(true);
          }}
          disabled={saving || points.length < 3 || boundaryLocked}
          style={[styles.cta, (saving || points.length < 3 || boundaryLocked) && { opacity: 0.5 }]}
        >
          {saving ? <ActivityIndicator color="#000" />
            : <Text style={styles.ctaTxt}>{boundaryLocked ? '🔒 BOUNDARY LOCKED' : `VERIFY & SAVE (${area.toFixed(2)} ha)`}</Text>}
        </Pressable>
      </View>

      {/* Verify modal */}
      <Modal visible={verifyOpen} transparent animationType="slide" onRequestClose={() => setVerifyOpen(false)}>
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <ScrollView>
              <Text style={styles.modalTitle}>Verify Boundary</Text>
              <Text style={styles.modalSub}>Review before saving to the farm registry.</Text>
              {report ? (
                <>
                  <CheckRow ok={report.errors.length === 0} text={`Polygon validity — ${report.errors.length === 0 ? 'passed' : 'failed'}`} styles={styles} />
                  <CheckRow ok={report.errors.length === 0} text={`Self-intersection — ${report.errors.length === 0 ? 'none detected' : 'check errors'}`} styles={styles} />
                  <CheckRow ok={report.warnings.filter(w => w.includes('within 0.5m')).length === 0} text={`Duplicate points — ${report.warnings.filter(w => w.includes('within 0.5m')).length === 0 ? 'none' : 'see warnings'}`} styles={styles} />
                  <CheckRow ok={report.gpsStatus === 'good'} text={`GPS accuracy — ${report.gpsShort} (${report.gpsStatus})`} styles={styles} />
                  <CheckRow ok={true} text={`Area — ${report.area.toFixed(3)} ha · ${report.perimeter.toFixed(0)} m`} styles={styles} />
                  <CheckRow ok={true} text={`Vertices — ${report.vertices} valid`} styles={styles} />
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
                  {areaUncertaintyHa != null ? (
                    <View style={styles.noteBox}>
                      <Text style={styles.noteTxt}>Estimated uncertainty: ±{areaUncertaintyHa.toFixed(2)} ha on {area.toFixed(2)} ha total ({((areaUncertaintyHa / (area || 1)) * 100).toFixed(0)}%)</Text>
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
                  {saving ? <ActivityIndicator color="#000" /> : <Text style={[styles.modalBtnTxt, { color: '#000' }]}>SAVE FARM</Text>}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function DockBtn({ icon, label, onPress, disabled, active, danger }: any) {
  return (
    <Pressable onPress={onPress} disabled={disabled}
      style={[dockStyles.btn, active && dockStyles.btnActive, danger && dockStyles.btnDanger, disabled && { opacity: 0.35 }]}>
      <Text style={dockStyles.icon}>{icon}</Text>
      <Text style={[dockStyles.label, active && { color: '#000' }, danger && { color: '#ff3b5c' }]}>{label}</Text>
    </Pressable>
  );
}

function ConsoleRow({ label, value, mono, color }: any) {
  return (
    <View style={consoleStyles.row}>
      <Text style={consoleStyles.k}>{label}</Text>
      <Text style={[consoleStyles.v, mono && { fontFamily: 'monospace', fontSize: 11 }, color ? { color } : {}]}>{value}</Text>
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

const dockStyles = StyleSheet.create({
  btn: { width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(0,0,0,0.75)', borderWidth: 1.5, borderColor: 'rgba(0,255,136,0.5)', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  btnActive: { backgroundColor: '#00ff88', borderColor: '#00ff88' },
  btnDanger: { borderColor: '#ff3b5c' },
  icon: { fontSize: 20, fontWeight: '900' },
  label: { fontSize: 6, fontWeight: '900', color: '#00ff88', letterSpacing: 0.3, marginTop: 1 },
});

const consoleStyles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)' },
  k: { fontSize: 11, color: '#888' },
  v: { fontSize: 12, fontWeight: '600', color: '#fff' },
});

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  loadingTxt: { fontSize: 12, color: p.textMuted, marginTop: 12 },

  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
  headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  logo: { fontSize: 28, fontWeight: '900', color: p.neon, letterSpacing: 4 },
  headerBadges: { flexDirection: 'row', gap: 6 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, borderWidth: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  pillTxt: { fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  subtitle: { fontSize: 10, fontWeight: '900', color: p.textMuted, letterSpacing: 3, marginBottom: 2 },
  title: { fontSize: 22, fontWeight: '900', color: p.text, letterSpacing: -0.5 },

  farmerCard: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 20, marginBottom: 10, padding: 14, borderRadius: 14, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border },
  farmerName: { fontSize: 15, fontWeight: '900', color: p.text },
  farmerMeta: { fontSize: 11, color: p.textMuted, marginTop: 2 },
  farmerChip: { fontSize: 9, fontWeight: '900', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, borderWidth: 1 },
  farmerChipOk: { fontSize: 9, fontWeight: '900', color: '#00ff88' },
  farmerChipWarn: { fontSize: 9, fontWeight: '900', color: '#ffb300' },
  chevron: { fontSize: 22, color: p.textDim },

  statsPanel: { position: 'absolute', top: 12, alignSelf: 'center' },
  statsInner: { flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.82)', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  statCell: { paddingHorizontal: 10, alignItems: 'center' },
  statVal: { fontSize: 14, fontWeight: '900', color: '#fff', letterSpacing: -0.3 },
  statLbl: { fontSize: 7, fontWeight: '800', color: '#888', letterSpacing: 0.8, marginTop: 2 },
  statDivider: { width: 1, backgroundColor: 'rgba(255,255,255,0.08)' },

  satWrap: { position: 'absolute', top: 70, right: 12 },
  satBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.85)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1, borderColor: 'rgba(0,255,136,0.4)' },
  satIcon: { fontSize: 14 },
  satLbl: { fontSize: 10, fontWeight: '900', color: '#00ff88', letterSpacing: 0.5 },
  satChev: { fontSize: 10, color: '#00ff88' },
  satMenu: { marginTop: 4, backgroundColor: 'rgba(0,0,0,0.95)', borderRadius: 10, paddingVertical: 4, borderWidth: 1, borderColor: 'rgba(0,255,136,0.3)' },
  satItem: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8 },
  satItemLbl: { fontSize: 11, fontWeight: '700', color: '#ccc' },

  zoomDock: { position: 'absolute', top: 70, left: 12, gap: 6 },
  zoomBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.75)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  zoomTxt: { fontSize: 20, fontWeight: '900', color: '#fff' },

  gpsBadge: { position: 'absolute', top: 120, left: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.75)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  gpsBadgeTxt: { fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },

  marker: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#00ff88', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#000' },
  markerTxt: { fontSize: 11, fontWeight: '900', color: '#000' },
  modeSelWrap: { paddingHorizontal: 20, marginBottom: 8 },
  modeSelLbl: { fontSize: 10, fontWeight: '900', color: p.textMuted, letterSpacing: 2, marginBottom: 6 },
  modeSelRow: { flexDirection: 'row', gap: 6 },
  modeSelBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  modeSelBtnOn: { backgroundColor: p.neon, borderColor: p.neon },
  modeSelIcon: { fontSize: 16 },
  modeSelTxt: { fontSize: 9, fontWeight: '900', color: p.textMuted, letterSpacing: 1, marginTop: 2 },
  walkBtn: { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1.5, borderColor: p.neon, alignItems: 'center', backgroundColor: 'rgba(0,255,136,0.1)' },
  walkBtnTxt: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  walkHint: { fontSize: 10, color: p.textMuted, fontStyle: 'italic', alignSelf: 'center' },
  overlapWarn: { marginTop: 8, padding: 10, borderRadius: 8, backgroundColor: 'rgba(255,59,92,0.1)', borderWidth: 1, borderColor: '#ff3b5c' },
  overlapTxt: { fontSize: 11, color: '#ff3b5c', fontWeight: '700' },

  dock: { position: 'absolute', right: 12, top: '50%', marginTop: -220 },
  hint: { position: 'absolute', bottom: 20, alignSelf: 'center', backgroundColor: 'rgba(0,255,136,0.9)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  hintTxt: { fontSize: 11, fontWeight: '900', color: '#000', letterSpacing: 0.3 },
  gpsOverlay: { position: 'absolute', top: '50%', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.75)', marginTop: -20 },
  gpsOverlayTxt: { fontSize: 11, color: '#fff', fontWeight: '700' },

  tabBar: { flexDirection: 'row', gap: 4, paddingHorizontal: 12, paddingTop: 8, borderTopWidth: 1, borderTopColor: p.border, backgroundColor: p.obsidian },
  tabBtn: { flex: 1, paddingVertical: 10, borderRadius: 8, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  tabOn: { backgroundColor: p.neon, borderColor: p.neon },
  tabTxt: { fontSize: 9, fontWeight: '900', color: p.textMuted, letterSpacing: 0.8 },
  tabBody: { maxHeight: 260, backgroundColor: p.obsidian },
  tabSectionLbl: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1.5, marginTop: 12, marginBottom: 6 },
  tabHint: { fontSize: 11, color: p.textMuted, fontStyle: 'italic' },
  sparkRow: { flexDirection: 'row', alignItems: 'flex-end', height: 40, gap: 2, marginTop: 4, marginBottom: 8, backgroundColor: 'rgba(255,255,255,0.03)', paddingHorizontal: 4, paddingVertical: 4, borderRadius: 6 },
  miniBtn: { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: p.neon, alignItems: 'center' },
  miniBtnTxt: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  noteBox: { marginTop: 10, padding: 10, backgroundColor: 'rgba(59,130,246,0.08)', borderRadius: 8, borderWidth: 1, borderColor: 'rgba(59,130,246,0.3)' },
  noteTxt: { fontSize: 10, color: '#ccc', lineHeight: 15 },
  roadmapBox: { padding: 12, borderRadius: 8, backgroundColor: 'rgba(255,179,0,0.06)', borderWidth: 1, borderColor: 'rgba(255,179,0,0.3)', marginTop: 6 },
  roadmapTxt: { fontSize: 10, color: '#ccc', lineHeight: 15, marginBottom: 6 },
  roadmapItem: { fontSize: 10, color: '#ffb300', marginTop: 3, fontWeight: '600' },

  footer: { padding: 16, paddingBottom: 24, backgroundColor: p.obsidian, borderTopWidth: 1, borderTopColor: p.border },
  cta: { backgroundColor: p.neon, paddingVertical: 16, borderRadius: 14, alignItems: 'center' },
  ctaTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },

  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: p.obsidian, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '85%' },
  modalTitle: { fontSize: 22, fontWeight: '900', color: p.text, marginBottom: 4 },
  modalSub: { fontSize: 12, color: p.textMuted, marginBottom: 16 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  checkIcon: { fontSize: 16 },
  checkTxt: { fontSize: 12, color: p.text, flex: 1 },
  errBox: { marginTop: 16, padding: 12, borderRadius: 10, backgroundColor: 'rgba(255,59,92,0.1)', borderWidth: 1, borderColor: '#ff3b5c' },
  errTitle: { fontSize: 10, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1.2, marginBottom: 6 },
  errTxt: { fontSize: 12, color: p.text, lineHeight: 18 },
  warnBox: { marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: 'rgba(255,179,0,0.08)', borderWidth: 1, borderColor: '#ffb300' },
  warnTitle: { fontSize: 10, fontWeight: '900', color: '#ffb300', letterSpacing: 1.2, marginBottom: 6 },
  warnTxt: { fontSize: 12, color: p.text, lineHeight: 18 },
  modalBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, borderWidth: 1.5, alignItems: 'center' },
  modalBtnTxt: { fontSize: 12, fontWeight: '900', letterSpacing: 1 },
});
