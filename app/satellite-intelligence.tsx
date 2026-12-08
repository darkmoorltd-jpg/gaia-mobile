import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  Alert, RefreshControl, Dimensions,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import MapView, { UrlTile, Polygon, Marker } from 'react-native-maps';
import { useTheme } from '../src/theme';
import { supabase } from '../src/api/supabase';

const { width: SW, height: SH } = Dimensions.get('window');

const INDEXES = [
  { id: 'NDVI', label: 'NDVI', desc: 'Vegetation', color: '#00ff88' },
  { id: 'NDMI', label: 'NDMI', desc: 'Moisture', color: '#3b82f6' },
  { id: 'NDWI', label: 'NDWI', desc: 'Water', color: '#06b6d4' },
  { id: 'SAVI', label: 'SAVI', desc: 'Soil-adj', color: '#a855f7' },
];

const RANGES = [
  { id: 7, label: '7D' },
  { id: 30, label: '30D' },
  { id: 90, label: '90D' },
];

function healthOf(v: number | null): { status: string; color: string; label: string } {
  if (v == null) return { status: 'unknown', color: '#666', label: 'No data' };
  if (v >= 0.6) return { status: 'healthy', color: '#00ff88', label: 'HEALTHY' };
  if (v >= 0.4) return { status: 'moderate', color: '#ffb300', label: 'MODERATE' };
  if (v >= 0.2) return { status: 'stressed', color: '#ff6b35', label: 'STRESSED' };
  return { status: 'bare', color: '#ff3b5c', label: 'BARE' };
}

export default function SatelliteIntelligence() {
  const router = useRouter();
  const { farmId } = useLocalSearchParams<{ farmId: string }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);

  const [farm, setFarm] = useState<any>(null);
  const [polygon, setPolygon] = useState<any>(null);
  const [summary, setSummary] = useState<any>(null);
  const [indexType, setIndexType] = useState('NDVI');
  const [rangeDays, setRangeDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [computing, setComputing] = useState(false);

  const loadLocal = useCallback(async () => {
    if (!farmId) return;
    setLoading(true);
    const [{ data: farmData }, { data: summaryData }] = await Promise.all([
      supabase.from('farms').select('id, name, crop, area_hectares, perimeter_meters, polygon, centroid_lat, centroid_lng').eq('id', farmId).maybeSingle(),
      supabase.rpc('get_farm_satellite_summary', { p_farm_id: farmId }),
    ]);
    setFarm(farmData);
    if (farmData?.polygon) {
      const poly = typeof farmData.polygon === 'string' ? JSON.parse(farmData.polygon) : farmData.polygon;
      if (poly?.coordinates?.[0]) {
        setPolygon(poly.coordinates[0].map(([lon, lat]: any) => ({ latitude: lat, longitude: lon })));
      }
    }
    setSummary(summaryData);
    setLoading(false);
  }, [farmId]);

  const computeFresh = useCallback(async () => {
    if (!farmId) return;
    setComputing(true);
    try {
      const { data, error } = await supabase.functions.invoke('satellite-stats', {
        body: { farm_id: farmId, index_type: indexType, days_back: rangeDays },
      });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.error || 'Compute failed');
      await loadLocal();
    } catch (e: any) {
      Alert.alert('Compute failed', e.message);
    } finally {
      setComputing(false);
    }
  }, [farmId, indexType, rangeDays, loadLocal]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await loadLocal(); } finally { setRefreshing(false); }
  }, [loadLocal]);

  useFocusEffect(useCallback(() => { loadLocal(); }, [loadLocal]));

  if (loading && !farm) {
    return <View style={styles.center}><ActivityIndicator size="large" color={palette.neon} /></View>;
  }
  if (!farm) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Farm not found</Text>
      </View>
    );
  }

  const latestNdvi = summary?.ndvi || null;
  const latestNdmi = summary?.ndmi || null;
  const trend = summary?.trend_90d || [];
  const alerts = summary?.alerts || [];

  const currentIndex = indexType === 'NDVI' ? latestNdvi : null;
  const currentHealth = healthOf(currentIndex?.mean_value ?? null);

  const point = polygon && polygon.length > 0
    ? { latitude: polygon[0].latitude, longitude: polygon[0].longitude }
    : farm.centroid_lat
      ? { latitude: farm.centroid_lat, longitude: farm.centroid_lng }
      : null;

  return (
    <View style={styles.container}>
      {/* FULL-BLEED MAP */}
      <View style={{ width: SW, height: SH * 0.52, backgroundColor: '#000' }}>
        {point ? (
          <MapView
            style={{ flex: 1 }}
            initialRegion={{
              latitude: point.latitude,
              longitude: point.longitude,
              latitudeDelta: 0.008,
              longitudeDelta: 0.008,
            }}
            mapType="none"
          >
            <UrlTile
              urlTemplate={`https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2023_3857/default/g/{z}/{y}/{x}.jpg`}
              maximumZ={15}
            />
            {polygon && polygon.length >= 3 ? (
              <Polygon coordinates={polygon} strokeColor={currentHealth.color} fillColor={`${currentHealth.color}22`} strokeWidth={3} />
            ) : null}
            {point ? <Marker coordinate={point} /> : null}
          </MapView>
        ) : (
          <View style={styles.center}>
            <Text style={styles.muted}>No polygon yet — draw boundary first</Text>
          </View>
        )}

        {/* OVERLAY HEADER */}
        <View style={styles.mapHeader}>
          <Pressable onPress={() => router.back()} style={styles.headerBtn}>
            <Text style={styles.headerBtnTxt}>‹</Text>
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={styles.farmName} numberOfLines={1}>{farm.name}</Text>
            <Text style={styles.farmSub}>
              {farm.area_hectares ? `${Number(farm.area_hectares).toFixed(2)} ha` : '—'}
              {farm.crop ? ` · ${farm.crop}` : ''}
            </Text>
          </View>
          <Pressable onPress={refresh} style={styles.headerBtn}>
            <Text style={styles.headerBtnTxt}>↻</Text>
          </Pressable>
        </View>

        {/* BOTTOM SHEET OVERLAY — big NDVI */}
        <View style={styles.heroCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroLabel}>LATEST {indexType}</Text>
            <Text style={[styles.heroValue, { color: currentHealth.color }]}>
              {currentIndex?.mean_value != null ? Number(currentIndex.mean_value).toFixed(3) : '—'}
            </Text>
            <Text style={[styles.heroStatus, { color: currentHealth.color }]}>{currentHealth.label}</Text>
            {currentIndex?.captured_date ? (
              <Text style={styles.heroDate}>{currentIndex.captured_date}</Text>
            ) : null}
          </View>
          <View style={{ width: 1, backgroundColor: palette.border, marginHorizontal: 16 }} />
          <View style={{ flex: 1 }}>
            <Text style={styles.heroLabel}>NDMI MOISTURE</Text>
            <Text style={[styles.heroValue, { color: healthOf(latestNdmi?.mean_value ?? null).color }]}>
              {latestNdmi?.mean_value != null ? Number(latestNdmi.mean_value).toFixed(3) : '—'}
            </Text>
            <Text style={[styles.heroStatus, { color: healthOf(latestNdmi?.mean_value ?? null).color }]}>
              {healthOf(latestNdmi?.mean_value ?? null).label}
            </Text>
          </View>
        </View>
      </View>

      {/* SCROLL CONTENT BELOW MAP */}
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}
      >
        {/* INDEX SELECTOR */}
        <Text style={styles.sectionLbl}>INDEX</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {INDEXES.map(i => (
            <Pressable
              key={i.id}
              onPress={() => setIndexType(i.id)}
              style={[styles.indexCard, indexType === i.id && { borderColor: i.color, backgroundColor: `${i.color}15` }]}
            >
              <Text style={[styles.indexCode, indexType === i.id && { color: i.color }]}>{i.label}</Text>
              <Text style={styles.indexDesc}>{i.desc}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* TIME RANGE */}
        <Text style={styles.sectionLbl}>TIME RANGE</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {RANGES.map(r => (
            <Pressable
              key={r.id}
              onPress={() => setRangeDays(r.id)}
              style={[styles.rangeBtn, rangeDays === r.id && { borderColor: palette.neon, backgroundColor: `${palette.neon}15` }]}
            >
              <Text style={[styles.rangeTxt, rangeDays === r.id && { color: palette.neon }]}>{r.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* COMPUTE BUTTON */}
        <Pressable onPress={computeFresh} disabled={computing} style={[styles.cta, computing && { opacity: 0.5 }]}>
          {computing ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaTxt}>ANALYZE {rangeDays}D OF SENTINEL-2</Text>}
        </Pressable>

        {/* TREND CHART */}
        {trend.length > 0 ? (
          <>
            <Text style={styles.sectionLbl}>90-DAY TREND</Text>
            <View style={styles.chart}>
              <TrendChart data={trend} color={currentHealth.color} height={100} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
                <Text style={styles.chartAxis}>earliest</Text>
                <Text style={styles.chartAxis}>{trend.length} samples</Text>
                <Text style={styles.chartAxis}>latest</Text>
              </View>
            </View>
          </>
        ) : null}

        {/* DISTRIBUTION */}
        {currentIndex ? (
          <>
            <Text style={styles.sectionLbl}>VEGETATION DISTRIBUTION</Text>
            <View style={styles.distRow}>
              <DistBar label="HEALTHY" pct={currentIndex.healthy_pct} color="#00ff88" />
              <DistBar label="MODERATE" pct={currentIndex.moderate_pct} color="#ffb300" />
              <DistBar label="STRESSED" pct={currentIndex.stressed_pct} color="#ff6b35" />
              <DistBar label="BARE" pct={currentIndex.bare_pct} color="#ff3b5c" />
            </View>
            <Text style={styles.distMeta}>
              Pixel-level classification from Copernicus Statistical API
            </Text>
          </>
        ) : null}

        {/* ALERTS */}
        {alerts.length > 0 ? (
          <>
            <Text style={styles.sectionLbl}>ALERTS ({alerts.length})</Text>
            {alerts.map((a: any) => (
              <View key={a.id} style={[
                styles.alertCard,
                { borderColor: a.severity === 'critical' ? '#ff3b5c' : a.severity === 'warning' ? '#ffb300' : '#3b82f6' },
              ]}>
                <Text style={[
                  styles.alertTitle,
                  { color: a.severity === 'critical' ? '#ff3b5c' : a.severity === 'warning' ? '#ffb300' : '#3b82f6' },
                ]}>
                  {a.title}
                </Text>
                <Text style={styles.alertBody}>{a.body}</Text>
                <Text style={styles.alertTime}>{new Date(a.triggered_at).toLocaleString()}</Text>
              </View>
            ))}
          </>
        ) : null}

        {/* FARM INFO */}
        <Text style={styles.sectionLbl}>BOUNDARY</Text>
        <View style={styles.block}>
          <KV k="Area" v={farm.area_hectares ? `${Number(farm.area_hectares).toFixed(2)} ha` : '—'} />
          <KV k="Perimeter" v={farm.perimeter_meters ? `${Math.round(Number(farm.perimeter_meters))} m` : '—'} />
          <KV k="Vertices" v={polygon ? String(polygon.length) : '0'} />
          <KV k="Centroid" v={farm.centroid_lat ? `${Number(farm.centroid_lat).toFixed(5)}, ${Number(farm.centroid_lng).toFixed(5)}` : '—'} mono />
        </View>

        <View style={{ height: 60 }} />
      </ScrollView>
    </View>
  );
}

// ── Sub-components ──

function TrendChart({ data, color, height }: { data: any[]; color: string; height: number }) {
  if (data.length === 0) return null;
  const values = data.map(d => Number(d.mean_value ?? 0));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const width = SW - 80;

  return (
    <View style={{ height, width, position: 'relative' }}>
      {/* Gridlines */}
      {[0, 0.25, 0.5, 0.75, 1].map(p => (
        <View key={p} style={{ position: 'absolute', top: height * p, left: 0, right: 0, height: 1, backgroundColor: 'rgba(255,255,255,0.04)' }} />
      ))}
      {/* Line */}
      {data.map((d, i) => {
        if (i === 0) return null;
        const prevVal = values[i - 1];
        const currVal = values[i];
        const x1 = ((i - 1) / (data.length - 1)) * width;
        const x2 = (i / (data.length - 1)) * width;
        const y1 = height - ((prevVal - min) / range) * height;
        const y2 = height - ((currVal - min) / range) * height;
        const len = Math.hypot(x2 - x1, y2 - y1);
        const angle = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
        return (
          <View
            key={i}
            style={{
              position: 'absolute',
              left: x1,
              top: y1,
              width: len,
              height: 2,
              backgroundColor: color,
              transform: [{ rotate: `${angle}deg` }],
              transformOrigin: '0 50%',
            }}
          />
        );
      })}
      {/* Points */}
      {data.map((d, i) => {
        const x = (i / (data.length - 1)) * width - 3;
        const y = height - ((values[i] - min) / range) * height - 3;
        return <View key={`pt-${i}`} style={{ position: 'absolute', left: x, top: y, width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />;
      })}
    </View>
  );
}

function DistBar({ label, pct, color }: { label: string; pct: number; color: string }) {
  const safe = Number(pct) || 0;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ height: 60, backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 8, overflow: 'hidden', flexDirection: 'column', justifyContent: 'flex-end' }}>
        <View style={{ height: `${safe}%`, backgroundColor: color, borderRadius: 8 }} />
      </View>
      <Text style={{ fontSize: 9, fontWeight: '900', color, marginTop: 6, textAlign: 'center', letterSpacing: 0.5 }}>{safe.toFixed(0)}%</Text>
      <Text style={{ fontSize: 8, color: '#888', marginTop: 2, textAlign: 'center' }}>{label}</Text>
    </View>
  );
}

function KV({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', paddingVertical: 6 }}>
      <Text style={{ fontSize: 12, color: '#888', width: 120 }}>{k}</Text>
      <Text style={{ flex: 1, fontSize: 13, color: '#fff', fontWeight: '600', fontFamily: mono ? 'monospace' : undefined }}>{v}</Text>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian, padding: 20 },
  muted: { fontSize: 13, color: p.textMuted, textAlign: 'center' },
  mapHeader: { position: 'absolute', top: 60, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  headerBtnTxt: { fontSize: 22, color: '#fff', fontWeight: '900' },
  farmName: { fontSize: 16, fontWeight: '900', color: '#fff', textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 4 },
  farmSub: { fontSize: 11, color: '#fff', opacity: 0.85, marginTop: 2 },
  heroCard: { position: 'absolute', bottom: 20, left: 16, right: 16, flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: 20, padding: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  heroLabel: { fontSize: 9, fontWeight: '900', color: '#888', letterSpacing: 1.5 },
  heroValue: { fontSize: 32, fontWeight: '900', marginTop: 4, letterSpacing: -1 },
  heroStatus: { fontSize: 10, fontWeight: '900', letterSpacing: 1.5, marginTop: 2 },
  heroDate: { fontSize: 9, color: '#888', marginTop: 6 },
  scroll: { padding: 20, paddingTop: 20 },
  sectionLbl: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 20, marginBottom: 10 },
  indexCard: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface, minWidth: 90 },
  indexCode: { fontSize: 14, fontWeight: '900', color: p.text, letterSpacing: 0.5 },
  indexDesc: { fontSize: 10, color: p.textMuted, marginTop: 2 },
  rangeBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface, alignItems: 'center' },
  rangeTxt: { fontSize: 11, fontWeight: '900', color: p.textMuted, letterSpacing: 1 },
  cta: { marginTop: 20, padding: 18, borderRadius: 14, backgroundColor: p.neon, alignItems: 'center' },
  ctaTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
  chart: { backgroundColor: p.surface, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: p.border },
  chartAxis: { fontSize: 9, color: p.textDim, fontWeight: '700' },
  distRow: { flexDirection: 'row', gap: 6 },
  distMeta: { fontSize: 10, color: p.textDim, marginTop: 10, fontStyle: 'italic', textAlign: 'center' },
  alertCard: { padding: 14, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.03)', borderWidth: 1.5, marginBottom: 8 },
  alertTitle: { fontSize: 12, fontWeight: '900', letterSpacing: 0.5 },
  alertBody: { fontSize: 12, color: p.text, marginTop: 4, lineHeight: 17 },
  alertTime: { fontSize: 9, color: p.textDim, marginTop: 6 },
  block: { backgroundColor: p.surface, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: p.border },
});
