import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, ActivityIndicator, Alert, Modal, ScrollView,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import MapView, { Marker, Polygon } from 'react-native-maps';
import * as Location from 'expo-location';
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

function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.sin(dLon / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

function bearingDeg(a: LatLng, b: LatLng): number {
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

function formatBearing(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round((deg % 360) / 45) % 8;
  return `${deg.toFixed(1)}° ${dirs[idx]}`;
}

function interiorAngleDeg(prev: LatLng, curr: LatLng, next: LatLng): number {
  const b1 = bearingDeg(curr, prev);
  const b2 = bearingDeg(curr, next);
  let diff = Math.abs(b1 - b2);
  if (diff > 180) diff = 360 - diff;
  return diff;
}

interface SurveySide { from: number; to: number; length: number; bearing: number; }
interface SurveyAngle { at: number; angle: number; }
interface Survey { sides: SurveySide[]; angles: SurveyAngle[]; perimeter: number; area: number; }

function computeSurvey(coords: LatLng[]): Survey | null {
  const n = coords.length;
  if (n < 3) return null;
  const sides: SurveySide[] = [];
  let perimeter = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const length = haversineMeters(coords[i], coords[j]);
    sides.push({ from: i + 1, to: j + 1, length, bearing: bearingDeg(coords[i], coords[j]) });
    perimeter += length;
  }
  const angles: SurveyAngle[] = [];
  for (let i = 0; i < n; i++) {
    const prev = coords[(i - 1 + n) % n];
    const curr = coords[i];
    const next = coords[(i + 1) % n];
    angles.push({ at: i + 1, angle: interiorAngleDeg(prev, curr, next) });
  }
  return { sides, angles, perimeter, area: polygonAreaHectares(coords) };
}

export default function FarmMapping() {
  const router = useRouter();
  const params = useLocalSearchParams<{ farmerId?: string }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const mapRef = useRef<MapView | null>(null);
  const boundaryCheckSeq = useRef(0);

  const [coords, setCoords] = useState<LatLng[]>([]);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pinning, setPinning] = useState(false);
  const [showSurvey, setShowSurvey] = useState(false);
  const [farmerName, setFarmerName] = useState('');
  const [boundaryCheck, setBoundaryCheck] = useState<any>(null);
  const [checkingBoundary, setCheckingBoundary] = useState(false);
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

  // Server-side spatial preflight while the agent draws. A failed check is fail-closed.
  useEffect(() => {
    const seq = ++boundaryCheckSeq.current;
    if (!params.farmerId || coords.length < 3) {
      setBoundaryCheck(null);
      setCheckingBoundary(false);
      return;
    }
    setCheckingBoundary(true);
    const timer = setTimeout(async () => {
      try {
        const { data, error } = await supabase.rpc('gaia_check_farm_boundary_conflicts', {
          p_farmer_id: params.farmerId,
          p_geojson: coordsToGeojson(coords),
        });
        if (seq !== boundaryCheckSeq.current) return;
        if (error) throw error;
        setBoundaryCheck(data);
      } catch (error: any) {
        if (seq !== boundaryCheckSeq.current) return;
        setBoundaryCheck({ ok: false, unavailable: true, message: error?.message || 'Boundary validation unavailable' });
      } finally {
        if (seq === boundaryCheckSeq.current) setCheckingBoundary(false);
      }
    }, 650);
    return () => clearTimeout(timer);
  }, [coords, params.farmerId]);

  const addVertex = (e: any) => {
    const { latitude, longitude } = e.nativeEvent.coordinate;
    setCoords(prev => [...prev, { latitude, longitude }]);
  };

  const pinCurrentLocation = async () => {
    setPinning(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert('Permission required', 'Enable location access to pin your current position.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setCoords(prev => [...prev, { latitude: pos.coords.latitude, longitude: pos.coords.longitude }]);
    } catch (e: any) {
      Alert.alert('Location failed', e.message);
    } finally {
      setPinning(false);
    }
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
      // Recheck immediately before write; the database trigger is the final authority.
      const { data: conflictResult, error: conflictError } = await supabase.rpc('gaia_check_farm_boundary_conflicts', {
        p_farmer_id: params.farmerId,
        p_geojson: geojson,
      });
      if (conflictError) throw new Error('Could not validate this boundary. Check your connection and try again.');
      if (!conflictResult?.ok) {
        const count = Number(conflictResult?.conflict_count || 0);
        throw new Error(conflictResult?.unavailable
          ? 'Boundary validation is unavailable. This farm cannot be saved until validation succeeds.'
          : `Boundary conflict detected: this polygon overlaps ${count || 'an'} existing registered farm. Adjust the boundary before saving.`);
      }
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
      setShowSurvey(true);
    } catch (e: any) {
      Alert.alert('Save failed', e.message);
    } finally {
      setSaving(false);
    }
  };

  if (busy) return <View style={styles.center}><ActivityIndicator size="large" color={palette.neon} /></View>;

  const area = polygonAreaHectares(coords);
  const survey = computeSurvey(coords);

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

      <View style={{ flex: 1 }}>
        <MapView
          ref={mapRef}
          style={styles.map}
          initialRegion={region}
          onPress={addVertex}
          showsUserLocation={true}
          mapType="hybrid"
        >
          {coords.map((c, i) => <Marker key={i} coordinate={c} pinColor="#00ff88" />)}
          {coords.length >= 3 && (
            <Polygon coordinates={coords} fillColor={boundaryCheck?.ok === false ? 'rgba(255,59,92,0.25)' : 'rgba(179,136,255,0.25)'} strokeColor={boundaryCheck?.ok === false ? '#ff3b5c' : '#b388ff'} strokeWidth={3} />
          )}
        </MapView>

        <Pressable onPress={pinCurrentLocation} disabled={pinning} style={[styles.fab, pinning && { opacity: 0.6 }]}>
          {pinning ? <ActivityIndicator color="#000" size="small" /> : <Text style={styles.fabIcon}>📍</Text>}
        </Pressable>
      </View>

      {coords.length >= 3 && (
        <View style={{ paddingHorizontal: 16, paddingVertical: 9, backgroundColor: boundaryCheck?.ok === true ? 'rgba(0,255,136,0.10)' : 'rgba(255,59,92,0.12)', borderTopWidth: 1, borderTopColor: boundaryCheck?.ok === true ? '#00ff88' : '#ff3b5c' }}>
          <Text style={{ color: checkingBoundary ? '#ffb300' : boundaryCheck?.ok === true ? '#00ff88' : '#ff6b81', fontSize: 11, fontWeight: '800' }}>
            {checkingBoundary ? 'CHECKING FARM BOUNDARIES…' : boundaryCheck?.ok === true
              ? '✓ NO REGISTERED FARM OVERLAP DETECTED'
              : boundaryCheck?.unavailable
                ? '⚠ BOUNDARY CHECK UNAVAILABLE — SAVING BLOCKED'
                : `⚠ BOUNDARY CONFLICT — OVERLAPS ${boundaryCheck?.conflict_count || 'AN'} REGISTERED FARM(S). EDIT THE POLYGON.`}
          </Text>
          {Array.isArray(boundaryCheck?.conflicts) && boundaryCheck.conflicts.length > 0 && (
            <Text style={{ color: '#ffb3bf', fontSize: 10, marginTop: 3 }}>
              {boundaryCheck.conflicts.slice(0, 3).map((x: any) => `Ref ${x.reference} · ${x.overlap_m2} m²`).join('  |  ')}
            </Text>
          )}
        </View>
      )}
      <View style={styles.footer}>
        <Pressable onPress={undo} disabled={coords.length === 0} style={[styles.footerBtn, coords.length === 0 && { opacity: 0.4 }]}>
          <Text style={styles.footerTxt}>UNDO</Text>
        </Pressable>
        <Pressable onPress={clearAll} disabled={coords.length === 0} style={[styles.footerBtn, { borderColor: '#ff3b5c' }, coords.length === 0 && { opacity: 0.4 }]}>
          <Text style={[styles.footerTxt, { color: '#ff3b5c' }]}>CLEAR</Text>
        </Pressable>
        <Pressable onPress={save} disabled={saving || checkingBoundary || coords.length < 3 || boundaryCheck?.ok !== true} style={[styles.saveBtn, (saving || checkingBoundary || coords.length < 3 || boundaryCheck?.ok !== true) && { opacity: 0.4 }]}>
          {saving ? <ActivityIndicator color="#000" /> : <Text style={styles.saveTxt}>SAVE POLYGON</Text>}
        </Pressable>
      </View>

      <Modal visible={showSurvey} animationType="slide" onRequestClose={() => setShowSurvey(false)}>
        <View style={styles.surveyContainer}>
          <View style={styles.surveyHeader}>
            <Pressable onPress={() => setShowSurvey(false)}><Text style={styles.surveyClose}>CLOSE</Text></Pressable>
            <Text style={styles.surveyTitle}>Survey Plan</Text>
            <Text style={styles.surveySub}>{farmerName || 'Farm'}</Text>
          </View>
          <ScrollView contentContainerStyle={styles.surveyScroll}>
            <View style={styles.surveySummary}>
              <View style={styles.surveySummaryBox}>
                <Text style={styles.surveyBigNum}>{area.toFixed(3)}</Text>
                <Text style={styles.surveyBigLbl}>HECTARES</Text>
              </View>
              <View style={styles.surveySummaryBox}>
                <Text style={styles.surveyBigNum}>{(area * 10000).toFixed(0)}</Text>
                <Text style={styles.surveyBigLbl}>SQUARE METERS</Text>
              </View>
              <View style={styles.surveySummaryBox}>
                <Text style={styles.surveyBigNum}>{survey?.perimeter.toFixed(1)}</Text>
                <Text style={styles.surveyBigLbl}>PERIMETER M</Text>
              </View>
            </View>

            <Text style={styles.surveySection}>SIDES & DIMENSIONS</Text>
            <View style={styles.surveyTable}>
              <View style={styles.surveyRowHead}>
                <Text style={[styles.surveyCellHead, { flex: 1 }]}>FROM</Text>
                <Text style={[styles.surveyCellHead, { flex: 1 }]}>TO</Text>
                <Text style={[styles.surveyCellHead, { flex: 2, textAlign: 'right' }]}>LENGTH (M)</Text>
                <Text style={[styles.surveyCellHead, { flex: 2, textAlign: 'right' }]}>BEARING</Text>
              </View>
              {survey?.sides.map((s, i) => (
                <View key={i} style={styles.surveyRow}>
                  <Text style={[styles.surveyCell, { flex: 1 }]}>{s.from}</Text>
                  <Text style={[styles.surveyCell, { flex: 1 }]}>{s.to}</Text>
                  <Text style={[styles.surveyCell, { flex: 2, textAlign: 'right' }]}>{s.length.toFixed(2)}</Text>
                  <Text style={[styles.surveyCell, { flex: 2, textAlign: 'right' }]}>{formatBearing(s.bearing)}</Text>
                </View>
              ))}
            </View>

            <Text style={styles.surveySection}>INTERIOR ANGLES</Text>
            <View style={styles.surveyTable}>
              <View style={styles.surveyRowHead}>
                <Text style={[styles.surveyCellHead, { flex: 1 }]}>AT VERTEX</Text>
                <Text style={[styles.surveyCellHead, { flex: 3, textAlign: 'right' }]}>ANGLE (°)</Text>
              </View>
              {survey?.angles.map((a, i) => (
                <View key={i} style={styles.surveyRow}>
                  <Text style={[styles.surveyCell, { flex: 1 }]}>{a.at}</Text>
                  <Text style={[styles.surveyCell, { flex: 3, textAlign: 'right' }]}>{a.angle.toFixed(1)}</Text>
                </View>
              ))}
            </View>

            <Text style={styles.surveySection}>VERTEX COORDINATES</Text>
            <View style={styles.surveyTable}>
              <View style={styles.surveyRowHead}>
                <Text style={[styles.surveyCellHead, { flex: 1 }]}>#</Text>
                <Text style={[styles.surveyCellHead, { flex: 3, textAlign: 'right' }]}>LATITUDE</Text>
                <Text style={[styles.surveyCellHead, { flex: 3, textAlign: 'right' }]}>LONGITUDE</Text>
              </View>
              {coords.map((c, i) => (
                <View key={i} style={styles.surveyRow}>
                  <Text style={[styles.surveyCell, { flex: 1 }]}>{i + 1}</Text>
                  <Text style={[styles.surveyCell, { flex: 3, textAlign: 'right', fontFamily: 'monospace' }]}>{c.latitude.toFixed(6)}</Text>
                  <Text style={[styles.surveyCell, { flex: 3, textAlign: 'right', fontFamily: 'monospace' }]}>{c.longitude.toFixed(6)}</Text>
                </View>
              ))}
            </View>

            <Text style={styles.surveyFoot}>Generated by GAIA · {new Date().toLocaleString()}</Text>
            <View style={{ height: 60 }} />
          </ScrollView>
        </View>
      </Modal>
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
  fab: { position: 'absolute', bottom: 16, right: 16, width: 56, height: 56, borderRadius: 28, backgroundColor: p.neon, alignItems: 'center', justifyContent: 'center', elevation: 6, shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.4, shadowRadius: 5 },
  fabIcon: { fontSize: 24 },
  surveyContainer: { flex: 1, backgroundColor: p.obsidian },
  surveyHeader: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: p.border },
  surveyClose: { fontSize: 11, fontWeight: '800', color: p.neon, letterSpacing: 1.5, marginBottom: 8 },
  surveyTitle: { fontSize: 26, fontWeight: '900', color: p.text, letterSpacing: -0.5 },
  surveySub: { fontSize: 12, color: p.textMuted, marginTop: 4 },
  surveyScroll: { padding: 20 },
  surveySummary: { flexDirection: 'row', gap: 8, marginBottom: 24 },
  surveySummaryBox: { flex: 1, backgroundColor: p.surface, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  surveyBigNum: { fontSize: 20, fontWeight: '900', color: p.neon },
  surveyBigLbl: { fontSize: 8, fontWeight: '800', color: p.textMuted, marginTop: 4, letterSpacing: 0.8, textAlign: 'center' },
  surveySection: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 20, marginBottom: 10 },
  surveyTable: { backgroundColor: p.surface, borderRadius: 12, borderWidth: 1, borderColor: p.border, overflow: 'hidden' },
  surveyRowHead: { flexDirection: 'row', paddingVertical: 10, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: p.border, backgroundColor: 'rgba(0,255,136,0.05)' },
  surveyRow: { flexDirection: 'row', paddingVertical: 10, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)' },
  surveyCellHead: { fontSize: 9, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  surveyCell: { fontSize: 12, color: p.text, fontWeight: '600' },
  surveyFoot: { fontSize: 10, color: p.textDim, textAlign: 'center', marginTop: 24, fontStyle: 'italic' },
});
