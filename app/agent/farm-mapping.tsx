import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, ActivityIndicator, Alert,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import MapView, { Marker, Polygon } from 'react-native-maps';
import { useTheme } from '../../src/theme';
import { supabase } from '../../src/api/supabase';

interface LatLng { latitude: number; longitude: number; }

function polygonAreaHectares(coords: LatLng[]): number {
  if (coords.length < 3) return 0;
  const refLat = coords[0].latitude;
  const M_LAT = 111320;
  const M_LON = 111320 * Math.cos((refLat * Math.PI) / 180);
  const pts = coords.map(c => ({
    x: (c.longitude - coords[0].longitude) * M_LON,
    y: (c.latitude - coords[0].latitude) * M_LAT,
  }));
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    a += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
  }
  return Math.abs(a / 2) / 10000;
}

function centroidOf(coords: LatLng[]): LatLng {
  return {
    latitude: coords.reduce((s, c) => s + c.latitude, 0) / coords.length,
    longitude: coords.reduce((s, c) => s + c.longitude, 0) / coords.length,
  };
}

function geojsonToCoords(g: any): LatLng[] {
  if (!g || !Array.isArray(g.coordinates)) return [];
  const ring = g.coordinates[0];
  if (!Array.isArray(ring) || ring.length < 3) return [];
  return ring
    .map(([lon, lat]: any) => ({ latitude: Number(lat), longitude: Number(lon) }))
    .filter((c: LatLng) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude));
}

function coordsToGeojson(coords: LatLng[]): any {
  if (coords.length < 3) return null;
  const ring = coords.map(c => [c.longitude, c.latitude]);
  ring.push([coords[0].longitude, coords[0].latitude]);
  return { type: 'Polygon', coordinates: [ring] };
}

export default function FarmMapping() {
  const router = useRouter();
  const params = useLocalSearchParams<{ farmerId?: string }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const mapRef = useRef<MapView | null>(null);

  const [coords, setCoords] = useState<LatLng[]>([]);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [farmerName, setFarmerName] = useState('');
  const [region, setRegion] = useState({
    latitude: 9.0765, longitude: 8.6753,
    latitudeDelta: 2, longitudeDelta: 2,
  });

  useEffect(() => {
    (async () => {
      if (!params.farmerId) { setBusy(false); return; }
      try {
        const { data, error } = await supabase.rpc('agent_farmer_detail', {
          p_farmer_id: params.farmerId,
        });
        if (error) throw error;
        const f = data?.farmer || {};
        setFarmerName(f.full_name || 'Farmer');

        const existing = geojsonToCoords(f.farm_polygon_geojson);
        if (existing.length >= 3) {
          setCoords(existing);
          const c = centroidOf(existing);
          setRegion({ latitude: c.latitude, longitude: c.longitude, latitudeDelta: 0.02, longitudeDelta: 0.02 });
        } else if (f.gps_lat && f.gps_lon) {
          setRegion({ latitude: Number(f.gps_lat), longitude: Number(f.gps_lon), latitudeDelta: 0.02, longitudeDelta: 0.02 });
        }
      } catch (e: any) {
        console.warn('load failed:', e.message);
      } finally {
        setBusy(false);
      }
    })();
  }, [params.farmerId]);

  const addVertex = (e: any) => {
    const { latitude, longitude } = e.nativeEvent.coordinate;
    setCoords(prev => [...prev, { latitude, longitude }]);
  };
  const undo = () => setCoords(prev => prev.slice(0, -1));
  const clearAll = () => Alert.alert('Clear?', 'Remove all vertices?', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Clear', style: 'destructive', onPress: () => setCoords([]) },
  ]);

  const save = async () => {
    if (!params.farmerId) return Alert.alert('No farmer', 'Open from a farmer record');
    if (coords.length < 3) return Alert.alert('Too few points', 'Tap map to add at least 3 vertices');

    setSaving(true);
    try {
      const geojson = coordsToGeojson(coords);
      const area = polygonAreaHectares(coords);
      const c = centroidOf(coords);

      const { error } = await supabase.rpc('agent_update_farm_details', {
        p_farmer_id: params.farmerId,
        p_data: {
          farm_polygon_geojson: geojson,
          polygon_area_hectares: area,
          polygon_centroid_lat: c.latitude,
          polygon_centroid_lon: c.longitude,
        },
      });
      if (error) throw error;

      Alert.alert('Saved ✅', `${coords.length} vertices · ${area.toFixed(2)} ha`,
        [{ text: 'Done', onPress: () => router.back() }]);
    } catch (e: any) {
      Alert.alert('Save failed', e.message);
    } finally {
      setSaving(false);
    }
  };

  if (busy) return <View style={styles.center}><ActivityIndicator size="large" color={palette.neon} /></View>;

  const area = polygonAreaHectares(coords);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Farm Mapping</Text>
        <Text style={styles.sub}>{farmerName || 'Draw polygon'}</Text>
        <View style={styles.stats}>
          <View style={styles.statBox}>
            <Text style={styles.statVal}>{coords.length}</Text>
            <Text style={styles.statLbl}>VERTICES</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={[styles.statVal, { color: '#b388ff' }]}>{area.toFixed(2)}</Text>
            <Text style={styles.statLbl}>HECTARES</Text>
          </View>
        </View>
      </View>

      <MapView
        ref={mapRef}
        style={styles.map}
        initialRegion={region}
        onPress={addVertex}
        showsUserLocation={true}
        mapType="hybrid"
      >
        {coords.map((c, i) => (
          <Marker key={i} coordinate={c} pinColor="#00ff88" />
        ))}
        {coords.length >= 3 && (
          <Polygon
            coordinates={coords}
            fillColor="rgba(179,136,255,0.25)"
            strokeColor="#b388ff"
            strokeWidth={3}
          />
        )}
      </MapView>

      <View style={styles.footer}>
        <Pressable onPress={undo} disabled={coords.length === 0}
          style={[styles.footerBtn, coords.length === 0 && { opacity: 0.4 }]}>
          <Text style={styles.footerTxt}>UNDO</Text>
        </Pressable>
        <Pressable onPress={clearAll} disabled={coords.length === 0}
          style={[styles.footerBtn, { borderColor: '#ff3b5c' }, coords.length === 0 && { opacity: 0.4 }]}>
          <Text style={[styles.footerTxt, { color: '#ff3b5c' }]}>CLEAR</Text>
        </Pressable>
        <Pressable onPress={save} disabled={saving || coords.length < 3}
          style={[styles.saveBtn, (saving || coords.length < 3) && { opacity: 0.4 }]}>
          {saving ? <ActivityIndicator color="#000" /> : <Text style={styles.saveTxt}>SAVE POLYGON</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  header: { paddingTop: 60, paddingHorizontal: 20, paddingBottom: 12, backgroundColor: p.obsidian },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 8 },
  title: { fontSize: 24, fontWeight: '900', color: p.text },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4 },
  stats: { flexDirection: 'row', gap: 8, marginTop: 12 },
  statBox: { flex: 1, backgroundColor: p.surface, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  statVal: { fontSize: 18, fontWeight: '900', color: p.neon },
  statLbl: { fontSize: 8, fontWeight: '800', color: p.textMuted, marginTop: 2, letterSpacing: 0.5 },
  map: { flex: 1 },
  footer: { flexDirection: 'row', gap: 8, padding: 16, paddingBottom: 32, backgroundColor: p.obsidian, borderTopWidth: 1, borderTopColor: p.border },
  footerBtn: { paddingHorizontal: 20, paddingVertical: 14, borderRadius: 10, borderWidth: 1.5, borderColor: p.neon, alignItems: 'center', justifyContent: 'center' },
  footerTxt: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  saveBtn: { flex: 1, backgroundColor: p.neon, paddingVertical: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  saveTxt: { fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 },
});
