import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView,
  StyleSheet, Text, TextInput, View, useRef,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { useTheme } from '../src/theme';
import { supabase } from '../src/api/supabase';

const PAGE_SIZE = 25;
const INDEXES = [
  { id: 'ALL', label: 'All indices' },
  { id: 'NDVI', label: 'NDVI · Vegetation' },
  { id: 'NDMI', label: 'NDMI · Moisture' },
  { id: 'NDWI', label: 'NDWI · Water' },
  { id: 'SAVI', label: 'SAVI · Soil adjusted' },
  { id: 'EVI', label: 'EVI · Enhanced vegetation' },
];
const FIELDS = 'id,farm_id,plot_id,captured_date,index_type,mean_value,min_value,max_value,p10,p50,p90,std_dev,pixel_count,cloud_pct,healthy_pct,moderate_pct,stressed_pct,bare_pct,water_pct,source';

function isoDate(d: Date) { return d.toISOString().slice(0, 10); }
function validDate(s: string) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)); }
function num(v: any, digits = 3) { return v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toFixed(digits); }
function health(value: any, index: string) {
  if (value == null || !Number.isFinite(Number(value))) return { label: 'NO DATA', color: '#87939A' };
  const v = Number(value);
  if (index === 'NDWI') return v >= 0.3 ? { label: 'WATER SIGNAL', color: '#2563EB' } : v >= 0.1 ? { label: 'MODERATE WATER', color: '#06B6D4' } : v >= -0.1 ? { label: 'LOW WATER', color: '#EAB308' } : { label: 'NO WATER SIGNAL', color: '#F97316' };
  if (index === 'NDMI') return v >= 0.4 ? { label: 'MOIST', color: '#2563EB' } : v >= 0.2 ? { label: 'MODERATE MOISTURE', color: '#06B6D4' } : v >= 0 ? { label: 'DRYING', color: '#EAB308' } : { label: 'DRY', color: '#EF4444' };
  return v >= (index === 'NDVI' ? 0.6 : 0.5) ? { label: 'HEALTHY', color: '#00C985' } : v >= (index === 'NDVI' ? 0.4 : 0.3) ? { label: 'MODERATE', color: '#E6A700' } : v >= 0.15 ? { label: 'STRESSED', color: '#F97316' } : { label: 'LOW SIGNAL', color: '#EF4444' };
}

export default function SatelliteObservationsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ farmId?: string; plotId?: string; farmName?: string }>();
  const farmId = params.farmId || '';
  const plotId = params.plotId || null;
  const { palette } = useTheme();
  const styles = makeStyles(palette);

  const today = isoDate(new Date());
  const monthAgo = isoDate(new Date(Date.now() - 30 * 86400000));
  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(today);
  const [index, setIndex] = useState('ALL');
  const [rows, setRows] = useState<any[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [appliedFrom, setAppliedFrom] = useState(monthAgo);
  const [appliedTo, setAppliedTo] = useState(today);
  const [appliedIndex, setAppliedIndex] = useState('ALL');
  const [error, setError] = useState('');
  const fetchPageRef = useRef<((nextOffset: number, append: boolean) => Promise<void>) | null>(null);

  const fetchPage = useCallback(async (nextOffset: number, append: boolean) => {
    if (!farmId) { setError('A farm identifier is required. Open this screen from a farm satellite page.'); return; }
    if (!validDate(from) || !validDate(to) || from > to) {
      setError('Enter valid dates in YYYY-MM-DD format. Start date must not be after end date.');
      return;
    }
    if (append) setLoadingMore(true); else setLoading(true);
    setError('');
    try {
      let query = supabase.from('farm_satellite_snapshots').select(FIELDS)
        .eq('farm_id', farmId)
        .gte('captured_date', from)
        .lte('captured_date', to)
        .order('captured_date', { ascending: false })
        .order('index_type', { ascending: true })
        .order('id', { ascending: true })
        .range(nextOffset, nextOffset + PAGE_SIZE - 1);
      query = plotId ? query.eq('plot_id', plotId) : query.is('plot_id', null);
      if (index !== 'ALL') query = query.eq('index_type', index);
      const { data, error: queryError } = await query;
      if (queryError) throw queryError;
      const page = Array.isArray(data) ? data : [];
      setRows(current => append ? [...current, ...page] : page);
      setOffset(nextOffset + page.length);
      setHasMore(page.length === PAGE_SIZE);
      setAppliedFrom(from); setAppliedTo(to); setAppliedIndex(index);
    } catch (e: any) {
      setError(e?.message || 'Could not load satellite observations.');
      if (!append) setRows([]);
    } finally {
      setLoading(false); setLoadingMore(false); setRefreshing(false);
    }
  }, [farmId, plotId, from, to, index]);
  fetchPageRef.current = fetchPage;

  const applyFilters = () => {
    if (!validDate(from) || !validDate(to) || from > to) {
      Alert.alert('Invalid date range', 'Use YYYY-MM-DD dates and ensure the start date is not after the end date.');
      return;
    }
    setOffset(0);
    fetchPage(0, false);
  };
  const loadMore = () => { if (!loadingMore && hasMore) fetchPage(offset, true); };
  const refresh = () => { setRefreshing(true); setOffset(0); fetchPage(0, false); };
  useFocusEffect(useCallback(() => { setOffset(0); void fetchPageRef.current?.(0, false); }, [farmId, plotId]));

  const stats = useMemo(() => {
    // Never average unlike spectral indices together: NDWI, NDMI and vegetation
    // indices have different meanings and threshold ranges.
    const values = appliedIndex === 'ALL' ? [] : rows.map(r => Number(r.mean_value)).filter(Number.isFinite);
    const cloudValues = rows.map(r => Number(r.cloud_pct)).filter(Number.isFinite);
    return {
      count: rows.length,
      mean: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
      min: values.length ? Math.min(...values) : null, max: values.length ? Math.max(...values) : null,
      clouds: cloudValues.length ? cloudValues.reduce((a, b) => a + b, 0) / cloudValues.length : null,
      pixels: rows.reduce((sum, r) => sum + (Number(r.pixel_count) || 0), 0),
    };
  }, [rows, appliedIndex]);

  const chartRows = useMemo(() => [...rows].filter(r => r.mean_value != null).reverse(), [rows]);
  // A line chart must contain one index only; mixing unlike indices is misleading.
  const selectedRows = useMemo(() => appliedIndex === 'ALL' ? [] : chartRows.filter(r => r.index_type === appliedIndex), [chartRows, appliedIndex]);
  const trendColor = health(selectedRows[selectedRows.length - 1]?.mean_value, appliedIndex === 'ALL' ? (selectedRows[selectedRows.length - 1]?.index_type || 'NDVI') : appliedIndex).color;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>‹  BACK</Text></Pressable>
        <Text style={styles.eyebrow}>DARKMOORAI · EARTH OBSERVATION</Text>
        <Text style={styles.title}>Satellite observations</Text>
        <Text style={styles.subtitle}>{params.farmName || 'Farm history'} · Sentinel-2 derived measurements</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>
        <View style={styles.filterCard}>
          <Text style={styles.section}>FILTER OBSERVATIONS</Text>
          <Text style={styles.label}>SPECTRAL INDEX</Text>
          <View style={styles.chips}>
            {INDEXES.map(item => (
              <Pressable key={item.id} onPress={() => setIndex(item.id)}
                style={[styles.chip, index === item.id && styles.chipActive]}>
                <Text style={[styles.chipText, index === item.id && styles.chipTextActive]}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>DATE RANGE · YYYY-MM-DD</Text>
          <View style={styles.dateRow}>
            <TextInput value={from} onChangeText={setFrom} placeholder="Start date" placeholderTextColor={palette.textMuted}
              autoCapitalize="none" style={styles.dateInput} />
            <Text style={styles.to}>TO</Text>
            <TextInput value={to} onChangeText={setTo} placeholder="End date" placeholderTextColor={palette.textMuted}
              autoCapitalize="none" style={styles.dateInput} />
          </View>
          <View style={styles.presets}>
            {[7, 30, 90, 180, 365].map(days => (
              <Pressable key={days} onPress={() => { setFrom(isoDate(new Date(Date.now() - days * 86400000))); setTo(today); }}
                style={styles.preset}><Text style={styles.presetText}>{days === 365 ? '1Y' : days + 'D'}</Text></Pressable>
            ))}
          </View>
          <Pressable onPress={applyFilters} disabled={loading} style={[styles.apply, loading && { opacity: 0.6 }]}>
            {loading ? <ActivityIndicator color="#04120D" /> : <Text style={styles.applyText}>APPLY FILTERS  →</Text>}
          </Pressable>
          <Text style={styles.applied}>Showing {appliedIndex} · {appliedFrom} to {appliedTo}</Text>
        </View>

        {error ? <View style={styles.error}><Text style={styles.errorText}>{error}</Text><Pressable onPress={() => fetchPage(0, false)}><Text style={styles.retry}>RETRY</Text></Pressable></View> : null}

        <Text style={styles.section}>LOADED DATASET · {rows.length} RECORDS</Text>
        <Text style={styles.caption}>Statistics below describe the records currently loaded, not the entire matching database when more pages remain.</Text>
        <View style={styles.statsGrid}>
          <Stat label="MEAN INDEX" value={num(stats.mean)} styles={styles} />
          <Stat label="MINIMUM" value={num(stats.min)} styles={styles} />
          <Stat label="MAXIMUM" value={num(stats.max)} styles={styles} />
          <Stat label="AVG CLOUD" value={stats.clouds == null ? '—' : stats.clouds.toFixed(1) + '%'} styles={styles} />
          <Stat label="VALID PIXELS" value={stats.pixels.toLocaleString()} styles={styles} />
          <Stat label="RECORDS" value={String(stats.count)} styles={styles} />
        </View>

        <Text style={styles.section}>OBSERVATION TREND</Text>
        {appliedIndex !== 'ALL' && selectedRows.length >= 2 ? (
          <View style={styles.chartCard}>
            <TrendChart rows={selectedRows} color={trendColor} width={Math.max(260,  Math.min(620,  (require('react-native').Dimensions.get('window').width || 360) - 76))} height={150} />
            <View style={styles.chartFoot}><Text style={styles.caption}>{selectedRows[0]?.captured_date}</Text><Text style={styles.caption}>{selectedRows.length} points loaded</Text><Text style={styles.caption}>{selectedRows[selectedRows.length - 1]?.captured_date}</Text></View>
          </View>
        ) : <Text style={styles.empty}>{appliedIndex === 'ALL' ? 'Select one spectral index to plot a comparable trend. Different indices use different measurement scales.' : 'At least two observations for the selected index are required to draw a trend.'}</Text>}

        <Text style={styles.section}>OBSERVATION RECORDS</Text>
        {loading && rows.length === 0 ? <View style={styles.loading}><ActivityIndicator color={palette.neon} /><Text style={styles.caption}>Loading observations…</Text></View> : null}
        {!loading && rows.length === 0 ? <Text style={styles.empty}>No observations match these filters. Widen the date range or run a new satellite analysis.</Text> : null}
        {rows.map(row => {
          const h = health(row.mean_value, row.index_type);
          return (
            <View key={String(row.id)} style={styles.record}>
              <View style={[styles.recordRail, { backgroundColor: h.color }]} />
              <View style={{ flex: 1 }}>
                <View style={styles.recordTop}>
                  <Text style={styles.recordTitle}>{row.index_type} · {row.captured_date}</Text>
                  <Text style={[styles.recordValue, { color: h.color }]}>{num(row.mean_value)}</Text>
                </View>
                <Text style={styles.recordStatus}>{h.label} · {row.pixel_count == null ? 'Pixel count unavailable' : Number(row.pixel_count).toLocaleString() + ' pixels'} · {row.cloud_pct == null ? 'Cloud n/a' : num(row.cloud_pct, 1) + '% cloud'}</Text>
                <View style={styles.metricsRow}>
                  <Metric label="MIN" value={num(row.min_value)} styles={styles} />
                  <Metric label="MAX" value={num(row.max_value)} styles={styles} />
                  <Metric label="STD DEV" value={num(row.std_dev)} styles={styles} />
                  <Metric label="P50" value={num(row.p50)} styles={styles} />
                </View>
                <Text style={styles.distribution}>P10 {num(row.p10)} · P50 {num(row.p50)} · P90 {num(row.p90)}</Text>
                <Text style={styles.distribution}>HEALTHY {num(row.healthy_pct, 1)}% · MODERATE {num(row.moderate_pct, 1)}% · STRESSED {num(row.stressed_pct, 1)}% · BARE {num(row.bare_pct, 1)}%</Text>
                {row.water_pct != null ? <Text style={styles.distribution}>WATER {num(row.water_pct, 1)}%</Text> : null}
                {row.source ? <Text style={styles.source}>SOURCE · {String(row.source)}</Text> : null}
              </View>
            </View>
          );
        })}
        {hasMore ? (
          <Pressable onPress={loadMore} disabled={loadingMore} style={styles.loadMore}>
            {loadingMore ? <ActivityIndicator color="#04120D" /> : <Text style={styles.applyText}>LOAD MORE OBSERVATIONS  ↓</Text>}
          </Pressable>
        ) : rows.length > 0 ? <Text style={styles.end}>END OF MATCHING OBSERVATIONS</Text> : null}
        <Text style={styles.disclaimer}>Satellite indices are screening measurements, not field-confirmed diagnoses. Cloud cover, spatial resolution, season and crop stage affect interpretation. Verify important findings in the field.</Text>
      </ScrollView>
    </View>
  );
}

function Stat({ label, value, styles }: any) {
  return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}
function Metric({ label, value, styles }: any) {
  return <View style={{ flex: 1 }}><Text style={styles.metricLabel}>{label}</Text><Text style={styles.metricValue}>{value}</Text></View>;
}
function TrendChart({ rows, color, width, height }: any) {
  const values = rows.map((r: any) => Number(r.mean_value)).filter(Number.isFinite);
  if (values.length < 2) return null;
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const points = values.map((v: number, i: number) => {
    const x = (i / (values.length - 1)) * (width - 12) + 6;
    const y = height - 12 - ((v - min) / span) * (height - 24);
    return { x, y };
  });
  return <Svg width={width} height={height}>
    <Line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke="rgba(130,150,145,0.25)" strokeDasharray="4 5" />
    <Polyline points={points.map(p => p.x + ',' + p.y).join(' ')} fill="none" stroke={color} strokeWidth="2.5" />
    {points.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r="3" fill={color} />)}
  </Svg>;
}

const makeStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  header: { paddingTop: 54, paddingHorizontal: 18, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: p.border },
  back: { color: p.neon, fontSize: 12, fontWeight: '900', marginBottom: 12 },
  eyebrow: { color: p.textMuted, fontSize: 8, fontWeight: '900', letterSpacing: 1.5 },
  title: { color: p.text, fontSize: 24, fontWeight: '900', marginTop: 5 },
  subtitle: { color: p.textMuted, fontSize: 11, marginTop: 5 },
  content: { padding: 16, paddingBottom: 48 },
  filterCard: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 17, padding: 15 },
  section: { color: p.neon, fontSize: 10, fontWeight: '900', letterSpacing: 1.5, marginTop: 22, marginBottom: 10 },
  label: { color: p.textMuted, fontSize: 9, fontWeight: '900', letterSpacing: 1, marginTop: 13, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { borderWidth: 1, borderColor: p.border, backgroundColor: p.obsidian, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 9 },
  chipActive: { backgroundColor: p.neon, borderColor: p.neon },
  chipText: { color: p.textMuted, fontSize: 9, fontWeight: '800' },
  chipTextActive: { color: '#04120D' },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dateInput: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: p.border, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 11, color: p.text, fontSize: 11, backgroundColor: p.obsidian },
  to: { color: p.textMuted, fontSize: 9, fontWeight: '900' },
  presets: { flexDirection: 'row', gap: 7, marginTop: 9 },
  preset: { flex: 1, backgroundColor: p.surfaceHi, borderRadius: 8, paddingVertical: 8, alignItems: 'center' },
  presetText: { color: p.text, fontSize: 9, fontWeight: '900' },
  apply: { backgroundColor: p.neon, padding: 13, borderRadius: 10, alignItems: 'center', marginTop: 13 },
  applyText: { color: '#04120D', fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  applied: { color: p.textMuted, fontSize: 9, marginTop: 9 },
  error: { marginTop: 14, padding: 12, backgroundColor: '#D9363618', borderRadius: 10, borderWidth: 1, borderColor: '#D9363670' },
  errorText: { color: '#F08080', fontSize: 11 },
  retry: { color: p.neon, fontWeight: '900', fontSize: 10, marginTop: 8 },
  caption: { color: p.textMuted, fontSize: 9, lineHeight: 14 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { width: '31.5%', minHeight: 74, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 11, padding: 10, justifyContent: 'center' },
  statValue: { color: p.text, fontSize: 17, fontWeight: '900' },
  statLabel: { color: p.textMuted, fontSize: 7, fontWeight: '900', letterSpacing: 0.6, marginTop: 5 },
  chartCard: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 13, padding: 12 },
  chartFoot: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 7 },
  empty: { color: p.textMuted, fontSize: 11, textAlign: 'center', padding: 18, lineHeight: 17 },
  loading: { padding: 24, alignItems: 'center', gap: 8 },
  record: { flexDirection: 'row', backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 12, padding: 12, marginBottom: 8, gap: 10 },
  recordRail: { width: 4, borderRadius: 4 },
  recordTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  recordTitle: { color: p.text, fontSize: 11, fontWeight: '900', flex: 1 },
  recordValue: { fontSize: 17, fontWeight: '900' },
  recordStatus: { color: p.textMuted, fontSize: 9, marginTop: 4 },
  metricsRow: { flexDirection: 'row', gap: 8, marginTop: 11 },
  metricLabel: { color: p.textMuted, fontSize: 7, fontWeight: '900' },
  metricValue: { color: p.text, fontSize: 10, fontWeight: '800', marginTop: 3 },
  distribution: { color: p.textMuted, fontSize: 8, marginTop: 6, lineHeight: 12 },
  source: { color: p.textMuted, fontSize: 8, marginTop: 5 },
  loadMore: { backgroundColor: p.neon, borderRadius: 10, padding: 14, alignItems: 'center', marginTop: 8 },
  end: { color: p.textMuted, textAlign: 'center', fontSize: 8, fontWeight: '900', letterSpacing: 1, padding: 16 },
  disclaimer: { color: p.textMuted, fontSize: 9, lineHeight: 15, marginTop: 20, padding: 12, borderLeftWidth: 2, borderLeftColor: p.neon, backgroundColor: p.surface },
});
