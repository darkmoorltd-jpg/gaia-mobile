import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, Pressable, Alert, ActivityIndicator, ScrollView } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';

let MapView: any = null, Marker: any = null, Polygon: any = null;
try {
  const maps = require('react-native-maps');
  MapView = maps.default;
  Marker = maps.Marker;
  Polygon = maps.Polygon;
} catch (e) {
  console.log('[farm-mapping] react-native-maps not available:', e);
}

export default function FarmMapping() {
  const router = useRouter();
  const params = useLocalSearchParams<{ farmerId?: string; mode?: string }>();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = createStyles(palette);

  // If no farmerId passed, this is "my own farm" mode (agent as farmer)
  const targetFarmerId = params.farmerId || user?.id;

  const [points, setPoints] = useState<{ latitude: number; longitude: number }[]>([]);
  const [saving, setSaving] = useState(false);

  const addPoint = useCallback((e: any) => {
    const c = e?.nativeEvent?.coordinate;
    if (c) setPoints(prev => [...prev, { latitude: c.latitude, longitude: c.longitude }]);
  }, []);

  const savePolygon = async () => {
    if (!targetFarmerId) return Alert.alert('Sign in required');
    if (points.length < 3) return Alert.alert('Not enough points', 'Tap the map at least 3 times.');

    setSaving(true);
    try {
      const ring = points.map(p => [p.longitude, p.latitude]);
      ring.push(ring[0]);
      const polygon = { type: 'Polygon', coordinates: [ring] };

      const { data, error } = await supabase.rpc('save_farm_polygon', {
        p_farmer_id: targetFarmerId,
        p_polygon: polygon,
      });
      if (error) throw error;
      if (!data?.ok) throw new Error('Save failed');

      Alert.alert('Saved ✅', `${points.length} corners saved.`, [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (e: any) {
      Alert.alert('Save failed', e.message || 'Unknown error');
    } finally { setSaving(false); }
  };

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.back}>← BACK</Text>
        </Pressable>
        <Text style={styles.title}>Draw Farm Boundary</Text>
        <Text style={styles.sub}>
          {params.farmerId
            ? `For farmer: ${params.farmerId.slice(0, 8)}...`
            : 'Your own farm (no farmerId passed)'}
        </Text>
        <Text style={styles.hint}>
          {points.length === 0 ? 'Tap the map to add corners (min 3)' : `${points.length} corners added`}
        </Text>
      </View>

      {MapView ? (
        <MapView
          style={styles.map}
          initialRegion={{ latitude: 9.0765, longitude: 7.3986, latitudeDelta: 0.05, longitudeDelta: 0.05 }}
          onPress={addPoint}
        >
          {points.map((p, i) => <Marker key={i} coordinate={p} title={`P${i + 1}`} />)}
          {points.length >= 3 ? (
            <Polygon coordinates={points} fillColor="rgba(0,255,136,0.25)" strokeColor="#00ff88" strokeWidth={2} />
          ) : null}
        </MapView>
      ) : (
        <ScrollView contentContainerStyle={styles.fallback}>
          <Text style={styles.fallbackTitle}>⚠️ Map not available</Text>
          <Text style={styles.fallbackText}>
            react-native-maps native module not linked in this build.{'\n\n'}
            Points captured: {points.length}{'\n'}
            To save: run `npx expo prebuild --clean` then rebuild the APK.
          </Text>
        </ScrollView>
      )}

      <View style={styles.bottomBar}>
        <Pressable onPress={() => setPoints([])} disabled={points.length === 0}
          style={[styles.clearBtn, points.length === 0 && { opacity: 0.4 }]}>
          <Text style={styles.clearTxt}>CLEAR</Text>
        </Pressable>
        <Pressable onPress={savePolygon} disabled={saving || points.length < 3}
          style={[styles.saveBtn, (saving || points.length < 3) && { opacity: 0.4 }]}>
          {saving ? <ActivityIndicator color="#000" /> : <Text style={styles.saveTxt}>SAVE ({points.length} PTS)</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  topBar: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
  back: { fontSize: 12, fontWeight: '800', color: p.neon, marginBottom: 10 },
  title: { fontSize: 22, fontWeight: '900', color: p.text },
  sub: { fontSize: 11, color: p.textMuted, marginTop: 3 },
  hint: { fontSize: 11, color: p.neon, marginTop: 8, fontWeight: '700' },
  map: { flex: 1 },
  fallback: { padding: 24, alignItems: 'center', justifyContent: 'center', flexGrow: 1 },
  fallbackTitle: { fontSize: 18, fontWeight: '900', color: '#ffb300', textAlign: 'center', marginBottom: 12 },
  fallbackText: { fontSize: 13, color: p.textMuted, textAlign: 'center', lineHeight: 20 },
  bottomBar: { flexDirection: 'row', gap: 10, padding: 16, paddingBottom: 28, borderTopWidth: 1, borderTopColor: p.border },
  clearBtn: { paddingHorizontal: 20, paddingVertical: 16, borderRadius: 12, borderWidth: 1.5, borderColor: '#ff3b5c', justifyContent: 'center' },
  clearTxt: { fontSize: 12, fontWeight: '900', color: '#ff3b5c' },
  saveBtn: { flex: 1, paddingVertical: 16, borderRadius: 12, backgroundColor: p.neon, alignItems: 'center' },
  saveTxt: { fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 },
});
