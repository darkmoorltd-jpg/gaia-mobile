import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, Alert, ActivityIndicator } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import MapView, { Marker, Polygon } from 'react-native-maps';
import * as Location from 'expo-location';
import { useTheme } from '../src/theme';
import { supabase } from '../src/api/supabase';
import { enqueue } from '../src/lib/offlineQueue';

type P = { latitude: number; longitude: number };

const METERS_PER_DEG = 111320;

function haversineArea(points: P[]): number {
  if (points.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    const latMid = (p1.latitude + p2.latitude) / 2;
    const mLat = METERS_PER_DEG;
    const mLon = METERS_PER_DEG * Math.cos((latMid * Math.PI) / 180);
    const x1 = p1.longitude * mLon, y1 = p1.latitude * mLat;
    const x2 = p2.longitude * mLon, y2 = p2.latitude * mLat;
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area / 2) / 10000; // ha
}

// Segment self-intersection check
function segIntersect(a: P, b: P, c: P, d: P): boolean {
  const ccw = (p1: P, p2: P, p3: P) =>
    (p3.latitude - p1.latitude) * (p2.longitude - p1.longitude) -
    (p2.latitude - p1.latitude) * (p3.longitude - p1.longitude);
  return (
    ccw(a, c, d) * ccw(b, c, d) < 0 &&
    ccw(a, b, c) * ccw(a, b, d) < 0
  );
}

function validatePolygon(points: P[]): string | null {
  if (points.length < 3) return 'Need at least 3 points';
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      const a = points[i], b = points[(i + 1) % points.length];
      const c = points[j], d = points[(j + 1) % points.length];
      if (segIntersect(a, b, c, d)) return 'Boundary lines cross — undo and redraw';
    }
  }
  const area = haversineArea(points);
  if (area < 0.01) return `Too small (${area.toFixed(3)} ha). Min: 0.01 ha`;
  if (area > 10000) return `Too large (${area.toFixed(0)} ha). Max: 10,000 ha`;
  return null;
}

export default function FarmMapping() {
  const router = useRouter();
  const params = useLocalSearchParams<{ farmerId?: string }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const mapRef = useRef<MapView>(null);

  const [points, setPoints] = useState<P[]>([]);
  const [region, setRegion] = useState({
    latitude: 9.0765, longitude: 8.6753, latitudeDelta: 0.05, longitudeDelta: 0.05,
  });
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      if (!params.farmerId) { setLoading(false); return; }
      try {
        const { data, error } = await supabase.rpc('get_farm_polygon', { p_farmer_id: params.farmerId });
        if (!error && data?.geojson?.coordinates?.[0]) {
          const ring = data.geojson.coordinates[0]
            .map(([lon, lat]: any) => ({ latitude: Number(lat), longitude: Number(lon) }))
            .filter((c: any) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude));
          if (ring.length > 1) {
            const first = ring[0], last = ring[ring.length - 1];
            if (first.latitude === last.latitude && first.longitude === last.longitude) ring.pop();
          }
          setPoints(ring);
          if (ring.length > 0) {
            setRegion({ latitude: ring[0].latitude, longitude: ring[0].longitude, latitudeDelta: 0.005, longitudeDelta: 0.005 });
          }
        }
      } catch {}
      setLoading(false);
    })();
  }, [params.farmerId]);

  const findMe = async () => {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') { Alert.alert('Permission denied'); return; }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      if (loc.coords.accuracy && loc.coords.accuracy > 20) {
        Alert.alert('Weak GPS', `Accuracy: ${Math.round(loc.coords.accuracy)}m. Move outdoors.`, [
          { text: 'Continue', onPress: () => applyPosition(loc) },
          { text: 'Cancel', style: 'cancel' },
        ]);
      } else {
        applyPosition(loc);
      }
    } catch (e: any) { Alert.alert('GPS failed', e.message); }
    finally { setLocating(false); }
  };

  const applyPosition = (loc: any) => {
    setRegion({ latitude: loc.coords.latitude, longitude: loc.coords.longitude, latitudeDelta: 0.005, longitudeDelta: 0.005 });
    if (points.length === 0) {
      setPoints([{ latitude: loc.coords.latitude, longitude: loc.coords.longitude }]);
    }
  };

  const addPoint = (coord: P) => setPoints(prev => [...prev, coord]);
  const undoLast = () => setPoints(prev => prev.slice(0, -1));
  const clearAll = () => setPoints([]);

  const moveMarker = (idx: number, coord: P) => {
    setPoints(prev => prev.map((p, i) => (i === idx ? coord : p)));
  };

  const save = async () => {
    const err = validatePolygon(points);
    if (err) { Alert.alert('Cannot save', err); return; }
    if (!params.farmerId) { Alert.alert('No farm', 'Missing farmerId'); return; }

    setSaving(true);
    try {
      const latSum = points.reduce((a, p) => a + p.latitude, 0);
      const lonSum = points.reduce((a, p) => a + p.longitude, 0);
      const centroidLat = latSum / points.length;
      const centroidLon = lonSum / points.length;
      const areaHectares = haversineArea(points);

      const geojson = {
        type: 'Polygon',
        coordinates: [[
          ...points.map(p => [p.longitude, p.latitude]),
          [points[0].longitude, points[0].latitude],
        ]],
      };

      try {
        const { error } = await supabase.rpc('update_farm_polygon', {
          p_farmer_id: params.farmerId,
          p_polygon: geojson,
          p_area: areaHectares,
          p_centroid_lat: centroidLat,
          p_centroid_lon: centroidLon,
        });
        if (error) throw error;
      } catch (e: any) {
        // Network failure → queue
        const isNetwork = /network|fetch|Failed to fetch|timeout/i.test(e.message || '');
        if (isNetwork) {
          await enqueue('farm_polygon_update', {
            farmer_id: params.farmerId,
            polygon: geojson,
            area_hectares: areaHectares,
            centroid_lat: centroidLat,
            centroid_lon: centroidLon,
          });
          Alert.alert('Saved offline', 'Will sync when network returns.');
          router.back();
          return;
        }
        throw e;
      }

      Alert.alert('Saved ✅', `Boundary · ${areaHectares.toFixed(2)} ha`,
        [{ text: 'OK', onPress: () => router.back() }]);
    } catch (e: any) {
      Alert.alert('Save failed', e.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={palette.neon} /></View>;

  const area = haversineArea(points);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Draw Farm Boundary</Text>
        <Text style={styles.sub}>
          {points.length} points{points.length >= 3 ? ` · ${area.toFixed(2)} ha` : ' · need 3+'}
        </Text>
      </View>

      <View style={styles.tools}>
        <Pressable onPress={findMe} disabled={locating} style={styles.tool}>
          {locating ? <ActivityIndicator color={palette.neon} /> : <Text style={styles.toolTxt}>📍 FIND ME</Text>}
        </Pressable>
        <Pressable onPress={undoLast} disabled={points.length === 0} style={[styles.tool, points.length === 0 && { opacity: 0.4 }]}>
          <Text style={styles.toolTxt}>↶ UNDO</Text>
        </Pressable>
        <Pressable onPress={clearAll} disabled={points.length === 0} style={[styles.tool, { borderColor: '#ff3b5c' }, points.length === 0 && { opacity: 0.4 }]}>
          <Text style={[styles.toolTxt, { color: '#ff3b5c' }]}>✕ CLEAR</Text>
        </Pressable>
      </View>

      <MapView
        ref={mapRef}
        style={{ flex: 1 }}
        initialRegion={region}
        onLongPress={(e) => addPoint(e.nativeEvent.coordinate)}
        mapType="satellite"
      >
        {points.map((p, i) => (
          <Marker
            key={i}
            coordinate={p}
            draggable
            onDragEnd={(e) => moveMarker(i, e.nativeEvent.coordinate)}
          >
            <View style={styles.marker}><Text style={styles.markerTxt}>{i + 1}</Text></View>
          </Marker>
        ))}
        {points.length >= 3 && (
          <Polygon
            coordinates={points}
            strokeColor="#00ff88"
            fillColor="rgba(0,255,136,0.2)"
            strokeWidth={3}
          />
        )}
      </MapView>

      <View style={styles.footer}>
        <Text style={styles.helpTxt}>Tap and hold map to add · drag markers to move</Text>
        <Pressable onPress={save} disabled={saving || points.length < 3} style={[styles.cta, (saving || points.length < 3) && { opacity: 0.5 }]}>
          {saving ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaTxt}>SAVE BOUNDARY</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 8 },
  title: { fontSize: 24, fontWeight: '900', color: p.text },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4 },
  tools: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingBottom: 12 },
  tool: { flex: 1, paddingVertical: 12, borderRadius: 10, borderWidth: 1.5, borderColor: p.neon, alignItems: 'center' },
  toolTxt: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  marker: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#00ff88', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  markerTxt: { fontSize: 12, fontWeight: '900', color: '#000' },
  footer: { padding: 20, paddingBottom: 30, backgroundColor: p.obsidian, borderTopWidth: 1, borderTopColor: p.border },
  helpTxt: { fontSize: 10, color: p.textMuted, textAlign: 'center', marginBottom: 10, fontStyle: 'italic' },
  cta: { backgroundColor: p.neon, paddingVertical: 18, borderRadius: 14, alignItems: 'center' },
  ctaTxt: { fontSize: 14, fontWeight: '900', color: '#000', letterSpacing: 1 },
});
