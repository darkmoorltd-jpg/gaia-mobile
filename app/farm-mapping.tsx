import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Alert,
  ActivityIndicator,
  Modal,
  ScrollView,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import MapView, { Marker, Polygon } from 'react-native-maps';
import * as Location from 'expo-location';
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
} from '../src/utils/geo';
import { enqueueScan as enqueue } from '../src/utils/offlineQueue';

const DRAFT_KEY = (farmerId: string) => `farm_boundary_draft_${farmerId}`;

type MapType = 'satellite' | 'hybrid' | 'terrain' | 'standard';

const MAP_MODES: { id: MapType; icon: string; label: string }[] = [
  { id: 'satellite', icon: '🛰️', label: 'Satellite' },
  { id: 'hybrid', icon: '🗺️', label: 'Hybrid' },
  { id: 'terrain', icon: '⛰️', label: 'Terrain' },
  { id: 'standard', icon: '📍', label: 'Street' },
];

function gpsTier(meters: number | null): {
  color: string;
  label: string;
  short: string;
  status: 'good' | 'ok' | 'poor' | 'none';
} {
  if (meters == null)
    return { color: '#8899a6', label: 'NO SIGNAL', short: '—', status: 'none' };
  if (meters <= 10)
    return {
      color: '#00ff88',
      label: 'GOOD',
      short: `±${Math.round(meters)}m`,
      status: 'good',
    };
  if (meters <= 20)
    return {
      color: '#ffb300',
      label: 'OK',
      short: `±${Math.round(meters)}m`,
      status: 'ok',
    };
  return {
    color: '#ff3b5c',
    label: 'POOR',
    short: `±${Math.round(meters)}m`,
    status: 'poor',
  };
}

function mappingQuality(
  points: P[],
  gpsAcc: number | null,
): { label: string; color: string } {
  if (points.length < 3)
    return { label: 'INCOMPLETE', color: '#8899a6' };
  const err = validatePolygon(points);
  if (err) return { label: 'INVALID', color: '#ff3b5c' };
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
  const mapRef = useRef<MapView>(null);

  const [points, setPoints] = useState<P[]>([]);
  const [redoStack, setRedoStack] = useState<P[]>([]);
  const [mapType, setMapType] = useState<MapType>('satellite');
  const [manualMode, setManualMode] = useState(false);
  const [removeMode, setRemoveMode] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [liveLocation, setLiveLocation] = useState<{
    latitude: number;
    longitude: number;
    accuracy: number;
    timestamp: number;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(true);
  const [loading, setLoading] = useState(true);
  const watchSubRef = useRef<Location.LocationSubscription | null>(null);

  // ── Derived metrics (recomputed on every point change) ──
  const area = useMemo(() => polygonArea(points), [points]);
  const perimeter = useMemo(() => polygonPerimeter(points), [points]);
  const centroid = useMemo(() => polygonCentroid(points), [points]);
  const gps = useMemo(
    () => gpsTier(liveLocation?.accuracy ?? null),
    [liveLocation],
  );
  const quality = useMemo(
    () => mappingQuality(points, liveLocation?.accuracy ?? null),
    [points, liveLocation],
  );

  // ── Load existing polygon + draft ──
  useEffect(() => {
    (async () => {
      if (!params.farmerId) {
        setLoading(false);
        return;
      }
      try {
        const { data, error } = await supabase.rpc('get_farm_polygon', {
          p_farmer_id: params.farmerId,
        });
        if (!error && data?.geojson) {
          const parsed = parseBoundary(data.geojson);
          if (parsed.length > 0) setPoints(parsed);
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
                {
                  text: 'Discard',
                  style: 'destructive',
                  onPress: () =>
                    AsyncStorage.removeItem(DRAFT_KEY(params.farmerId!)),
                },
                { text: 'Restore', onPress: () => setPoints(draft) },
              ],
            );
          }
        }
      } catch {}
      setLoading(false);
    })();
  }, [params.farmerId]);

  // ── Auto GPS tracking ──
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') {
          Alert.alert(
            'Location needed',
            'Farm mapping requires location permission.',
          );
          setLocating(false);
          return;
        }

        const first = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        if (cancelled) return;

        const ts = Date.now();
        setLiveLocation({
          latitude: first.coords.latitude,
          longitude: first.coords.longitude,
          accuracy: first.coords.accuracy ?? 0,
          timestamp: ts,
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
            setLiveLocation({
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
              accuracy: loc.coords.accuracy ?? 0,
              timestamp: Date.now(),
            });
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
  }, []);

  // ── Draft auto-save ──
  useEffect(() => {
    if (!params.farmerId || points.length === 0) return;
    const t = setTimeout(() => {
      AsyncStorage.setItem(
        DRAFT_KEY(params.farmerId!),
        JSON.stringify(points),
      ).catch(() => {});
    }, 1000);
    return () => clearTimeout(t);
  }, [points, params.farmerId]);

  // ── Actions ──
  const recenter = () => {
    if (!liveLocation) {
      Alert.alert('Waiting for GPS');
      return;
    }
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
    setRedoStack([]); // new manual action invalidates redo history
  };

  const addPointAtMe = () => {
    if (!liveLocation) {
      Alert.alert('Waiting for GPS');
      return;
    }
    if (liveLocation.accuracy > 20) {
      Alert.alert(
        'Poor GPS accuracy',
        `Current accuracy is ${gps.short}. Points may be off by 20m+. Continue anyway?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Continue',
            onPress: () =>
              pushPoint({
                latitude: liveLocation.latitude,
                longitude: liveLocation.longitude,
              }),
          },
        ],
      );
      return;
    }
    pushPoint({
      latitude: liveLocation.latitude,
      longitude: liveLocation.longitude,
    });
  };

  const undoLast = () => {
    if (points.length === 0) return;
    const last = points[points.length - 1];
    setPoints((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, last]);
  };

  const redoLast = () => {
    if (redoStack.length === 0) return;
    const toRestore = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setPoints((prev) => [...prev, toRestore]);
  };

  const clearAll = () => {
    Alert.alert('Clear all points?', 'This removes every boundary point.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          setPoints([]);
          setRedoStack([]);
          if (params.farmerId) AsyncStorage.removeItem(DRAFT_KEY(params.farmerId));
        },
      },
    ]);
  };

  const moveMarker = (idx: number, coord: P) => {
    setPoints((prev) => prev.map((p, i) => (i === idx ? coord : p)));
  };

  const confirmRemovePoint = (idx: number) => {
    Alert.alert(`Remove point ${idx + 1}?`, 'The rest of the boundary stays.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          setPoints((prev) => prev.filter((_, i) => i !== idx));
          setRemoveMode(false);
        },
      },
    ]);
  };

  // ── Build validation report for verify modal ──
  const buildReport = () => {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (points.length < 3) {
      errors.push(`Only ${points.length} points — need at least 3`);
    } else {
      const vErr = validatePolygon(points);
      if (vErr) errors.push(vErr);
    }

    // Duplicate points
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const d = haversineDistance(points[i], points[j]);
        if (d < 0.5) warnings.push(`Points ${i + 1} & ${j + 1} are within 0.5m`);
      }
    }

    // GPS quality
    if (!liveLocation) {
      warnings.push('No live GPS fix — boundary based on manual placement only');
    } else if (liveLocation.accuracy > 20) {
      warnings.push(
        `GPS accuracy ${gps.short} — boundaries may be off by 20m+`,
      );
    } else if (liveLocation.accuracy > 10) {
      warnings.push(`GPS accuracy ${gps.short} — acceptable but not ideal`);
    }

    // Coordinate sanity
    for (const p of points) {
      if (
        !Number.isFinite(p.latitude) ||
        !Number.isFinite(p.longitude) ||
        Math.abs(p.latitude) > 90 ||
        Math.abs(p.longitude) > 180
      ) {
        errors.push('Invalid coordinate detected');
        break;
      }
    }

    // Completeness heuristic: closing gap
    let closingGap = 0;
    if (points.length >= 3) {
      closingGap = haversineDistance(points[0], points[points.length - 1]);
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      area,
      perimeter,
      vertices: points.length,
      centroid,
      closingGap,
      gpsStatus: gps.status,
      gpsShort: gps.short,
    };
  };

  // ── Save ──
  const doSave = async () => {
    if (!params.farmerId) {
      Alert.alert('No farm', 'Missing farmerId');
      return;
    }
    setSaving(true);
    try {
      const geojson = toGeoJSON(points);
      if (!geojson) throw new Error('Could not build polygon');

      try {
        const { error } = await supabase.rpc('update_farm_polygon', {
          p_farmer_id: params.farmerId,
          p_polygon: geojson,
          p_area: area,
          p_centroid_lat: centroid.latitude,
          p_centroid_lon: centroid.longitude,
        });
        if (error) throw error;
      } catch (e: any) {
        const isNetwork = /network|fetch|Failed|timeout/i.test(e.message || '');
        if (isNetwork) {
          await enqueue({
            type: 'farm_polygon_update',
            payload: {
              farmer_id: params.farmerId,
              polygon: geojson,
              area_hectares: area,
              centroid_lat: centroid.latitude,
              centroid_lon: centroid.longitude,
            },
          } as any);
          await AsyncStorage.removeItem(DRAFT_KEY(params.farmerId));
          setVerifyOpen(false);
          Alert.alert('Saved offline', 'Will sync when network returns.');
          router.back();
          return;
        }
        throw e;
      }

      await AsyncStorage.removeItem(DRAFT_KEY(params.farmerId));
      setVerifyOpen(false);
      Alert.alert(
        'Saved ✅',
        `${area.toFixed(2)} ha · ${perimeter.toFixed(0)} m perimeter · ${points.length} vertices`,
        [{ text: 'OK', onPress: () => router.back() }],
      );
    } catch (e: any) {
      Alert.alert('Save failed', e.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={palette.neon} />
        <Text style={styles.loadingTxt}>Loading farm…</Text>
      </View>
    );
  }

  const report = verifyOpen ? buildReport() : null;

  return (
    <View style={styles.container}>
      {/* ── Header ── */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.back}>BACK</Text>
        </Pressable>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Draw Farm Boundary</Text>
          <View
            style={[
              styles.qualityPill,
              { borderColor: quality.color },
            ]}
          >
            <Text style={[styles.qualityTxt, { color: quality.color }]}>
              {quality.label}
            </Text>
          </View>
        </View>
        <Text style={styles.sub}>
          {points.length} points
          {points.length >= 3
            ? ` · ${area.toFixed(2)} ha · ${perimeter.toFixed(0)} m`
            : ' · need 3+'}
        </Text>
      </View>

      {/* ── Map + overlays ── */}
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
          onLongPress={(e) => {
            if (removeMode) return;
            pushPoint(e.nativeEvent.coordinate);
          }}
          onPress={(e) => {
            if (manualMode && !removeMode) {
              pushPoint(e.nativeEvent.coordinate);
            }
          }}
          mapType={mapType}
          showsUserLocation={false}
          showsMyLocationButton={false}
          showsCompass={false}
        >
          {/* Live position marker */}
          {liveLocation ? (
            <Marker
              coordinate={{
                latitude: liveLocation.latitude,
                longitude: liveLocation.longitude,
              }}
              anchor={{ x: 0.5, y: 0.5 }}
            >
              <View
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  backgroundColor: gps.color + '40',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 2,
                  borderColor: gps.color,
                }}
              >
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 5,
                    backgroundColor: gps.color,
                  }}
                />
              </View>
            </Marker>
          ) : null}

          {/* Boundary vertices */}
          {points.map((p, i) => (
            <Marker
              key={i}
              coordinate={p}
              draggable={!removeMode}
              onDragEnd={(e) => moveMarker(i, e.nativeEvent.coordinate)}
              onPress={() => {
                if (removeMode) confirmRemovePoint(i);
              }}
            >
              <View
                style={[
                  styles.marker,
                  removeMode && { backgroundColor: '#ff3b5c' },
                ]}
              >
                <Text style={styles.markerTxt}>{i + 1}</Text>
              </View>
            </Marker>
          ))}

          {/* Polygon */}
          {points.length >= 3 ? (
            <Polygon
              coordinates={points}
              strokeColor="#00ff88"
              fillColor="rgba(0,255,136,0.18)"
              strokeWidth={3}
            />
          ) : points.length === 2 ? (
            <Polygon
              coordinates={points}
              strokeColor="#ffb300"
              fillColor="transparent"
              strokeWidth={2}
            />
          ) : null}
        </MapView>

        {/* ── Floating stats panel (top center) ── */}
        <View style={styles.statsPanel} pointerEvents="box-none">
          <View style={styles.statsInner}>
            <View style={styles.statCell}>
              <Text style={styles.statVal}>
                {area > 0 ? area.toFixed(2) : '—'}
              </Text>
              <Text style={styles.statLbl}>HECTARES</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}>
              <Text style={styles.statVal}>
                {perimeter > 0 ? perimeter.toFixed(0) : '—'}
              </Text>
              <Text style={styles.statLbl}>PERIMETER m</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}>
              <Text style={styles.statVal}>{points.length}</Text>
              <Text style={styles.statLbl}>VERTICES</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}>
              <Text style={[styles.statVal, { color: gps.color }]}>
                {gps.short}
              </Text>
              <Text style={styles.statLbl}>GPS</Text>
            </View>
          </View>
        </View>

        {/* ── Map mode selector (top right) ── */}
        <View style={styles.mapModes}>
          {MAP_MODES.map((m) => (
            <Pressable
              key={m.id}
              onPress={() => setMapType(m.id)}
              style={[
                styles.modeBtn,
                mapType === m.id && styles.modeBtnActive,
              ]}
            >
              <Text style={styles.modeIcon}>{m.icon}</Text>
            </Pressable>
          ))}
        </View>

        {/* ── GPS accuracy badge (below modes) ── */}
        <View style={styles.gpsBadge}>
          <View style={[styles.gpsDot, { backgroundColor: gps.color }]} />
          <Text style={[styles.gpsBadgeTxt, { color: gps.color }]}>
            {gps.label} {gps.short}
          </Text>
        </View>

        {/* ── Floating control dock (right side) ── */}
        <View style={styles.dock}>
          <DockBtn
            icon="📍"
            label="LOCATE"
            onPress={recenter}
            disabled={!liveLocation}
          />
          <DockBtn
            icon="＋"
            label="ADD"
            onPress={addPointAtMe}
            disabled={!liveLocation}
          />
          <DockBtn
            icon="↶"
            label="UNDO"
            onPress={undoLast}
            disabled={points.length === 0}
          />
          <DockBtn
            icon="↷"
            label="REDO"
            onPress={redoLast}
            disabled={redoStack.length === 0}
          />
          <DockBtn
            icon="🗑"
            label="REMOVE"
            onPress={() => setRemoveMode((m) => !m)}
            active={removeMode}
            disabled={points.length === 0}
          />
          <DockBtn
            icon="✕"
            label="CLEAR"
            onPress={clearAll}
            disabled={points.length === 0}
            danger
          />
          <DockBtn
            icon="✋"
            label={manualMode ? 'MANUAL ✓' : 'MANUAL'}
            onPress={() => setManualMode((m) => !m)}
            active={manualMode}
          />
        </View>

        {/* ── Manual mode hint ── */}
        {manualMode && !removeMode ? (
          <View style={styles.manualHint}>
            <Text style={styles.manualHintTxt}>
              Tap map to place points · tap MANUAL to exit
            </Text>
          </View>
        ) : null}

        {/* ── Remove mode hint ── */}
        {removeMode ? (
          <View style={[styles.manualHint, { backgroundColor: 'rgba(255,59,92,0.9)' }]}>
            <Text style={styles.manualHintTxt}>
              Tap a numbered marker to remove it · tap REMOVE to exit
            </Text>
          </View>
        ) : null}

        {/* ── Acquiring GPS overlay ── */}
        {locating ? (
          <View style={styles.gpsOverlay}>
            <ActivityIndicator color={palette.neon} />
            <Text style={styles.gpsOverlayTxt}>Acquiring GPS…</Text>
          </View>
        ) : null}
      </View>

      {/* ── Bottom console (collapsible) ── */}
      <Pressable
        onPress={() => setConsoleOpen((v) => !v)}
        style={styles.consoleHandle}
      >
        <View style={styles.handleBar} />
        <Text style={styles.consoleTitle}>
          {consoleOpen ? '▾' : '▴'} INTELLIGENCE
        </Text>
      </Pressable>

      {consoleOpen ? (
        <ScrollView
          style={styles.console}
          contentContainerStyle={styles.consoleContent}
        >
          <Text style={styles.consoleSection}>BOUNDARY</Text>
          <ConsoleRow label="Area" value={`${area.toFixed(3)} ha`} />
          <ConsoleRow label="Perimeter" value={`${perimeter.toFixed(1)} m`} />
          <ConsoleRow label="Vertices" value={String(points.length)} />
          <ConsoleRow
            label="Validation"
            value={
              validatePolygon(points)
                ? `❌ ${validatePolygon(points)}`
                : points.length >= 3
                  ? '✅ Valid polygon'
                  : '⏳ Not enough points'
            }
            color={
              validatePolygon(points)
                ? '#ff3b5c'
                : points.length >= 3
                  ? '#00ff88'
                  : '#8899a6'
            }
          />

          <Text style={styles.consoleSection}>GPS INTELLIGENCE</Text>
          <ConsoleRow
            label="Current coords"
            value={
              liveLocation
                ? `${liveLocation.latitude.toFixed(5)}, ${liveLocation.longitude.toFixed(5)}`
                : '—'
            }
            mono
          />
          <ConsoleRow
            label="Horizontal accuracy"
            value={liveLocation ? gps.short : '—'}
            color={gps.color}
          />
          <ConsoleRow
            label="Signal status"
            value={gps.label}
            color={gps.color}
          />
          <ConsoleRow
            label="Last update"
            value={
              liveLocation
                ? `${Math.round((Date.now() - liveLocation.timestamp) / 1000)}s ago`
                : '—'
            }
          />

          <Text style={styles.consoleSection}>FARM ANALYTICS</Text>
          <ConsoleRow
            label="Estimated area"
            value={`${area.toFixed(3)} ha · ${(area * 2.471).toFixed(2)} ac`}
          />
          <ConsoleRow
            label="Centroid"
            value={
              points.length >= 3
                ? `${centroid.latitude.toFixed(5)}, ${centroid.longitude.toFixed(5)}`
                : '—'
            }
            mono
          />
          <ConsoleRow
            label="Boundary completeness"
            value={
              points.length < 3
                ? `⏳ ${points.length}/3 minimum`
                : haversineDistance(points[0], points[points.length - 1]) < 5
                  ? '✅ Closed'
                  : `⚠ ${haversineDistance(points[0], points[points.length - 1]).toFixed(0)}m gap to close`
            }
          />
          <ConsoleRow
            label="Satellite imagery"
            value={points.length >= 3 ? '✅ Available' : '⏳ Draw boundary first'}
          />
        </ScrollView>
      ) : null}

      {/* ── Verify & Save CTA ── */}
      <View style={styles.footer}>
        <Pressable
          onPress={() => {
            const r = buildReport();
            if (r.errors.length > 0) {
              Alert.alert('Cannot save', r.errors.join('\n'));
              return;
            }
            setVerifyOpen(true);
          }}
          disabled={saving || points.length < 3}
          style={[
            styles.cta,
            (saving || points.length < 3) && { opacity: 0.5 },
          ]}
        >
          {saving ? (
            <ActivityIndicator color="#000" />
          ) : (
            <Text style={styles.ctaTxt}>
              VERIFY & SAVE BOUNDARY
              {points.length >= 3 ? ` (${area.toFixed(2)} ha)` : ''}
            </Text>
          )}
        </Pressable>
      </View>

      {/* ── Verify confirmation modal ── */}
      <Modal
        visible={verifyOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setVerifyOpen(false)}
      >
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <ScrollView>
              <Text style={styles.modalTitle}>Verify Boundary</Text>
              <Text style={styles.modalSub}>
                Review before saving to the farm registry.
              </Text>

              {report ? (
                <>
                  <View style={styles.checkRow}>
                    <Text style={styles.checkIcon}>
                      {report.errors.length === 0 ? '✅' : '❌'}
                    </Text>
                    <Text style={styles.checkTxt}>
                      Polygon validity — {report.errors.length === 0 ? 'passed' : 'failed'}
                    </Text>
                  </View>
                  <View style={styles.checkRow}>
                    <Text style={styles.checkIcon}>✅</Text>
                    <Text style={styles.checkTxt}>
                      Self-intersection — {report.errors.length === 0 ? 'none detected' : 'check errors'}
                    </Text>
                  </View>
                  <View style={styles.checkRow}>
                    <Text style={styles.checkIcon}>✅</Text>
                    <Text style={styles.checkTxt}>
                      Duplicate points — {report.warnings.filter((w: string) => w.includes('within 0.5m')).length === 0 ? 'none' : 'warnings below'}
                    </Text>
                  </View>
                  <View style={styles.checkRow}>
                    <Text style={styles.checkIcon}>
                      {report.gpsStatus === 'good' ? '✅' : report.gpsStatus === 'ok' ? '⚠️' : '❌'}
                    </Text>
                    <Text style={styles.checkTxt}>
                      GPS accuracy — {report.gpsShort} ({report.gpsStatus})
                    </Text>
                  </View>
                  <View style={styles.checkRow}>
                    <Text style={styles.checkIcon}>✅</Text>
                    <Text style={styles.checkTxt}>
                      Area — {report.area.toFixed(3)} ha · {report.perimeter.toFixed(0)} m
                    </Text>
                  </View>
                  <View style={styles.checkRow}>
                    <Text style={styles.checkIcon}>✅</Text>
                    <Text style={styles.checkTxt}>
                      Coordinates — {report.vertices} valid vertices
                    </Text>
                  </View>

                  {report.errors.length > 0 ? (
                    <View style={styles.errorBox}>
                      <Text style={styles.errorTitle}>ERRORS</Text>
                      {report.errors.map((e: string, i: number) => (
                        <Text key={i} style={styles.errorTxt}>• {e}</Text>
                      ))}
                    </View>
                  ) : null}

                  {report.warnings.length > 0 ? (
                    <View style={styles.warnBox}>
                      <Text style={styles.warnTitle}>WARNINGS</Text>
                      {report.warnings.map((w: string, i: number) => (
                        <Text key={i} style={styles.warnTxt}>• {w}</Text>
                      ))}
                    </View>
                  ) : null}

                  <View style={styles.summaryBox}>
                    <Text style={styles.summaryRow}>
                      Area:{' '}
                      <Text style={styles.summaryVal}>
                        {report.area.toFixed(3)} ha
                      </Text>
                    </Text>
                    <Text style={styles.summaryRow}>
                      Perimeter:{' '}
                      <Text style={styles.summaryVal}>
                        {report.perimeter.toFixed(1)} m
                      </Text>
                    </Text>
                    <Text style={styles.summaryRow}>
                      Vertices:{' '}
                      <Text style={styles.summaryVal}>{report.vertices}</Text>
                    </Text>
                    <Text style={styles.summaryRow}>
                      Centroid:{' '}
                      <Text style={styles.summaryValMono}>
                        {report.centroid.latitude.toFixed(5)},{' '}
                        {report.centroid.longitude.toFixed(5)}
                      </Text>
                    </Text>
                  </View>
                </>
              ) : null}

              <View style={{ flexDirection: 'row', gap: 8, marginTop: 20 }}>
                <Pressable
                  onPress={() => setVerifyOpen(false)}
                  style={[styles.modalBtn, { borderColor: palette.border }]}
                >
                  <Text style={[styles.modalBtnTxt, { color: palette.text }]}>
                    CANCEL
                  </Text>
                </Pressable>
                <Pressable
                  onPress={doSave}
                  disabled={saving || (report?.errors.length ?? 0) > 0}
                  style={[
                    styles.modalBtn,
                    {
                      backgroundColor: palette.neon,
                      borderColor: palette.neon,
                    },
                    (saving || (report?.errors.length ?? 0) > 0) && {
                      opacity: 0.5,
                    },
                  ]}
                >
                  {saving ? (
                    <ActivityIndicator color="#000" />
                  ) : (
                    <Text style={[styles.modalBtnTxt, { color: '#000' }]}>
                      SAVE FARM
                    </Text>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════
// Small reusable pieces
// ═══════════════════════════════════════════════════════════════

function DockBtn({
  icon,
  label,
  onPress,
  disabled,
  active,
  danger,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  active?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        dockStyles.btn,
        active && dockStyles.btnActive,
        danger && dockStyles.btnDanger,
        disabled && { opacity: 0.35 },
      ]}
    >
      <Text style={dockStyles.icon}>{icon}</Text>
      <Text
        style={[
          dockStyles.label,
          active && { color: '#000' },
          danger && { color: '#ff3b5c' },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function ConsoleRow({
  label,
  value,
  mono,
  color,
}: {
  label: string;
  value: string;
  mono?: boolean;
  color?: string;
}) {
  return (
    <View style={consoleStyles.row}>
      <Text style={consoleStyles.k}>{label}</Text>
      <Text
        style={[
          consoleStyles.v,
          mono && { fontFamily: 'monospace', fontSize: 11 },
          color ? { color } : {},
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════
// Styles
// ═══════════════════════════════════════════════════════════════

const dockStyles = StyleSheet.create({
  btn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(0,0,0,0.75)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,255,136,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  btnActive: {
    backgroundColor: '#00ff88',
    borderColor: '#00ff88',
  },
  btnDanger: {
    borderColor: '#ff3b5c',
  },
  icon: { fontSize: 20, fontWeight: '900' },
  label: {
    fontSize: 6,
    fontWeight: '900',
    color: '#00ff88',
    letterSpacing: 0.3,
    marginTop: 1,
  },
});

const consoleStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.04)',
  },
  k: { fontSize: 11, color: '#888' },
  v: { fontSize: 12, fontWeight: '600', color: '#fff' },
});

const createStyles = (p: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: p.obsidian },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: p.obsidian,
    },
    loadingTxt: { fontSize: 12, color: p.textMuted, marginTop: 12 },
    header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
    back: {
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 1.5,
      color: p.textMuted,
      marginBottom: 8,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    title: { fontSize: 24, fontWeight: '900', color: p.text, flex: 1 },
    qualityPill: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      borderWidth: 1,
    },
    qualityTxt: { fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
    sub: { fontSize: 12, color: p.textMuted, marginTop: 6 },

    // Floating stats panel
    statsPanel: {
      position: 'absolute',
      top: 12,
      alignSelf: 'center',
    },
    statsInner: {
      flexDirection: 'row',
      backgroundColor: 'rgba(0,0,0,0.82)',
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
    },
    statCell: { paddingHorizontal: 10, alignItems: 'center' },
    statVal: {
      fontSize: 14,
      fontWeight: '900',
      color: '#fff',
      letterSpacing: -0.3,
    },
    statLbl: {
      fontSize: 7,
      fontWeight: '800',
      color: '#888',
      letterSpacing: 0.8,
      marginTop: 2,
    },
    statDivider: {
      width: 1,
      backgroundColor: 'rgba(255,255,255,0.08)',
    },

    // Map modes
    mapModes: {
      position: 'absolute',
      top: 70,
      right: 12,
      gap: 6,
    },
    modeBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: 'rgba(0,0,0,0.75)',
      borderWidth: 1.5,
      borderColor: 'rgba(255,255,255,0.15)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    modeBtnActive: {
      borderColor: '#00ff88',
      backgroundColor: 'rgba(0,255,136,0.2)',
    },
    modeIcon: { fontSize: 16 },

    // GPS badge
    gpsBadge: {
      position: 'absolute',
      top: 70,
      left: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: 'rgba(0,0,0,0.75)',
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
    },
    gpsDot: { width: 7, height: 7, borderRadius: 4 },
    gpsBadgeTxt: { fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },

    // Dock
    dock: {
      position: 'absolute',
      right: 12,
      top: '50%',
      marginTop: -220,
    },

    // Manual mode hints
    manualHint: {
      position: 'absolute',
      bottom: 20,
      alignSelf: 'center',
      backgroundColor: 'rgba(0,255,136,0.9)',
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 10,
    },
    manualHintTxt: {
      fontSize: 11,
      fontWeight: '900',
      color: '#000',
      letterSpacing: 0.3,
    },

    // GPS acquiring overlay
    gpsOverlay: {
      position: 'absolute',
      top: '50%',
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 20,
      backgroundColor: 'rgba(0,0,0,0.75)',
      marginTop: -20,
    },
    gpsOverlayTxt: { fontSize: 11, color: '#fff', fontWeight: '700' },

    // Console
    consoleHandle: {
      backgroundColor: p.obsidian,
      borderTopWidth: 1,
      borderTopColor: p.border,
      alignItems: 'center',
      paddingVertical: 8,
    },
    handleBar: {
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: p.borderHi,
      marginBottom: 6,
    },
    consoleTitle: {
      fontSize: 10,
      fontWeight: '900',
      color: p.neon,
      letterSpacing: 1.5,
    },
    console: {
      maxHeight: 280,
      backgroundColor: p.obsidian,
      borderTopWidth: 1,
      borderTopColor: p.border,
    },
    consoleContent: { padding: 16 },
    consoleSection: {
      fontSize: 10,
      fontWeight: '900',
      color: p.neon,
      letterSpacing: 1.5,
      marginTop: 12,
      marginBottom: 6,
    },

    // Footer
    footer: {
      padding: 16,
      paddingBottom: 24,
      backgroundColor: p.obsidian,
      borderTopWidth: 1,
      borderTopColor: p.border,
    },
    cta: {
      backgroundColor: p.neon,
      paddingVertical: 16,
      borderRadius: 14,
      alignItems: 'center',
    },
    ctaTxt: {
      fontSize: 13,
      fontWeight: '900',
      color: '#000',
      letterSpacing: 1,
    },

    // Modal
    modalBg: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.85)',
      justifyContent: 'flex-end',
    },
    modalCard: {
      backgroundColor: p.obsidian,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      padding: 24,
      maxHeight: '85%',
    },
    modalTitle: {
      fontSize: 22,
      fontWeight: '900',
      color: p.text,
      marginBottom: 4,
    },
    modalSub: {
      fontSize: 12,
      color: p.textMuted,
      marginBottom: 20,
    },
    checkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: 'rgba(255,255,255,0.05)',
    },
    checkIcon: { fontSize: 16 },
    checkTxt: { fontSize: 12, color: p.text, flex: 1 },

    errorBox: {
      marginTop: 16,
      padding: 12,
      borderRadius: 10,
      backgroundColor: 'rgba(255,59,92,0.1)',
      borderWidth: 1,
      borderColor: '#ff3b5c',
    },
    errorTitle: {
      fontSize: 10,
      fontWeight: '900',
      color: '#ff3b5c',
      letterSpacing: 1.2,
      marginBottom: 6,
    },
    errorTxt: { fontSize: 12, color: p.text, lineHeight: 18 },

    warnBox: {
      marginTop: 12,
      padding: 12,
      borderRadius: 10,
      backgroundColor: 'rgba(255,179,0,0.08)',
      borderWidth: 1,
      borderColor: '#ffb300',
    },
    warnTitle: {
      fontSize: 10,
      fontWeight: '900',
      color: '#ffb300',
      letterSpacing: 1.2,
      marginBottom: 6,
    },
    warnTxt: { fontSize: 12, color: p.text, lineHeight: 18 },

    summaryBox: {
      marginTop: 16,
      padding: 14,
      borderRadius: 12,
      backgroundColor: p.surface,
      borderWidth: 1,
      borderColor: p.border,
    },
    summaryRow: { fontSize: 12, color: p.textMuted, marginBottom: 6 },
    summaryVal: { color: p.text, fontWeight: '800' },
    summaryValMono: {
      color: p.text,
      fontWeight: '800',
      fontFamily: 'monospace',
      fontSize: 11,
    },

    modalBtn: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: 12,
      borderWidth: 1.5,
      alignItems: 'center',
    },
    modalBtnTxt: { fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  });
