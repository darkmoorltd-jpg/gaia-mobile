import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import MapView, { Marker, Polygon, UrlTile } from 'react-native-maps';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { supabase } from '../src/api/supabase';
import { useTheme } from '../src/theme';
import { parseBoundary } from '../src/utils/geo';

const API_BASE = 'https://gaia-api-xuly.onrender.com';
const POLL_INTERVAL_MS = 5000;
const MAX_POLLS = 24;

type Farm = { id: string; name: string; crop?: string | null; polygon?: any; boundary?: any; centroid_lat?: number; centroid_lng?: number; centroid_lon?: number };
type EarthJob = { id: string; status: string; engine: string; created_at?: string };
type AlertPoint = { longitude?: number; latitude?: number; area__ha?: number; umd_glad_landsat_alerts__date?: string; umd_glad_landsat_alerts__confidence?: string; umd_glad_dist_alerts__intensity?: string; [key: string]: any };

async function apiRequest(path: string, token: string, init: RequestInit = {}) {
  const response = await fetch(`${API_BASE}/api/v1/earth-intelligence${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.detail || body.message || `Earth Intelligence request failed (${response.status})`);
  return body;
}

const safe = (value: any, fallback = '—') =>
  value === null || value === undefined || value === '' ? fallback : String(value);

function formatDate(value?: string) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

export default function ForestIntelligenceScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ farmId?: string }>();
  const palette = useTheme((s: any) => s.palette);
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [farms, setFarms] = useState<Farm[]>([]);
  const [selectedFarmId, setSelectedFarmId] = useState(params.farmId || '');
  const [loadingFarms, setLoadingFarms] = useState(true);
  const [running, setRunning] = useState(false);
  const [job, setJob] = useState<EarthJob | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [error, setError] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [confidenceFilter, setConfidenceFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  const [mapViewport, setMapViewport] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [timelineAlerts, setTimelineAlerts] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');

  const selectedFarm = farms.find((farm) => String(farm.id) === String(selectedFarmId));
  const boundary = useMemo(() => {
    const raw = selectedFarm?.boundary || selectedFarm?.polygon;
    try { return raw ? parseBoundary(raw) : []; } catch { return []; }
  }, [selectedFarm]);
  const evidence = detail?.evidence || [];
  const gladEvidence = evidence.find((item: any) => item.evidence_type === 'glad_disturbance_query');
  const sentinelEvidence = evidence.find((item: any) => item.evidence_type === 'sentinel2_ndvi_comparison');
  const glad = gladEvidence?.metadata || {};
  const alerts: AlertPoint[] = Array.isArray(glad.alerts) ? glad.alerts : [];
  const result = detail?.result?.result_payload || {};
  const forest = result.sentinel2_ndvi || result.forest_comparison || result.comparison || result;
  const summary = result.glad_disturbance || result.summary || {};
  const filteredAlerts = useMemo(() => {
    const cutoff = dateFilter === 'all' ? null : Date.now() - Number(dateFilter) * 86400000;
    return alerts.filter((alert) => {
      const confidence = String(alert.umd_glad_landsat_alerts__confidence || 'unknown').toLowerCase();
      const ts = Date.parse(String(alert.umd_glad_landsat_alerts__date || ''));
      return (confidenceFilter === 'all' || confidence === confidenceFilter) &&
        (cutoff === null || (Number.isFinite(ts) && ts >= cutoff));
    });
  }, [alerts, confidenceFilter, dateFilter]);
  const riskAssessment = useMemo(() => {
    const quality = String(detail?.result?.quality_status || '').toLowerCase();
    const truncated = Boolean(glad.truncated_at_limit ?? result.glad_disturbance?.truncated_at_limit);
    const hasSource = Boolean(gladEvidence && (glad.dataset || result.glad_disturbance?.dataset));
    const counts = glad.confidence_counts || result.glad_disturbance?.confidence_counts || {};
    const observedCount = (level: string) => alerts.filter((alert) =>
      String(alert.umd_glad_landsat_alerts__confidence || 'unknown').toLowerCase() === level
    ).length;
    const high = Math.max(Number(counts.high || 0), observedCount('high'));
    const nominal = Math.max(Number(counts.nominal || 0), observedCount('nominal'));
    const low = Math.max(Number(counts.low || 0), observedCount('low'));
    const unknown = Math.max(Number(counts.unknown || 0), observedCount('unknown'));
    const reportedReturned = Number(glad.returned_alert_count ?? glad.alert_count_returned ?? result.glad_disturbance?.alert_count_returned ?? 0);
    const returned = Math.max(Number.isFinite(reportedReturned) ? reportedReturned : 0, alerts.length);
    if (!hasSource || quality !== 'valid' || truncated) return { level: 'INSUFFICIENT EVIDENCE', reason: truncated ? 'The source query reached its record cap; inventory incomplete.' : 'Source evidence is missing or quality is not valid. Do not infer low risk.', high, nominal, low, unknown, returned };
    if (high > 0) return { level: 'ELEVATED SCREENING PRIORITY', reason: 'High-confidence GLAD disturbance alerts returned. This is not verified deforestation.', high, nominal, low, unknown, returned };
    if (nominal > 0 || low > 0) return { level: 'WATCH', reason: 'Disturbance alerts returned without high-confidence classifications. Corroborate independently.', high, nominal, low, unknown, returned };
    if (unknown > 0 || returned > 0) return { level: 'INSUFFICIENT CLASSIFICATION', reason: 'Returned records do not have a usable confidence classification. Manual review is required.', high, nominal, low, unknown, returned };
    return { level: 'NO ALERTS RETURNED', reason: 'No GLAD disturbance alerts returned. This does not prove disturbance or forest loss is absent.', high, nominal, low, unknown, returned };
  }, [detail, glad, gladEvidence, result, alerts]);
  const loadHistory = useCallback(async (token: string, farmId: string) => {
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const response = await apiRequest('/farms/' + encodeURIComponent(farmId) + '/forest-timeline?limit=30', token);
      setHistory(Array.isArray(response.snapshots) ? response.snapshots : []);
      setTimelineAlerts(Array.isArray(response.alerts) ? response.alerts : []);
    } catch (e: any) {
      setHistory([]);
      setTimelineAlerts([]);
      setHistoryError(e?.message || 'Timeline service is unavailable.');
    } finally {
      setHistoryLoading(false);
    }
  }, []);


  const loadFarms = useCallback(async () => {
    setLoadingFarms(true);
    const { data, error: farmError } = await supabase
      .from('farms')
      .select('*')
      .order('name', { ascending: true });
    if (farmError) {
      setError(farmError.message);
    } else {
      const rows = (data || []) as Farm[];
      setFarms(rows);
      if (!selectedFarmId && rows.length) setSelectedFarmId(String(rows[0].id));
    }
    setLoadingFarms(false);
  }, [selectedFarmId]);

  useEffect(() => { loadFarms(); }, [loadFarms]);

  useEffect(() => {
    if (!selectedFarmId) { setHistory([]); setTimelineAlerts([]); setHistoryError(''); return; }
    let active = true;
    (async () => {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        const token = data.session?.access_token;
        if (!token) throw new Error('Sign in again to view this farm timeline.');
        if (active) await loadHistory(token, selectedFarmId);
      } catch (e: any) {
        if (active) {
          setHistory([]);
          setTimelineAlerts([]);
          setHistoryError(e?.message || 'Could not authenticate timeline request.');
        }
      }
    })();
    return () => { active = false; };
  }, [selectedFarmId, loadHistory]);

  const loadJob = useCallback(async (jobId: string, token: string) => {
    const response = await apiRequest(`/jobs/${encodeURIComponent(jobId)}`, token);
    setDetail(response);
    setJob(response.job || null);
    return response;
  }, []);

  const runAssessment = async () => {
    if (!selectedFarmId) return;
    setError('');
    setDetail(null);
    setJob(null);
    setRunning(true);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session?.access_token) throw new Error('Please sign in again to run Forest Intelligence.');
      const token = sessionData.session.access_token;
      const capabilities = await apiRequest('/capabilities', token);
      if (capabilities?.processing_jobs?.worker_execution_configured !== true) {
        setError('Forest processing is not available yet. Your farm data has not been submitted or queued. The processing worker must be deployed and verified first.');
        return;
      }
      const idempotencyKey = `forest-${selectedFarmId}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const created = await apiRequest('/jobs', token, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({ farm_id: selectedFarmId, engine: 'forest', parameters: { days_back: 365 } }),
      });
      const createdJob = created.job as EarthJob;
      setJob(createdJob);
      let latest: any = null;
      for (let attempt = 0; attempt < MAX_POLLS; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
        latest = await loadJob(createdJob.id, token);
        const status = latest?.job?.status;
        if (['succeeded', 'completed', 'failed', 'cancelled', 'dead_letter'].includes(status)) break;
      }
      if (['succeeded', 'completed'].includes(latest?.job?.status)) {
        setDetail(latest);
        await loadHistory(token, selectedFarmId);
      } else if (latest?.job?.status === 'queued' || latest?.job?.status === 'processing' || latest?.job?.status === 'running') {
        setError('Assessment is queued but has not completed yet. The processing worker may not be deployed. Refresh this job later.');
      } else if (latest?.job?.status && !['succeeded', 'completed'].includes(latest.job.status)) {
        setError(`Assessment ended with status: ${latest.job.status} (${latest.job.error_code || 'no error code'}).`);
      }
    } catch (e: any) {
      setError(e?.message || 'Unable to run Forest Intelligence.');
    } finally {
      setRunning(false);
    }
  };

  const refreshJob = async () => {
    if (!job?.id) return;
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error('Please sign in again.');
      const latest = await loadJob(job.id, token);
      if (['succeeded', 'completed'].includes(latest?.job?.status)) await loadHistory(token, selectedFarmId);
    } catch (e: any) { setError(e.message); }
  };

  const exportReport = async () => {
    if (!detail || !selectedFarm) return;
    setReportBusy(true);
    try {
      const reportAlerts = alerts.slice(0, 250).map((alert) =>
        `<tr><td>${safe(alert.umd_glad_landsat_alerts__date)}</td><td>${safe(alert.umd_glad_landsat_alerts__confidence)}</td><td>${safe(alert.area__ha)}</td><td>${safe(alert.latitude)}, ${safe(alert.longitude)}</td></tr>`
      ).join('');
      const html = `<!doctype html><html><head><meta charset="utf-8"><style>
      body{font-family:Arial,sans-serif;color:#17251d;padding:28px}h1{color:#087b45}h2{margin-top:24px}
      .notice{padding:12px;background:#fff4d9;border-left:4px solid #d99b20;margin:16px 0}
      .muted{color:#58665e;font-size:12px}table{width:100%;border-collapse:collapse;font-size:11px}
      th,td{border:1px solid #d8e0da;padding:7px;text-align:left}th{background:#edf4ef}
      </style></head><body><h1>GAIA Forest Intelligence Evidence Report</h1>
      <p><b>Farm:</b> ${safe(selectedFarm.name)}<br/><b>Farm ID:</b> ${safe(selectedFarm.id)}<br/>
      <b>Generated:</b> ${new Date().toLocaleString()}<br/><b>Job ID:</b> ${safe(detail.job?.id)}</p>
      <div class="notice"><b>Interpretation boundary:</b> GLAD DIST alerts indicate vegetation disturbance. They do not, by themselves, prove deforestation, forest conversion, illegality, or EUDR non-compliance. NDVI change is a vegetation-greenness signal, not a validated tree-cover-loss measurement.</div>
      <h2>Disturbance screening</h2><p>Dataset: ${safe(glad.dataset || result.glad_disturbance?.dataset, 'umd_glad_dist_alerts')} · Version: ${safe(glad.dataset_version || result.glad_disturbance?.dataset_version)}<br/>
      Alerts returned: ${safe(glad.returned_alert_count ?? glad.alert_count_returned, '0')} · Returned alert area: ${safe(glad.returned_alert_area_ha ?? glad.alert_area_ha_returned)} ha<br/>
      High confidence: ${safe((glad.confidence_counts || result.glad_disturbance?.confidence_counts)?.high, '0')} · Nominal: ${safe((glad.confidence_counts || result.glad_disturbance?.confidence_counts)?.nominal, '0')} · Low: ${safe((glad.confidence_counts || result.glad_disturbance?.confidence_counts)?.low, '0')}</p>
      <h2>Vegetation comparison</h2><p>Baseline mean NDVI: ${safe(forest.baseline?.mean_ndvi)} · Recent mean NDVI: ${safe(forest.recent?.mean_ndvi)} · Difference: ${safe(forest.mean_ndvi_change ?? forest.ndvi_change)}<br/>
      Baseline valid pixels: ${safe(forest.baseline?.valid_pixel_percentage)}% · Recent valid pixels: ${safe(forest.recent?.valid_pixel_percentage)}%</p>
      <h2>Alert records (maximum 250 shown)</h2><table><thead><tr><th>Date</th><th>Confidence</th><th>Area ha</th><th>Latitude, longitude</th></tr></thead><tbody>${reportAlerts || '<tr><td colspan="4">No alert records were returned.</td></tr>'}</tbody></table>
      <p class="muted">Sources and provenance are recorded in the associated GAIA Earth Intelligence job evidence. Report is a screening summary, not a legal determination.</p></body></html>`;
      const file = await Print.printToFileAsync({ html, base64: false });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', dialogTitle: 'Share Forest Intelligence evidence report' });
      else Alert.alert('Report created', file.uri);
    } catch (e: any) {
      Alert.alert('Report export failed', e?.message || 'Unable to create report.');
    } finally { setReportBusy(false); }
  };

  const mapRegion = useMemo(() => {
    const latitudes = [...boundary.map((p: any) => p.latitude), ...alerts.map((a) => Number(a.latitude)).filter(Number.isFinite)];
    const longitudes = [...boundary.map((p: any) => p.longitude), ...alerts.map((a) => Number(a.longitude)).filter(Number.isFinite)];
    if (!latitudes.length || !longitudes.length) return null;
    const minLat = Math.min(...latitudes), maxLat = Math.max(...latitudes);
    const minLng = Math.min(...longitudes), maxLng = Math.max(...longitudes);
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLng + maxLng) / 2,
      latitudeDelta: Math.max(0.01, (maxLat - minLat) * 1.8),
      longitudeDelta: Math.max(0.01, (maxLng - minLng) * 1.8),
    };
  }, [boundary, alerts]);
  const clusteredAlerts = useMemo(() => {
    if (!filteredAlerts.length) return [];
    const region = mapViewport || mapRegion;
    const latCell = Math.max(0.0005, (region?.latitudeDelta || 0.08) / 8);
    const lngCell = Math.max(0.0005, (region?.longitudeDelta || 0.08) / 8);
    const buckets = new Map<string, AlertPoint[]>();
    filteredAlerts.forEach((alert) => {
      const lat = Number(alert.latitude), lng = Number(alert.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
      const key = Math.floor(lat / latCell) + ':' + Math.floor(lng / lngCell);
      buckets.set(key, [...(buckets.get(key) || []), alert]);
    });
    return Array.from(buckets.entries()).map(([key, points]) => ({
      key, points,
      coordinate: {
        latitude: points.reduce((sum, point) => sum + Number(point.latitude), 0) / points.length,
        longitude: points.reduce((sum, point) => sum + Number(point.longitude), 0) / points.length,
      },
    }));
  }, [filteredAlerts, mapRegion, mapViewport]);

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>← BACK</Text></Pressable>
        <Text style={styles.kicker}>GAIA EARTH INTELLIGENCE / 02</Text>
        <Text style={styles.title}>Forest Intelligence</Text>
        <Text style={styles.subtitle}>Farm-level disturbance screening, vegetation history and source-linked evidence.</Text>

        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>SCREENING ≠ VERIFICATION</Text>
          <Text style={styles.body}>A GLAD disturbance alert is a signal of possible vegetation disturbance, not proof of deforestation. NDVI change measures vegetation greenness, not tree-cover loss. Field inspection and independent evidence are required for verification.</Text>
        </View>

        <Text style={styles.sectionTitle}>SELECT FARM</Text>
        {loadingFarms ? <ActivityIndicator color={palette.neon} /> : farms.length === 0 ? (
          <Text style={styles.muted}>No farms are available on this account.</Text>
        ) : farms.map((farm) => (
          <Pressable key={farm.id} onPress={() => { setSelectedFarmId(String(farm.id)); setDetail(null); setJob(null); }}
            style={[styles.farmChoice, selectedFarmId === String(farm.id) && styles.farmChoiceActive]}>
            <View style={{ flex: 1 }}><Text style={styles.farmName}>{farm.name || 'Unnamed farm'}</Text><Text style={styles.muted}>{farm.crop || 'Crop not specified'}</Text></View>
            <Text style={styles.selectMark}>{selectedFarmId === String(farm.id) ? 'SELECTED' : 'SELECT'}</Text>
          </Pressable>
        ))}

        <Pressable disabled={!selectedFarmId || running} onPress={runAssessment} style={[styles.primaryButton, (!selectedFarmId || running) && styles.disabled]}>
          {running ? <ActivityIndicator color="#06140d" /> : <Text style={styles.primaryText}>RUN FOREST ASSESSMENT</Text>}
        </Pressable>
        {running ? <Text style={styles.muted}>Submitting and checking the job status. This may take several minutes.</Text> : null}
        {error ? <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text>{job ? <Pressable onPress={refreshJob}><Text style={styles.link}>REFRESH JOB STATUS</Text></Pressable> : null}</View> : null}

        {job ? <View style={styles.card}>
          <Text style={styles.sectionTitle}>ASSESSMENT JOB</Text>
          <Text style={styles.body}>Status: {safe(job.status)} · ID: {job.id}</Text>
          {!['completed', 'succeeded'].includes(job.status) ? <Pressable onPress={refreshJob}><Text style={styles.link}>REFRESH STATUS</Text></Pressable> : null}
        </View> : null}

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>TEMPORAL ALERT HISTORY</Text>
          <Text style={styles.muted}>Transitions compare overlapping query windows for the same saved boundary and GLAD dataset version. “No longer reported” means absent from a later complete source query; it does not prove recovery or clearance.</Text>
          {historyLoading ? <ActivityIndicator color={palette.neon} /> : historyError ? <Text style={styles.warning}>{historyError}</Text> : history.length === 0 ? <Text style={styles.muted}>No durable forest observations exist for this farm yet. The timeline begins after a worker completes and records an assessment.</Text> : history.map((snapshot: any) => {
            const observed = timelineAlerts.filter((item: any) => String(item.snapshot_id) === String(snapshot.id));
            const countStatus = (status: string) => observed.filter((item: any) => item.observation_status === status).length;
            return <View key={snapshot.id} style={styles.historyRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.alertTitle}>{formatDate(snapshot.observed_at)} · {snapshot.is_complete ? 'COMPLETE SOURCE SNAPSHOT' : 'INCOMPLETE SOURCE SNAPSHOT'}</Text>
                <Text style={styles.muted}>{snapshot.alert_count} reported alerts · {countStatus('newly_appearing')} newly appearing · {countStatus('recurring')} recurring · {countStatus('no_longer_reported')} no longer reported</Text>
                <Text style={styles.muted}>High {safe(snapshot.high_count, '0')} · nominal {safe(snapshot.nominal_count, '0')} · low {safe(snapshot.low_count, '0')} · unknown {safe(snapshot.unknown_count, '0')}</Text>
                <Text style={styles.muted}>Dataset {safe(snapshot.dataset_version)} · window {safe(snapshot.query_start_date)} to {safe(snapshot.query_end_date)}</Text>
                {snapshot.truncated_at_limit ? <Text style={styles.warning}>Source query reached the 1,000-record cap. Missing alerts are not classified as no longer reported.</Text> : null}
                {snapshot.comparison_status !== 'compared' ? <Text style={styles.muted}>No comparable prior complete snapshot was available; this is a baseline.</Text> : null}
              </View>
            </View>;
          })}
        </View>

        {['succeeded', 'completed'].includes(detail?.job?.status) ? <>
          <Text style={styles.sectionTitle}>FARM DISTURBANCE MAP</Text>
          <View style={styles.filterRow}>
            {['all', 'high', 'nominal', 'low'].map((value) => <Pressable key={value} onPress={() => setConfidenceFilter(value)} style={[styles.filterChip, confidenceFilter === value && styles.filterChipActive]}><Text style={[styles.filterText, confidenceFilter === value && styles.filterTextActive]}>{value.toUpperCase()}</Text></Pressable>)}
          </View>
          <View style={styles.filterRow}>
            {[['all', 'ALL TIME'], ['30', '30 DAYS'], ['90', '90 DAYS'], ['365', '1 YEAR']].map(([value, label]) => <Pressable key={value} onPress={() => setDateFilter(value)} style={[styles.filterChip, dateFilter === value && styles.filterChipActive]}><Text style={[styles.filterText, dateFilter === value && styles.filterTextActive]}>{label}</Text></Pressable>)}
          </View>
          <Text style={styles.muted}>Showing {filteredAlerts.length} of {alerts.length} current-assessment alerts. Clusters are a map display aid, not merged events or area measurements.</Text>
          {mapRegion ? <View style={styles.mapFrame}>
            <MapView style={StyleSheet.absoluteFill} initialRegion={mapRegion} onRegionChangeComplete={setMapViewport} mapType="none">
              <UrlTile urlTemplate="https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg" maximumZ={15} />
              {boundary.length >= 3 ? <Polygon coordinates={boundary} strokeColor={palette.neon} fillColor={palette.neon + '24'} strokeWidth={2} /> : null}
              {clusteredAlerts.map((cluster) => cluster.points.length === 1 ? (
                <Marker key={cluster.key} coordinate={cluster.coordinate} pinColor="#e14c4c"
                  title={'GLAD ' + String(cluster.points[0].umd_glad_landsat_alerts__confidence || 'unknown') + ' confidence'}
                  description={formatDate(cluster.points[0].umd_glad_landsat_alerts__date)} />
              ) : (
                <Marker key={cluster.key} coordinate={cluster.coordinate} anchor={{ x: 0.5, y: 0.5 }}>
                  <View style={styles.clusterMarker}><Text style={styles.clusterText}>{cluster.points.length}</Text></View>
                </Marker>
              ))}
            </MapView>
            <View style={styles.mapLegend}><View style={styles.legendDot} /><Text style={styles.legendText}>GLAD disturbance alert</Text><View style={styles.boundaryDot} /><Text style={styles.legendText}>Farm boundary</Text></View>
          </View> : <View style={styles.card}><Text style={styles.body}>No mapped farm boundary or alert coordinates are available in this assessment response.</Text></View>}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>EVIDENCE-BASED FARM SCREENING</Text>
            <Text style={styles.metricValue}>{riskAssessment.level}</Text>
            <Text style={styles.body}>{riskAssessment.reason}</Text>
            <Text style={styles.muted}>High: {riskAssessment.high} · Nominal: {riskAssessment.nominal} · Low: {riskAssessment.low} · Unknown: {riskAssessment.unknown} · Returned: {riskAssessment.returned}</Text>
            <Text style={styles.muted}>Uses GLAD confidence counts and evidence completeness only. No NDVI threshold or probability score is applied.</Text>
          </View>
          <View style={styles.metricGrid}>
            <View style={styles.metric}><Text style={styles.metricValue}>{safe(glad.returned_alert_count ?? glad.alert_count_returned, '0')}</Text><Text style={styles.metricLabel}>ALERTS RETURNED</Text></View>
            <View style={styles.metric}><Text style={styles.metricValue}>{safe(glad.returned_alert_area_ha ?? glad.alert_area_ha_returned)}</Text><Text style={styles.metricLabel}>RETURNED AREA (HA)</Text></View>
            <View style={styles.metric}><Text style={styles.metricValue}>{safe(glad.confidence_counts?.high, '0')}</Text><Text style={styles.metricLabel}>HIGH CONFIDENCE</Text></View>
          </View>

          <Text style={styles.sectionTitle}>HISTORICAL VEGETATION COMPARISON</Text>
          <View style={styles.card}>
            <View style={styles.comparisonRow}><Text style={styles.body}>Baseline NDVI</Text><Text style={styles.metricValue}>{safe(forest.baseline?.mean_ndvi)}</Text></View>
            <View style={styles.comparisonRow}><Text style={styles.body}>Recent NDVI</Text><Text style={styles.metricValue}>{safe(forest.recent?.mean_ndvi)}</Text></View>
            <View style={styles.comparisonRow}><Text style={styles.body}>NDVI change</Text><Text style={styles.metricValue}>{safe(forest.ndvi_change)}</Text></View>
            <Text style={styles.muted}>Baseline: {safe(forest.baseline?.date_from)} to {safe(forest.baseline?.date_to)}</Text>
            <Text style={styles.muted}>Recent: {safe(forest.recent?.date_from)} to {safe(forest.recent?.date_to)}</Text>
            <Text style={styles.muted}>Valid pixels — baseline: {safe(forest.baseline?.valid_pixel_percentage)}%; recent: {safe(forest.recent?.valid_pixel_percentage)}%.</Text>
          </View>

          <Text style={styles.sectionTitle}>ALERT REGISTER ({filteredAlerts.length})</Text>
          {filteredAlerts.slice(0, 100).map((alert, index) => <View key={index} style={styles.alertRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.alertTitle}>{formatDate(alert.umd_glad_landsat_alerts__date)} · {safe(alert.umd_glad_landsat_alerts__confidence)} confidence</Text>
              <Text style={styles.muted}>{safe(alert.latitude)}, {safe(alert.longitude)} · {safe(alert.area__ha)} ha</Text>
            </View>
            <Text style={styles.alertIntensity}>{safe(alert.umd_glad_dist_alerts__intensity, '—')}</Text>
          </View>)}
          {filteredAlerts.length > 100 ? <Text style={styles.muted}>Showing first 100 of {filteredAlerts.length} filtered alert records.</Text> : null}



          <View style={styles.card}>
            <Text style={styles.sectionTitle}>EVIDENCE PROVENANCE</Text>
            <Text style={styles.body}>GLAD dataset: {safe(glad.dataset || result.glad_disturbance?.dataset)} / {safe(glad.dataset_version || result.glad_disturbance?.dataset_version)}</Text>
            <Text style={styles.body}>Sentinel-2 evidence: {safe(sentinelEvidence?.source_name)}</Text>
            <Text style={styles.body}>Quality: {safe(detail.result?.quality_status)}</Text>
            <Text style={styles.body}>Evidence records: {evidence.length}</Text>
            {(glad.truncated_at_limit ?? result.glad_disturbance?.truncated_at_limit) ? <Text style={styles.warning}>Alert query reached its 1,000-record cap. Returned area/counts are incomplete.</Text> : null}
            <Text style={styles.muted}>Evidence hashes and source metadata are stored with the completed job.</Text>
          </View>
          <Pressable disabled={reportBusy} onPress={exportReport} style={styles.secondaryButton}>
            {reportBusy ? <ActivityIndicator color={palette.neon} /> : <Text style={styles.secondaryText}>EXPORT PDF EVIDENCE REPORT</Text>}
          </Pressable>
        </> : null}
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  root: { flex: 1, backgroundColor: p.obsidian },
  content: { padding: 18, paddingTop: 56, paddingBottom: 52 },
  back: { color: p.textMuted, fontSize: 11, fontWeight: '900', marginBottom: 20 },
  kicker: { color: p.neon, fontSize: 9, fontWeight: '900', letterSpacing: 1.8 },
  title: { color: p.text, fontSize: 29, fontWeight: '900', marginTop: 7 },
  subtitle: { color: p.textMuted, fontSize: 12, lineHeight: 19, marginTop: 7, marginBottom: 18 },
  notice: { padding: 14, borderRadius: 13, borderWidth: 1, borderColor: p.warning, backgroundColor: p.surface, marginBottom: 20 },
  noticeTitle: { color: p.warning, fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
  body: { color: p.text, fontSize: 11, lineHeight: 18, marginTop: 7 },
  muted: { color: p.textMuted, fontSize: 10, lineHeight: 16, marginTop: 5 },
  sectionTitle: { color: p.text, fontSize: 12, fontWeight: '900', letterSpacing: 1.1, marginTop: 18, marginBottom: 9 },
  farmChoice: { flexDirection: 'row', alignItems: 'center', padding: 13, borderRadius: 12, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface, marginBottom: 8 },
  farmChoiceActive: { borderColor: p.neon, backgroundColor: p.neonSoft },
  farmName: { color: p.text, fontSize: 12, fontWeight: '800' },
  selectMark: { color: p.neon, fontSize: 8, fontWeight: '900', letterSpacing: 0.7 },
  primaryButton: { backgroundColor: p.neon, borderRadius: 11, padding: 15, alignItems: 'center', marginTop: 14 },
  primaryText: { color: '#06140d', fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  disabled: { opacity: 0.45 },
  errorBox: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.danger, padding: 12, borderRadius: 10, marginTop: 12 },
  errorText: { color: p.danger, fontSize: 11, lineHeight: 17 },
  link: { color: p.neon, fontSize: 10, fontWeight: '900', marginTop: 9 },
  card: { backgroundColor: p.surface, borderColor: p.border, borderWidth: 1, borderRadius: 14, padding: 14, marginTop: 12 },
  mapFrame: { height: 280, borderRadius: 15, overflow: 'hidden', borderWidth: 1, borderColor: p.border, marginTop: 4 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 7 },
  filterChip: { paddingVertical: 7, paddingHorizontal: 10, borderRadius: 20, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
  filterChipActive: { borderColor: p.neon, backgroundColor: p.neonSoft },
  filterText: { color: p.textMuted, fontSize: 8, fontWeight: '800' },
  filterTextActive: { color: p.neon },
  clusterMarker: { minWidth: 32, height: 32, borderRadius: 16, paddingHorizontal: 7, backgroundColor: '#b92f35', borderWidth: 2, borderColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  clusterText: { color: '#ffffff', fontSize: 11, fontWeight: '900' },
  historyRow: { flexDirection: 'row', paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: p.border },
  mapLegend: { position: 'absolute', bottom: 9, left: 9, right: 9, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: 'rgba(0,0,0,0.78)', borderRadius: 8, padding: 9 },
  legendDot: { width: 8, height: 8, borderRadius: 5, backgroundColor: '#e14c4c' },
  boundaryDot: { width: 8, height: 8, borderRadius: 5, backgroundColor: '#00ff88' },
  legendText: { color: '#fff', fontSize: 8 },
  metricGrid: { flexDirection: 'row', gap: 8, marginTop: 12 },
  metric: { flex: 1, backgroundColor: p.surface, borderRadius: 11, borderWidth: 1, borderColor: p.border, padding: 11 },
  metricValue: { color: p.neon, fontSize: 18, fontWeight: '900' },
  metricLabel: { color: p.textMuted, fontSize: 7, fontWeight: '900', marginTop: 5, letterSpacing: 0.4 },
  comparisonRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: p.border },
  alertRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: p.border },
  alertTitle: { color: p.text, fontSize: 10, fontWeight: '800' },
  alertIntensity: { color: p.warning, fontSize: 9, fontWeight: '900', marginLeft: 8 },
  warning: { color: p.warning, fontSize: 10, lineHeight: 16, marginTop: 8 },
  secondaryButton: { borderWidth: 1, borderColor: p.neon, borderRadius: 11, padding: 14, alignItems: 'center', marginTop: 14 },
  secondaryText: { color: p.neon, fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
});
