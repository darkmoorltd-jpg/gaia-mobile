import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, Pressable, Alert, ActivityIndicator, ScrollView } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';

let MapView: any = null;
let Marker: any = null;
let Polygon: any = null;
try {
  const maps = require('react-native-maps');
  MapView = maps.default;
  Marker = maps.Marker;
  Polygon = maps.Polygon;
} catch {
  MapView = null;
}

export default function FarmMapping() {
  const router = useRouter();
  const { farmerId } = useLocalSearchParams<{ farmerId?: string }>();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = createStyles(palette);

  const [points, setPoints] = useState<{ latitude: number; longitude: number }[]>([]);
  const [saving, setSaving] = useState(false);

  const addPoint = useCallback((e: any) => {
    const c = e.nativeEvent?.coordinate;
    if (c) setPoints(prev => [...prev, { latitude: c.latitude, longitude: c.longitude }]);
  }, []);

  const savePolygon = async () => {
    if (!farmerId) return Alert.alert('No farmer', 'Open this screen from the verify flow with a farmerId.');
    if (!user) return Alert.alert('Sign in required');
    if (points.length < 3) return Alert.alert('Not enough points', 'Tap the map at least 3 times to draw a polygon.');

    setSaving(true);
    try {
      const ring = points.map(p => [p.longitude, p.latitude]);
      ring.push(ring[0]); // close the ring
      const boundary = {
        type: 'Polygon',
        coordinates: [ring],
      };

      // Check if farm already exists for this farmer
      const { data: existing } = await supabase
        .from('farms')
        .select('id')
        .eq('user_id', farmerId)
        .maybeSingle();

      if (existing?.id) {
        const { error } = await supabase
          .from('farms')
          .update({ boundary })
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('farms')
          .insert({
            user_id: farmerId,
            name: 'Farm',
            boundary,
          });
        if (error) throw error;
      }

      Alert.alert('Saved ✅', `${points.length} polygon points saved for this farm.`, [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (e: any) {
      Alert.alert('Save failed', e.message || 'Unknown error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.back}>← BACK</Text>
        </Pressable>
        <Text style={styles.title}>Draw Farm Boundary</Text>
        <Text style={styles.sub}>
          {points.length === 0 ? 'Tap the map to add polygon corners' : `${points.length} corner${points.length > 1 ? 's' : ''} added`}
        </Text>
      </View>

      {MapView ? (
        <MapView
          style={styles.map}
          initialRegion={{
            latitude: 9.0765,
            longitude: 7.3986,
            latitudeDelta: 0.05,
            longitudeDelta: 0.05,
          }}
          onPress={addPoint}
        >
          {points.map((p, i) => (
            <Marker key={i} coordinate={p} title={`Point ${i + 1}`} />
          ))}
          {points.length >= 3 ? (
            <Polygon
              coordinates={points}
              fillColor="rgba(0,255,136,0.25)"
              strokeColor="#00ff88"
              strokeWidth={2}
            />
          ) : null}
        </MapView>
      ) : (
        <ScrollView contentContainerStyle={styles.fallback}>
          <Text style={styles.fallbackTitle}>Map unavailable</Text>
          <Text style={styles.fallbackText}>
            react-native-maps native module not linked. Points already added: {points.length}.
            {'\n\n'}You can still save if you have 3+ points captured — otherwise open this screen on a device with the map module installed.
          </Text>
        </ScrollView>
      )}

      <View style={styles.bottomBar}>
        <Pressable
          onPress={() => setPoints([])}
          disabled={points.length === 0}
          style={[styles.clearBtn, points.length === 0 && { opacity: 0.4 }]}
        >
          <Text style={styles.clearTxt}>CLEAR</Text>
        </Pressable>
        <Pressable
          onPress={savePolygon}
          disabled={saving || points.length < 3}
          style={[styles.saveBtn, (saving || points.length < 3) && { opacity: 0.4 }]}
        >
          {saving ? <ActivityIndicator color="#000" /> : (
            <Text style={styles.saveTxt}>SAVE POLYGON ({points.length} PTS)</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  topBar: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 16, backgroundColor: p.obsidian },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.neon, marginBottom: 12 },
  title: { fontSize: 22, fontWeight: '900', color: p.text },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4 },
  map: { flex: 1 },
  fallback: { padding: 20, alignItems: 'center', justifyContent: 'center', flexGrow: 1 },
  fallbackTitle: { fontSize: 18, fontWeight: '900', color: '#ffb300', textAlign: 'center', marginBottom: 12 },
  fallbackText: { fontSize: 13, color: p.textMuted, textAlign: 'center', lineHeight: 20 },
  bottomBar: {
    flexDirection: 'row', gap: 10, padding: 20, paddingBottom: 30,
    backgroundColor: p.obsidian, borderTopWidth: 1, borderTopColor: p.border,
  },
  clearBtn: { paddingHorizontal: 20, paddingVertical: 16, borderRadius: 12, borderWidth: 1.5, borderColor: '#ff3b5c', alignItems: 'center', justifyContent: 'center' },
  clearTxt: { fontSize: 12, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1 },
  saveBtn: { flex: 1, paddingVertical: 16, borderRadius: 12, backgroundColor: p.neon, alignItems: 'center', justifyContent: 'center' },
  saveTxt: { fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 },
});
