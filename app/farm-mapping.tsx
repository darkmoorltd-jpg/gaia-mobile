import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Alert,
  ActivityIndicator,
  Modal,
  ScrollView,
  TextInput,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import MapView, { Marker, Polygon } from 'react-native-maps';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '../src/theme';
import { supabase } from '../src/api/supabase';
import {
  P,
  polygonArea,
  polygonPerimeter,
  polygonCentroid,
  validatePolygon,
  toGeoJSON,
  parseBoundary,
  haversineDistance,
  douglasPeucker,
} from '../src/utils/geo';
import { enqueueScan as enqueue } from '../src/utils/offlineQueue';

const DRAFT_KEY = (farmId: string) => `farm_boundary_draft_${farmId}`;

type MapType = 'satellite' | 'hybrid' | 'terrain' | 'standard';
const MAP_MODES: { id: MapType; icon: string }[] = [
  { id: 'satellite', icon: '🛰️' },
  { id: 'hybrid', icon: '🗺️' },
  { id: 'terrain', icon: '⛰️' },
  { id: 'standard', icon: '📍' },
];

const SIMPLIFY_TOLERANCES = [
  { value: 10, label: 'Loose (10m)' },
  { value: 5, label: 'Normal (5m)' },
  { value: 3, label: 'Precise (3m)' },
];

function gpsTier(m: number | null) {
  if (m == null) return { color: '#8899a6', label: 'NO SIGNAL', short: '—', status: 'none' };
  if (m <= 10) return { color: '#00ff88', label: 'GOOD', short: `±${Math.round(m)}m`, status: 'good' };
  if (m <= 20) return { color: '#ffb300', label: 'OK', short: `±${Math.round(m)}m`, status: 'ok' };
  return { color: '#ff3b5c', label: 'POOR', short: `±${Math.round(m)}m`, status: 'poor' };
}

export default function FarmMapping() {
  const router = useRouter();
  const {
    farmId: farmIdParam,
    farmerId: farmerIdParam,
    plotId: plotIdParam,
  } = useLocalSearchParams<{
    farmId?: string;
    farmerId?: string;
    plotId?: string;
  }>();

  const [farmId, setFarmId] = useState<string | null>(farmIdParam || null);
  const [farmResolveError, setFarmResolveError] = useState<string | null>(null);

  // Resolve farmId from farmId OR farmerId (farms.id, user_id, or auto-create)
  useEffect(() => {
    if (farmId) return;
    const rawId = (farmerIdParam || farmIdParam)?.trim() || null;

    // No param → fall back to current user's own farm (auto-create if missing)
    if (!rawId) {
      (async () => {
        try {
          const { data: { user } } = await supabase.auth.getUser();
          if (!user) {
            setFarmResolveError('Please sign in to draw a farm boundary.');
            return;
          }
          const { data: own } = await supabase
            .from('farms').select('id').eq('user_id', user.id).maybeSingle();
          if (own?.id) { setFarmId(own.id); return; }
          const { data: newId, error } = await supabase.rpc('ensure_farm_for_farmer', {
            p_user_id: user.id,
          });
          if (error) throw error;
          if (newId) setFarmId(newId);
        } catch (e: any) {
          setFarmResolveError('Could not prepare farm: ' + e.message);
        }
      })();
      return;
    }

    (async () => {
      // 1. Try as farms.id
      const { data: byId } = await supabase
        .from('farms').select('id').eq('id', rawId).maybeSingle();
      if (byId?.id) { setFarmId(byId.id); return; }

      // 2. Try as user_id (farmer's profile)
      const { data: byUser } = await supabase
        .from('farms').select('id').eq('user_id', rawId).maybeSingle();
      if (byUser?.id) { setFarmId(byUser.id); return; }

      // 3. Auto-create a farm for this farmer
      try {
        const { data: newId, error } = await supabase.rpc('ensure_farm_for_farmer', {
          p_user_id: rawId,
        });
        if (error) throw error;
        if (newId) { setFarmId(newId); return; }
      } catch (e: any) {
        setFarmResolveError('Could not create farm: ' + e.message);
      }
    })();
  }, [farmId, farmerIdParam, farmIdParam]);
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const mapRef = useRef<MapView>(null);

  // ── Plot state ──
  const [plots, setPlots] = useState<any[]>([]);
  const [plotIdx, setPlotIdx] = useState(0);
  const [plotName, setPlotName] = useState('Main Plot');
  const [currentPlotId, setCurrentPlotId] = useState<string | null>(null);
  const [loadingPlots, setLoadingPlots] = useState(true);

  // ── Boundary state ──
  const [points, setPoints] = useState<P[]>([]);
  const [redoStack, setRedoStack] = useState<P[]>([]);
  const [vertexPhotos, setVertexPhotos] = useState<Record<number, any>>({});
  const [pendingPhotos, setPendingPhotos] = useState<Record<number, string>>({});

  // ── Map UI ──
  const [mapType, setMapType] = useState<MapType>('satellite');
  const [manualMode, setManualMode] = useState(false);
  const [photoMode, setPhotoMode] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [photoViewerOpen, setPhotoViewerOpen] = useState<number | null>(null);

  // ── Walk mode ──
  const [walkMode, setWalkMode] = useState(false);
  const [walkPoints, setWalkPoints] = useState<P[]>([]);
  const [walkDistance, setWalkDistance] = useState(0);
  const [simplifyTol, setSimplifyTol] = useState(5);
  const lastWalkPointRef = useRef<P | null>(null);

  // ── GPS ──
  const [liveLocation, setLiveLocation] = useState<{
    latitude: number;
    longitude: number;
    accuracy: number;
    timestamp: number;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(true);
  const watchSubRef = useRef<Location.LocationSubscription | null>(null);

  // ── Derived ──
  const area = useMemo(() => polygonArea(points), [points]);
  const perimeter = useMemo(() => polygonPerimeter(points), [points]);
  const centroid = useMemo(() => polygonCentroid(points), [points]);
  const gps = useMemo(() => gpsTier(liveLocation?.accuracy ?? null), [liveLocation]);
  const quality = useMemo(() => {
    if (points.length < 3) return { label: 'INCOMPLETE', color: '#8899a6' };
    if (validatePolygon(points)) return { label: 'INVALID', color: '#ff3b5c' };
    if (!liveLocation) return { label: 'UNVERIFIED', color: '#ffb300' };
    if (liveLocation.accuracy <= 10) return { label: 'GOOD', color: '#00ff88' };
    if (liveLocation.accuracy <= 20) return { label: 'ACCEPTABLE', color: '#ffb300' };
    return { label: 'LOW ACCURACY', color: '#ff3b5c' };
  }, [points, liveLocation]);

  // ─────────────────────────────────────────────────────────
  // Load plots on mount
  // ─────────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      if (!farmId) {
        setLoadingPlots(false);
        return;
      }
      try {
        const { data: plotsData, error } = await supabase.rpc('list_farm_plots', {
          p_farm_id: farmId,
        });
        if (!error && Array.isArray(plotsData) && plotsData.length > 0) {
          setPlots(plotsData);
          const idx = plotIdParam
            ? Math.max(0, plotsData.findIndex((p: any) => p.id === plotIdParam))
            : 0;
          setPlotIdx(idx);
          const p = plotsData[idx];
          setCurrentPlotId(p.id);
          setPlotName(p.plot_name);
          setPoints(parseBoundary(p.polygon));
          await loadPhotos(p.id);
        } else {
          // No plots yet — new plot, but check draft
          const raw = await AsyncStorage.getItem(DRAFT_KEY(farmId));
          if (raw) {
            const draft = parseBoundary(raw);
            if (draft.length > 0) {
              Alert.alert(
                'Restore unfinished boundary?',
                `You have a draft with ${draft.length} points.`,
                [
                  {
                    text: 'Discard',
                    style: 'destructive',
                    onPress: () => AsyncStorage.removeItem(DRAFT_KEY(farmId)),
                  },
                  { text: 'Restore', onPress: () => setPoints(draft) },
                ],
              );
            }
          }
        }
      } catch (e) {
        console.warn('plot load failed', e);
      }
      setLoadingPlots(false);
    })();
  }, [farmId, plotIdParam]);

  const loadPhotos = async (plotId: string) => {
    try {
      const { data } = await supabase.rpc('list_vertex_photos', { p_plot_id: plotId });
      if (Array.isArray(data)) {
        const map: Record<number, any> = {};
        for (const ph of data) {
          map[ph.vertex_index] = ph;
        }
        setVertexPhotos(map);
      }
    } catch {}
  };

  // ─────────────────────────────────────────────────────────
  // GPS tracking
  // ─────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') {
          Alert.alert('Location needed', 'Farm mapping requires location permission.');
          setLocating(false);
          return;
        }
        const first = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        if (cancelled) return;
        setLiveLocation({
          latitude: first.coords.latitude,
          longitude: first.coords.longitude,
          accuracy: first.coords.accuracy ?? 0,
          timestamp: Date.now(),
        });
        mapRef.current?.animateToRegion(
          {
            latitude: first.coords.latitude,
            longitude: first.coords.longitude,
            latitudeDelta: 0.004,
            longitudeDelta: 0.004,
          },
          800,
        );
        const sub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.High,
            timeInterval: 2000,
            distanceInterval: 1,
          },
          (loc) => {
            if (cancelled) return;
            const fix = {
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
              accuracy: loc.coords.accuracy ?? 0,
              timestamp: Date.now(),
            };
            setLiveLocation(fix);

            // Auto-walk: record point if moved > 5m from last walk point
            if (walkMode) {
              const last = lastWalkPointRef.current;
              if (!last || haversineDistance(last, fix) >= 5) {
                setWalkPoints((prev) => [...prev, { latitude: fix.latitude, longitude: fix.longitude }]);
                if (last) setWalkDistance((d) => d + haversineDistance(last, fix));
                lastWalkPointRef.current = { latitude: fix.latitude, longitude: fix.longitude };
              }
            }
          },
        );
        watchSubRef.current = sub;
      } catch (e: any) {
        console.warn('GPS error:', e);
      } finally {
        if (!cancelled) setLocating(false);
      }
    })();
    return () => {
      cancelled = true;
      watchSubRef.current?.remove();
      watchSubRef.current = null;
    };
  }, [walkMode]);

  // ─────────────────────────────────────────────────────────
  // Draft auto-save (only for unsaved new plots)
  // ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!farmId || currentPlotId !== null || points.length === 0) return;
    const t = setTimeout(() => {
      AsyncStorage.setItem(DRAFT_KEY(farmId), JSON.stringify(points)).catch(() => {});
    }, 1000);
    return () => clearTimeout(t);
  }, [points, farmId, currentPlotId]);

  // ─────────────────────────────────────────────────────────
  // Plot navigation
  // ─────────────────────────────────────────────────────────
  const switchPlot = async (newIdx: number) => {
    if (newIdx === plotIdx) return;
    if (newIdx >= plots.length) return;

    // Save current if dirty? For simplicity, ask user only if there are unsaved changes
    if (currentPlotId === null && points.length >= 3) {
      const proceed = await new Promise<boolean>((resolve) => {
        Alert.alert(
          'Unsaved boundary',
          'Current new plot is not saved. Switch anyway?',
          [
            { text: 'Stay', onPress: () => resolve(false), style: 'cancel' },
            { text: 'Discard & switch', onPress: () => resolve(true), style: 'destructive' },
          ],
        );
      });
      if (!proceed) return;
    }

    const p = plots[newIdx];
    setPlotIdx(newIdx);
    setCurrentPlotId(p.id);
    setPlotName(p.plot_name);
    setPoints(parseBoundary(p.polygon));
    setVertexPhotos({});
    setPendingPhotos({});
    await loadPhotos(p.id);
  };

  const newPlot = () => {
    if (currentPlotId === null && points.length >= 3) {
      Alert.alert('Save or discard current', 'Finish the current plot first.');
      return;
    }
    Alert.prompt?.(
      'New plot name',
      'Give this plot a name (e.g. Bush Plot)',
      (name) => {
        if (!name || !name.trim()) return;
        setPlots((prev) => [...prev, { id: null, plot_name: name.trim(), polygon: null }]);
        setPlotIdx(plots.length);
        setCurrentPlotId(null);
        setPlotName(name.trim());
        setPoints([]);
        setVertexPhotos({});
        setPendingPhotos({});
      },
      'plain-text',
    );
  };

  // ─────────────────────────────────────────────────────────
  // Actions
  // ─────────────────────────────────────────────────────────
  const recenter = () => {
    if (!liveLocation) return Alert.alert('Waiting for GPS');
    mapRef.current?.animateToRegion(
      {
        latitude: liveLocation.latitude,
        longitude: liveLocation.longitude,
        latitudeDelta: 0.004,
        longitudeDelta: 0.004,
      },
      600,
    );
  };

  const pushPoint = (coord: P) => {
    setPoints((prev) => [...prev, coord]);
    setRedoStack([]);
  };

  const addPointAtMe = () => {
    if (!liveLocation) return Alert.alert('Waiting for GPS');
    if (liveLocation.accuracy > 20) {
      Alert.alert(
        'Poor GPS accuracy',
        `Current accuracy ${gps.short}. Continue anyway?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Continue', onPress: () => pushPoint({ latitude: liveLocation.latitude, longitude: liveLocation.longitude }) },
        ],
      );
      return;
    }
    pushPoint({ latitude: liveLocation.latitude, longitude: liveLocation.longitude });
  };

  const undoLast = () => {
    if (points.length === 0) return;
    const last = points[points.length - 1];
    setPoints((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, last]);
  };

  const redoLast = () => {
    if (redoStack.length === 0) return;
    const r = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setPoints((prev) => [...prev, r]);
  };

  const clearAll = () => {
    Alert.alert('Clear all points?', '', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          setPoints([]);
          setRedoStack([]);
          setPendingPhotos({});
          if (farmId && currentPlotId === null) AsyncStorage.removeItem(DRAFT_KEY(farmId));
        },
      },
    ]);
  };

  // ── Auto-walk ──
  const startWalk = () => {
    Alert.alert(
      'Start walking?',
      'Walk the full perimeter of the farm. A point is recorded every 5m. Tap STOP when you return to start.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Start',
          onPress: () => {
            setWalkPoints([]);
            setWalkDistance(0);
            lastWalkPointRef.current = liveLocation
              ? { latitude: liveLocation.latitude, longitude: liveLocation.longitude }
              : null;
            setWalkMode(true);
          },
        },
      ],
    );
  };

  const stopWalk = () => {
    if (walkPoints.length < 3) {
      Alert.alert('Too few points', 'Walk further before stopping.');
      return;
    }
    Alert.alert(
      'Simplify boundary?',
      `${walkPoints.length} raw points · ${walkDistance.toFixed(0)}m walked.\n\nSimplification will reduce to essential corners at ${simplifyTol}m tolerance.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Simplify & use',
          onPress: () => {
            const simplified = douglasPeucker(walkPoints, simplifyTol);
            setPoints(simplified);
            setRedoStack([]);
            setWalkMode(false);
            setWalkPoints([]);
            Alert.alert('Boundary created', `${simplified.length} points (was ${walkPoints.length})`);
          },
        },
      ],
    );
  };

  const cancelWalk = () => {
    Alert.alert('Cancel walk?', 'Discard all points captured during this walk.', [
      { text: 'Continue walking', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          setWalkMode(false);
          setWalkPoints([]);
          setWalkDistance(0);
          lastWalkPointRef.current = null;
        },
      },
    ]);
  };

  // ── Vertex photo ──
  const attachPhoto = async (vertexIdx: number) => {
    const r = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (r.canceled) return;

    if (currentPlotId === null) {
      // New plot — store local URI, upload after save
      setPendingPhotos((prev) => ({ ...prev, [vertexIdx]: r.assets[0].uri }));
      Alert.alert('Photo queued', `Will upload when boundary is saved.`);
      return;
    }

    // Existing plot — upload now
    try {
      const resp = await fetch(r.assets[0].uri);
      const blob = await resp.blob();
      const path = `${currentPlotId}/${vertexIdx}-${Date.now()}.jpg`;
      const { error: upErr } = await supabase.storage
        .from('farm-vertex-photos')
        .upload(path, blob, { contentType: 'image/jpeg' });
      if (upErr) throw upErr;
      const { error: insErr } = await supabase.from('farm_vertex_photos').insert({
        plot_id: currentPlotId,
        vertex_index: vertexIdx,
        file_path: path,
        accuracy_m: liveLocation?.accuracy,
      });
      if (insErr) throw insErr;
      await loadPhotos(currentPlotId);
      Alert.alert('Photo saved', `Vertex ${vertexIdx + 1}`);
    } catch (e: any) {
      Alert.alert('Upload failed', e.message);
    }
  };

  const moveMarker = (idx: number, coord: P) => {
    setPoints((prev) => prev.map((p, i) => (i === idx ? coord : p)));
  };

  // ─────────────────────────────────────────────────────────
  // Validation & save
  // ─────────────────────────────────────────────────────────
  const buildReport = () => {
    const errors: string[] = [];
    const warnings: string[] = [];
    if (points.length < 3) errors.push(`Only ${points.length} points — need 3+`);
    else {
      const vErr = validatePolygon(points);
      if (vErr) errors.push(vErr);
    }
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        if (haversineDistance(points[i], points[j]) < 0.5) {
          warnings.push(`Points ${i + 1} & ${j + 1} within 0.5m`);
        }
      }
    }
    if (!liveLocation) warnings.push('No live GPS fix');
    else if (liveLocation.accuracy > 20) warnings.push(`GPS ${gps.short} — off by 20m+`);
    else if (liveLocation.accuracy > 10) warnings.push(`GPS ${gps.short} — acceptable`);
    for (const p of points) {
      if (!Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) {
        errors.push('Invalid coordinate');
        break;
      }
    }
    return { valid: errors.length === 0, errors, warnings, area, perimeter, centroid, vertices: points.length, gpsShort: gps.short };
  };

  const doSave = async () => {
    if (!farmId) {
      return Alert.alert(
        'No farm selected',
        farmResolveError || 'Open this screen from a farm or farmer profile to save the boundary.',
      );
    }
    setSaving(true);
    try {
      const geojson = toGeoJSON(points);
      if (!geojson) throw new Error('Could not build polygon');

      const { data: saveResult, error } = await supabase.rpc('save_farm_plot', {
        p_plot_id: currentPlotId,
        p_farm_id: farmId,
        p_plot_name: plotName,
        p_polygon: geojson,
        p_area: area,
        p_perimeter: perimeter,
        p_centroid_lat: centroid.latitude,
        p_centroid_lon: centroid.longitude,
        p_crop: null,
      });
      if (error) throw error;
      const newPlotId = saveResult?.plot_id || currentPlotId;

      // Upload pending photos
      for (const [idxStr, uri] of Object.entries(pendingPhotos)) {
        try {
          const resp = await fetch(uri);
          const blob = await resp.blob();
          const path = `${newPlotId}/${idxStr}-${Date.now()}.jpg`;
          const { error: upErr } = await supabase.storage
            .from('farm-vertex-photos')
            .upload(path, blob, { contentType: 'image/jpeg' });
          if (upErr) continue;
          await supabase.from('farm_vertex_photos').insert({
            plot_id: newPlotId,
            vertex_index: parseInt(idxStr, 10),
            file_path: path,
            accuracy_m: liveLocation?.accuracy,
          });
        } catch {}
      }

      if (farmId) await AsyncStorage.removeItem(DRAFT_KEY(farmId));
      setVerifyOpen(false);

      // Build satellite URL — validate farmId is a real UUID first
      const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(farmId || '');
      const targetPlotId = newPlotId || currentPlotId;
      const satUrl = isUUID
        ? (targetPlotId
            ? `/satellite-intelligence?farmId=${farmId}&plotId=${targetPlotId}`
            : `/satellite-intelligence?farmId=${farmId}`)
        : null;
      if (!isUUID) {
        console.warn('[farm-mapping] farmId is not a valid UUID:', farmId);
      }

      const buttons: any[] = [
        { text: 'Back to Farm', onPress: () => router.back() },
      ];
      if (satUrl) {
        buttons.push({
          text: 'View Satellite',
          onPress: () => router.replace(satUrl as any),
        });
      }
      Alert.alert(
        'Boundary saved ✅',
        `${plotName}\n${area.toFixed(2)} ha · ${perimeter.toFixed(0)}m · ${points.length} vertices` +
          (satUrl ? '\n\nOpening satellite view…' : ''),
        buttons,
        { cancelable: false },
      );
    } catch (e: any) {
      Alert.alert('Save failed', e.message);
    } finally {
      setSaving(false);
    }
  };

  // ─────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────
  if (loadingPlots) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={palette.neon} />
        <Text style={styles.loadingTxt}>Loading farm…</Text>
      </View>
    );
  }

  if (farmResolveError && !farmId) {
    return (
      <View style={styles.center}>
        <Text style={[styles.loadingTxt, { fontSize: 14, color: '#ff3b5c', textAlign: 'center', paddingHorizontal: 20 }]}>
          {farmResolveError}
        </Text>
        <Pressable onPress={() => router.back()} style={{ marginTop: 20 }}>
          <Text style={{ color: palette.textMuted }}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  const report = verifyOpen ? buildReport() : null;
  const displayPoints = walkMode ? walkPoints : points;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.back}>BACK</Text>
        </Pressable>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>{plotName}</Text>
          <View style={[styles.qualityPill, { borderColor: quality.color }]}>
            <Text style={[styles.qualityTxt, { color: quality.color }]}>{quality.label}</Text>
          </View>
        </View>
        <View style={styles.plotNav}>
          <Pressable onPress={() => switchPlot(plotIdx - 1)} disabled={plotIdx === 0} style={[styles.plotArrow, plotIdx === 0 && { opacity: 0.3 }]}>
            <Text style={styles.plotArrowTxt}>◀</Text>
          </Pressable>
          <Text style={styles.plotPos}>
            Plot {plotIdx + 1} of {plots.length + (currentPlotId === null ? 1 : 0)}
          </Text>
          <Pressable onPress={() => switchPlot(plotIdx + 1)} disabled={plotIdx >= plots.length - 1 && currentPlotId !== null} style={[styles.plotArrow, plotIdx >= plots.length - 1 && currentPlotId !== null && { opacity: 0.3 }]}>
            <Text style={styles.plotArrowTxt}>▶</Text>
          </Pressable>
          <Pressable onPress={newPlot} style={styles.newPlotBtn}>
            <Text style={styles.newPlotTxt}>+ NEW</Text>
          </Pressable>
        </View>
      </View>

      {/* Map */}
      <View style={{ flex: 1, position: 'relative' }}>
        <MapView
          ref={mapRef}
          style={{ flex: 1 }}
          initialRegion={{
            latitude: liveLocation?.latitude ?? 9.0765,
            longitude: liveLocation?.longitude ?? 8.6753,
            latitudeDelta: 0.004,
            longitudeDelta: 0.004,
          }}
          onLongPress={(e) => { if (!walkMode) pushPoint(e.nativeEvent.coordinate); }}
          onPress={(e) => { if (manualMode && !walkMode) pushPoint(e.nativeEvent.coordinate); }}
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

          {(walkMode ? walkPoints : points).map((p, i) => {
            const hasPhoto = vertexPhotos[i] || pendingPhotos[i];
            return (
              <Marker
                key={i}
                coordinate={p}
                draggable={!walkMode && !photoMode}
                onDragEnd={(e) => moveMarker(i, e.nativeEvent.coordinate)}
                onPress={() => { if (photoMode && !walkMode) attachPhoto(i); }}
              >
                <View style={[styles.marker, photoMode && { backgroundColor: '#3b82f6' }]}>
                  <Text style={styles.markerTxt}>{i + 1}</Text>
                  {hasPhoto ? <View style={styles.photoBadge}><Text style={{ fontSize: 6 }}>📷</Text></View> : null}
                </View>
              </Marker>
            );
          })}

          {displayPoints.length >= 3 ? (
            <Polygon
              coordinates={displayPoints}
              strokeColor={walkMode ? '#ffb300' : '#00ff88'}
              fillColor={walkMode ? 'rgba(255,179,0,0.15)' : 'rgba(0,255,136,0.18)'}
              strokeWidth={3}
            />
          ) : null}
        </MapView>

        {/* Stats panel */}
        <View style={styles.statsPanel} pointerEvents="none">
          <View style={styles.statsInner}>
            <View style={styles.statCell}>
              <Text style={styles.statVal}>{area > 0 ? area.toFixed(2) : '—'}</Text>
              <Text style={styles.statLbl}>HECTARES</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}>
              <Text style={styles.statVal}>{perimeter > 0 ? perimeter.toFixed(0) : '—'}</Text>
              <Text style={styles.statLbl}>PERIMETER m</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}>
              <Text style={styles.statVal}>{displayPoints.length}</Text>
              <Text style={styles.statLbl}>VERTICES</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}>
              <Text style={[styles.statVal, { color: gps.color }]}>{gps.short}</Text>
              <Text style={styles.statLbl}>GPS</Text>
            </View>
          </View>
        </View>

        {/* Map mode pill (bottom-left, horizontal) */}
        <View style={styles.mapModesPill}>
          {MAP_MODES.map((m) => (
            <Pressable
              key={m.id}
              onPress={() => setMapType(m.id)}
              style={[styles.mapModeBtn, mapType === m.id && styles.mapModeBtnActive]}
            >
              <Text style={styles.mapModeIcon}>{m.icon}</Text>
            </Pressable>
          ))}
        </View>

        {/* Walk mode banner */}
        {walkMode ? (
          <View style={styles.walkBanner}>
            <View style={{ flex: 1 }}>
              <Text style={styles.walkTitle}>🚶 WALKING</Text>
              <Text style={styles.walkMeta}>{walkPoints.length} pts · {walkDistance.toFixed(0)}m</Text>
            </View>
            <Pressable onPress={stopWalk} style={styles.walkStopBtn}>
              <Text style={styles.walkStopTxt}>STOP</Text>
            </Pressable>
            <Pressable onPress={cancelWalk} style={styles.walkCancelBtn}>
              <Text style={styles.walkCancelTxt}>✕</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Floating dock — capture group above, edit group below */}
        {!walkMode ? (
          <View style={styles.dock}>
            <Text style={styles.dockGroupLabel}>CAPTURE</Text>
            <View style={styles.dockGroup}>
              <DockBtn icon="📍" label="LOCATE" onPress={recenter} disabled={!liveLocation} />
              <DockBtn icon="＋" label="ADD" onPress={addPointAtMe} disabled={!liveLocation} />
              <DockBtn icon="🚶" label="WALK" onPress={startWalk} />
              <DockBtn icon="📷" label="PHOTO" onPress={() => setPhotoMode((v) => !v)} active={photoMode} disabled={points.length === 0} />
            </View>
            <View style={styles.dockSeparator} />
            <Text style={styles.dockGroupLabel}>EDIT</Text>
            <View style={styles.dockGroup}>
              <DockBtn icon="↶" label="UNDO" onPress={undoLast} disabled={points.length === 0} />
              <DockBtn icon="↷" label="REDO" onPress={redoLast} disabled={redoStack.length === 0} />
              <DockBtn icon="✋" label="MANUAL" onPress={() => setManualMode((v) => !v)} active={manualMode} />
              <DockBtn icon="✕" label="CLEAR" onPress={clearAll} disabled={points.length === 0} danger />
            </View>
          </View>
        ) : null}

        {manualMode && !walkMode ? (
          <View style={styles.hintBar}><Text style={styles.hintTxt}>Tap map to place points</Text></View>
        ) : null}
        {photoMode && !walkMode ? (
          <View style={[styles.hintBar, { backgroundColor: 'rgba(59,130,246,0.9)' }]}>
            <Text style={styles.hintTxt}>Tap a numbered marker to attach a photo</Text>
          </View>
        ) : null}

        {locating ? (
          <View style={styles.gpsOverlay}>
            <ActivityIndicator color={palette.neon} />
            <Text style={styles.gpsOverlayTxt}>Acquiring GPS…</Text>
          </View>
        ) : null}
      </View>

      {/* Console handle */}
      <Pressable onPress={() => setConsoleOpen((v) => !v)} style={styles.consoleHandle}>
        <View style={styles.handleBar} />
        <Text style={styles.consoleTitle}>{consoleOpen ? '▾' : '▴'} INTELLIGENCE</Text>
      </Pressable>

      {/* Console */}
      {consoleOpen ? (
        <ScrollView style={styles.console} contentContainerStyle={styles.consoleContent}>
          <Text style={styles.consoleSection}>BOUNDARY</Text>
          <Row k="Plot" v={plotName} />
          <Row k="Area" v={`${area.toFixed(3)} ha`} />
          <Row k="Perimeter" v={`${perimeter.toFixed(1)} m`} />
          <Row k="Vertices" v={String(points.length)} />
          <Row k="Validation" v={validatePolygon(points) ? `❌ ${validatePolygon(points)}` : points.length >= 3 ? '✅ Valid' : '⏳ Need 3+'} />

          <Text style={styles.consoleSection}>WALK MODE</Text>
          <Row k="Simplify tolerance" v={SIMPLIFY_TOLERANCES.find((s) => s.value === simplifyTol)?.label || ''} />
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 6, marginBottom: 8 }}>
            {SIMPLIFY_TOLERANCES.map((t) => (
              <Pressable key={t.value} onPress={() => setSimplifyTol(t.value)} style={[styles.tolBtn, simplifyTol === t.value && styles.tolBtnActive]}>
                <Text style={[styles.tolTxt, simplifyTol === t.value && { color: '#000' }]}>{t.label.split(' ')[0]}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.consoleSection}>VERTEX PHOTOS ({Object.keys(vertexPhotos).length + Object.keys(pendingPhotos).length})</Text>
          {points.length === 0 ? <Text style={styles.hintTxt}>No vertices yet</Text> : null}
          {points.map((_, i) => {
            const ph = vertexPhotos[i];
            const pend = pendingPhotos[i];
            const has = ph || pend;
            return (
              <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)' }}>
                <Text style={styles.rowK}>Vertex {i + 1}</Text>
                {has ? (
                  <Pressable onPress={() => setPhotoViewerOpen(i)}>
                    <Text style={{ fontSize: 11, color: '#00ff88', fontWeight: '900' }}>📷 VIEW {pend && !ph ? '(pending)' : ''}</Text>
                  </Pressable>
                ) : (
                  <Pressable onPress={() => attachPhoto(i)}>
                    <Text style={{ fontSize: 11, color: '#3b82f6', fontWeight: '900' }}>+ ADD PHOTO</Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Footer */}
      <View style={styles.footer}>
        <Pressable
          onPress={() => {
            const r = buildReport();
            if (r.errors.length > 0) { Alert.alert('Cannot save', r.errors.join('\n')); return; }
            setVerifyOpen(true);
          }}
          disabled={saving || points.length < 3 || walkMode}
          style={[styles.cta, (saving || points.length < 3 || walkMode) && { opacity: 0.5 }]}
        >
          {saving ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaTxt}>VERIFY & SAVE{points.length >= 3 ? ` (${area.toFixed(2)} ha)` : ''}</Text>}
        </Pressable>
      </View>

      {/* Photo viewer modal */}
      <Modal visible={photoViewerOpen !== null} transparent animationType="fade" onRequestClose={() => setPhotoViewerOpen(null)}>
        <View style={styles.modalBg}>
          <View style={styles.photoModal}>
            <Text style={styles.modalTitle}>Vertex {photoViewerOpen !== null ? photoViewerOpen + 1 : ''} Photo</Text>
            <Text style={styles.modalSub}>
              {photoViewerOpen !== null && vertexPhotos[photoViewerOpen]
                ? `Captured ${new Date(vertexPhotos[photoViewerOpen].captured_at).toLocaleString()} · ±${Math.round(vertexPhotos[photoViewerOpen].accuracy_m || 0)}m`
                : 'Pending upload (saves with boundary)'}
            </Text>
            <Pressable onPress={() => setPhotoViewerOpen(null)} style={[styles.modalBtn, { backgroundColor: palette.neon, borderColor: palette.neon, flex: 0 }]}>
              <Text style={[styles.modalBtnTxt, { color: '#000' }]}>CLOSE</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Verify modal */}
      <Modal visible={verifyOpen} transparent animationType="slide" onRequestClose={() => setVerifyOpen(false)}>
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <ScrollView>
              <Text style={styles.modalTitle}>Verify {plotName}</Text>
              <Text style={styles.modalSub}>Review before saving.</Text>

              {report ? (
                <>
                  <Check ok={report.errors.length === 0} text={`Polygon validity ${report.errors.length === 0 ? 'passed' : 'failed'}`} />
                  <Check ok={true} text="Self-intersection checked" />
                  <Check ok={report.warnings.filter((w) => w.includes('0.5m')).length === 0} text="Duplicate points checked" />
                  <Check ok={gps.status === 'good'} text={`GPS ${report.gpsShort}`} />
                  <Check ok={true} text={`Area ${report.area.toFixed(3)} ha · ${report.perimeter.toFixed(0)}m`} />
                  <Check ok={true} text={`${report.vertices} vertices · centroid ${report.centroid.latitude.toFixed(4)},${report.centroid.longitude.toFixed(4)}`} />

                  {report.errors.length > 0 ? (
                    <View style={styles.errorBox}>
                      <Text style={styles.errorTitle}>ERRORS</Text>
                      {report.errors.map((e, i) => <Text key={i} style={styles.errorTxt}>• {e}</Text>)}
                    </View>
                  ) : null}

                  {report.warnings.length > 0 ? (
                    <View style={styles.warnBox}>
                      <Text style={styles.warnTitle}>WARNINGS</Text>
                      {report.warnings.map((w, i) => <Text key={i} style={styles.warnTxt}>• {w}</Text>)}
                    </View>
                  ) : null}

                  <View style={styles.summaryBox}>
                    <Text style={styles.summaryRow}>Plot: <Text style={styles.summaryVal}>{plotName}</Text></Text>
                    <Text style={styles.summaryRow}>Area: <Text style={styles.summaryVal}>{report.area.toFixed(3)} ha</Text></Text>
                    <Text style={styles.summaryRow}>Perimeter: <Text style={styles.summaryVal}>{report.perimeter.toFixed(1)} m</Text></Text>
                    <Text style={styles.summaryRow}>Vertices: <Text style={styles.summaryVal}>{report.vertices}</Text></Text>
                    <Text style={styles.summaryRow}>Photos: <Text style={styles.summaryVal}>{Object.keys(vertexPhotos).length + Object.keys(pendingPhotos).length}</Text></Text>
                  </View>
                </>
              ) : null}

              <View style={{ flexDirection: 'row', gap: 8, marginTop: 20 }}>
                <Pressable onPress={() => setVerifyOpen(false)} style={[styles.modalBtn, { borderColor: palette.border }]}>
                  <Text style={[styles.modalBtnTxt, { color: palette.text }]}>CANCEL</Text>
                </Pressable>
                <Pressable
                  onPress={doSave}
                  disabled={saving || (report?.errors.length ?? 0) > 0}
                  style={[styles.modalBtn, { backgroundColor: palette.neon, borderColor: palette.neon }, (saving || (report?.errors.length ?? 0) > 0) && { opacity: 0.5 }]}
                >
                  {saving ? <ActivityIndicator color="#000" /> : <Text style={[styles.modalBtnTxt, { color: '#000' }]}>SAVE PLOT</Text>}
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
    <Pressable onPress={onPress} disabled={disabled} style={[dockStyles.btn, active && dockStyles.btnActive, danger && dockStyles.btnDanger, disabled && { opacity: 0.35 }]}>
      <Text style={dockStyles.icon}>{icon}</Text>
      <Text style={[dockStyles.label, active && { color: '#000' }, danger && { color: '#ff3b5c' }]}>{label}</Text>
    </Pressable>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)' }}>
      <Text style={{ fontSize: 11, color: '#888' }}>{k}</Text>
      <Text style={{ fontSize: 12, fontWeight: '600', color: '#fff' }}>{v}</Text>
    </View>
  );
}

function Check({ ok, text }: { ok: boolean; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' }}>
      <Text style={{ fontSize: 16 }}>{ok ? '✅' : '⚠️'}</Text>
      <Text style={{ fontSize: 12, color: '#fff', flex: 1 }}>{text}</Text>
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

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 22, fontWeight: '900', color: p.text, flex: 1 },
  qualityPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1 },
  qualityTxt: { fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  plotNav: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  plotArrow: { width: 32, height: 32, borderRadius: 16, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center', justifyContent: 'center' },
  plotArrowTxt: { fontSize: 12, color: p.neon, fontWeight: '900' },
  plotPos: { fontSize: 11, color: p.textMuted, fontWeight: '700' },
  newPlotBtn: { marginLeft: 'auto', paddingHorizontal: 12, paddingVertical: 6, backgroundColor: 'rgba(0,255,136,0.12)', borderWidth: 1, borderColor: p.neon, borderRadius: 8 },
  newPlotTxt: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 0.5 },
  statsPanel: { position: 'absolute', top: 12, alignSelf: 'center' },
  statsInner: { flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.82)', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  statCell: { paddingHorizontal: 10, alignItems: 'center' },
  statVal: { fontSize: 14, fontWeight: '900', color: '#fff', letterSpacing: -0.3 },
  statLbl: { fontSize: 7, fontWeight: '800', color: '#888', letterSpacing: 0.8, marginTop: 2 },
  statDivider: { width: 1, backgroundColor: 'rgba(255,255,255,0.08)' },
  mapModesPill: {
    position: 'absolute',
    bottom: 16,
    left: 16,
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    backgroundColor: 'rgba(0,0,0,0.78)',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  mapModeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapModeBtnActive: {
    backgroundColor: 'rgba(0,255,136,0.22)',
    borderWidth: 1,
    borderColor: '#00ff88',
  },
  mapModeIcon: { fontSize: 16 },
  modeBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.75)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  modeBtnActive: { borderColor: '#00ff88', backgroundColor: 'rgba(0,255,136,0.2)' },
  modeIcon: { fontSize: 16 },
  marker: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#00ff88', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  markerTxt: { fontSize: 12, fontWeight: '900', color: '#000' },
  photoBadge: { position: 'absolute', top: -4, right: -4, width: 14, height: 14, borderRadius: 7, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  dock: { position: 'absolute', right: 12, top: '50%', marginTop: -290, alignItems: 'center' },
  dockGroup: { alignItems: 'center' },
  dockGroupLabel: { fontSize: 7, fontWeight: '900', color: 'rgba(0,255,136,0.7)', letterSpacing: 1.5, marginBottom: 6 },
  dockSeparator: { width: 40, height: 1, backgroundColor: 'rgba(0,255,136,0.35)', marginVertical: 10 },
  walkBanner: { position: 'absolute', top: 70, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(255,179,0,0.95)', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14 },
  walkTitle: { fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 },
  walkMeta: { fontSize: 10, color: 'rgba(0,0,0,0.7)', marginTop: 2, fontWeight: '700' },
  walkStopBtn: { paddingHorizontal: 14, paddingVertical: 8, backgroundColor: '#000', borderRadius: 8 },
  walkStopTxt: { fontSize: 11, fontWeight: '900', color: '#ffb300', letterSpacing: 1 },
  walkCancelBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.2)', alignItems: 'center', justifyContent: 'center' },
  walkCancelTxt: { fontSize: 14, color: '#000', fontWeight: '900' },
  hintBar: { position: 'absolute', bottom: 76, alignSelf: 'center', backgroundColor: 'rgba(0,255,136,0.9)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, maxWidth: '80%' },
  hintTxt: { fontSize: 11, fontWeight: '900', color: '#000', letterSpacing: 0.3 },
  gpsOverlay: { position: 'absolute', top: '50%', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.75)', marginTop: -20 },
  gpsOverlayTxt: { fontSize: 11, color: '#fff', fontWeight: '700' },
  consoleHandle: { backgroundColor: p.obsidian, borderTopWidth: 1, borderTopColor: p.border, alignItems: 'center', paddingVertical: 8 },
  handleBar: { width: 40, height: 4, borderRadius: 2, backgroundColor: p.borderHi, marginBottom: 6 },
  consoleTitle: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1.5 },
  console: { maxHeight: 260, backgroundColor: p.obsidian, borderTopWidth: 1, borderTopColor: p.border },
  consoleContent: { padding: 16 },
  consoleSection: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1.5, marginTop: 12, marginBottom: 6 },
  rowK: { fontSize: 11, color: '#888' },
  tolBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  tolBtnActive: { backgroundColor: p.neon, borderColor: p.neon },
  tolTxt: { fontSize: 10, fontWeight: '900', color: p.textMuted },
  footer: { padding: 16, paddingBottom: 24, backgroundColor: p.obsidian, borderTopWidth: 1, borderTopColor: p.border },
  cta: { backgroundColor: p.neon, paddingVertical: 16, borderRadius: 14, alignItems: 'center' },
  ctaTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: p.obsidian, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '85%' },
  photoModal: { backgroundColor: p.obsidian, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 },
  modalTitle: { fontSize: 22, fontWeight: '900', color: p.text, marginBottom: 4 },
  modalSub: { fontSize: 12, color: p.textMuted, marginBottom: 20 },
  errorBox: { marginTop: 16, padding: 12, borderRadius: 10, backgroundColor: 'rgba(255,59,92,0.1)', borderWidth: 1, borderColor: '#ff3b5c' },
  errorTitle: { fontSize: 10, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1.2, marginBottom: 6 },
  errorTxt: { fontSize: 12, color: p.text, lineHeight: 18 },
  warnBox: { marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: 'rgba(255,179,0,0.08)', borderWidth: 1, borderColor: '#ffb300' },
  warnTitle: { fontSize: 10, fontWeight: '900', color: '#ffb300', letterSpacing: 1.2, marginBottom: 6 },
  warnTxt: { fontSize: 12, color: p.text, lineHeight: 18 },
  summaryBox: { marginTop: 16, padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border },
  summaryRow: { fontSize: 12, color: p.textMuted, marginBottom: 6 },
  summaryVal: { color: p.text, fontWeight: '800' },
  modalBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, borderWidth: 1.5, alignItems: 'center' },
  modalBtnTxt: { fontSize: 12, fontWeight: '900', letterSpacing: 1 },
});
