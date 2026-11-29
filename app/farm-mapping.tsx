import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, Alert, ActivityIndicator } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import MapView, { Marker, Polygon, PROVIDER_GOOGLE } from 'react-native-maps';
import * as Location from 'expo-location';
import { useTheme } from '../src/theme';
import { supabase } from '../src/api/supabase';

export default function FarmMapping() {
  const router = useRouter();
  const { farmerId } = useLocalSearchParams<{ farmerId?: string }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const mapRef = useRef<any>(null);

  const [points, setPoints] = useState<{ latitude: number; longitude: number }[]>([]);
  const [region, setRegion] = useState({
    latitude: 9.0765, longitude: 8.6753, latitudeDelta: 3, longitudeDelta: 3,
  });
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [existing, setExisting] = useState<{ latitude: number; longitude: number }[]>([]);

  // Load existing polygon if editing
  useEffect(() => {
    (async () => {
      if (!farmerId) return;
      const { data, error } = await supabase.rpc('agent_get_farm_polygon', { p_farmer_id: farmerId });
      if (!error && data?.geojson?.coordinates?.[0]) {
        const ring = data.geojson.coordinates[0]
          .map(([lon, lat]: any) => ({ latitude: Number(lat), longitude: Number(lon) }))
          .filter((c: any) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude));
        setExisting(ring);
        setPoints(ring);
        if (ring.length > 0) {
          mapRef.current?.animateToRegion({
            latitude: ring[0].latitude,
            longitude: ring[0].longitude,
            latitudeDelta: 0.02,
            longitudeDelta: 0.02,
          }, 500);
        }
      }
    })();
  }, [farmerId]);

  const recenterToMe = async () => {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') { Alert.alert('Permission denied'); return; }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const newRegion = {
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      };
      setRegion(newRegion);
      mapRef.current?.animateToRegion(newRegion, 500);
    } catch (e: any) { Alert.alert('Location failed', e.message); }
    finally { setLocating(false); }
  };

  const addPoint = (coord: { latitude: number; longitude: number }) => {
    setPoints(prev => [...prev, coord]);
  };

  const undo = () => setPoints(prev => prev.slice(0, -1));
  const clearAll = () => {
    Alert.alert('Clear all points?', 'You will lose the drawn boundary.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => setPoints([]) },
    ]);
  };

  const computeArea = (pts: { latitude: number; longitude: number }[]): number => {
    if (pts.length < 3) return 0;
    // Shoelace formula with approximate conversion to metres
    const R = 6371000;
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      const lat1 = (pts[i].latitude * Math.PI) / 180;
      const lat2 = (pts[j].latitude * Math.PI) / 180;
      const lon1 = (pts[i].longitude * Math.PI) / 180;
      const lon2 = (pts[j].longitude * Math.PI) / 180;
      sum += (lon2 - lon1) * (2 + Math.sin(lat1) + Math.sin(lat2));
    }
    const area_m2 = Math.abs((sum * R * R) / 2);
    return area_m2 / 10000; // hectares
  };

  const computeCentroid = (pts: { latitude: number; longitude: number }[]) => {
    if (pts.length === 0) return { lat: null, lon: null };
    const lat = pts.reduce((s, p) => s + p.latitude, 0) / pts.length;
    const lon = pts.reduce((s, p) => s + p.longitude, 0) / pts.length;
    return { lat, lon };
  };

  const save = async () => {
    if (points.length < 3) {
      Alert.alert('Minimum 3 points', 'Tap at least 3 corners of the farm to draw a boundary.');
      return;
    }
    if (!farmerId) {
      Alert.alert('No farmer selected', 'This screen must be opened from the verify screen.');
      return;
    }
    setSaving(true);
    try {
      // Build GeoJSON Polygon (close the ring)
      const coords = points.map(p => [p.longitude, p.latitude]);
      coords.push([points[0].longitude, points[0].latitude]); // close
      const geojson = { type: 'Polygon', coordinates: [coords] };

      const area = computeArea(points);
      const centroid = computeCentroid(points);

      const { error } = await supabase.rpc('agent_save_farm_polygon', {
        p_farmer_id: farmerId,
        p_geojson: geojson,
        p_area_hectares: area,
        p_centroid_lat: centroid.lat,
        p_centroid_lon: centroid.lon,
      });
      if (error) throw error;

      Alert.alert('Saved ✅', `Farm boundary saved.\nArea: ${area.toFixed(2)} hectares`, [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (e: any) {
      Alert.alert('Save failed', e.message);
    } finally {
      setSaving(false);
    }
  };

  const area = computeArea(points);

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFillObject}
        provider={PROVIDER_GOOGLE}
        initialRegion={region}
        onPress={(e) => addPoint(e.nativeEvent.coordinate)}
        showsUserLocation
        showsMyLocationButton={false}
        mapType="satellite"
      >
        {/* Existing polygon shown lighter */}
        {existing.length >= 3 && (
          <Polygon coordinates={existing} strokeColor="#ffb300" fillColor="rgba(255,179,0,0.15)" strokeWidth={2} />
        )}
        {/* Current drawing */}
        {points.length >= 3 && (
          <Polygon coordinates={points} strokeColor="#00ff88" fillColor="rgba(0,255,136,0.25)" strokeWidth={3} />
        )}
        {points.map((p, i) => (
          <Marker key={i} coordinate={p} pinColor="#00ff88" />
        ))}
      </MapView>

      {/* Top bar */}
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backTxt}>← BACK</Text>
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.title}>Draw Farm Boundary</Text>
          <Text style={styles.sub}>{points.length} points · {area.toFixed(2)} ha</Text>
        </View>
        <View style={{ width: 70 }} />
      </View>

      {/* Bottom controls */}
      <View style={styles.bottomBar}>
        <Text style={styles.hint}>Tap map to add points · Min 3 corners</Text>
        <View style={styles.buttonRow}>
          <Pressable onPress={recenterToMe} disabled={locating} style={[styles.smallBtn, { borderColor: '#3b82f6' }]}>
            {locating ? <ActivityIndicator color="#3b82f6" /> :
              <Text style={[styles.smallBtnTxt, { color: '#3b82f6' }]}>📍 MY LOCATION</Text>}
          </Pressable>
          <Pressable onPress={undo} disabled={points.length === 0} style={[styles.smallBtn, { borderColor: '#ffb300', opacity: points.length === 0 ? 0.4 : 1 }]}>
            <Text style={[styles.smallBtnTxt, { color: '#ffb300' }]}>↶ UNDO</Text>
          </Pressable>
          <Pressable onPress={clearAll} disabled={points.length === 0} style={[styles.smallBtn, { borderColor: '#ff3b5c', opacity: points.length === 0 ? 0.4 : 1 }]}>
            <Text style={[styles.smallBtnTxt, { color: '#ff3b5c' }]}>🗑 CLEAR</Text>
          </Pressable>
        </View>
        <Pressable onPress={save} disabled={saving || points.length < 3} style={[styles.saveBtn, (saving || points.length < 3) && { opacity: 0.5 }]}>
          {saving ? <ActivityIndicator color="#000" /> :
            <Text style={styles.saveTxt}>SAVE BOUNDARY ({area.toFixed(2)} HA)</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  topBar: {
    position: 'absolute', top: 0, left: 0, right: 0,
    flexDirection: 'row', alignItems: 'center',
    paddingTop: 60, paddingHorizontal: 16, paddingBottom: 12,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  backBtn: { padding: 8 },
  backTxt: { color: '#fff', fontSize: 12, fontWeight: '800' },
  title: { color: '#fff', fontSize: 16, fontWeight: '900' },
  sub: { color: '#ffb300', fontSize: 11, fontWeight: '700', marginTop: 2 },
  bottomBar: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    padding: 16, paddingBottom: 32,
    backgroundColor: 'rgba(0,0,0,0.85)',
  },
  hint: { color: '#888', fontSize: 11, textAlign: 'center', marginBottom: 12 },
  buttonRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  smallBtn: { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1.5, alignItems: 'center' },
  smallBtnTxt: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  saveBtn: { padding: 16, borderRadius: 12, backgroundColor: '#00ff88', alignItems: 'center' },
  saveTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
});
