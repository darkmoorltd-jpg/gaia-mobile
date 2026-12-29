import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import MapView, { UrlTile, Polygon } from 'react-native-maps';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';
import { parseBoundary, boundingBox } from '../src/utils/geo';

export default function SatellitePicker() {
  const router = useRouter();
  const { palette } = useTheme();
  const { user } = useAuth();
  const styles = createStyles(palette);

  const [farms, setFarms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const [{ data: plotData, error: plotError }, { data: legacyFarms, error: farmError }] = await Promise.all([
        supabase.rpc('gaia_list_accessible_farm_plots'),
        supabase.from('farms').select('id,name,crop,polygon,boundary,area_hectares,centroid_lat,centroid_lng,state,lga,community,user_id').eq('user_id', user.id),
      ]);
      if (plotError) throw plotError;
      if (farmError) throw farmError;
      const plots = (Array.isArray(plotData) ? plotData : []).map((p: any) => ({
        ...p, id: p.plot_id, name: p.plot_name || p.farm_name || 'Farm plot', is_plot: true,
      }));
      const parentIds = new Set(plots.map((p: any) => p.farm_id));
      const legacy = (legacyFarms || []).filter((f: any) => !parentIds.has(f.id)).map((f: any) => ({ ...f, is_plot: false }));
      setFarms([...plots, ...legacy]);
    } catch (e: any) {
      console.warn('Satellite farm list failed:', e?.message);
      setFarms([]);
    } finally { setLoading(false); }
  }, [user]);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }, [load]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openFarm = (farm: any) => router.push({
    pathname: '/satellite-intelligence',
    params: farm.is_plot ? { plotId: farm.id, farmId: farm.farm_id } : { farmId: farm.id },
  } as any);

  const openSoil = (farm: any) => {
    if (farm.is_plot) {
      router.push(`/soilid-plot/${farm.id}` as any);
    }
  };
  const drawBoundary = (farm: any) => router.push({
    pathname: '/farm-mapping',
    params: { farmerId: farm.farmer_id || user?.id, ...(farm.is_plot ? { plotId: farm.id } : {}) },
  } as any);

  if (loading && farms.length === 0) {
    return <View style={styles.center}><ActivityIndicator size="large" color={palette.neon} /></View>;
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}
      >
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.kicker}>SATELLITE INTELLIGENCE</Text>
        <Text style={styles.title}>Your Farms</Text>
        <Text style={styles.sub}>Sentinel-2 NDVI · {farms.length} farm{farms.length === 1 ? '' : 's'}</Text>

        {farms.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyIcon}>🛰️</Text>
            <Text style={styles.emptyTitle}>No farms yet</Text>
            <Text style={styles.emptyBody}>Register a farm with its boundary first, then come back to see live Sentinel-2 data.</Text>
          </View>
        ) : null}

        {farms.map((f) => {
          const pts = parseBoundary(f.polygon);
          const hasPolygon = pts.length >= 3;
          const bbox = hasPolygon ? boundingBox(pts) : null;

          return (
            <View key={f.id} style={styles.card}>
              {/* Mini map — only when boundary exists */}
              {bbox ? (
                <Pressable onPress={() => openFarm(f)}>
                  <View style={styles.miniMap}>
                    <MapView
                      style={{ flex: 1 }}
                      initialRegion={{
                        latitude: bbox.centerLat,
                        longitude: bbox.centerLon,
                        latitudeDelta: bbox.latDelta,
                        longitudeDelta: bbox.lonDelta,
                      }}
                      mapType="none"
                      scrollEnabled={false}
                      zoomEnabled={false}
                      pitchEnabled={false}
                      rotateEnabled={false}
                    >
                      <UrlTile
                        urlTemplate="https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg"
                        maximumZ={15}
                      />
                      <Polygon
                        coordinates={pts}
                        strokeColor={palette.neon}
                        fillColor={palette.neon + '30'}
                        strokeWidth={2}
                      />
                    </MapView>
                  </View>
                </Pressable>
              ) : null}

              <Pressable onPress={() => hasPolygon ? openFarm(f) : drawBoundary(f)}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: bbox ? 12 : 0 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.farmName} numberOfLines={1}>{f.name}</Text>
                    <Text style={styles.farmMeta}>
                      {[f.crop, f.state, f.area_hectares ? `${Number(f.area_hectares).toFixed(2)} ha` : null].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <View style={[styles.statusPill, hasPolygon ? styles.statusOk : styles.statusWarn]}>
                      <Text style={[styles.statusTxt, hasPolygon ? { color: '#00ff88' } : { color: '#ffb300' }]}>
                        {hasPolygon ? 'READY' : 'NO BOUNDARY'}
                      </Text>
                    </View>
                    {f.soil_quality_score ? (
                      <View style={[styles.statusPill, { borderColor: f.soil_quality_score >= 70 ? '#00ff88' : f.soil_quality_score >= 50 ? '#ffb300' : '#ff3b5c' }]}>
                        <Text style={[styles.statusTxt, { color: f.soil_quality_score >= 70 ? '#00ff88' : f.soil_quality_score >= 50 ? '#ffb300' : '#ff3b5c' }]}>
                          SOIL {Math.round(f.soil_quality_score)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </Pressable>

              {hasPolygon ? (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                  <Pressable onPress={() => openFarm(f)} style={[styles.actionBtn, { borderColor: palette.neon }]}>
                    <Text style={[styles.actionTxt, { color: palette.neon }]}>VIEW INTELLIGENCE →</Text>
                  </Pressable>
                  {f.is_plot ? (
                    <Pressable onPress={() => openSoil(f)} style={[styles.actionBtn, { borderColor: '#3b82f6' }]}>
                      <Text style={[styles.actionTxt, { color: '#3b82f6' }]}>SOIL</Text>
                    </Pressable>
                  ) : null}
                  <Pressable onPress={() => drawBoundary(f)} style={[styles.actionBtn, { borderColor: palette.border }]}>
                    <Text style={[styles.actionTxt, { color: palette.textMuted }]}>EDIT BOUNDARY</Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable onPress={() => drawBoundary(f)} style={[styles.actionBtn, { borderColor: '#ffb300', marginTop: 12 }]}>
                  <Text style={[styles.actionTxt, { color: '#ffb300' }]}>DRAW BOUNDARY FIRST</Text>
                </Pressable>
              )}
            </View>
          );
        })}

        <View style={{ height: 60 }} />
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  scroll: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 40 },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 12 },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 2, color: p.neon },
  title: { fontSize: 30, fontWeight: '900', color: p.text, letterSpacing: -1, marginTop: 6 },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4, marginBottom: 24 },
  empty: { padding: 32, borderRadius: 16, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center', marginTop: 20 },
  emptyIcon: { fontSize: 56, marginBottom: 12 },
  emptyTitle: { fontSize: 18, fontWeight: '900', color: p.text, marginBottom: 8 },
  emptyBody: { fontSize: 13, color: p.textMuted, textAlign: 'center', lineHeight: 19 },
  card: { backgroundColor: p.surface, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: p.border, marginBottom: 12 },
  miniMap: { height: 110, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: p.borderHi },
  farmName: { fontSize: 16, fontWeight: '900', color: p.text },
  farmMeta: { fontSize: 11, color: p.textMuted, marginTop: 4 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1 },
  statusOk: { borderColor: '#00ff88', backgroundColor: 'rgba(0,255,136,0.08)' },
  statusWarn: { borderColor: '#ffb300', backgroundColor: 'rgba(255,179,0,0.08)' },
  statusTxt: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  actionBtn: { flex: 1, padding: 12, borderRadius: 10, borderWidth: 1.5, alignItems: 'center' },
  actionTxt: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
});
