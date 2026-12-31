import React, { useCallback, useRef, useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  Alert, RefreshControl, Dimensions, TextInput,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import MapView, { UrlTile, Polygon, Marker } from 'react-native-maps';
import Svg, { Polyline, Circle, Line } from 'react-native-svg';
import { useTheme } from '../src/theme';
import { supabase } from '../src/api/supabase';
import { parseBoundary, P, polygonArea, polygonCentroid } from '../src/utils/geo';

const { width: SW, height: SH } = Dimensions.get('window');

type Tab = 'overview' | 'map' | 'history' | 'ai' | 'alerts';

const INDEXES = [
  { id: 'NDVI', label: 'NDVI', desc: 'Vegetation', color: '#00ff88' },
  { id: 'NDMI', label: 'NDMI', desc: 'Moisture', color: '#3b82f6' },
  { id: 'NDWI', label: 'NDWI', desc: 'Water', color: '#06b6d4' },
  { id: 'SAVI', label: 'SAVI', desc: 'Soil-adj', color: '#a855f7' },
  { id: 'EVI', label: 'EVI', desc: 'Enhanced', color: '#f59e0b' },
];

// Index-specific health thresholds — NDVI/SAVI are vegetation, NDMI is moisture, NDWI is water
const THRESHOLDS: Record<string, { healthy: number; moderate: number; stressed: number; lowLabel: string }> = {
  NDVI: { healthy: 0.6, moderate: 0.4, stressed: 0.2, lowLabel: 'BARE' },
  NDMI: { healthy: 0.4, moderate: 0.2, stressed: 0.0, lowLabel: 'DRY' },
  NDWI: { healthy: 0.3, moderate: 0.1, stressed: -0.1, lowLabel: 'NEGATIVE' },
  SAVI: { healthy: 0.5, moderate: 0.3, stressed: 0.15, lowLabel: 'BARE' },
  EVI: { healthy: 0.5, moderate: 0.3, stressed: 0.15, lowLabel: 'BARE' },
};

function healthOf(v: number | null, idx: string) {
  if (v == null) return { color: '#666', label: 'NO DATA' };
  const t = THRESHOLDS[idx] || THRESHOLDS.NDVI;
  if (idx === 'NDWI') {
    if (v >= t.healthy) return { color: '#2563eb', label: 'WATER SIGNAL' };
    if (v >= t.moderate) return { color: '#06b6d4', label: 'MODERATE WATER' };
    if (v >= t.stressed) return { color: '#eab308', label: 'LOW WATER' };
    return { color: '#f97316', label: 'NO WATER SIGNAL' };
  }
  if (idx === 'NDMI') {
    if (v >= t.healthy) return { color: '#2563eb', label: 'MOIST' };
    if (v >= t.moderate) return { color: '#06b6d4', label: 'MODERATE MOISTURE' };
    if (v >= t.stressed) return { color: '#eab308', label: 'DRYING' };
    return { color: '#ef4444', label: 'DRY' };
  }
  if (v >= t.healthy) return { color: '#00ff88', label: 'HEALTHY' };
  if (v >= t.moderate) return { color: '#ffb300', label: 'MODERATE' };
  if (v >= t.stressed) return { color: '#ff6b35', label: 'STRESSED' };
  return { color: '#ff3b5c', label: t.lowLabel };
}

const countryName = (code?: string | null) => {
  if (!code) return null;
  const normalized = code.toUpperCase();
  if (normalized === 'NG') return 'Nigeria';
  try {
    const DisplayNames = (Intl as any).DisplayNames;
    return DisplayNames ? new DisplayNames(['en'], { type: 'region' }).of(normalized) || normalized : normalized;
  } catch {
    return normalized;
  }
};

export default function SatelliteIntelligence() {
  const router = useRouter();
  const params = useLocalSearchParams<{ farmId?: string; plotId?: string }>();
  const plotId = params.plotId || null;
  const [resolvedFarmId, setResolvedFarmId] = useState<string | null>(params.farmId || null);
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const mapRef = useRef<MapView>(null);

  const [farm, setFarm] = useState<any>(null);
  const [polygon, setPolygon] = useState<P[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [observations, setObservations] = useState<any[]>([]);
  const [tab, setTab] = useState<Tab>('overview');
  const [indexType, setIndexType] = useState('NDVI');
  const [rangeDays, setRangeDays] = useState(30);
  const [tileYear, setTileYear] = useState(2026);
  const [imageryLayer, setImageryLayer] = useState<'TRUE_COLOR' | 'NDVI' | 'NDMI' | 'NDWI' | 'SAVI' | 'EVI'>('TRUE_COLOR');
  const [imageryFrom, setImageryFrom] = useState('2026-01-01');
  const [imageryTo, setImageryTo] = useState('2026-12-29');
  const [imageryMeta, setImageryMeta] = useState<any>(null);
  const [imageryMetaLoading, setImageryMetaLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [computing, setComputing] = useState(false);
  const [aiText, setAiText] = useState<string>('');

  const load = useCallback(async () => {
    if (!params.farmId && !plotId) {
      setLoading(false);
      setFarm(null);
      return;
    }
    setLoading(true);
    try {
      let farmData: any = null;
      let parentFarmId = params.farmId || null;

      if (plotId) {
        const { data: plot, error: plotError } = await supabase.rpc(
          'gaia_get_accessible_farm_plot',
          { p_plot_id: plotId },
        );
        if (plotError) throw plotError;
        if (!plot) throw new Error('Farm plot not found or you do not have access to it.');
        parentFarmId = plot.farm_id;
        farmData = {
          id: plot.farm_id,
          user_id: plot.farm_user_id,
          name: plot.plot_name || plot.farm_name || 'Farm plot',
          crop: plot.crop,
          area_hectares: plot.area_hectares,
          polygon: plot.polygon,
          centroid_lat: plot.centroid_lat,
          centroid_lng: plot.centroid_lon,
          state: plot.state,
          lga: plot.lga,
          community: plot.community,
          ward: plot.ward,
          country_code: plot.country_code,
          source_farmer_farm_id: plot.source_farmer_farm_id,
          soil_quality_score: plot.soil_quality_score,
          soil_ph: plot.soil_ph,
          soil_texture_class: plot.soil_texture_class,
          soil_organic_carbon: plot.soil_organic_carbon,
          soil_nitrogen: plot.soil_nitrogen,
          plot_id: plot.plot_id,
          farmer_id: plot.farmer_id,
          is_plot: true,
        };
      } else if (parentFarmId) {
        const { data, error } = await supabase
          .from('farms')
          .select('id, user_id, name, crop, area_hectares, polygon, boundary, centroid_lat, centroid_lng, state, lga, community, ward, country_code, source_farmer_farm_id')
          .eq('id', parentFarmId)
          .maybeSingle();
        if (error) throw error;
        farmData = data;
        if (farmData?.boundary && !farmData?.polygon) farmData.polygon = farmData.boundary;
      }

      if (!parentFarmId) throw new Error('The mapped plot is not linked to a parent farm.');
      setResolvedFarmId(parentFarmId);

      const { data: summaryData, error: summaryError } = await supabase.rpc(
        'get_farm_satellite_summary',
        { p_farm_id: parentFarmId, p_plot_id: plotId || farmData?.plot_id || null },
      );
      if (summaryError) throw summaryError;
      setFarm(farmData);
      setPolygon(parseBoundary(farmData?.polygon || farmData?.boundary));
      setSummary(summaryData);
      try {
        let observationQuery = supabase.from('farm_satellite_snapshots')
          .select('id,captured_date,index_type,mean_value,min_value,max_value,p10,p50,p90,std_dev,pixel_count,cloud_pct,healthy_pct,moderate_pct,stressed_pct,bare_pct,water_pct,source,plot_id')
          .eq('farm_id', parentFarmId)
          .order('captured_date', { ascending: false })
          .order('index_type', { ascending: true })
          .limit(100);
        const scopePlotId = plotId || farmData?.plot_id || null;
        observationQuery = scopePlotId ? observationQuery.eq('plot_id', scopePlotId) : observationQuery.is('plot_id', null);
        const { data: observationRows, error: observationError } = await observationQuery;
        if (observationError) throw observationError;
        setObservations(Array.isArray(observationRows) ? observationRows : []);
      } catch (observationError) {
        console.warn('Satellite observation history unavailable:', observationError);
        setObservations([]);
      }
    } catch (e: any) {
      console.warn('Satellite intelligence load error:', e?.message);
      setFarm(null);
      setSummary(null);
      Alert.alert('Could not load farm intelligence', e?.message || 'Please try again.');
    } finally {
      setLoading(false);
    }
  }, [params.farmId, plotId]);
  useEffect(() => {
    const point = polygon.length > 0 ? polygon[0] : farm?.centroid_lat != null ? { latitude: farm.centroid_lat, longitude: farm.centroid_lng ?? farm.centroid_lon } : null;
    if (!point) return;
    let cancelled = false;
    const loadImageryMetadata = async () => {
      setImageryMetaLoading(true);
      try {
        const query = new URLSearchParams({ lat: String(point.latitude), lon: String(point.longitude), date_from: imageryFrom, date_to: imageryTo, max_cloud: '80' });
        const response = await fetch(`https://gaia-api-xuly.onrender.com/satellite/imagery-metadata?${query.toString()}`);
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.detail || 'Could not retrieve Sentinel-2 scene metadata.');
        if (!cancelled) setImageryMeta(payload);
      } catch (error: any) {
        if (!cancelled) setImageryMeta({ ok: false, message: error?.message || 'Imagery metadata unavailable.' });
      } finally { if (!cancelled) setImageryMetaLoading(false); }
    };
    loadImageryMetadata();
    return () => { cancelled = true; };
  }, [polygon, farm?.centroid_lat, farm?.centroid_lng, farm?.centroid_lon, imageryFrom, imageryTo]);

  const chooseImageryYear = (year: number) => {
    setTileYear(year);
    setImageryFrom(`${year}-01-01`);
    setImageryTo(year === 2026 ? '2026-12-29' : `${year}-12-31`);
  };

  const computeFresh = async () => {
    const parentFarmId = resolvedFarmId || farm?.id;
    if (!parentFarmId) return;
    if (polygon.length < 3) {
      Alert.alert(
        'Farm boundary required',
        'Satellite analysis needs a saved, Ministry-approved farm boundary. Complete farm mapping and approval before requesting Sentinel-2 analysis.',
      );
      return;
    }
    setComputing(true);
    try {
      const { data, error } = await supabase.functions.invoke('satellite-stats', {
        body: { farm_id: parentFarmId, plot_id: plotId || farm?.plot_id, index_type: 'ALL', days_back: rangeDays },
      });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.error || 'Compute failed');
      await load();
      if (Number(data.rows_written || 0) > 0) {
        const completed = Array.isArray(data.completed_indices) ? data.completed_indices.join(', ') : 'requested indices';
        const missing = Array.isArray(data.empty_indices) && data.empty_indices.length ? `\nNo usable imagery: ${data.empty_indices.join(', ')}.` : '';
        Alert.alert('Satellite analysis complete', `${data.rows_written} observations saved across ${completed}.${missing}`);
      } else {
        Alert.alert('No usable satellite observations', data.message || 'No valid Sentinel-2 pixels were returned for this period. Try a wider date range.');
      }
    } catch (e: any) {
      let message = e?.message || 'Satellite analysis failed.';
      // Supabase FunctionsHttpError keeps the server response in context.
      // Surface its JSON error instead of the generic "non-2xx status code".
      try {
        const response = e?.context;
        if (response && typeof response.clone === 'function') {
          const payload = await response.clone().json();
          if (payload?.error) message = String(payload.error);
        }
      } catch {
        // Keep the SDK message if the response body is not JSON/readable.
      }
      if (/Copernicus credentials are required|not configured/i.test(message)) {
        message += '\n\nAsk the project administrator to verify COPERNICUS_CLIENT_ID and COPERNICUS_CLIENT_SECRET in the Render service environment.';
      }
      console.warn('Satellite compute failed:', message);
      Alert.alert('Satellite analysis unavailable', message);
    } finally {
      setComputing(false);
    }
  };

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }, [load]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  useEffect(() => {
    if (polygon.length >= 3 && mapRef.current) {
      setTimeout(() => {
        mapRef.current?.fitToCoordinates(polygon, {
          edgePadding: { top: 100, right: 40, bottom: 280, left: 40 },
          animated: true,
        });
      }, 300);
    }
  }, [polygon]);

  // Build AI analysis from summary data
  useEffect(() => {
    if (!summary || !farm) return;
    const ndvi = summary.ndvi;
    const ndmi = summary.ndmi;
    const lines: string[] = [];

    if (ndvi?.mean_value != null) {
      const v = Number(ndvi.mean_value);
      const h = healthOf(v, 'NDVI');
      lines.push(`• Vegetation (NDVI) is ${v.toFixed(2)} — ${h.label.toLowerCase()}.`);
      if (ndvi.healthy_pct) lines.push(`  ${Math.round(Number(ndvi.healthy_pct))}% of pixels are healthy vegetation.`);
      if (ndvi.stressed_pct && Number(ndvi.stressed_pct) > 15) lines.push(`  ${Math.round(Number(ndvi.stressed_pct))}% is stressed — inspect those zones.`);
      if (ndvi.bare_pct && Number(ndvi.bare_pct) > 30) lines.push(`  ${Math.round(Number(ndvi.bare_pct))}% is bare soil — possibly post-harvest or failed crop.`);
    }
    if (ndmi?.mean_value != null) {
      const v = Number(ndmi.mean_value);
      const h = healthOf(v, 'NDMI');
      lines.push(`• Moisture (NDMI) is ${v.toFixed(2)} — ${h.label.toLowerCase()}.`);
      if (v < 0.2) lines.push(`  Vegetation may be water-stressed. Check irrigation.`);
    }
    const trend = summary.trend_90d || [];
    if (trend.length >= 2) {
      const first = Number(trend[0]?.mean_value ?? 0);
      const last = Number(trend[trend.length - 1]?.mean_value ?? 0);
      const delta = last - first;
      if (Math.abs(delta) > 0.05) {
        lines.push(`• Over the last 90 days NDVI has ${delta > 0 ? 'improved' : 'declined'} by ${Math.abs(delta).toFixed(2)}.`);
      } else {
        lines.push(`• NDVI has been stable over 90 days.`);
      }
    }
    if (summary.alerts && summary.alerts.length > 0) {
      lines.push(`• ${summary.alerts.length} active alert${summary.alerts.length === 1 ? '' : 's'} — check the Alerts tab.`);
    }
    if (lines.length === 0) lines.push('No satellite observations yet — run "Analyze" to fetch Sentinel-2 data.');

    lines.push('');
    lines.push('⚠ This is satellite-derived interpretation, not a crop diagnosis. Always verify in the field.');

    setAiText(lines.join('\n'));
  }, [summary, farm]);

  if (loading && !farm) {
    return <View style={styles.center}><ActivityIndicator size="large" color={palette.neon} /></View>;
  }

  if (!farm) {
    return (
      <View style={styles.center}>
        <Text style={{ color: '#ff3b5c', fontWeight: '900' }}>Farm not found</Text>
        <Pressable onPress={() => router.back()} style={{ marginTop: 16 }}>
          <Text style={{ color: palette.textMuted }}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  const ndvi = summary?.ndvi;
  const ndmi = summary?.ndmi;
  const ndwi = summary?.ndwi;
  const savi = summary?.savi;
  const evi = summary?.evi;
  const trend = summary?.trend_90d || [];
  const alerts = summary?.alerts || [];
  const cloudPct = ndvi?.cloud_pct != null ? Number(ndvi.cloud_pct) : null;
  const validPct = ndvi?.valid_pct != null ? Number(ndvi.valid_pct) : null;
  const capturedDate = ndvi?.captured_date || null;
  const currentHealth = healthOf(ndvi?.mean_value ?? null, 'NDVI');
  const selectedIndexValue = summary?.[indexType.toLowerCase()]?.mean_value ?? null;
  const selectedIndexHealth = healthOf(
    selectedIndexValue == null ? null : Number(selectedIndexValue),
    indexType,
  );
  const centroidLat = farm.centroid_lat;
  const centroidLon = farm.centroid_lng ?? farm.centroid_lon;
  const focusPoint = polygon.length > 0 ? polygon[0] : centroidLat != null ? { latitude: centroidLat, longitude: centroidLon } : null;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title} numberOfLines={1}>{farm.name}</Text>
        <Text style={styles.sub}>
          {farm.crop || 'Farm'} · {farm.area_hectares ? `${Number(farm.area_hectares).toFixed(2)} ha` : '—'}
          {farm.is_plot && farm.soil_quality_score ? `  ·  SOIL ${Math.round(farm.soil_quality_score)}/100` : ''}
        </Text>
        <Text style={styles.sub}>
          {[farm.community, farm.ward, farm.lga, farm.state, countryName(farm.country_code)].filter(Boolean).join(', ')}
        </Text>
        {farm.source_farmer_farm_id ? (
          <Text style={[styles.sub, { marginTop: 8 }]}>
            This farm boundary is part of a verified registration record. Changes must be resubmitted through the verification workflow and approved by the Ministry.
          </Text>
        ) : (
          <Pressable
            onPress={() => router.push({
              pathname: '/farm-mapping',
              params: { farmerId: farm.farmer_id || farm.user_id, ...(farm.plot_id ? { plotId: farm.plot_id } : {}) },
            } as any)}
            style={{ alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: palette.neon }}
          >
            <Text style={{ color: palette.neon, fontSize: 10, fontWeight: '900', letterSpacing: 0.8 }}>EDIT FARM BOUNDARY</Text>
          </Pressable>
        )}
        <Pressable
          onPress={() => router.push({
            pathname: '/satellite-observations',
            params: { farmId: resolvedFarmId || farm.id, ...(farm.plot_id ? { plotId: farm.plot_id } : {}), farmName: farm.name },
          } as any)}
          style={{ alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 8, borderWidth: 1, borderColor: palette.neon, backgroundColor: palette.neon + '12' }}
        >
          <Text style={{ color: palette.neon, fontSize: 10, fontWeight: '900', letterSpacing: 0.8 }}>FULL OBSERVATION HISTORY ↗</Text>
        </Pressable>
        <Pressable
          onPress={() => router.push({
            pathname: '/eudr-screening',
            params: { farmId: resolvedFarmId || farm.id, ...(farm.plot_id ? { plotId: farm.plot_id } : {}), farmName: farm.name },
          } as any)}
          style={{ alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 8, borderWidth: 1, borderColor: '#ffb300', backgroundColor: '#ffb30015' }}
        >
          <Text style={{ color: '#ffb300', fontSize: 10, fontWeight: '900', letterSpacing: 0.8 }}>EUDR DEFORESTATION CHECK</Text>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabBar}
        style={styles.tabBarWrap}
      >
        {([
          { id: 'overview', label: 'OVERVIEW' },
          { id: 'map', label: 'MAP' },
          { id: 'history', label: 'HISTORY' },
          { id: 'ai', label: 'AI' },
          { id: 'alerts', label: `ALERTS${alerts.length > 0 ? ` (${alerts.length})` : ''}` },
        ] as { id: Tab; label: string }[]).map((t) => (
          <Pressable key={t.id} onPress={() => setTab(t.id)} style={[styles.tabBtn, tab === t.id && styles.tabActive]}>
            <Text style={[styles.tabTxt, tab === t.id && { color: '#000' }]}>{t.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* ─── OVERVIEW ─── */}
      {tab === 'overview' ? (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}
        >
          <View style={styles.heroCard}>
            <Text style={styles.heroLabel}>VEGETATION HEALTH · NDVI</Text>
            <Text style={[styles.heroValue, { color: currentHealth.color }]}>
              {ndvi?.mean_value != null ? Number(ndvi.mean_value).toFixed(2) : '—'}
            </Text>
            <Text style={[styles.heroStatus, { color: currentHealth.color }]}>{currentHealth.label}</Text>
            <View style={styles.qualityRow}>
              <View style={styles.qualityCell}>
                <Text style={styles.qualityVal}>{capturedDate || '—'}</Text>
                <Text style={styles.qualityLbl}>LAST OBSERVED</Text>
              </View>
              <View style={styles.qualityDivider} />
              <View style={styles.qualityCell}>
                <Text style={styles.qualityVal}>{cloudPct != null ? `${Math.round(cloudPct)}%` : '—'}</Text>
                <Text style={styles.qualityLbl}>CLOUD</Text>
              </View>
              <View style={styles.qualityDivider} />
              <View style={styles.qualityCell}>
                <Text style={styles.qualityVal}>{validPct != null ? `${Math.round(validPct)}%` : '—'}</Text>
                <Text style={styles.qualityLbl}>VALID PIXELS</Text>
              </View>
            </View>
          </View>

          {farm.is_plot && farm.soil_ph != null ? (
            <>
              <Text style={styles.sectionLbl}>SOIL PROFILE (ISRIC SoilGrids · 250m)</Text>
              <View style={{ backgroundColor: palette.surface, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: palette.border, marginBottom: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View style={{ flex: 1, alignItems: 'center' }}>
                    <Text style={{ fontSize: 22, fontWeight: '900', color: farm.soil_ph >= 6 ? '#00ff88' : farm.soil_ph >= 5.5 ? '#ffb300' : '#ff3b5c' }}>
                      {Number(farm.soil_ph).toFixed(1)}
                    </Text>
                    <Text style={{ fontSize: 9, fontWeight: '800', color: '#888', letterSpacing: 1 }}>pH</Text>
                  </View>
                  <View style={{ flex: 1, alignItems: 'center' }}>
                    <Text style={{ fontSize: 22, fontWeight: '900', color: '#00ff88' }}>
                      {Number(farm.soil_organic_carbon || 0).toFixed(1)}
                    </Text>
                    <Text style={{ fontSize: 9, fontWeight: '800', color: '#888', letterSpacing: 1 }}>C g/kg</Text>
                  </View>
                  <View style={{ flex: 1, alignItems: 'center' }}>
                    <Text style={{ fontSize: 22, fontWeight: '900', color: '#00ff88' }}>
                      {Number(farm.soil_nitrogen || 0).toFixed(2)}
                    </Text>
                    <Text style={{ fontSize: 9, fontWeight: '800', color: '#888', letterSpacing: 1 }}>N g/kg</Text>
                  </View>
                </View>
                {farm.soil_texture_class ? (
                  <Text style={{ fontSize: 11, color: '#fff', textAlign: 'center', marginTop: 12 }}>
                    Texture: {String(farm.soil_texture_class).replace(/_/g, ' ').toUpperCase()}
                  </Text>
                ) : null}
              </View>
            </>
          ) : null}

          <Text style={styles.sectionLbl}>ALL INDICES</Text>
          <View style={styles.indexGrid}>
            {INDEXES.map((i) => {
              const data = (summary as any)?.[i.id.toLowerCase()];
              const v = data?.mean_value;
              const h = healthOf(v ?? null, i.id);
              return (
                <Pressable
                  key={i.id}
                  onPress={() => { setIndexType(i.id); setImageryLayer(i.id as any); setTab('map'); }}
                  style={styles.indexTile}
                >
                  <Text style={styles.indexCode}>{i.id}</Text>
                  <Text style={[styles.indexValue, { color: h.color }]}>
                    {v != null ? Number(v).toFixed(2) : '—'}
                  </Text>
                  <Text style={styles.indexDesc}>{i.desc}</Text>
                </Pressable>
              );
            })}
          </View>

          <View style={{ marginTop: 20, marginBottom: 12 }}>
            <Text style={styles.sectionLbl}>OBSERVATION LOG · {observations.length} RECORDS</Text>
            <Text style={{ color: palette.textMuted, fontSize: 10, marginTop: -5, marginBottom: 10 }}>
              Every saved satellite measurement for this farm and boundary.
            </Text>
            {observations.length ? observations.map((row: any) => {
              const index = INDEXES.find((item) => item.id === row.index_type);
              const health = healthOf(row.mean_value == null ? null : Number(row.mean_value), row.index_type);
              return (
                <View key={row.id} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, borderRadius: 11, padding: 11, marginBottom: 7 }}>
                  <View style={{ width: 7, height: 34, borderRadius: 5, backgroundColor: index?.color || palette.neon, marginRight: 10 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: palette.text, fontSize: 11, fontWeight: '900' }}>{row.index_type}  ·  {index?.desc || 'Satellite index'}</Text>
                    <Text style={{ color: palette.textMuted, fontSize: 9, marginTop: 3 }}>{row.captured_date}  ·  {row.pixel_count != null ? `${Number(row.pixel_count).toLocaleString()} pixels` : 'Pixel count unavailable'}  ·  {row.cloud_pct != null ? `${Number(row.cloud_pct).toFixed(0)}% cloud` : 'Cloud n/a'}</Text>
                    <Text style={{ color: palette.textMuted, fontSize: 8, marginTop: 5 }}>
                      MIN {row.min_value == null ? '—' : Number(row.min_value).toFixed(3)}  ·  MAX {row.max_value == null ? '—' : Number(row.max_value).toFixed(3)}  ·  SD {row.std_dev == null ? '—' : Number(row.std_dev).toFixed(3)}
                    </Text>
                    <Text style={{ color: palette.textMuted, fontSize: 8, marginTop: 3 }}>
                      P10 {row.p10 == null ? '—' : Number(row.p10).toFixed(3)}  ·  P50 {row.p50 == null ? '—' : Number(row.p50).toFixed(3)}  ·  P90 {row.p90 == null ? '—' : Number(row.p90).toFixed(3)}
                    </Text>
                    <Text style={{ color: palette.textMuted, fontSize: 8, marginTop: 3 }}>
                      HEALTHY {row.healthy_pct == null ? '—' : Number(row.healthy_pct).toFixed(0) + '%'}  ·  MODERATE {row.moderate_pct == null ? '—' : Number(row.moderate_pct).toFixed(0) + '%'}  ·  STRESSED {row.stressed_pct == null ? '—' : Number(row.stressed_pct).toFixed(0) + '%'}  ·  BARE {row.bare_pct == null ? '—' : Number(row.bare_pct).toFixed(0) + '%'}
                    </Text>
                    {row.water_pct != null ? <Text style={{ color: palette.textMuted, fontSize: 8, marginTop: 3 }}>WATER {Number(row.water_pct).toFixed(0)}%</Text> : null}
                    {row.source ? <Text style={{ color: palette.textMuted, fontSize: 8, marginTop: 3 }}>SOURCE {String(row.source)}</Text> : null}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ color: health.color, fontSize: 17, fontWeight: '900' }}>{row.mean_value != null ? Number(row.mean_value).toFixed(3) : '—'}</Text>
                    <Text style={{ color: health.color, fontSize: 8, fontWeight: '800' }}>{health.label}</Text>
                  </View>
                </View>
              );
            }) : (
              <Text style={styles.empty}>No individual observations are available for this farm and boundary yet.</Text>
            )}
          </View>

          <Text style={styles.sectionLbl}>VEGETATION DISTRIBUTION</Text>
          {ndvi && [ndvi.healthy_pct, ndvi.moderate_pct, ndvi.stressed_pct, ndvi.bare_pct].some((v: any) => v != null) ? (
            <View style={styles.distBlock}>
              <DistBar label="HEALTHY" pct={Number(ndvi.healthy_pct) || 0} color="#00ff88" />
              <DistBar label="MODERATE" pct={Number(ndvi.moderate_pct) || 0} color="#ffb300" />
              <DistBar label="STRESSED" pct={Number(ndvi.stressed_pct) || 0} color="#ff6b35" />
              <DistBar label="BARE" pct={Number(ndvi.bare_pct) || 0} color="#ff3b5c" />
            </View>
          ) : <Text style={styles.empty}>Distribution unavailable — pixel-class statistics have not been computed.</Text>}

          <Pressable onPress={computeFresh} disabled={computing || polygon.length < 3} style={[styles.cta, (computing || polygon.length < 3) && { opacity: 0.5 }]}>
            {computing ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaTxt}>FETCH LATEST SENTINEL-2 ({rangeDays}D)</Text>}
          </Pressable>
        </ScrollView>
      ) : null}

      {/* ─── MAP ─── */}
      {tab === 'map' ? (
        <View style={{ flex: 1 }}>
          {focusPoint ? (
            <MapView
              ref={mapRef}
              style={{ flex: 1 }}
              initialRegion={{ latitude: focusPoint.latitude, longitude: focusPoint.longitude, latitudeDelta: 0.008, longitudeDelta: 0.008 }}
              mapType="none"
            >
              <UrlTile
                urlTemplate={`https://gaia-api-xuly.onrender.com/satellite/imagery-tile/{z}/{x}/{y}?layer=${imageryLayer}&date_from=${imageryFrom}&date_to=${imageryTo}&max_cloud=80`}
                maximumZ={17}
                tileSize={256}
                shouldReplaceMapContent={true}
              />
              {polygon.length >= 3 ? (
                <Polygon coordinates={polygon} strokeColor={selectedIndexHealth.color} fillColor={selectedIndexHealth.color + '22'} strokeWidth={3} />
              ) : null}
              {focusPoint ? <Marker coordinate={focusPoint} /> : null}
            </MapView>
          ) : <View style={styles.center}><Text style={styles.empty}>No polygon yet — draw a boundary first.</Text></View>}

          <View style={styles.mapOverlayTop}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 12 }}>
              <Pressable onPress={() => setImageryLayer('TRUE_COLOR')}
                style={[styles.layerChip, imageryLayer === 'TRUE_COLOR' && { borderColor: palette.neon, backgroundColor: palette.neon + '22' }]}>
                <Text style={[styles.layerTxt, imageryLayer === 'TRUE_COLOR' && { color: palette.neon }]}>RGB</Text>
              </Pressable>
              {INDEXES.map(i => (
                <Pressable key={i.id} onPress={() => { setIndexType(i.id); setImageryLayer(i.id as any); }}
                  style={[styles.layerChip, imageryLayer === i.id && { borderColor: i.color, backgroundColor: i.color + '22' }]}>
                  <Text style={[styles.layerTxt, imageryLayer === i.id && { color: i.color }]}>{i.id}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          <View style={styles.mapLegend}>
            <Text style={styles.legendTxt}>
              {imageryLayer === 'TRUE_COLOR' ? 'TRUE COLOUR SATELLITE VIEW' : `${imageryLayer} · farm-wide mean: ${selectedIndexValue == null ? 'NO DATA' : Number(selectedIndexValue).toFixed(2)} · ${selectedIndexHealth.label}`}
            </Text>
            <Text style={styles.legendNote}>
              Copernicus Sentinel-2 L2A {imageryLayer === 'TRUE_COLOR' ? 'true-colour' : `${imageryLayer} spectral heatmap`} · {imageryFrom} to {imageryTo}
            </Text>
            <Text style={styles.legendNote}>
              {imageryMetaLoading ? 'Checking scene availability and cloud cover…' :
                imageryMeta?.scene_count > 0 ? `${imageryMeta.scene_count} scenes · latest ${String(imageryMeta.latest_scene?.date || '').slice(0, 10)} · cloud ${imageryMeta.latest_scene?.cloud_pct == null ? 'unknown' : Number(imageryMeta.latest_scene.cloud_pct).toFixed(1) + '%'}` :
                imageryMeta?.message || 'No recent cloud-free imagery metadata is available for this date range.'}
            </Text>
            <Text style={styles.legendNote}>Cloud threshold: 80%. Imagery tiles use the least-cloudy available scene in the selected date range.</Text>
            <Pressable
              onPress={computeFresh}
              disabled={computing || polygon.length < 3}
              style={{ marginTop: 8, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 8, backgroundColor: palette.neon, alignItems: 'center', opacity: computing || polygon.length < 3 ? 0.45 : 1 }}
            >
              {computing ? <ActivityIndicator color="#000" /> : <Text style={{ color: '#000', fontSize: 10, fontWeight: '900', letterSpacing: 0.8 }}>ANALYZE {indexType} · {rangeDays}D</Text>}
            </Pressable>
          </View>

          <View style={styles.mapYearBar}>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
              {['TRUE_COLOR', 'NDVI'].map(layer => (
                <Pressable key={layer} onPress={() => setImageryLayer(layer as any)} style={[styles.yearBtn, imageryLayer === layer && styles.yearBtnActive]}>
                  <Text style={[styles.yearTxt, imageryLayer === layer && { color: '#000' }]}>{layer === 'TRUE_COLOR' ? 'TRUE COLOUR' : 'NDVI HEATMAP'}</Text>
                </Pressable>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
              {[2024, 2025, 2026].map(year => (
                <Pressable key={year} onPress={() => chooseImageryYear(year)} style={[styles.yearBtn, tileYear === year && styles.yearBtnActive]}>
                  <Text style={[styles.yearTxt, tileYear === year && { color: '#000' }]}>{year}</Text>
                </Pressable>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput value={imageryFrom} onChangeText={setImageryFrom} placeholder="YYYY-MM-DD" autoCapitalize="none" style={[styles.yearBtn, { minWidth: 110, color: palette.text }]} />
              <Text style={{ color: palette.textMuted }}>TO</Text>
              <TextInput value={imageryTo} onChangeText={setImageryTo} placeholder="YYYY-MM-DD" autoCapitalize="none" style={[styles.yearBtn, { minWidth: 110, color: palette.text }]} />
            </View>
          </View>
        </View>
      ) : null}

      {/* ─── HISTORY ─── */}
      {tab === 'history' ? (
        <ScrollView contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>
          <Text style={styles.sectionLbl}>TIME RANGE</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[{id: 7, l: '7D'}, {id: 30, l: '30D'}, {id: 90, l: '90D'}].map(r => (
              <Pressable key={r.id} onPress={() => setRangeDays(r.id)}
                style={[styles.rangeBtn, rangeDays === r.id && styles.rangeBtnActive]}>
                <Text style={[styles.rangeTxt, rangeDays === r.id && { color: '#000' }]}>{r.l}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.sectionLbl}>NDVI TREND</Text>
          {trend.length >= 2 ? (
            <View style={styles.chart}>
              <TrendChart data={trend} color={currentHealth.color} width={SW - 72} height={120} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
                <Text style={styles.chartAxis}>earliest</Text>
                <Text style={styles.chartAxis}>{trend.length} samples</Text>
                <Text style={styles.chartAxis}>latest</Text>
              </View>
            </View>
          ) : (
            <Text style={styles.empty}>Not enough samples. Run "Analyze" to fetch more.</Text>
          )}

          <Pressable onPress={computeFresh} disabled={computing} style={[styles.cta, { marginTop: 20 }, computing && { opacity: 0.5 }]}>
            {computing ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaTxt}>FETCH {rangeDays}D OF DATA</Text>}
          </Pressable>
        </ScrollView>
      ) : null}

      {/* ─── AI ─── */}
      {tab === 'ai' ? (
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.aiHeader}>
            <Text style={styles.aiTitle}>🤖 GAIA SATELLITE ANALYST</Text>
            <Text style={styles.aiSub}>Generated from current observations</Text>
          </View>
          <View style={styles.aiCard}>
            <Text style={styles.aiBody}>{aiText || 'Loading analysis…'}</Text>
          </View>
          <Text style={styles.sectionLbl}>DATA SOURCE</Text>
          <View style={styles.block}>
            <KV k="Satellite" v="Sentinel-2 L2A" />
            <KV k="Last observation" v={capturedDate || '—'} />
            <KV k="Cloud coverage" v={cloudPct != null ? `${Math.round(cloudPct)}%` : '—'} />
            <KV k="Valid pixels" v={validPct != null ? `${Math.round(validPct)}%` : '—'} />
            <KV k="Farm area" v={farm.area_hectares ? `${Number(farm.area_hectares).toFixed(2)} ha` : '—'} />
            <KV k="Vertices" v={String(polygon.length)} />
          </View>
          <Text style={[styles.sectionLbl, { marginTop: 20 }]}>LIMITATIONS</Text>
          <Text style={styles.aiNote}>
            Satellite indices describe vegetation greenness, moisture and water surfaces — not crop yield, disease, or soil chemistry. Cloud cover can obscure observations. Field inspection is always recommended before any intervention.
          </Text>
        </ScrollView>
      ) : null}

      {/* ─── ALERTS ─── */}
      {tab === 'alerts' ? (
        <ScrollView contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>
          {alerts.length === 0 ? (
            <Text style={styles.empty}>No active alerts for this farm.</Text>
          ) : (
            alerts.map((a: any) => {
              const sevColor = a.severity === 'critical' ? '#ff3b5c' : a.severity === 'warning' ? '#ffb300' : '#3b82f6';
              return (
                <View key={a.id} style={[styles.alertCard, { borderColor: sevColor }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={[styles.alertTitle, { color: sevColor }]}>{a.title}</Text>
                    <Pressable onPress={async () => {
                      try { await supabase.rpc('dismiss_farm_alert', { p_alert_id: a.id }); await load(); } catch {}
                    }}>
                      <Text style={{ color: '#888', fontSize: 16 }}>✕</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.alertBody}>{a.body}</Text>
                  <Text style={styles.alertTime}>{new Date(a.triggered_at).toLocaleString()}</Text>
                </View>
              );
            })
          )}
        </ScrollView>
      ) : null}
    </View>
  );
}

function TrendChart({ data, color, width, height }: any) {
  if (!data || data.length < 2) {
    return <Text style={{ color: '#666', fontSize: 12, textAlign: 'center', padding: 20 }}>Not enough data</Text>;
  }
  const values = data.map((d: any) => Number(d.mean_value ?? 0));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const pts = values.map((v: number, i: number) => {
    const x = (i / (values.length - 1)) * width;
    const y = height - ((v - min) / range) * height;
    return `${x},${y}`;
  }).join(' ');
  return (
    <Svg width={width} height={height}>
      <Line x1={0} y1={height / 2} x2={width} y2={height / 2} stroke="rgba(255,255,255,0.06)" strokeWidth={1} strokeDasharray="4,4" />
      <Polyline points={pts} fill="none" stroke={color} strokeWidth={2} />
      {values.map((v: number, i: number) => {
        const x = (i / (values.length - 1)) * width;
        const y = height - ((v - min) / range) * height;
        return <Circle key={i} cx={x} cy={y} r={2.5} fill={color} />;
      })}
    </Svg>
  );
}

function DistBar({ label, pct, color }: { label: string; pct: number; color: string }) {
  return (
    <View style={{ flex: 1 }}>
      <View style={{ height: 80, backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 8, overflow: 'hidden', justifyContent: 'flex-end' }}>
        <View style={{ height: `${Math.min(100, Math.max(0, pct))}%`, backgroundColor: color, borderRadius: 8 }} />
      </View>
      <Text style={{ fontSize: 10, fontWeight: '900', color, marginTop: 6, textAlign: 'center' }}>{pct.toFixed(0)}%</Text>
      <Text style={{ fontSize: 8, color: '#888', marginTop: 2, textAlign: 'center' }}>{label}</Text>
    </View>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flexDirection: 'row', paddingVertical: 6 }}>
      <Text style={{ fontSize: 12, color: '#888', width: 130 }}>{k}</Text>
      <Text style={{ flex: 1, fontSize: 13, color: '#fff', fontWeight: '600' }}>{v}</Text>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian, padding: 20 },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 8 },
  title: { fontSize: 24, fontWeight: '900', color: p.text },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4 },
  tabBarWrap: { maxHeight: 50 },
  tabBar: { paddingHorizontal: 20, gap: 6, paddingBottom: 12 },
  tabBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border },
  tabActive: { backgroundColor: p.neon, borderColor: p.neon },
  tabTxt: { fontSize: 10, fontWeight: '900', color: p.textMuted, letterSpacing: 1 },
  scroll: { padding: 20, paddingBottom: 60 },
  empty: { fontSize: 13, color: p.textMuted, textAlign: 'center', padding: 20, fontStyle: 'italic' },
  sectionLbl: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 24, marginBottom: 12 },
  heroCard: { backgroundColor: p.surface, padding: 24, borderRadius: 20, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  heroLabel: { fontSize: 10, fontWeight: '900', color: p.textMuted, letterSpacing: 1.5 },
  heroValue: { fontSize: 56, fontWeight: '900', marginTop: 8, letterSpacing: -2 },
  heroStatus: { fontSize: 13, fontWeight: '900', letterSpacing: 1.5, marginTop: 4 },
  qualityRow: { flexDirection: 'row', marginTop: 20, paddingTop: 16, borderTopWidth: 1, borderTopColor: p.border, width: '100%' },
  qualityCell: { flex: 1, alignItems: 'center' },
  qualityVal: { fontSize: 13, fontWeight: '900', color: p.text },
  qualityLbl: { fontSize: 8, fontWeight: '800', color: p.textMuted, marginTop: 4, letterSpacing: 0.8 },
  qualityDivider: { width: 1, backgroundColor: p.border },
  indexGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  indexTile: { width: '31.5%', padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  indexCode: { fontSize: 10, fontWeight: '900', color: p.textMuted, letterSpacing: 1 },
  indexValue: { fontSize: 22, fontWeight: '900', marginTop: 6, letterSpacing: -0.5 },
  indexDesc: { fontSize: 9, color: p.textDim, marginTop: 4 },
  distBlock: { flexDirection: 'row', gap: 6 },
  cta: { marginTop: 20, padding: 16, borderRadius: 12, backgroundColor: p.neon, alignItems: 'center' },
  ctaTxt: { fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 },
  mapOverlayTop: { position: 'absolute', top: 12, left: 0, right: 0 },
  layerChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', backgroundColor: 'rgba(0,0,0,0.7)' },
  layerTxt: { fontSize: 11, fontWeight: '900', color: '#fff', letterSpacing: 0.5 },
  mapLegend: { position: 'absolute', bottom: 90, left: 16, right: 16, flexDirection: 'column', alignItems: 'stretch', gap: 5, padding: 10, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.78)' },
  legendTxt: { fontSize: 10, color: '#fff', fontWeight: '800' },
  legendNote: { fontSize: 9, color: '#d0d7de', lineHeight: 13 },
  mapYearBar: { position: 'absolute', bottom: 30, left: 16, right: 16, flexDirection: 'row', gap: 4, padding: 4, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.78)' },
  yearBtn: { flex: 1, paddingVertical: 8, borderRadius: 18, alignItems: 'center' },
  yearBtnActive: { backgroundColor: p.neon },
  yearTxt: { fontSize: 10, fontWeight: '900', color: '#fff' },
  rangeBtn: { flex: 1, padding: 12, borderRadius: 10, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  rangeBtnActive: { backgroundColor: p.neon, borderColor: p.neon },
  rangeTxt: { fontSize: 11, fontWeight: '900', color: p.textMuted },
  chart: { backgroundColor: p.surface, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  chartAxis: { fontSize: 9, color: p.textDim, fontWeight: '700' },
  aiHeader: { marginBottom: 16 },
  aiTitle: { fontSize: 16, fontWeight: '900', color: p.neon },
  aiSub: { fontSize: 11, color: p.textMuted, marginTop: 4 },
  aiCard: { backgroundColor: p.surface, padding: 20, borderRadius: 14, borderWidth: 1, borderColor: p.neon },
  aiBody: { fontSize: 13, color: p.text, lineHeight: 21 },
  aiNote: { fontSize: 11, color: p.textMuted, fontStyle: 'italic', lineHeight: 17 },
  block: { backgroundColor: p.surface, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: p.border },
  alertCard: { padding: 16, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.03)', borderWidth: 1.5, marginBottom: 10 },
  alertTitle: { fontSize: 13, fontWeight: '900', letterSpacing: 0.5, flex: 1 },
  alertBody: { fontSize: 12, color: p.text, marginTop: 6, lineHeight: 18 },
  alertTime: { fontSize: 10, color: p.textDim, marginTop: 8 },
});
