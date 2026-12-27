import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polygon, PROVIDER_DEFAULT } from 'react-native-maps';
import { useRouter } from 'expo-router';
import { useTheme } from '../../src/theme';
import { useAuth } from '../../src/store/auth';
import { supabase } from '../../src/api/supabase';

type FarmPoint = {
  farmer_id: string;
  full_name: string | null;
  state: string | null;
  lga: string | null;
  primary_crops: string | null;
  latitude: number | null;
  longitude: number | null;
  polygon_geojson: any;
  area_hectares: number | null;
  verification_status: string;
};

type Coordinate = { latitude: number; longitude: number };

function validCoordinate(lat: unknown, lon: unknown): Coordinate | null {
  const latitude = Number(lat);
  const longitude = Number(lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  if (latitude === 0 && longitude === 0) return null;
  return { latitude, longitude };
}

function polygonRings(value: any): Coordinate[][] {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    const geometry = parsed?.type === 'Feature' ? parsed.geometry : parsed;
    if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) return [];
    const rawRings: any[] = geometry.type === 'Polygon'
      ? geometry.coordinates
      : (geometry.coordinates || []).flat(1);
    return rawRings.map((ring: any[]) => (ring || [])
      .map((pair: any[]) => validCoordinate(pair?.[1], pair?.[0]))
      .filter((point: Coordinate | null): point is Coordinate => !!point))
      .filter(ring => ring.length >= 3);
  } catch {
    return [];
  }
}

export default function AgentFarmMap() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const user = useAuth((s: any) => s.user);
  const mapRef = useRef<MapView>(null);
  const [farms, setFarms] = useState<FarmPoint[]>([]);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<FarmPoint | null>(null);

  const loadFarms = useCallback(async (quiet = false) => {
    if (!user?.id) {
      setError('Sign in with an authorised agent account to view your farm register.');
      setBusy(false);
      setRefreshing(false);
      return;
    }
    if (!quiet) setBusy(true);
    setError('');
    const { data, error: rpcError } = await supabase.rpc('get_agent_farm_map');
    if (rpcError) {
      setError(rpcError.message || 'Could not load registered farm locations.');
    } else {
      const rows = Array.isArray(data) ? data : [];
      setFarms(rows.filter((row: FarmPoint) =>
        !!validCoordinate(row.latitude, row.longitude) || polygonRings(row.polygon_geojson).length > 0));
    }
    setBusy(false);
    setRefreshing(false);
  }, [user?.id]);

  useEffect(() => { loadFarms(); }, [loadFarms]);

  // Refresh on app resume and on farm registry changes. A periodic refresh is
  // retained as a fallback for devices with Realtime disabled or offline.
  useEffect(() => {
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') loadFarms(true);
    });
    const channel = supabase.channel('agent-farm-map-' + user?.id)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'farmer_registry',
        filter: 'registered_by_agent=eq.' + user?.id,
      }, () => loadFarms(true))
      .subscribe();
    const timer = setInterval(() => loadFarms(true), 30000);
    return () => {
      appState.remove();
      clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, [loadFarms, user?.id]);

  const located = useMemo(() => farms.map(farm => {
    const rings = polygonRings(farm.polygon_geojson);
    const savedPoint = validCoordinate(farm.latitude, farm.longitude);
    const outerRing = rings[0] || [];
    const polygonCenter = outerRing.length
      ? {
          latitude: outerRing.reduce((sum, point) => sum + point.latitude, 0) / outerRing.length,
          longitude: outerRing.reduce((sum, point) => sum + point.longitude, 0) / outerRing.length,
        }
      : null;
    return { farm, point: savedPoint || polygonCenter, rings };
  }), [farms]);

  const coordinates = useMemo(() => located.flatMap(item =>
    item.rings.flat().length ? item.rings.flat() : item.point ? [item.point] : []), [located]);

  const fitAll = useCallback(() => {
    if (coordinates.length && mapRef.current) {
      mapRef.current.fitToCoordinates(coordinates, {
        edgePadding: { top: 90, right: 55, bottom: 220, left: 55 },
        animated: true,
      });
    }
  }, [coordinates]);

  useEffect(() => {
    if (coordinates.length) {
      const id = setTimeout(fitAll, 500);
      return () => clearTimeout(id);
    }
  }, [coordinates.length, fitAll]);

  const onRefresh = () => {
    setRefreshing(true);
    loadFarms(true);
  };

  const mappedCount = located.length;
  const boundaryCount = located.filter(item => item.rings.length > 0).length;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>‹ BACK</Text></Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>AGENT FIELD MAP</Text>
          <Text style={styles.subtitle}>All farms registered by your agent account</Text>
        </View>
        <Pressable onPress={onRefresh} style={styles.refresh}><Text style={styles.refreshText}>↻</Text></Pressable>
      </View>

      <View style={styles.mapWrap}>
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={PROVIDER_DEFAULT}
          mapType="satellite"
          initialRegion={{ latitude: 9.0765, longitude: 8.6753, latitudeDelta: 8, longitudeDelta: 8 }}
          showsUserLocation
          showsCompass
          toolbarEnabled={false}
        >
          {located.map(({ farm, point, rings }) => (
            <React.Fragment key={farm.farmer_id}>
              {rings.map((ring, index) => (
                <Polygon
                  key={farm.farmer_id + '-poly-' + index}
                  coordinates={ring}
                  strokeColor="#00ff88"
                  fillColor="rgba(0,255,136,0.18)"
                  strokeWidth={2}
                  tappable
                  onPress={() => setSelected(farm)}
                />
              ))}
              {point ? (
                <Marker
                  coordinate={point}
                  title={farm.full_name || 'Registered farmer'}
                  description={[farm.state, farm.lga, farm.primary_crops].filter(Boolean).join(' · ')}
                  pinColor={farm.verification_status === 'approved' ? '#00c853' : '#ffb300'}
                  onPress={() => setSelected(farm)}
                />
              ) : null}
            </React.Fragment>
          ))}
        </MapView>

        <View style={styles.stats}>
          <View style={styles.stat}><Text style={styles.statValue}>{farms.length}</Text><Text style={styles.statLabel}>REGISTERED FARMS</Text></View>
          <View style={styles.statDivider} />
          <View style={styles.stat}><Text style={styles.statValue}>{mappedCount}</Text><Text style={styles.statLabel}>ON MAP</Text></View>
          <View style={styles.statDivider} />
          <View style={styles.stat}><Text style={styles.statValue}>{boundaryCount}</Text><Text style={styles.statLabel}>BOUNDARIES</Text></View>
        </View>

        <Pressable onPress={fitAll} style={styles.fit}><Text style={styles.fitText}>⌖ SHOW ALL FARMS</Text></Pressable>

        {selected ? (
          <View style={styles.selectedCard}>
            <Pressable onPress={() => setSelected(null)} style={styles.close}><Text style={styles.closeText}>×</Text></Pressable>
            <Text style={styles.farmerName}>{selected.full_name || 'Registered farmer'}</Text>
            <Text style={styles.farmerMeta}>{[selected.state, selected.lga].filter(Boolean).join(' · ') || 'Location not supplied'}</Text>
            <Text style={styles.farmerMeta}>{selected.primary_crops || 'Crop details not supplied'} · {Number(selected.area_hectares || 0).toFixed(2)} ha</Text>
            <Pressable onPress={() => router.push(('/agent/farmer-detail?id=' + selected.farmer_id) as any)}>
              <Text style={styles.profileLink}>OPEN FARMER PROFILE ›</Text>
            </Pressable>
          </View>
        ) : null}

        {busy ? <View style={styles.loading}><ActivityIndicator color="#00ff88" /><Text style={styles.loadingText}>Loading your registered farms…</Text></View> : null}
        {!!error ? <View style={styles.error}><Text style={styles.errorText}>{error}</Text><Pressable onPress={() => loadFarms()}><Text style={styles.retry}>RETRY</Text></Pressable></View> : null}
        {!busy && !error && farms.length === 0 ? (
          <View style={styles.empty}><Text style={styles.emptyTitle}>No mapped farms yet</Text><Text style={styles.emptyText}>Farms appear here after registration includes a valid GPS point or a saved farm boundary.</Text></View>
        ) : null}
      </View>

      <ScrollView horizontal style={styles.legend} contentContainerStyle={{ alignItems: 'center', paddingHorizontal: 14 }}>
        <Text style={styles.legendText}>🟢 Approved</Text><Text style={styles.legendText}>🟡 Pending / unverified</Text><Text style={styles.legendText}>🟩 Saved farm boundary</Text>
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  header: { paddingTop: 54, paddingHorizontal: 16, paddingBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: p.border },
  back: { color: p.neon, fontSize: 12, fontWeight: '900' },
  title: { color: p.text, fontSize: 16, fontWeight: '900', letterSpacing: 1 },
  subtitle: { color: p.textMuted, fontSize: 10, marginTop: 3 },
  refresh: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: p.border, alignItems: 'center', justifyContent: 'center' },
  refreshText: { color: p.neon, fontSize: 24 },
  mapWrap: { flex: 1, position: 'relative' },
  stats: { position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', backgroundColor: 'rgba(4,10,18,0.92)', borderRadius: 14, paddingVertical: 12, borderWidth: 1, borderColor: 'rgba(0,255,136,0.25)' },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { color: '#fff', fontSize: 20, fontWeight: '900' },
  statLabel: { color: '#aab5c0', fontSize: 8, fontWeight: '800', letterSpacing: 0.8, marginTop: 3 },
  statDivider: { width: 1, backgroundColor: 'rgba(255,255,255,0.12)' },
  fit: { position: 'absolute', right: 12, bottom: 24, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#00ff88' },
  fitText: { color: '#00170c', fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  selectedCard: { position: 'absolute', left: 12, right: 12, bottom: 20, padding: 16, paddingRight: 42, borderRadius: 14, backgroundColor: 'rgba(4,10,18,0.96)', borderWidth: 1, borderColor: 'rgba(0,255,136,0.35)' },
  close: { position: 'absolute', top: 6, right: 10, padding: 4 },
  closeText: { color: '#fff', fontSize: 24 },
  farmerName: { color: '#fff', fontSize: 14, fontWeight: '900' },
  farmerMeta: { color: '#aab5c0', fontSize: 10, marginTop: 4 },
  profileLink: { color: '#00ff88', fontSize: 10, fontWeight: '900', marginTop: 10 },
  loading: { position: 'absolute', top: '45%', alignSelf: 'center', alignItems: 'center', gap: 8, backgroundColor: 'rgba(4,10,18,0.9)', padding: 18, borderRadius: 12 },
  loadingText: { color: '#fff', fontSize: 11, marginTop: 6 },
  error: { position: 'absolute', left: 16, right: 16, top: '42%', padding: 16, borderRadius: 12, backgroundColor: 'rgba(40,0,0,0.94)' },
  errorText: { color: '#fff', fontSize: 11 },
  retry: { color: '#00ff88', fontWeight: '900', marginTop: 10 },
  empty: { position: 'absolute', left: 24, right: 24, top: '40%', padding: 18, borderRadius: 14, backgroundColor: 'rgba(4,10,18,0.94)', alignItems: 'center' },
  emptyTitle: { color: '#fff', fontSize: 14, fontWeight: '900' },
  emptyText: { color: '#aab5c0', fontSize: 11, textAlign: 'center', lineHeight: 16, marginTop: 6 },
  legend: { maxHeight: 42, backgroundColor: p.surface, borderTopWidth: 1, borderTopColor: p.border },
  legendText: { color: p.textMuted, fontSize: 9, fontWeight: '700', marginRight: 18 },
});
