import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import MapView, { Polygon } from 'react-native-maps';
import { parseBoundary, P } from '../src/utils/geo';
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
const FIELDS =
  'id,farm_id,plot_id,captured_date,index_type,mean_value,min_value,max_value,p10,p50,p90,std_dev,pixel_count,cloud_pct,healthy_pct,moderate_pct,stressed_pct,bare_pct,water_pct,source';

type SnapshotRow = {
  id: string | number;
  farm_id: string;
  plot_id: string | null;
  captured_date: string;
  index_type: string;
  mean_value: number | null;
  min_value: number | null;
  max_value: number | null;
  p10: number | null;
  p50: number | null;
  p90: number | null;
  std_dev: number | null;
  pixel_count: number | null;
  cloud_pct: number | null;
  healthy_pct: number | null;
  moderate_pct: number | null;
  stressed_pct: number | null;
  bare_pct: number | null;
  water_pct: number | null;
  source: string | null;
};

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}
function validDate(s: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}
function num(v: unknown, digits = 3) {
  return v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toFixed(digits);
}
function health(value: unknown, index: string) {
  if (value == null || !Number.isFinite(Number(value))) {
    return { label: 'NO DATA', color: '#87939A' };
  }
  const v = Number(value);
  if (index === 'NDWI') {
    return v >= 0.3
      ? { label: 'WATER SIGNAL', color: '#2563EB' }
      : v >= 0.1
      ? { label: 'MODERATE WATER', color: '#06B6D4' }
      : v >= -0.1
      ? { label: 'LOW WATER', color: '#EAB308' }
      : { label: 'NO WATER SIGNAL', color: '#F97316' };
  }
  if (index === 'NDMI') {
    return v >= 0.4
      ? { label: 'MOIST', color: '#2563EB' }
      : v >= 0.2
      ? { label: 'MODERATE MOISTURE', color: '#06B6D4' }
      : v >= 0
      ? { label: 'DRYING', color: '#EAB308' }
      : { label: 'DRY', color: '#EF4444' };
  }
  return v >= (index === 'NDVI' ? 0.6 : 0.5)
    ? { label: 'HEALTHY', color: '#00C985' }
    : v >= (index === 'NDVI' ? 0.4 : 0.3)
    ? { label: 'MODERATE', color: '#E6A700' }
    : v >= 0.15
    ? { label: 'STRESSED', color: '#F97316' }
    : { label: 'LOW SIGNAL', color: '#EF4444' };
}

export default function SatelliteObservationsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ farmId?: string; plotId?: string; farmName?: string }>();
  const farmId = params.farmId || '';
  const plotId = params.plotId || null;
  const { width: winWidth } = useWindowDimensions();
  const { palette } = useTheme();
  const styles = useMemo(() => makeStyles(palette), [palette]);

  const today = useMemo(() => isoDate(new Date()), []);
  const monthAgo = useMemo(() => isoDate(new Date(Date.now() - 30 * 86400000)), []);

  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(today);
  const [index, setIndex] = useState('ALL');
  const [rows, setRows] = useState<SnapshotRow[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [appliedFrom, setAppliedFrom] = useState(monthAgo);
  const [appliedTo, setAppliedTo] = useState(today);
  const [appliedIndex, setAppliedIndex] = useState('ALL');
  const [error, setError] = useState('');
  const [farmBoundary, setFarmBoundary] = useState<P[]>([]);
  const [farmLocation, setFarmLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [farmLabel, setFarmLabel] = useState(params.farmName || 'Selected farm');

  useEffect(() => {
    let cancelled = false;
    const loadFarmContext = async () => {
      if (!farmId) return;
      try {
        let farm: any = null;
        if (plotId) {
          const { data, error: plotError } = await supabase.rpc('gaia_get_accessible_farm_plot', { p_plot_id: plotId });
          if (plotError) throw plotError;
          farm = data;
        } else {
          const { data, error: farmError } = await supabase.from('farms')
            .select('name,polygon,boundary,centroid_lat,centroid_lng')
            .eq('id', farmId).maybeSingle();
          if (farmError) throw farmError;
          farm = data;
        }
        if (cancelled || !farm) return;
        const boundary = parseBoundary(farm.polygon || farm.boundary);
        setFarmBoundary(boundary);
        const center = boundary.length >= 3
          ? { latitude: boundary.reduce((sum, point) => sum + point.latitude, 0) / boundary.length, longitude: boundary.reduce((sum, point) => sum + point.longitude, 0) / boundary.length }
          : farm.centroid_lat != null && (farm.centroid_lng != null || farm.centroid_lon != null)
            ? { latitude: Number(farm.centroid_lat), longitude: Number(farm.centroid_lng ?? farm.centroid_lon) } : null;
        setFarmLocation(center);
        setFarmLabel(params.farmName || farm.plot_name || farm.name || farm.farm_name || 'Selected farm');
      } catch (farmError) {
        console.warn('Satellite observation farm context unavailable:', farmError);
      }
    };
    void loadFarmContext();
    return () => { cancelled = true; };
  }, [farmId, plotId, params.farmName]);

  const fetchPageRef = useRef<((nextOffset: number, append: boolean) => Promise<void>) | null>(null);
  const requestSeqRef = useRef(0);

  const fetchPage = useCallback(
    async (nextOffset: number, append: boolean) => {
      if (!farmId) {
        setError('A farm identifier is required. Open this screen from a farm satellite page.');
        return;
      }
      if (!validDate(from) || !validDate(to) || from > to) {
        setError('Enter valid dates in YYYY-MM-DD format. Start date must not be after end date.');
        return;
      }

      const seq = ++requestSeqRef.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError('');

      try {
        let query = supabase
          .from('farm_satellite_snapshots')
          .select(FIELDS)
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
        if (seq !== requestSeqRef.current) return;
        if (queryError) throw queryError;

        const page = (Array.isArray(data) ? data : []) as SnapshotRow[];
        setRows((current) => (append ? [...current, ...page] : page));
        setOffset(nextOffset + page.length);
        setHasMore(page.length === PAGE_SIZE);
        setAppliedFrom(from);
        setAppliedTo(to);
        setAppliedIndex(index);
      } catch (e: any) {
        if (seq !== requestSeqRef.current) return;
        setError(e?.message || 'Could not load satellite observations.');
        if (!append) setRows([]);
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [farmId, plotId, from, to, index]
  );

  useEffect(() => {
    fetchPageRef.current = fetchPage;
  }, [fetchPage]);

  const applyFilters = () => {
    if (!validDate(from) || !validDate(to) || from > to) {
      Alert.alert(
        'Invalid date range',
        'Use YYYY-MM-DD dates and ensure the start date is not after the end date.'
      );
      return;
    }
    setOffset(0);
    void fetchPage(0, false);
  };

  const loadMore = () => {
    if (!loadingMore && hasMore) void fetchPage(offset, true);
  };

  const refresh = () => {
    setRefreshing(true);
    setOffset(0);
    void fetchPage(0, false);
  };

  useFocusEffect(
    useCallback(() => {
      setOffset(0);
      void fetchPageRef.current?.(0, false);
    }, [farmId, plotId])
  );

  const hasPendingFilters =
    index !== appliedIndex || from !== appliedFrom || to !== appliedTo;

  const stats = useMemo(() => {
    const values =
      appliedIndex === 'ALL'
        ? []
        : rows.map((r) => Number(r.mean_value)).filter(Number.isFinite);
    const cloudValues = rows.map((r) => Number(r.cloud_pct)).filter(Number.isFinite);
    const latest = values.length ? values[0] : null;
    const oldest = values.length ? values[values.length - 1] : null;
    const delta = latest != null && oldest != null ? latest - oldest : null;

    return {
      count: rows.length,
      mean: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
      min: values.length ? Math.min(...values) : null,
      max: values.length ? Math.max(...values) : null,
      delta,
      clouds: cloudValues.length
        ? cloudValues.reduce((a, b) => a + b, 0) / cloudValues.length
        : null,
      pixels: rows.reduce((sum, r) => sum + (Number(r.pixel_count) || 0), 0),
      cloudSeries: [...rows]
        .reverse()
        .map((r) => Number(r.cloud_pct))
        .filter(Number.isFinite),
    };
  }, [rows, appliedIndex]);

  const selectedRows = useMemo(() => {
    const filtered = rows.filter((r) => r.mean_value != null);
    const scoped =
      appliedIndex === 'ALL'
        ? []
        : filtered.filter((r) => r.index_type === appliedIndex);
    return [...scoped].reverse();
  }, [rows, appliedIndex]);

  const latestRow = selectedRows[selectedRows.length - 1];
  const trendIndex = appliedIndex === 'ALL' ? latestRow?.index_type || 'NDVI' : appliedIndex;
  const trendHealth = health(latestRow?.mean_value, trendIndex);
  const chartWidth = Math.max(260, Math.min(640, winWidth - 58));

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Text style={styles.back}>‹  BACK</Text>
        </Pressable>
        <View style={styles.eyebrowPill}>
          <Text style={styles.eyebrow}>DARKMOORAI // ORBITAL TELEMETRY</Text>
        </View>
        <Text style={styles.title}>SATELLITE OBSERVATIONS</Text>
        <Text style={styles.subtitle}>
          {params.farmName || 'Farm history'} · Sentinel-2 Multispectral Derived Measurements
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />
        }
      >
        <View style={styles.filterCard}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.sectionInline}>FILTER CONFIGURATION // SENTINEL-2</Text>
            {hasPendingFilters ? (
              <View style={styles.pendingBadge}>
                <Text style={styles.pendingText}>UNAPPLIED</Text>
              </View>
            ) : null}
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {INDEXES.map((item) => {
              const active = index === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setIndex(item.id)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    [{item.label}]
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.dateGrid}>
            <View style={styles.dateCell}>
              <Text style={styles.microLabel}>START</Text>
              <TextInput
                value={from}
                onChangeText={setFrom}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={palette.textMuted}
                autoCapitalize="none"
                style={styles.dateInput}
              />
            </View>
            <Text style={styles.to}>—</Text>
            <View style={styles.dateCell}>
              <Text style={styles.microLabel}>END</Text>
              <TextInput
                value={to}
                onChangeText={setTo}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={palette.textMuted}
                autoCapitalize="none"
                style={styles.dateInput}
              />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presets}>
              {[7, 30, 90, 180, 365].map((days) => (
                <Pressable
                  key={days}
                  onPress={() => {
                    setFrom(isoDate(new Date(Date.now() - days * 86400000)));
                    setTo(today);
                  }}
                  style={styles.preset}
                >
                  <Text style={styles.presetText}>{days === 365 ? '1Y' : `${days}D`}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          <Pressable
            onPress={applyFilters}
            disabled={loading}
            style={[styles.apply, loading && { opacity: 0.65 }]}
          >
            {loading ? (
              <ActivityIndicator color="#04120D" />
            ) : (
              <Text style={styles.applyText}>APPLY TELEMETRY FILTER  →</Text>
            )}
          </Pressable>
          <Text style={styles.applied}>
            ACTIVE · {appliedIndex} · {appliedFrom} to {appliedTo}
          </Text>
        </View>

        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable onPress={() => void fetchPage(0, false)}>
              <Text style={styles.retry}>RETRY</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.mapCard}>
          <View style={styles.mapHeading}>
            <View style={{ flex: 1 }}>
              <Text style={styles.mapEyebrow}>GEOSPATIAL OBSERVATION</Text>
              <Text style={styles.mapTitle}>{farmLabel}</Text>
            </View>
            <View style={styles.mapLive}><View style={styles.mapLiveDot} /><Text style={styles.mapLiveText}>SATELLITE</Text></View>
          </View>
          <View style={styles.mapViewport}>
            {farmLocation ? (
              <MapView
                style={StyleSheet.absoluteFill}
                mapType="satellite"
                initialRegion={{ ...farmLocation, latitudeDelta: 0.008, longitudeDelta: 0.008 }}
                region={{ ...farmLocation, latitudeDelta: 0.008, longitudeDelta: 0.008 }}
                scrollEnabled={false}
                zoomEnabled={false}
                rotateEnabled={false}
                pitchEnabled={false}
                toolbarEnabled={false}
              >
                {farmBoundary.length >= 3 ? <Polygon coordinates={farmBoundary} strokeColor="#00F5A0" strokeWidth={3} fillColor="rgba(0,245,160,0.20)" /> : null}
              </MapView>
            ) : (
              <View style={styles.mapPlaceholder}>
                <Text style={styles.mapPlaceholderGlyph}>⌖</Text>
                <Text style={styles.mapPlaceholderText}>Farm boundary or coordinates unavailable</Text>
              </View>
            )}
            <View pointerEvents="none" style={styles.mapTag}><Text style={styles.mapTagText}>FARM FOOTPRINT</Text></View>
            <View pointerEvents="none" style={styles.mapScale}><Text style={styles.mapScaleText}>{farmBoundary.length >= 3 ? 'BOUNDARY LOADED' : 'LOCATION PREVIEW'}</Text></View>
          </View>
          <View style={styles.mapFooter}>
            <Text style={styles.mapFooterText}>{farmBoundary.length >= 3 ? 'Saved farm boundary' : 'Map boundary to enable spatial analysis'}</Text>
            <Text style={styles.mapFooterValue}>{rows.length} RECORDS</Text>
          </View>
        </View>

        <Text style={styles.section}>DATASET OVERVIEW // {rows.length} RECORDS LOADED</Text>
        <Text style={styles.caption}>
          Statistics reflect currently loaded pages, not unrequested database rows.
        </Text>
        <View style={styles.statsGrid}>
          <HudStat
            label="MEAN INDEX"
            value={num(stats.mean)}
            delta={
              stats.delta == null
                ? undefined
                : `${stats.delta >= 0 ? '+' : ''}${stats.delta.toFixed(2)}`
            }
            sparkValues={selectedRows.map((r) => Number(r.mean_value))}
            color={trendHealth.color}
            styles={styles}
          />
          <HudStat
            label="MINIMUM"
            value={num(stats.min)}
            sparkValues={selectedRows.map((r) => Number(r.min_value))}
            color="#EF4444"
            styles={styles}
          />
          <HudStat
            label="MAXIMUM"
            value={num(stats.max)}
            sparkValues={selectedRows.map((r) => Number(r.max_value))}
            color="#00C985"
            styles={styles}
          />
          <HudStat
            label="AVG CLOUD"
            value={stats.clouds == null ? '—' : `${stats.clouds.toFixed(1)}%`}
            sparkValues={stats.cloudSeries}
            color="#38BDF8"
            styles={styles}
          />
          <HudStat label="VALID PIXELS" value={stats.pixels.toLocaleString()} styles={styles} />
          <HudStat label="RECORDS" value={String(stats.count)} styles={styles} />
        </View>

        <Text style={styles.section}>
          OBSERVATION TREND // {appliedIndex === 'ALL' ? 'SINGLE INDEX REQUIRED' : `${appliedIndex} OVER TIME`}
        </Text>
        {appliedIndex !== 'ALL' && selectedRows.length >= 2 ? (
          <View style={styles.chartCard}>
            <View style={styles.chartTopBadgeRow}>
              <Text style={styles.caption}>
                SCALE {num(Math.min(...selectedRows.map((r) => Number(r.mean_value))), 2)} –{' '}
                {num(Math.max(...selectedRows.map((r) => Number(r.mean_value))), 2)}
              </Text>
              <View style={[styles.statusPill, { borderColor: `${trendHealth.color}66`, backgroundColor: `${trendHealth.color}1A` }]}>
                <Text style={[styles.statusPillText, { color: trendHealth.color }]}>
                  {num(latestRow?.mean_value)} ({trendHealth.label})
                </Text>
              </View>
            </View>
            <TelemetryTrendChart
              rows={selectedRows}
              color={trendHealth.color}
              width={chartWidth}
              height={164}
            />
            <View style={styles.chartFoot}>
              <Text style={styles.caption}>{selectedRows[0]?.captured_date}</Text>
              <Text style={styles.caption}>{selectedRows.length} points loaded</Text>
              <Text style={styles.caption}>{latestRow?.captured_date}</Text>
            </View>
          </View>
        ) : (
          <Text style={styles.empty}>
            {appliedIndex === 'ALL'
              ? 'Select one spectral index to plot a comparable trend. Different indices use different measurement scales.'
              : 'At least two observations for the selected index are required to draw a trend.'}
          </Text>
        )}

        <Text style={styles.section}>OBSERVATION RECORDS // CHRONOLOGICAL</Text>
        {loading && rows.length === 0 ? (
          <View style={styles.loading}>
            <ActivityIndicator color={palette.neon} />
            <Text style={styles.caption}>Loading observations…</Text>
          </View>
        ) : null}
        {!loading && rows.length === 0 ? (
          <Text style={styles.empty}>
            No observations match these filters. Widen the date range or run a new satellite analysis.
          </Text>
        ) : null}

        {rows.map((row) => {
          const h = health(row.mean_value, row.index_type);
          return (
            <View key={String(row.id)} style={styles.record}>
              <View style={[styles.recordRail, { backgroundColor: h.color }]} />
              <View style={{ flex: 1 }}>
                <View style={styles.recordTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.recordTitle}>
                      {row.index_type} · {row.captured_date}
                    </Text>
                    <Text style={[styles.recordValue, { color: h.color }]}>
                      {num(row.mean_value)}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <View
                      style={[
                        styles.statusPill,
                        { borderColor: `${h.color}66`, backgroundColor: `${h.color}1A` },
                      ]}
                    >
                      <Text style={[styles.statusPillText, { color: h.color }]}>{h.label}</Text>
                    </View>
                    <Text style={styles.recordMetaRight}>
                      {row.pixel_count == null
                        ? 'Pixels n/a'
                        : `${Number(row.pixel_count).toLocaleString()} px`}{' '}
                      · {row.cloud_pct == null ? 'cloud n/a' : `${num(row.cloud_pct, 1)}% cloud`}
                    </Text>
                  </View>
                </View>

                <View style={styles.metricsStrip}>
                  <Metric label="MIN" value={num(row.min_value)} styles={styles} />
                  <Metric label="MAX" value={num(row.max_value)} styles={styles} />
                  <Metric label="STD" value={num(row.std_dev)} styles={styles} />
                  <Metric label="P50" value={num(row.p50)} styles={styles} />
                </View>

                <CanopyBar row={row} />

                <View style={styles.distRow}>
                  <Text style={styles.distribution}>
                    ● HEALTHY {num(row.healthy_pct, 1)}%  ● MOD {num(row.moderate_pct, 1)}%  ●
                    STRESSED {num(row.stressed_pct, 1)}%  ● BARE {num(row.bare_pct, 1)}%
                    {row.water_pct != null ? `  ● WATER ${num(row.water_pct, 1)}%` : ''}
                  </Text>
                  <Text style={styles.distSub}>
                    P10 {num(row.p10)} · P90 {num(row.p90)}
                    {row.source ? ` · ${String(row.source)}` : ''}
                  </Text>
                </View>
              </View>
            </View>
          );
        })}

        {hasMore ? (
          <Pressable onPress={loadMore} disabled={loadingMore} style={styles.loadMore}>
            {loadingMore ? (
              <ActivityIndicator color="#04120D" />
            ) : (
              <Text style={styles.applyText}>LOAD MORE OBSERVATIONS  ↓</Text>
            )}
          </Pressable>
        ) : rows.length > 0 ? (
          <Text style={styles.end}>END OF MATCHING OBSERVATIONS</Text>
        ) : null}

        <Text style={styles.disclaimer}>
          Satellite indices are screening measurements, not field-confirmed diagnoses. Cloud cover,
          spatial resolution, season and crop stage affect interpretation. Verify important findings
          in the field.
        </Text>
      </ScrollView>
    </View>
  );
}

function HudStat({
  label,
  value,
  delta,
  sparkValues,
  color = '#00C985',
  styles,
}: {
  label: string;
  value: string;
  delta?: string;
  sparkValues?: number[];
  color?: string;
  styles: ReturnType<typeof makeStyles>;
}) {
  const finite = (sparkValues || []).filter(Number.isFinite);
  const w = 66;
  const h = 22;
  let points = '';
  if (finite.length >= 2) {
    const min = Math.min(...finite);
    const max = Math.max(...finite);
    const span = max - min || 1;
    points = finite
      .map((v, i) => {
        const x = (i / (finite.length - 1)) * (w - 4) + 2;
        const y = h - 3 - ((v - min) / span) * (h - 6);
        return `${x},${y}`;
      })
      .join(' ');
  }

  return (
    <View style={styles.stat}>
      <View style={styles.statTop}>
        <Text style={styles.statLabel}>{label}</Text>
        {delta ? <Text style={[styles.statDelta, { color }]}>{delta}</Text> : null}
      </View>
      <View style={styles.statBottom}>
        <Text style={styles.statValue} numberOfLines={1}>
          {value}
        </Text>
        {points ? (
          <Svg width={w} height={h}>
            <Polyline
              points={points}
              fill="none"
              stroke={color}
              strokeWidth={1.8}
              strokeLinejoin="round"
            />
          </Svg>
        ) : null}
      </View>
    </View>
  );
}

function Metric({
  label,
  value,
  styles,
}: {
  label: string;
  value: string;
  styles: ReturnType<typeof makeStyles>;
}) {
  return (
    <View style={styles.metricCell}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

function CanopyBar({ row }: { row: SnapshotRow }) {
  const segments = [
    { v: Math.max(0, Number(row.healthy_pct) || 0), c: '#00C985' },
    { v: Math.max(0, Number(row.moderate_pct) || 0), c: '#E6A700' },
    { v: Math.max(0, Number(row.stressed_pct) || 0), c: '#F97316' },
    { v: Math.max(0, Number(row.bare_pct) || 0), c: '#64748B' },
    { v: Math.max(0, Number(row.water_pct) || 0), c: '#2563EB' },
  ];
  const total = segments.reduce((a, b) => a + b.v, 0);
  if (total <= 0) return null;

  return (
    <View style={canopyStyles.track}>
      {segments.map((s, idx) =>
        s.v > 0 ? (
          <View key={idx} style={{ flex: s.v / total, backgroundColor: s.c }} />
        ) : null
      )}
    </View>
  );
}

function TelemetryTrendChart({
  rows,
  color,
  width,
  height,
}: {
  rows: SnapshotRow[];
  color: string;
  width: number;
  height: number;
}) {
  const values = rows.map((r) => Number(r.mean_value)).filter(Number.isFinite);
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const padX = 12;
  const padY = 18;

  const points = values.map((v, i) => ({
    x: padX + (i / (values.length - 1)) * (width - padX * 2),
    y: height - padY - ((v - min) / span) * (height - padY * 2),
  }));
  const last = points[points.length - 1];

  return (
    <Svg width={width} height={height}>
      {[0.2, 0.5, 0.8].map((t) => (
        <Line
          key={t}
          x1={0}
          y1={height * t}
          x2={width}
          y2={height * t}
          stroke="rgba(148,163,184,0.18)"
          strokeDasharray="3 5"
        />
      ))}
      <Polyline
        points={points.map((p) => `${p.x},${p.y}`).join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={2.5}
        strokeLinejoin="round"
      />
      {points.map((p, i) => (
        <Circle key={i} cx={p.x} cy={p.y} r={2.8} fill={color} />
      ))}
      <Circle cx={last.x} cy={last.y} r={7} fill={color} fillOpacity={0.22} />
      <Circle cx={last.x} cy={last.y} r={4} fill={color} />
    </Svg>
  );
}

const canopyStyles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: 'rgba(148,163,184,0.16)',
    marginTop: 10,
  },
});

const makeStyles = (p: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: p.obsidian },
    header: {
      paddingTop: 54,
      paddingHorizontal: 18,
      paddingBottom: 16,
      borderBottomWidth: 1,
      borderBottomColor: p.border,
    },
    back: { color: p.neon, fontSize: 12, fontWeight: '900', marginBottom: 10 },
    eyebrowPill: {
      alignSelf: 'flex-start',
      borderWidth: 1,
      borderColor: `${p.neon}55`,
      backgroundColor: `${p.neon}14`,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
    },
    eyebrow: { color: p.neon, fontSize: 8, fontWeight: '900', letterSpacing: 1.4 },
    title: { color: p.text, fontSize: 22, fontWeight: '900', marginTop: 8, letterSpacing: 0.4 },
    subtitle: { color: p.textMuted, fontSize: 11, marginTop: 4 },
    content: { padding: 16, paddingBottom: 48 },
    mapCard: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 17, padding: 12, marginTop: 14 },
    mapHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
    mapEyebrow: { color: p.neon, fontSize: 8, fontWeight: '900', letterSpacing: 1.5 },
    mapTitle: { color: p.text, fontSize: 15, fontWeight: '900', marginTop: 4 },
    mapLive: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: `${p.neon}55`, backgroundColor: `${p.neon}12`, borderRadius: 20, paddingHorizontal: 9, paddingVertical: 6 },
    mapLiveDot: { width: 6, height: 6, borderRadius: 4, backgroundColor: p.neon },
    mapLiveText: { color: p.neon, fontSize: 7, fontWeight: '900', letterSpacing: 0.8 },
    mapViewport: { height: 176, borderRadius: 12, overflow: 'hidden', backgroundColor: p.obsidian },
    mapPlaceholder: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: p.surfaceHi },
    mapPlaceholderGlyph: { color: p.neon, fontSize: 28 },
    mapPlaceholderText: { color: p.textMuted, fontSize: 9, marginTop: 5 },
    mapTag: { position: 'absolute', top: 9, left: 9, backgroundColor: 'rgba(3,12,9,0.78)', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6 },
    mapTagText: { color: '#D7E8E0', fontSize: 7, fontWeight: '900', letterSpacing: 0.8 },
    mapScale: { position: 'absolute', bottom: 9, right: 9, backgroundColor: 'rgba(3,12,9,0.78)', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6 },
    mapScaleText: { color: '#D7E8E0', fontSize: 7, fontWeight: '900' },
    mapFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10 },
    mapFooterText: { color: p.textMuted, fontSize: 9 },
    mapFooterValue: { color: p.neon, fontSize: 8, fontWeight: '900' },
    filterCard: {
      backgroundColor: p.surface,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 16,
      padding: 14,
    },
    cardHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    sectionInline: { color: p.textMuted, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
    pendingBadge: {
      backgroundColor: '#E6A70022',
      borderWidth: 1,
      borderColor: '#E6A70088',
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 5,
    },
    pendingText: { color: '#FACC15', fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
    chipsRow: { gap: 7, paddingBottom: 4 },
    chip: {
      borderWidth: 1,
      borderColor: p.border,
      backgroundColor: p.obsidian,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 8,
    },
    chipActive: { backgroundColor: `${p.neon}22`, borderColor: p.neon },
    chipText: { color: p.textMuted, fontSize: 9, fontWeight: '800' },
    chipTextActive: { color: p.neon },
    dateGrid: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 12,
    },
    dateCell: { flex: 1, minWidth: 110 },
    microLabel: {
      color: p.textMuted,
      fontSize: 8,
      fontWeight: '900',
      letterSpacing: 1,
      marginBottom: 4,
    },
    dateInput: {
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 9,
      color: p.text,
      fontSize: 11,
      backgroundColor: p.obsidian,
      fontVariant: ['tabular-nums'],
    },
    to: { color: p.textMuted, fontSize: 11, fontWeight: '900', paddingBottom: 10 },
    presets: { flexDirection: 'row', gap: 6, paddingTop: 2 },
    preset: {
      backgroundColor: p.surfaceHi,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 7,
      paddingHorizontal: 9,
      paddingVertical: 8,
    },
    presetText: { color: p.text, fontSize: 9, fontWeight: '900' },
    apply: {
      backgroundColor: p.neon,
      padding: 13,
      borderRadius: 10,
      alignItems: 'center',
      marginTop: 13,
    },
    applyText: { color: '#04120D', fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
    applied: { color: p.textMuted, fontSize: 9, marginTop: 9 },
    error: {
      marginTop: 14,
      padding: 12,
      backgroundColor: '#D9363618',
      borderRadius: 10,
      borderWidth: 1,
      borderColor: '#D9363670',
    },
    errorText: { color: '#F08080', fontSize: 11 },
    retry: { color: p.neon, fontWeight: '900', fontSize: 10, marginTop: 8 },
    section: {
      color: p.neon,
      fontSize: 10,
      fontWeight: '900',
      letterSpacing: 1.4,
      marginTop: 22,
      marginBottom: 8,
    },
    caption: { color: p.textMuted, fontSize: 9, lineHeight: 14 },
    statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
    stat: {
      width: '31.6%',
      minHeight: 78,
      backgroundColor: p.surface,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 12,
      padding: 10,
      justifyContent: 'space-between',
    },
    statTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 4 },
    statLabel: { color: p.textMuted, fontSize: 7.5, fontWeight: '900', letterSpacing: 0.6 },
    statDelta: { fontSize: 8, fontWeight: '900', fontVariant: ['tabular-nums'] },
    statBottom: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      gap: 4,
      marginTop: 8,
    },
    statValue: {
      color: p.text,
      fontSize: 16,
      fontWeight: '900',
      fontVariant: ['tabular-nums'],
      flexShrink: 1,
    },
    chartCard: {
      backgroundColor: p.surface,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 14,
      padding: 12,
    },
    chartTopBadgeRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
      gap: 8,
    },
    statusPill: {
      borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    statusPillText: { fontSize: 8, fontWeight: '900', letterSpacing: 0.6 },
    chartFoot: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
    empty: {
      color: p.textMuted,
      fontSize: 11,
      textAlign: 'center',
      padding: 18,
      lineHeight: 17,
    },
    loading: { padding: 24, alignItems: 'center', gap: 8 },
    record: {
      flexDirection: 'row',
      backgroundColor: p.surface,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 13,
      padding: 12,
      marginBottom: 9,
      gap: 10,
    },
    recordRail: { width: 4, borderRadius: 4 },
    recordTop: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 8,
    },
    recordTitle: { color: p.textMuted, fontSize: 10, fontWeight: '800' },
    recordValue: { fontSize: 20, fontWeight: '900', marginTop: 2, fontVariant: ['tabular-nums'] },
    recordMetaRight: { color: p.textMuted, fontSize: 9, fontVariant: ['tabular-nums'] },
    metricsStrip: {
      flexDirection: 'row',
      gap: 6,
      marginTop: 10,
      backgroundColor: p.obsidian,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 8,
      paddingVertical: 7,
      paddingHorizontal: 8,
    },
    metricCell: { flex: 1 },
    metricLabel: { color: p.textMuted, fontSize: 7, fontWeight: '900', letterSpacing: 0.5 },
    metricValue: {
      color: p.text,
      fontSize: 10,
      fontWeight: '800',
      marginTop: 2,
      fontVariant: ['tabular-nums'],
    },
    distRow: { marginTop: 8, gap: 3 },
    distribution: { color: p.textMuted, fontSize: 8.5, lineHeight: 13 },
    distSub: { color: p.textMuted, fontSize: 8, opacity: 0.85 },
    loadMore: {
      backgroundColor: p.neon,
      borderRadius: 10,
      padding: 14,
      alignItems: 'center',
      marginTop: 8,
    },
    end: {
      color: p.textMuted,
      textAlign: 'center',
      fontSize: 8,
      fontWeight: '900',
      letterSpacing: 1,
      padding: 16,
    },
    disclaimer: {
      color: p.textMuted,
      fontSize: 9,
      lineHeight: 15,
      marginTop: 20,
      padding: 12,
      borderLeftWidth: 2,
      borderLeftColor: p.neon,
      backgroundColor: p.surface,
    },
  });
