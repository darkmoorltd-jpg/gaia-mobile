import React, { useCallback, useRef, useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Alert,
  RefreshControl,
  Dimensions,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { Image } from 'react-native';
import MapView, { UrlTile, Polygon, Marker } from 'react-native-maps';
import Svg, { Polyline, Circle } from 'react-native-svg';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../src/theme';
import { supabase } from '../src/api/supabase';
import { parseBoundary, P } from '../src/utils/geo';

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

// FIX #5: index-specific thresholds — NDMI/NDWI/SAVI are NOT vegetation metrics
const INDEX_THRESHOLDS: Record<
  string,
  { healthy: number; moderate: number; stressed: number; lowerLabel: string }
> = {
  NDVI: { healthy: 0.6, moderate: 0.4, stressed: 0.2, lowerLabel: 'BARE' },
  NDMI: { healthy: 0.4, moderate: 0.2, stressed: 0.0, lowerLabel: 'DRY' },
  NDWI: { healthy: 0.3, moderate: 0.1, stressed: -0.1, lowerLabel: 'NEGATIVE' },
  SAVI: { healthy: 0.5, moderate: 0.3, stressed: 0.15, lowerLabel: 'BARE' },
};

// FIX #6: vegetation distribution only makes sense for NDVI/SAVI
const SHOW_VEG_DIST = new Set(['NDVI', 'SAVI']);

function healthOf(
  v: number | null,
  indexType: string,
): { status: string; color: string; label: string } {
  if (v == null)
    return { status: 'unknown', color: '#666', label: 'No data' };
  const t = INDEX_THRESHOLDS[indexType] || INDEX_THRESHOLDS.NDVI;
  if (v >= t.healthy)
    return { status: 'healthy', color: '#00ff88', label: 'HEALTHY' };
  if (v >= t.moderate)
    return { status: 'moderate', color: '#ffb300', label: 'MODERATE' };
  if (v >= t.stressed)
    return { status: 'stressed', color: '#ff6b35', label: 'STRESSED' };
  return { status: 'low', color: '#ff3b5c', label: t.lowerLabel };
}

export default function SatelliteIntelligence() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    farmId?: string;
    farmerId?: string;
    plotId?: string;
    id?: string;
  }>();

  // Accept farmId, farmerId, or bare id — trim and reject "undefined"/"null" strings
  const _sanitize = (v: any): string | null => {
    if (v == null) return null;
    const s = String(v).trim();
    if (!s || s === 'undefined' || s === 'null') return null;
    return s;
  };
  const farmId =
    _sanitize(params.farmId) ||
    _sanitize(params.farmerId) ||
    _sanitize(params.id);
  const plotId = _sanitize(params.plotId);
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const mapRef = useRef<MapView>(null);

  const [farm, setFarm] = useState<any>(null);
  const [polygon, setPolygon] = useState<P[] | null>(null);
  const [summary, setSummary] = useState<any>(null);
  const [indexType, setIndexType] = useState('NDVI');
  const [rangeDays, setRangeDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [computing, setComputing] = useState(false);
  const [tileYear, setTileYear] = useState(2024);
  const [environment, setEnvironment] = useState<any[]>([]);
  const [polygonHistory, setPolygonHistory] = useState<any[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [scanPhotos, setScanPhotos] = useState<any[]>([]);

  const [error, setError] = useState<string | null>(null);

  const loadLocal = useCallback(async () => {
    if (!farmId) {
      setError('No farm ID in URL — open this from Farm Detail');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    try {
      // ── Try farm query ──
      const { data: farmData, error: farmErr } = await supabase
        .from('farms')
        .select('id, name, crop, area_hectares, polygon, centroid_lat, centroid_lon, created_at')
        .eq('id', farmId)
        .maybeSingle();

      if (farmErr) {
        console.warn('[satellite] farm query error:', farmErr);
      }

      // ── Load summary regardless ──
      const { data: summaryData } = await supabase.rpc(
        'get_farm_satellite_summary',
        { p_farm_id: farmId },
      );
      setSummary(summaryData);

      // ── Decide polygon source ──
      let resolvedPolygon: any[] | null = null;

      if (plotId) {
        // Prefer plot-specific polygon
        const { data: plots } = await supabase.rpc('list_farm_plots', {
          p_farm_id: farmId,
        });
        if (Array.isArray(plots)) {
          const plot = plots.find((x: any) => x.id === plotId);
          if (plot?.polygon) resolvedPolygon = parseBoundary(plot.polygon);
        }
      }

      // ── Fallbacks ──
      if (!farmData) {
        // Farm row not found → try first plot as substitute
        const { data: plots } = await supabase.rpc('list_farm_plots', {
          p_farm_id: farmId,
        });
        if (Array.isArray(plots) && plots.length > 0) {
          const fallbackPlot = plots.find((x: any) => x.id === plotId) || plots[0];
          console.warn('[satellite] farm row missing, using plot fallback:', fallbackPlot.id);
          setFarm({
            id: farmId,
            name: fallbackPlot.plot_name || 'Farm',
            crop: fallbackPlot.crop,
            area_hectares: fallbackPlot.area_hectares,
            polygon: fallbackPlot.polygon,
            centroid_lat: fallbackPlot.centroid_lat,
            centroid_lon: fallbackPlot.centroid_lon,
          });
          if (!resolvedPolygon && fallbackPlot.polygon) {
            resolvedPolygon = parseBoundary(fallbackPlot.polygon);
          }
        } else {
          setError(
            farmErr?.message
              ? `Could not load farm: ${farmErr.message}`
              : 'Farm not found — check the URL or open from Farm Detail',
          );
          setLoading(false);
          return;
        }
      } else {
        setFarm(farmData);
        if (!resolvedPolygon && farmData.polygon) {
          resolvedPolygon = parseBoundary(farmData.polygon);
        }
      }

      setPolygon(resolvedPolygon || []);

      // Fit map after render
      if (resolvedPolygon && resolvedPolygon.length >= 3) {
        setTimeout(() => {
          mapRef.current?.fitToCoordinates(resolvedPolygon!, {
            edgePadding: { top: 100, right: 40, bottom: 280, left: 40 },
            animated: true,
          });
        }, 300);
      }
    } catch (e: any) {
      console.warn('[satellite] loadLocal exception:', e);
      setError(e?.message || 'Failed to load farm');
    } finally {
      setLoading(false);
    }
  }, [farmId, plotId]);

  const computeFresh = useCallback(async () => {
    if (!farmId) return;
    setComputing(true);
    try {
      const { data, error } = await supabase.functions.invoke('satellite-stats', {
        body: {
          farm_id: farmId,
          index_type: indexType,
          days_back: rangeDays,
        },
      });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.error || 'Compute failed');
      await loadLocal();
      Alert.alert(
        'Analysis complete',
        `${data.rows_written || 0} readings (${data.source || 'unknown'})`,
      );
    } catch (e: any) {
      Alert.alert('Compute failed', e.message);
    } finally {
      setComputing(false);
    }
  }, [farmId, indexType, rangeDays, loadLocal]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadLocal();
    } finally {
      setRefreshing(false);
    }
  }, [loadLocal]);

  useFocusEffect(useCallback(() => { loadLocal(); }, [loadLocal]));

  // If a specific plotId is passed, load that plot's polygon instead
  useEffect(() => {
    (async () => {
      if (!plotId) return;
      const { data } = await supabase.rpc('list_farm_plots', { p_farm_id: farmId });
      if (Array.isArray(data)) {
        const plot = data.find((p: any) => p.id === plotId);
        if (plot?.polygon) {
          setPolygon(parseBoundary(plot.polygon));
        }
      }
    })();
  }, [plotId, farmId]);

  // Fit map to polygon
  useEffect(() => {
    if (polygon && polygon.length >= 3 && mapRef.current) {
      setTimeout(() => {
        mapRef.current?.fitToCoordinates(polygon, {
          edgePadding: { top: 100, right: 40, bottom: 280, left: 40 },
          animated: true,
        });
      }, 300);
    }
  }, [polygon]);

  const envFor = (type: string) =>
    environment.find((e: any) => e.reading_type === type)?.value ?? null;

  const dismissAlert = async (alertId: string) => {
    try {
      await supabase.rpc('dismiss_farm_alert', { p_alert_id: alertId });
      await loadLocal();
    } catch (e: any) {
      Alert.alert('Failed', e.message);
    }
  };

  if (loading && !farm) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={palette.neon} />
        <Text style={[styles.muted, { marginTop: 12 }]}>Loading farm…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={{ fontSize: 40, marginBottom: 12 }}>🛰️</Text>
        <Text style={[styles.muted, { marginBottom: 8, fontWeight: '900', color: '#ff3b5c' }]}>
          {error}
        </Text>
        <Text style={[styles.muted, { fontSize: 11, marginTop: 4, marginBottom: 20, textAlign: 'center', paddingHorizontal: 20 }]}>
          farmId: {farmId || '(missing)'}
          {plotId ? `\nplotId: ${plotId}` : ''}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable
            onPress={() => router.back()}
            style={{ paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10, borderWidth: 1.5, borderColor: palette.border }}
          >
            <Text style={{ fontSize: 12, fontWeight: '900', color: palette.text, letterSpacing: 1 }}>GO BACK</Text>
          </Pressable>
          <Pressable
            onPress={() => { setError(null); loadLocal(); }}
            style={{ paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10, backgroundColor: palette.neon }}
          >
            <Text style={{ fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 }}>RETRY</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (!farm) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>Farm not found</Text>
      </View>
    );
  }

  const byIndex: Record<string, any> = {
    NDVI: summary?.ndvi,
    NDMI: summary?.ndmi,
    NDWI: summary?.ndwi,
    SAVI: summary?.savi,
  };

  const currentReading = byIndex[indexType] || null;
  const currentHealth = healthOf(currentReading?.mean_value ?? null, indexType);
  const latestNdmi = summary?.ndmi;
  const ndmiHealth = healthOf(latestNdmi?.mean_value ?? null, 'NDMI');
  const trend = summary?.trend_90d || [];
  const alerts = summary?.alerts || [];

  // FIX #7: read from centroid_lng OR centroid_lon depending on DB column naming
  const centroidLat = farm.centroid_lat;
  const centroidLon = farm.centroid_lng ?? farm.centroid_lon;

  const point =
    polygon && polygon.length > 0
      ? { latitude: polygon[0].latitude, longitude: polygon[0].longitude }
      : centroidLat != null
        ? { latitude: centroidLat, longitude: centroidLon }
        : null;

  return (
    <View style={styles.container}>
      <View style={{ width: SW, height: SH * 0.52, backgroundColor: '#000' }}>
        {point ? (
          <MapView
            ref={mapRef}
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
              urlTemplate={`https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-${tileYear}_3857/default/g/{z}/{y}/{x}.jpg`}
              maximumZ={15}
            />
            {showHistory && polygonHistory.length > 0 ? polygonHistory.map((h: any, idx: number) => {
              const hpts = parseBoundary(h.polygon);
              if (hpts.length < 3) return null;
              return (
                <Polygon
                  key={`hist-${idx}`}
                  coordinates={hpts}
                  strokeColor="#ffb300"
                  fillColor="rgba(255,179,0,0.08)"
                  strokeWidth={2}
                  lineDashPattern={[8, 6]}
                />
              );
            }) : null}
            {polygon && polygon.length >= 3 ? (
              <Polygon
                coordinates={polygon}
                strokeColor={currentHealth.color}
                fillColor={currentHealth.color + '22'}
                strokeWidth={3}
              />
            ) : null}
            {point ? <Marker coordinate={point} /> : null}
          </MapView>
        ) : (
          <View style={styles.center}>
            <Text style={styles.muted}>No polygon yet</Text>
            <Pressable
              onPress={() =>
                router.replace(
                  (`/farm-mapping?farmId=${farmId}` +
                    (plotId ? `&plotId=${plotId}` : '')) as any,
                )
              }
              style={{ marginTop: 16, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10, backgroundColor: palette.neon }}
            >
              <Text style={{ fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 }}>
                ✏️ DRAW BOUNDARY
              </Text>
            </Pressable>
          </View>
        )}

        <View style={styles.mapHeader}>
          <Pressable
            onPress={() => router.back()}
            style={styles.headerBtn}
          >
            <Text style={styles.headerBtnTxt}>‹</Text>
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={styles.farmName} numberOfLines={1}>
              {farm.name}
            </Text>
            <Text style={styles.farmSub}>
              {farm.area_hectares
                ? `${Number(farm.area_hectares).toFixed(2)} ha`
                : '—'}
              {farm.crop ? ` · ${farm.crop}` : ''}
            </Text>
          </View>
          <Pressable onPress={refresh} style={styles.headerBtn}>
            <Text style={styles.headerBtnTxt}>↻</Text>
          </Pressable>
        </View>

        <View style={styles.heroCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroLabel}>LATEST {indexType}</Text>
            <Text style={[styles.heroValue, { color: currentHealth.color }]}>
              {currentReading?.mean_value != null
                ? Number(currentReading.mean_value).toFixed(3)
                : '—'}
            </Text>
            <Text style={[styles.heroStatus, { color: currentHealth.color }]}>
              {currentHealth.label}
            </Text>
            {currentReading?.captured_date ? (
              <Text style={styles.heroDate}>
                {currentReading.captured_date}
              </Text>
            ) : null}
          </View>
          <View
            style={{
              width: 1,
              backgroundColor: palette.border,
              marginHorizontal: 16,
            }}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.heroLabel}>NDMI MOISTURE</Text>
            <Text
              style={[styles.heroValue, { color: ndmiHealth.color }]}
            >
              {latestNdmi?.mean_value != null
                ? Number(latestNdmi.mean_value).toFixed(3)
                : '—'}
            </Text>
            <Text
              style={[styles.heroStatus, { color: ndmiHealth.color }]}
            >
              {ndmiHealth.label}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={palette.neon}
          />
        }
      >
        <Text style={styles.sectionLbl}>INDEX</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {INDEXES.map((i) => (
            <Pressable
              key={i.id}
              onPress={() => setIndexType(i.id)}
              style={[
                styles.indexCard,
                indexType === i.id && {
                  borderColor: i.color,
                  backgroundColor: i.color + '15',
                },
              ]}
            >
              <Text
                style={[
                  styles.indexCode,
                  indexType === i.id && { color: i.color },
                ]}
              >
                {i.label}
              </Text>
              <Text style={styles.indexDesc}>{i.desc}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <Text style={styles.sectionLbl}>TIME RANGE</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {RANGES.map((r) => (
            <Pressable
              key={r.id}
              onPress={() => setRangeDays(r.id)}
              style={[
                styles.rangeBtn,
                rangeDays === r.id && {
                  borderColor: palette.neon,
                  backgroundColor: palette.neon + '15',
                },
              ]}
            >
              <Text
                style={[
                  styles.rangeTxt,
                  rangeDays === r.id && { color: palette.neon },
                ]}
              >
                {r.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.sectionLbl}>SATELLITE IMAGERY YEAR</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[2020, 2021, 2022, 2023, 2024].map((y) => (
            <Pressable
              key={y}
              onPress={() => setTileYear(y)}
              style={[
                styles.rangeBtn,
                tileYear === y && {
                  borderColor: palette.neon,
                  backgroundColor: palette.neon + '15',
                },
              ]}
            >
              <Text
                style={[
                  styles.rangeTxt,
                  tileYear === y && { color: palette.neon },
                ]}
              >
                {y}
              </Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          onPress={computeFresh}
          disabled={computing}
          style={[styles.cta, computing && { opacity: 0.5 }]}
        >
          {computing ? (
            <ActivityIndicator color="#000" />
          ) : (
            <Text style={styles.ctaTxt}>
              ANALYZE {rangeDays}D OF SENTINEL-2
            </Text>
          )}
        </Pressable>

        {trend.length > 0 ? (
          <>
            <Text style={styles.sectionLbl}>90-DAY TREND</Text>
            <View style={styles.chart}>
              <TrendChart
                data={trend}
                color={currentHealth.color}
                width={SW - 72}
                height={100}
              />
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  marginTop: 8,
                }}
              >
                <Text style={styles.chartAxis}>earliest</Text>
                <Text style={styles.chartAxis}>{trend.length} samples</Text>
                <Text style={styles.chartAxis}>latest</Text>
              </View>
            </View>
          </>
        ) : null}

        {/* FIX #6: distribution only for NDVI/SAVI */}
        {currentReading && SHOW_VEG_DIST.has(indexType) ? (
          <>
            <Text style={styles.sectionLbl}>VEGETATION DISTRIBUTION</Text>
            <View style={styles.distRow}>
              <DistBar
                label="HEALTHY"
                pct={Number(currentReading.healthy_pct) || 0}
                color="#00ff88"
              />
              <DistBar
                label="MODERATE"
                pct={Number(currentReading.moderate_pct) || 0}
                color="#ffb300"
              />
              <DistBar
                label="STRESSED"
                pct={Number(currentReading.stressed_pct) || 0}
                color="#ff6b35"
              />
              <DistBar
                label="BARE"
                pct={Number(currentReading.bare_pct) || 0}
                color="#ff3b5c"
              />
            </View>
            <Text style={styles.distMeta}>
              Pixel-level classification from Sentinel-2
            </Text>
          </>
        ) : null}

        {currentReading && !SHOW_VEG_DIST.has(indexType) ? (
          <View style={styles.infoNote}>
            <Text style={styles.infoNoteTxt}>
              Distribution % is only meaningful for vegetation indexes
              (NDVI, SAVI). {indexType} uses index-specific health
              thresholds instead.
            </Text>
          </View>
        ) : null}

        {alerts.length > 0 ? (
          <>
            <Text style={styles.sectionLbl}>ALERTS ({alerts.length})</Text>
            {alerts.map((a: any) => {
              const sevColor =
                a.severity === 'critical'
                  ? '#ff3b5c'
                  : a.severity === 'warning'
                    ? '#ffb300'
                    : '#3b82f6';
              return (
                <View
                  key={a.id}
                  style={[styles.alertCard, { borderColor: sevColor }]}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Text style={[styles.alertTitle, { color: sevColor }]}>
                      {a.title}
                    </Text>
                    <Pressable onPress={() => dismissAlert(a.id)}>
                      <Text style={{ color: '#888', fontSize: 16 }}>✕</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.alertBody}>{a.body}</Text>
                  <Text style={styles.alertTime}>
                    {new Date(a.triggered_at).toLocaleString()}
                  </Text>
                </View>
              );
            })}
          </>
        ) : null}

        {/* ENVIRONMENT */}
        <Text style={styles.sectionLbl}>ENVIRONMENT</Text>
        <View style={styles.envGrid}>
          <EnvTile
            label="SOIL MOISTURE"
            value={envFor('soil_moisture')}
            unit="%"
            icon="💧"
            color="#3b82f6"
          />
          <EnvTile
            label="SOIL TEMP"
            value={envFor('soil_temp')}
            unit="°C"
            icon="🌡️"
            color="#ff6b35"
          />
          <EnvTile
            label="AIR TEMP"
            value={envFor('air_temp')}
            unit="°C"
            icon="☀️"
            color="#ffb300"
          />
          <EnvTile
            label="HUMIDITY"
            value={envFor('humidity')}
            unit="%"
            icon="💨"
            color="#06b6d4"
          />
          <EnvTile
            label="RAINFALL"
            value={envFor('rainfall')}
            unit="mm"
            icon="🌧️"
            color="#a855f7"
          />
          <View style={styles.envTile}>
            <Text style={styles.envIcon}>📊</Text>
            <Text style={styles.envVal}>—</Text>
            <Text style={styles.envLbl}>NO SENSOR</Text>
          </View>
        </View>
        <Text style={styles.distMeta}>
          Readings come from farm sensors or manual entry. Connect a sensor to see live values here.
        </Text>

        {/* HISTORICAL POLYGON */}
        {polygonHistory.length > 0 ? (
          <>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionLbl}>BOUNDARY HISTORY ({polygonHistory.length})</Text>
              <Pressable
                onPress={() => setShowHistory((v) => !v)}
                style={[styles.toggleBtn, showHistory && { backgroundColor: '#ffb300' }]}
              >
                <Text style={[styles.toggleTxt, showHistory && { color: '#000' }]}>
                  {showHistory ? 'HIDE OVERLAY' : 'SHOW OVERLAY'}
                </Text>
              </Pressable>
            </View>
            {polygonHistory.slice(0, 5).map((h: any, i: number) => (
              <View key={h.id || i} style={styles.historyRow}>
                <Text style={styles.historyDate}>
                  {new Date(h.archived_at).toLocaleDateString()}
                </Text>
                <Text style={styles.historyArea}>
                  {h.area_hectares ? `${Number(h.area_hectares).toFixed(2)} ha` : '—'}
                </Text>
                <Text style={styles.historyChip}>{i === 0 ? 'PENULTIMATE' : `${i + 1}`}</Text>
              </View>
            ))}
          </>
        ) : null}

        {/* SCAN PHOTO TIMELINE */}
        {scanPhotos.length > 0 ? (
          <>
            <Text style={styles.sectionLbl}>SCAN PHOTO TIMELINE ({scanPhotos.length})</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
              {scanPhotos.map((p: any) => (
                <Pressable
                  key={p.id}
                  onPress={() => p.image_url ? require('react-native').Linking.openURL(p.image_url) : null}
                  style={styles.scanPhotoWrap}
                >
                  <Image source={{ uri: p.image_url }} style={styles.scanPhoto} />
                  <Text style={styles.scanPhotoType}>{String(p.scan_type || 'scan').toUpperCase()}</Text>
                  <Text style={styles.scanPhotoDate}>{new Date(p.created_at).toLocaleDateString()}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}

        <Text style={styles.sectionLbl}>BOUNDARY</Text>
        <View style={styles.block}>
          <KV
            k="Area"
            v={
              farm.area_hectares
                ? `${Number(farm.area_hectares).toFixed(2)} ha`
                : '—'
            }
          />
          <KV k="Vertices" v={polygon ? String(polygon.length) : '0'} />
          <KV
            k="Centroid"
            v={
              centroidLat != null
                ? `${Number(centroidLat).toFixed(5)}, ${Number(centroidLon).toFixed(5)}`
                : '—'
            }
            mono
          />
        </View>

        <Pressable
          onPress={() =>
            router.replace(
              (`/farm-mapping?farmId=${farmId}` +
                (plotId ? `&plotId=${plotId}` : '')) as any,
            )
          }
          style={{
            marginTop: 16,
            padding: 14,
            borderRadius: 12,
            borderWidth: 1.5,
            borderColor: palette.neon,
            alignItems: 'center',
          }}
        >
          <Text
            style={{
              fontSize: 12,
              fontWeight: '900',
              color: palette.neon,
              letterSpacing: 1,
            }}
          >
            ✏️ EDIT BOUNDARY
          </Text>
        </Pressable>

        <Pressable
          onPress={() =>
            router.replace(
              (`/farm-mapping?farmId=${farmId}` +
                (plotId ? `&plotId=${plotId}` : '')) as any,
            )
          }
          style={{
            marginTop: 16,
            padding: 14,
            borderRadius: 12,
            borderWidth: 1.5,
            borderColor: palette.neon,
            alignItems: 'center',
          }}
        >
          <Text
            style={{
              fontSize: 12,
              fontWeight: '900',
              color: palette.neon,
              letterSpacing: 1,
            }}
          >
            ✏️ EDIT BOUNDARY
          </Text>
        </Pressable>

        <View style={{ height: 60 }} />
      </ScrollView>
    </View>
  );
}

function TrendChart({
  data,
  color,
  width,
  height,
}: {
  data: any[];
  color: string;
  width: number;
  height: number;
}) {
  if (!data || data.length < 2) {
    return (
      <Text
        style={{ color: '#666', fontSize: 12, textAlign: 'center', padding: 20 }}
      >
        Not enough data
      </Text>
    );
  }

  const values = data.map((d) => Number(d.mean_value ?? 0));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = height - ((v - min) / range) * height;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <Svg width={width} height={height}>
      <Polyline points={pts} fill="none" stroke={color} strokeWidth="2" />
      {values.map((v, i) => {
        const x = (i / (values.length - 1)) * width;
        const y = height - ((v - min) / range) * height;
        return <Circle key={i} cx={x} cy={y} r={3} fill={color} />;
      })}
    </Svg>
  );
}

function DistBar({
  label,
  pct,
  color,
}: {
  label: string;
  pct: number;
  color: string;
}) {
  return (
    <View style={{ flex: 1 }}>
      <View
        style={{
          height: 60,
          backgroundColor: 'rgba(255,255,255,0.03)',
          borderRadius: 8,
          overflow: 'hidden',
          justifyContent: 'flex-end',
        }}
      >
        <View
          style={{
            height: `${Math.min(100, Math.max(0, pct))}%`,
            backgroundColor: color,
            borderRadius: 8,
          }}
        />
      </View>
      <Text
        style={{
          fontSize: 9,
          fontWeight: '900',
          color,
          marginTop: 6,
          textAlign: 'center',
        }}
      >
        {pct.toFixed(0)}%
      </Text>
      <Text
        style={{
          fontSize: 8,
          color: '#888',
          marginTop: 2,
          textAlign: 'center',
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function EnvTile({ label, value, unit, icon, color }: {
  label: string; value: number | null; unit: string; icon: string; color: string;
}) {
  const has = value != null;
  return (
    <View style={{ flex: 1, minWidth: '30%', padding: 12, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.03)', borderWidth: 1, borderColor: has ? color + '60' : 'rgba(255,255,255,0.06)', alignItems: 'center' }}>
      <Text style={{ fontSize: 18 }}>{icon}</Text>
      <Text style={{ fontSize: 16, fontWeight: '900', color: has ? color : '#666', marginTop: 4 }}>
        {has ? Number(value).toFixed(1) : '—'}
        <Text style={{ fontSize: 10, fontWeight: '700' }}>{has ? unit : ''}</Text>
      </Text>
      <Text style={{ fontSize: 8, color: '#888', fontWeight: '900', letterSpacing: 0.5, marginTop: 2 }}>{label}</Text>
    </View>
  );
}

function KV({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', paddingVertical: 6 }}>
      <Text style={{ fontSize: 12, color: '#888', width: 120 }}>{k}</Text>
      <Text
        style={{
          flex: 1,
          fontSize: 13,
          color: '#fff',
          fontWeight: '600',
          fontFamily: mono ? 'monospace' : undefined,
        }}
      >
        {v}
      </Text>
    </View>
  );
}

const createStyles = (p: any) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: p.obsidian },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: p.obsidian,
      padding: 20,
    },
    muted: { fontSize: 13, color: p.textMuted, textAlign: 'center' },
    mapHeader: {
      position: 'absolute',
      top: 60,
      left: 16,
      right: 16,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    headerBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: 'rgba(0,0,0,0.6)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerBtnTxt: { fontSize: 22, color: '#fff', fontWeight: '900' },
    farmName: {
      fontSize: 16,
      fontWeight: '900',
      color: '#fff',
      textShadowColor: 'rgba(0,0,0,0.8)',
      textShadowRadius: 4,
    },
    farmSub: {
      fontSize: 11,
      color: '#fff',
      opacity: 0.85,
      marginTop: 2,
    },
    heroCard: {
      position: 'absolute',
      bottom: 20,
      left: 16,
      right: 16,
      flexDirection: 'row',
      backgroundColor: 'rgba(0,0,0,0.75)',
      borderRadius: 20,
      padding: 20,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.1)',
    },
    heroLabel: {
      fontSize: 9,
      fontWeight: '900',
      color: '#888',
      letterSpacing: 1.5,
    },
    heroValue: {
      fontSize: 32,
      fontWeight: '900',
      marginTop: 4,
      letterSpacing: -1,
    },
    heroStatus: {
      fontSize: 10,
      fontWeight: '900',
      letterSpacing: 1.5,
      marginTop: 2,
    },
    heroDate: { fontSize: 9, color: '#888', marginTop: 6 },
    scroll: { padding: 20, paddingTop: 20 },
    sectionLbl: {
      fontSize: 10,
      fontWeight: '900',
      color: p.neon,
      letterSpacing: 2,
      marginTop: 20,
      marginBottom: 10,
    },
    indexCard: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: p.border,
      backgroundColor: p.surface,
      minWidth: 90,
    },
    indexCode: {
      fontSize: 14,
      fontWeight: '900',
      color: p.text,
      letterSpacing: 0.5,
    },
    indexDesc: { fontSize: 10, color: p.textMuted, marginTop: 2 },
    rangeBtn: {
      flex: 1,
      paddingVertical: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: p.border,
      backgroundColor: p.surface,
      alignItems: 'center',
    },
    rangeTxt: {
      fontSize: 11,
      fontWeight: '900',
      color: p.textMuted,
      letterSpacing: 1,
    },
    cta: {
      marginTop: 20,
      padding: 18,
      borderRadius: 14,
      backgroundColor: p.neon,
      alignItems: 'center',
    },
    ctaTxt: {
      fontSize: 13,
      fontWeight: '900',
      color: '#000',
      letterSpacing: 1,
    },
    chart: {
      backgroundColor: p.surface,
      padding: 16,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: p.border,
      alignItems: 'center',
    },
    chartAxis: { fontSize: 9, color: p.textDim, fontWeight: '700' },
    distRow: { flexDirection: 'row', gap: 6 },
    distMeta: {
      fontSize: 10,
      color: p.textDim,
      marginTop: 10,
      fontStyle: 'italic',
      textAlign: 'center',
    },
    infoNote: {
      marginTop: 16,
      padding: 14,
      borderRadius: 12,
      backgroundColor: 'rgba(59,130,246,0.08)',
      borderWidth: 1,
      borderColor: 'rgba(59,130,246,0.3)',
    },
    infoNoteTxt: {
      fontSize: 12,
      color: p.text,
      lineHeight: 18,
      fontStyle: 'italic',
    },
    alertCard: {
      padding: 14,
      borderRadius: 12,
      backgroundColor: 'rgba(255,255,255,0.03)',
      borderWidth: 1.5,
      marginBottom: 8,
    },
    alertTitle: {
      fontSize: 12,
      fontWeight: '900',
      letterSpacing: 0.5,
      flex: 1,
    },
    alertBody: {
      fontSize: 12,
      color: p.text,
      marginTop: 4,
      lineHeight: 17,
    },
    alertTime: { fontSize: 9, color: p.textDim, marginTop: 6 },
    sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 20, marginBottom: 10 },
    toggleBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, borderWidth: 1, borderColor: '#ffb300' },
    toggleTxt: { fontSize: 9, fontWeight: '900', color: '#ffb300', letterSpacing: 1 },
    envGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    envTile: { flex: 1, minWidth: '30%', padding: 12, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.03)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)', alignItems: 'center' },
    envIcon: { fontSize: 18 },
    envVal: { fontSize: 16, fontWeight: '900', color: '#666', marginTop: 4 },
    envLbl: { fontSize: 8, color: '#888', fontWeight: '900', letterSpacing: 0.5, marginTop: 2 },
    historyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 10, backgroundColor: 'rgba(255,179,0,0.06)', borderWidth: 1, borderColor: 'rgba(255,179,0,0.25)', marginBottom: 6 },
    historyDate: { flex: 1, fontSize: 12, color: p.text, fontWeight: '700' },
    historyArea: { fontSize: 12, color: '#ffb300', fontWeight: '900' },
    historyChip: { fontSize: 8, fontWeight: '900', color: '#ffb300', letterSpacing: 0.5, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, borderWidth: 1, borderColor: '#ffb300' },
    scanPhotoWrap: { width: 90 },
    scanPhoto: { width: 90, height: 90, borderRadius: 8, backgroundColor: p.surface },
    scanPhotoType: { fontSize: 8, fontWeight: '900', color: p.neon, letterSpacing: 0.5, marginTop: 4, textAlign: 'center' },
    scanPhotoDate: { fontSize: 8, color: p.textDim, marginTop: 2, textAlign: 'center' },
    block: {
      backgroundColor: p.surface,
      padding: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: p.border,
    },
  });
