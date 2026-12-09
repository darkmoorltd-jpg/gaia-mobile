import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Alert,
  ActivityIndicator,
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
  polygonCentroid,
  validatePolygon,
  toGeoJSON,
  parseBoundary,
} from '../src/utils/geo';
import { enqueueScan as enqueue } from '../src/utils/offlineQueue';

const DRAFT_KEY = (farmerId: string) => `farm_boundary_draft_${farmerId}`;

function accuracyTier(meters: number | null): { color: string; label: string } {
  if (meters == null) return { color: '#8899a6', label: 'WAITING…' };
  if (meters <= 10) return { color: '#00ff88', label: `±${Math.round(meters)}m · GOOD` };
  if (meters <= 20) return { color: '#ffb300', label: `±${Math.round(meters)}m · OK` };
  return { color: '#ff3b5c', label: `±${Math.round(meters)}m · POOR` };
}

export default function FarmMapping() {
  const router = useRouter();
  const params = useLocalSearchParams<{ farmerId?: string }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const mapRef = useRef<MapView>(null);

  const [points, setPoints] = useState<P[]>([]);
  const [liveLocation, setLiveLocation] = useState<{
    latitude: number;
    longitude: number;
    accuracy: number;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(true);
  const [loading, setLoading] = useState(true);
  const watchSubRef = useRef<Location.LocationSubscription | null>(null);

  // ── 1. Load existing polygon + restore draft ──
  useEffect(() => {
    (async () => {
      if (!params.farmerId) { setLoading(false); return; }

      // Load from server
      try {
        const { data, error } = await supabase.rpc('get_farm_polygon', {
          p_farmer_id: params.farmerId,
        });
        if (!error && data?.geojson) {
          const parsed = parseBoundary(data.geojson);
          if (parsed.length > 0) setPoints(parsed);
        }
      } catch {}

      // Check for unsaved draft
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
                  onPress: () => AsyncStorage.removeItem(DRAFT_KEY(params.farmerId!)),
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

  // ── 2. Auto-start GPS on mount ──
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') {
          Alert.alert(
            'Location needed',
            'Farm mapping requires location permission to place your farm on the map.',
          );
          setLocating(false);
          return;
        }

        // First fix — center map immediately
        const first = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        if (cancelled) return;

        setLiveLocation({
          latitude: first.coords.latitude,
          longitude: first.coords.longitude,
          accuracy: first.coords.accuracy ?? 0,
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

        // Continuous watch while screen is open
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

  // ── 3. Auto-save draft on point change (debounced 1s) ──
  useEffect(() => {
    if (!params.farmerId || points.length === 0) return;
    const t = setTimeout(() => {
      AsyncStorage.setItem(DRAFT_KEY(params.farmerId!), JSON.stringify(points)).catch(() => {});
    }, 1000);
    return () => clearTimeout(t);
  }, [points, params.farmerId]);

  // ── 4. Actions ──
  const recenterToMe = () => {
    if (!liveLocation) {
      Alert.alert('Waiting for GPS', 'Location fix not ready yet.');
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

  const addPointAtMe = () => {
    if (!liveLocation) {
      Alert.alert('Waiting for GPS', 'Location fix not ready yet.');
      return;
    }
    if (liveLocation.accuracy > 20) {
      Alert.alert(
        'Poor GPS accuracy',
        `Current accuracy is ±${Math.round(liveLocation.accuracy)}m. Points may be off by 20m+. Continue anyway?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Continue',
            onPress: () =>
              setPoints((prev) => [
                ...prev,
                { latitude: liveLocation.latitude, longitude: liveLocation.longitude },
              ]),
          },
        ],
      );
      return;
    }
    setPoints((prev) => [
      ...prev,
      { latitude: liveLocation.latitude, longitude: liveLocation.longitude },
    ]);
  };

  const undoLast = () => setPoints((prev) => prev.slice(0, -1));

  const clearAll = () => {
    Alert.alert('Clear all points?', 'This removes every boundary point.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          setPoints([]);
          if (params.farmerId) AsyncStorage.removeItem(DRAFT_KEY(params.farmerId));
        },
      },
    ]);
  };

  const moveMarker = (idx: number, coord: P) => {
    setPoints((prev) => prev.map((p, i) => (i === idx ? coord : p)));
  };

  // ── 5. Save ──
  const save = async () => {
    const err = validatePolygon(points);
    if (err) { Alert.alert('Cannot save', err); return; }
    if (!params.farmerId) { Alert.alert('No farm', 'Missing farmerId'); return; }

    setSaving(true);
    try {
      const areaHectares = polygonArea(points);
      const centroid = polygonCentroid(points);
      const geojson = toGeoJSON(points);
      if (!geojson) throw new Error('Could not build polygon');

      try {
        const { error } = await supabase.rpc('update_farm_polygon', {
          p_farmer_id: params.farmerId,
          p_polygon: geojson,
          p_area: areaHectares,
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
              area_hectares: areaHectares,
              centroid_lat: centroid.latitude,
              centroid_lon: centroid.longitude,
            },
          } as any);
          await AsyncStorage.removeItem(DRAFT_KEY(params.farmerId));
          Alert.alert('Saved offline', 'Will sync when network returns.');
          router.back();
          return;
        }
        throw e;
      }

      await AsyncStorage.removeItem(DRAFT_KEY(params.farmerId));
      Alert.alert(
        'Saved ✅',
        `Boundary: ${areaHectares.toFixed(2)} ha · ${points.length} points`,
        [{ text: 'OK', onPress: () => router.back() }],
      );
    } catch (e: any) {
      Alert.alert('Save failed', e.message);
    } finally {
      setSaving(false);
    }
  };

  // ── 6. Render ──
  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={palette.neon} />
        <Text style={styles.loadingTxt}>Loading farm…</Text>
      </View>
    );
  }

  const area = polygonArea(points);
  const accuracy = accuracyTier(liveLocation?.accuracy ?? null);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.back}>BACK</Text>
        </Pressable>
        <Text style={styles.title}>Draw Farm Boundary</Text>
        <View style={styles.subRow}>
          <Text style={styles.sub}>
            {points.length} points
            {points.length >= 3 ? ` · ${area.toFixed(2)} ha` : ' · need 3+'}
          </Text>
          <View style={[styles.accPill, { borderColor: accuracy.color, backgroundColor: accuracy.color + '15' }]}>
            <View style={[styles.accDot, { backgroundColor: accuracy.color }]} />
            <Text style={[styles.accTxt, { color: accuracy.color }]}>{accuracy.label}</Text>
          </View>
        </View>
      </View>

      <View style={styles.tools}>
        <Pressable onPress={recenterToMe} style={styles.tool}>
          <Text style={styles.toolTxt}>📍 RECENTER</Text>
        </Pressable>
        <Pressable
          onPress={addPointAtMe}
          disabled={!liveLocation}
          style={[styles.tool, !liveLocation && { opacity: 0.4 }]}
        >
          <Text style={styles.toolTxt}>+ ADD AT ME</Text>
        </Pressable>
        <Pressable
          onPress={undoLast}
          disabled={points.length === 0}
          style={[styles.tool, points.length === 0 && { opacity: 0.4 }]}
        >
          <Text style={styles.toolTxt}>↶ UNDO</Text>
        </Pressable>
        <Pressable
          onPress={clearAll}
          disabled={points.length === 0}
          style={[styles.tool, { borderColor: '#ff3b5c' }, points.length === 0 && { opacity: 0.4 }]}
        >
          <Text style={[styles.toolTxt, { color: '#ff3b5c' }]}>✕</Text>
        </Pressable>
      </View>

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
          onLongPress={(e) => setPoints((prev) => [...prev, e.nativeEvent.coordinate])}
          mapType="satellite"
          showsUserLocation={true}
          showsMyLocationButton={false}
          showsCompass={false}
        >
          {/* Live position marker */}
          {liveLocation ? (
            <Marker
              coordinate={{ latitude: liveLocation.latitude, longitude: liveLocation.longitude }}
              anchor={{ x: 0.5, y: 0.5 }}
            >
              <View
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  backgroundColor: accuracy.color + '40',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 2,
                  borderColor: accuracy.color,
                }}
              >
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 5,
                    backgroundColor: accuracy.color,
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
              draggable
              onDragEnd={(e) => moveMarker(i, e.nativeEvent.coordinate)}
            >
              <View style={styles.marker}>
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
            <Polygon coordinates={points} strokeColor="#ffb300" fillColor="transparent" strokeWidth={2} />
          ) : null}
        </MapView>

        {locating ? (
          <View style={styles.gpsOverlay}>
            <ActivityIndicator color={palette.neon} />
            <Text style={styles.gpsOverlayTxt}>Acquiring GPS…</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.footer}>
        <Text style={styles.helpTxt}>
          Walk to each corner and tap "Add at me" · or long-press the map · drag markers to fine-tune
        </Text>
        <Pressable
          onPress={save}
          disabled={saving || points.length < 3}
          style={[styles.cta, (saving || points.length < 3) && { opacity: 0.5 }]}
        >
          {saving ? (
            <ActivityIndicator color="#000" />
          ) : (
            <Text style={styles.ctaTxt}>
              SAVE BOUNDARY{points.length >= 3 ? ` (${area.toFixed(2)} ha)` : ''}
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (p: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: p.obsidian },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
    loadingTxt: { fontSize: 12, color: p.textMuted, marginTop: 12 },
    header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
    back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 8 },
    title: { fontSize: 24, fontWeight: '900', color: p.text },
    subRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
    sub: { fontSize: 12, color: p.textMuted },
    accPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 8,
      borderWidth: 1,
    },
    accDot: { width: 8, height: 8, borderRadius: 4 },
    accTxt: { fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
    tools: { flexDirection: 'row', gap: 6, paddingHorizontal: 20, paddingBottom: 12 },
    tool: {
      flex: 1,
      paddingVertical: 12,
      borderRadius: 10,
      borderWidth: 1.5,
      borderColor: p.neon,
      alignItems: 'center',
    },
    toolTxt: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 0.5 },
    marker: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: '#00ff88',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: '#fff',
    },
    markerTxt: { fontSize: 12, fontWeight: '900', color: '#000' },
    gpsOverlay: {
      position: 'absolute',
      top: 16,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 20,
      backgroundColor: 'rgba(0,0,0,0.75)',
    },
    gpsOverlayTxt: { fontSize: 11, color: '#fff', fontWeight: '700' },
    footer: {
      padding: 20,
      paddingBottom: 30,
      backgroundColor: p.obsidian,
      borderTopWidth: 1,
      borderTopColor: p.border,
    },
    helpTxt: {
      fontSize: 10,
      color: p.textMuted,
      textAlign: 'center',
      marginBottom: 10,
      fontStyle: 'italic',
    },
    cta: { backgroundColor: p.neon, paddingVertical: 18, borderRadius: 14, alignItems: 'center' },
    ctaTxt: { fontSize: 14, fontWeight: '900', color: '#000', letterSpacing: 1 },
  });
