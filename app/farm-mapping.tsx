import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View, Text, StyleSheet, Pressable, Alert, ActivityIndicator, Modal, ScrollView, TextInput,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { WebView } from 'react-native-webview';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';
import {
  P, polygonArea, polygonPerimeter, polygonCentroid,
  validatePolygon, toGeoJSON, parseBoundary, haversineDistance,
} from '../src/utils/geo';
import { enqueueRpc } from '../src/utils/offlineQueue';

const DRAFT_KEY = (f: string) => `farm_boundary_draft_${f}`;
type MapType = 'satellite' | 'hybrid' | 'terrain' | 'standard';
type SyncStatus = 'live' | 'pending' | 'syncing' | 'failed';
type Mode = 'walk' | 'draw' | 'manual';
type SheetTab = 'boundary' | 'gps' | 'intelligence';

const MAP_MODES: { id: MapType; icon: string; label: string }[] = [
  { id: 'satellite', icon: '🛰️', label: 'Sat' },
  { id: 'hybrid',    icon: '🗺️', label: 'Hybrid' },
  { id: 'terrain',   icon: '⛰️', label: 'Terrain' },
  { id: 'standard',  icon: '📍', label: 'Street' },
];
const SYNC_COLORS: Record<SyncStatus, string> = { live: '#00ff88', pending: '#ffb300', syncing: '#3b82f6', failed: '#ff3b5c' };
const MODE_INFO: Record<Mode, { icon: string; label: string; hint: string }> = {
  walk:   { icon: '🚶', label: 'Walk',   hint: 'GPS auto-captures every 5m you move' },
  draw:   { icon: '✏️', label: 'Draw',   hint: 'Drag a finger on the map to trace the boundary' },
  manual: { icon: '📍', label: 'Manual', hint: 'Tap the map to add a vertex' },
};

// ─────────────────────────────────────────────────────────────
// Leaflet HTML — self-contained, loads ESRI + OSM tiles
// Bridges to RN via postMessage. No API key, no Google.
// ─────────────────────────────────────────────────────────────
const LEAFLET_HTML = `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  html, body, #map { height: 100%; margin: 0; padding: 0; background: #0a0f1a; }
  .leaflet-container { background: #0a0f1a; font-family: -apple-system, sans-serif; }
  .numbered-marker {
    background: #00ff88; color: #000; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-size: 11px; font-weight: 900; border: 2px solid #000;
    width: 26px; height: 26px; box-sizing: border-box;
    box-shadow: 0 2px 6px rgba(0,0,0,0.6);
  }
  .numbered-marker.remove { background: #ff3b5c; color: #fff; }
  .numbered-marker.locked { background: #3b82f6; color: #fff; }
</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  const RN = (msg) => window.ReactNativeWebView.postMessage(JSON.stringify(msg));

  const TILES = {
    satellite: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attribution: 'Tiles © Esri', maxZoom: 19
    },
    hybrid: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attribution: 'Tiles © Esri', maxZoom: 19,
      labels: 'https://stamen-tiles.a.ssl.fastly.net/toner-labels/{z}/{x}/{y}.png'
    },
    terrain: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}',
      attribution: 'Tiles © Esri', maxZoom: 13
    },
    standard: {
      url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '© OpenStreetMap', maxZoom: 19
    }
  };

  let map, tileLayer, labelLayer, polygon, userMarker;
  let markers = [];
  let currentMapType = null;
  let drawMode = false;
  let lastDrawPoint = null;
  let prevPointsKey = '';
  let prevUserKey = '';

  function setTiles(type) {
    const cfg = TILES[type] || TILES.satellite;
    if (tileLayer) map.removeLayer(tileLayer);
    if (labelLayer) { map.removeLayer(labelLayer); labelLayer = null; }
    tileLayer = L.tileLayer(cfg.url, { attribution: cfg.attribution, maxZoom: cfg.maxZoom }).addTo(map);
    if (cfg.labels) labelLayer = L.tileLayer(cfg.labels, { maxZoom: cfg.maxZoom, opacity: 0.9 }).addTo(map);
    currentMapType = type;
  }

  map = L.map('map', { zoomControl: false, attributionControl: false, preferCanvas: true })
    .setView([9.0765, 8.6753], 17);
  setTiles('satellite');

  map.on('click', (e) => RN({ type: 'tap', lat: e.latlng.lat, lng: e.latlng.lng }));
  map.on('mousedown touchstart', () => { if (drawMode) lastDrawPoint = null; });
  map.on('mousemove touchmove', (e) => {
    if (!drawMode) return;
    const { lat, lng } = e.latlng;
    if (lastDrawPoint) {
      const d = map.distance([lastDrawPoint.lat, lastDrawPoint.lng], [lat, lng]);
      if (d < 5) return;
    }
    lastDrawPoint = { lat, lng };
    RN({ type: 'drag', lat, lng });
  });
  map.on('mouseup touchend', () => { lastDrawPoint = null; });

  function rebuildMarkers(points, opts) {
    markers.forEach(m => map.removeLayer(m));
    markers = [];
    if (!points || !opts.showMarkers) return;
    points.forEach((p, i) => {
      const cls = opts.removeMode ? 'remove' : (opts.locked ? 'locked' : '');
      const icon = L.divIcon({
        className: '',
        html: '<div class="numbered-marker ' + cls + '">' + (i + 1) + '</div>',
        iconSize: [26, 26], iconAnchor: [13, 13]
      });
      const m = L.marker([p.lat, p.lng], { icon, draggable: !!opts.draggable }).addTo(map);
      m.on('dragend', (ev) => {
        const ll = ev.target.getLatLng();
        RN({ type: 'dragEnd', idx: i, lat: ll.lat, lng: ll.lng });
      });
      m.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        RN({ type: 'markerTap', idx: i });
      });
      markers.push(m);
    });
  }

  function rebuildPolygon(points, opts) {
    if (polygon) { map.removeLayer(polygon); polygon = null; }
    if (!points || points.length < 2 || !opts.showBoundary) return;
    const isComplete = points.length >= 3;
    polygon = L.polygon(points.map(p => [p.lat, p.lng]), {
      color: isComplete ? '#00ff88' : '#ffb300',
      fillColor: 'rgba(0,255,136,0.18)',
      fillOpacity: isComplete ? 1 : 0,
      weight: isComplete ? 3 : 2,
    }).addTo(map);
  }

  function rebuildUser(lat, lng, color) {
    if (userMarker) { map.removeLayer(userMarker); userMarker = null; }
    if (lat == null || lng == null) return;
    const icon = L.divIcon({
      className: '',
      html: '<div style="position:relative;width:26px;height:26px;">' +
            '<div style="position:absolute;inset:0;border-radius:50%;background:' + color + '40;border:2px solid ' + color + ';box-sizing:border-box;"></div>' +
            '<div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:10px;height:10px;border-radius:50%;background:' + color + ';"></div>' +
            '</div>',
      iconSize: [26, 26], iconAnchor: [13, 13]
    });
    userMarker = L.marker([lat, lng], { icon, interactive: false }).addTo(map);
  }

  function handleSync(msg) {
    const pointsKey = (msg.points || []).map(p => p.lat.toFixed(6) + ',' + p.lng.toFixed(6)).join('|') +
      '|' + msg.removeMode + '|' + msg.boundaryLocked + '|' + msg.showMarkers + '|' + msg.showBoundary + '|' + msg.draggable;
    if (pointsKey !== prevPointsKey) {
      rebuildMarkers(msg.points, msg);
      rebuildPolygon(msg.points, msg);
      prevPointsKey = pointsKey;
    }

    const userKey = msg.userLat + ',' + msg.userLng + ',' + msg.userColor;
    if (userKey !== prevUserKey) {
      rebuildUser(msg.userLat, msg.userLng, msg.userColor);
      prevUserKey = userKey;
    }

    if (msg.mapType !== currentMapType) setTiles(msg.mapType);

    if (msg.drawMode !== drawMode) { drawMode = msg.drawMode; lastDrawPoint = null; }

    if (msg.recenterLat != null && msg.recenterLng != null) {
      map.setView([msg.recenterLat, msg.recenterLng], msg.recenterZoom || map.getZoom(), { animate: true });
    }
    if (msg.zoomDelta) map.setZoom(map.getZoom() + msg.zoomDelta);
  }

  document.addEventListener('message', (e) => handleSync(JSON.parse(e.data)));
  window.addEventListener('message', (e) => handleSync(JSON.parse(e.data)));

  RN({ type: 'ready' });
</script>
</body>
</html>`;

function gpsTier(m: number | null) {
  if (m == null || !Number.isFinite(m) || m <= 0) return { color: '#8899a6', label: 'NO SIGNAL', short: '—', status: 'none' as const };
  if (m <= 10)   return { color: '#00ff88', label: 'EXCELLENT', short: `±${Math.round(m)}m`, status: 'good' as const };
  if (m <= 20)   return { color: '#ffb300', label: 'GOOD',      short: `±${Math.round(m)}m`, status: 'ok' as const };
  return           { color: '#ff3b5c', label: 'POOR',          short: `±${Math.round(m)}m`, status: 'poor' as const };
}

export default function FarmMapping() {
  const router = useRouter();
  const params = useLocalSearchParams<{ farmerId?: string; plotId?: string }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const user = useAuth((s: any) => s.user);
  // Standalone farmer mapping defaults to the signed-in farmer. Agent workflows
  // continue to pass an explicit farmerId and use their existing save path.
  const farmerId = params.farmerId || user?.id || null;
  const isOwnFarm = !!user?.id && farmerId === user.id;
  const webViewRef = useRef<any>(null);
  const hasCenteredRef = useRef(false);
  const [mapReady, setMapReady] = useState(false);

  // ─── Core boundary ───
  const [points, setPoints] = useState<P[]>([]);
  const [plotName, setPlotName] = useState('');
  const [plotId, setPlotId] = useState<string | null>(params.plotId || null);
  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [redoStack, setRedoStack] = useState<P[]>([]);
  const [mapType, setMapType] = useState<MapType>('satellite');
  const [mode, setMode] = useState<Mode>('manual');
  const [walkRunning, setWalkRunning] = useState(false);
  const [boundaryLocked, setBoundaryLocked] = useState(false);
  const [boundaryVisible, setBoundaryVisible] = useState(true);
  const [removeMode, setRemoveMode] = useState(false);
  const lastWalkRef = useRef<P | null>(null);

  // ─── Location ───
  const [liveLocation, setLiveLocation] = useState<{ latitude: number; longitude: number; accuracy: number | null; timestamp: number } | null>(null);
  const [locating, setLocating] = useState(true);
  const watchSubRef = useRef<Location.LocationSubscription | null>(null);
  const [accuracyHistory, setAccuracyHistory] = useState<number[]>([]);

  // ─── Persistence ───
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('live');
  const [savedSignature, setSavedSignature] = useState('');
  const [farmerCard, setFarmerCard] = useState<any>(null);
  const [overlap, setOverlap] = useState<any>(null);
  const [versions, setVersions] = useState<any[]>([]);

  // ─── UI state ───
  const [satOpen, setSatOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState<SheetTab>('boundary');
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);

  // ─── Derived ───
  const area = useMemo(() => polygonArea(points), [points]);
  const perimeter = useMemo(() => polygonPerimeter(points), [points]);
  const centroid = useMemo(() => polygonCentroid(points), [points]);
  const gps = useMemo(() => gpsTier(liveLocation?.accuracy ?? null), [liveLocation]);
  const areaUncertaintyHa = useMemo(() => (!liveLocation || liveLocation.accuracy == null || liveLocation.accuracy <= 0 || perimeter <= 0) ? null : (perimeter * liveLocation.accuracy) / 10000, [perimeter, liveLocation]);
  const signature = useMemo(() => JSON.stringify(points), [points]);
  const hasUnsaved = useMemo(() => signature !== savedSignature && points.length > 0, [signature, savedSignature, points.length]);

  const mappingStatus = useMemo(() => {
    if (points.length === 0) return 'Not started';
    if (points.length < 3) return 'In progress';
    if (!hasUnsaved) return 'Complete';
    return 'Ready to save';
  }, [points.length, hasUnsaved]);

  // ─── Network ───
  useEffect(() => {
    const unsub = NetInfo.addEventListener(state => {
      const connected = !!state.isConnected;
      setIsOnline(connected);
      if (!connected) setSyncStatus('pending');
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (saving) return;
    if (!isOnline) setSyncStatus('pending');
    else if (hasUnsaved) setSyncStatus('pending');
    else setSyncStatus('live');
  }, [hasUnsaved, isOnline, saving]);

  // ─── Farmer card + saved boundary + draft ───
  useEffect(() => {
    (async () => {
      if (!farmerId) { setLoading(false); return; }
      try {
        const { data } = await supabase.rpc('get_farmer_card', { p_farmer_id: farmerId });
        if (data) setFarmerCard(data);
      } catch {}
      try {
        let savedBoundary: any = null;
        if (plotId) {
          const { data, error } = await supabase.from('farm_plots')
            .select('id, polygon, plot_name').eq('id', plotId).maybeSingle();
          if (error) throw error;
          savedBoundary = data?.polygon;
          if (data?.plot_name) setPlotName(data.plot_name);
        } else {
          const { data, error } = await supabase.rpc('get_farm_polygon', { p_farmer_id: farmerId });
          if (error) throw error;
          savedBoundary = data?.geojson;
        }
        if (savedBoundary) {
          const parsed = parseBoundary(savedBoundary);
          if (parsed.length > 0) { setPoints(parsed); setSavedSignature(JSON.stringify(parsed)); }
        }
      } catch (e) { console.warn('Could not load saved farm boundary:', e); }
      try {
        const raw = await AsyncStorage.getItem(DRAFT_KEY(farmerId));
        if (raw) {
          const draft = parseBoundary(raw);
          if (draft.length > 0) {
            Alert.alert('Restore draft?', `${draft.length} points from earlier.`, [
              { text: 'Discard', style: 'destructive', onPress: () => AsyncStorage.removeItem(DRAFT_KEY(farmerId!)) },
              { text: 'Restore', onPress: () => setPoints(draft) },
            ]);
          }
        }
      } catch {}
      setLoading(false);
    })();
  }, [farmerId, plotId]);

  // ─── GPS watch ───
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== 'granted') { Alert.alert('Location needed'); setLocating(false); return; }
        const first = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        if (cancelled) return;
        setLiveLocation({ latitude: first.coords.latitude, longitude: first.coords.longitude, accuracy: first.coords.accuracy ?? null, timestamp: Date.now() });
        const sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: 2000, distanceInterval: 1 },
          (loc) => {
            if (cancelled) return;
            const acc = loc.coords.accuracy;
            setLiveLocation({ latitude: loc.coords.latitude, longitude: loc.coords.longitude, accuracy: acc ?? null, timestamp: Date.now() });
            if (acc != null && acc > 0 && Number.isFinite(acc)) setAccuracyHistory(prev => [...prev, acc].slice(-30));
          },
        );
        watchSubRef.current = sub;
      } catch (e: any) { console.warn('GPS error:', e); }
      finally { if (!cancelled) setLocating(false); }
    })();
    return () => { cancelled = true; watchSubRef.current?.remove(); watchSubRef.current = null; };
  }, []);

  // ─── WALK auto-capture ───
  useEffect(() => {
    if (mode !== 'walk' || !walkRunning || !liveLocation || boundaryLocked) return;
    if (lastWalkRef.current) {
      const d = haversineDistance(lastWalkRef.current, liveLocation as any);
      if (d < 5) return;
    }
    const coord = { latitude: liveLocation.latitude, longitude: liveLocation.longitude };
    setPoints(prev => [...prev, coord]);
    lastWalkRef.current = coord;
  }, [liveLocation, mode, walkRunning, boundaryLocked]);

  // ─── Draft autosave ───
  useEffect(() => {
    if (!farmerId || points.length === 0) return;
    const t = setTimeout(() => {
      AsyncStorage.setItem(DRAFT_KEY(farmerId!), JSON.stringify(points)).catch(() => {});
    }, 1000);
    return () => clearTimeout(t);
  }, [points, farmerId]);

  // ─── Sync state → WebView ───
  const syncMap = useCallback((opts?: { recenter?: boolean; zoomDelta?: number }) => {
    if (!mapReady || !webViewRef.current) return;
    const shouldCenterNow = opts?.recenter || (!hasCenteredRef.current && liveLocation);
    webViewRef.current.postMessage(JSON.stringify({
      points: points.map(p => ({ lat: p.latitude, lng: p.longitude })),
      removeMode,
      boundaryLocked,
      showMarkers: true,
      showBoundary: boundaryVisible,
      draggable: mode === 'manual' && !removeMode && !boundaryLocked,
      mapType,
      drawMode: mode === 'draw',
      userLat: liveLocation?.latitude ?? null,
      userLng: liveLocation?.longitude ?? null,
      userColor: gps.color,
      recenterLat: shouldCenterNow ? liveLocation?.latitude ?? null : null,
      recenterLng: shouldCenterNow ? liveLocation?.longitude ?? null : null,
      recenterZoom: 17,
      zoomDelta: opts?.zoomDelta ?? 0,
    }));
    if (shouldCenterNow) hasCenteredRef.current = true;
  }, [mapReady, points, removeMode, boundaryLocked, boundaryVisible, mode, mapType, liveLocation, gps.color]);

  useEffect(() => { syncMap(); }, [syncMap]);

  // ─── Handlers ───
  const pushPoint = useCallback((coord: P) => {
    if (boundaryLocked) return;
    setPoints(prev => [...prev, coord]);
    setRedoStack([]);
  }, [boundaryLocked]);

  const removePoint = useCallback((idx: number) => {
    if (boundaryLocked) return;
    Alert.alert(`Remove point ${idx + 1}?`, '', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => {
        setPoints(prev => prev.filter((_, i) => i !== idx));
        setRemoveMode(false);
      }},
    ]);
  }, [boundaryLocked]);

  const onWebViewMessage = useCallback((event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'ready') { setMapReady(true); return; }
      if (msg.type === 'tap' && mode === 'manual' && !removeMode && !boundaryLocked) {
        pushPoint({ latitude: msg.lat, longitude: msg.lng });
        return;
      }
      if (msg.type === 'drag' && mode === 'draw' && !boundaryLocked) {
        pushPoint({ latitude: msg.lat, longitude: msg.lng });
        return;
      }
      if (msg.type === 'dragEnd' && mode === 'manual' && !boundaryLocked) {
        setPoints(prev => prev.map((pt, i) => i === msg.idx ? { latitude: msg.lat, longitude: msg.lng } : pt));
        return;
      }
      if (msg.type === 'markerTap' && removeMode) {
        removePoint(msg.idx);
        return;
      }
    } catch (e) { console.warn('map message parse error', e); }
  }, [mode, removeMode, boundaryLocked, pushPoint, removePoint]);

  const addAtMe = () => {
    if (!liveLocation) return Alert.alert('Waiting for GPS');
    if (liveLocation.accuracy == null || liveLocation.accuracy <= 0 || liveLocation.accuracy > 20) {
      Alert.alert('Poor GPS', `${gps.short}. Continue?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Continue', onPress: () => pushPoint({ latitude: liveLocation.latitude, longitude: liveLocation.longitude }) },
      ]);
      return;
    }
    pushPoint({ latitude: liveLocation.latitude, longitude: liveLocation.longitude });
  };

  const undo = () => {
    if (!points.length || boundaryLocked) return;
    const last = points[points.length - 1];
    setPoints(prev => prev.slice(0, -1));
    setRedoStack(prev => [...prev, last]);
  };

  const redo = () => {
    if (!redoStack.length || boundaryLocked) return;
    const c = redoStack[redoStack.length - 1];
    setRedoStack(prev => prev.slice(0, -1));
    setPoints(prev => [...prev, c]);
  };

  const clearAll = () => {
    if (boundaryLocked) return;
    Alert.alert('Clear boundary?', 'Removes every point.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => {
        setPoints([]); setRedoStack([]);
        if (farmerId) AsyncStorage.removeItem(DRAFT_KEY(farmerId));
      }},
    ]);
  };

  const closePolygon = () => {
    if (points.length < 3) return Alert.alert('Need 3+ points');
    const gap = haversineDistance(points[0], points[points.length - 1]);
    if (gap < 2) return Alert.alert('Already closed');
    setPoints(prev => { const c = [...prev]; c[c.length - 1] = prev[0]; return c; });
  };

  const saveDraft = async () => {
    if (!farmerId) return;
    await AsyncStorage.setItem(DRAFT_KEY(farmerId), JSON.stringify(points));
    Alert.alert('Draft saved');
  };

  const checkOverlap = async (poly: P[]) => {
    if (poly.length < 3 || !farmerId) return;
    try {
      const geojson = toGeoJSON(poly);
      if (!geojson) return;
      const { data } = await supabase.rpc('check_polygon_overlap', { p_farmer_id: farmerId, p_polygon: geojson });
      setOverlap(data);
    } catch { setOverlap(null); }
  };

  const loadVersions = async () => {
    if (!farmerId) return;
    try {
      const { data } = await supabase.rpc('get_farm_polygon_versions', { p_farmer_id: farmerId });
      if (Array.isArray(data)) setVersions(data);
    } catch {}
  };

  const buildReport = () => {
    const errors: string[] = [];
    const warnings: string[] = [];
    if (points.length < 3) errors.push(`Only ${points.length} points — need at least 3`);
    else { const v = validatePolygon(points); if (v) errors.push(v); }
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        if (haversineDistance(points[i], points[j]) < 0.5) warnings.push(`Points ${i + 1} & ${j + 1} within 0.5m`);
      }
    }
    if (!liveLocation) warnings.push('No live GPS — manual placement only');
    else if (liveLocation.accuracy == null || liveLocation.accuracy <= 0 || liveLocation.accuracy > 20) warnings.push(`GPS ${gps.short} — accuracy is unavailable or worse than 20m`);
    for (const p of points) {
      if (!Number.isFinite(p.latitude) || !Number.isFinite(p.longitude) || Math.abs(p.latitude) > 90 || Math.abs(p.longitude) > 180) {
        errors.push('Invalid coordinate'); break;
      }
    }
    const closingGap = points.length >= 3 ? haversineDistance(points[0], points[points.length - 1]) : 0;
    return { valid: errors.length === 0, errors, warnings, area, perimeter, vertices: points.length, centroid, closingGap, gpsStatus: gps.status, gpsShort: gps.short };
  };

  const doSave = async () => {
    if (!farmerId) return;
    setSaving(true); setSyncStatus('syncing');
    try {
      const geojson = toGeoJSON(points);
      if (!geojson) throw new Error('Could not build polygon');
      await checkOverlap(points);
      const saveArgs = {
        p_plot_id: plotId,
        p_farmer_id: farmerId,
        p_plot_name: plotName.trim() || `Farm ${new Date().toLocaleDateString()}`,
        p_polygon: geojson,
        p_crop: null,
      };
      let savedResult: any = null;
      try {
        const { data, error } = await supabase.rpc('gaia_save_farm_plot', saveArgs);
        if (error) throw error;
        savedResult = data;
      } catch (e: any) {
        const isNetwork = /network|fetch|Failed|timeout|offline/i.test(e.message || '');
        if (isNetwork) {
          await enqueueRpc('gaia_save_farm_plot', saveArgs);
          await AsyncStorage.removeItem(DRAFT_KEY(farmerId));
          setVerifyOpen(false); setSyncStatus('pending');
          Alert.alert('Saved offline', 'Your boundary is queued and will sync when connectivity returns.');
          router.back();
          return;
        }
        throw e;
      }
      if (!savedResult?.plot_id || !savedResult?.farm_id) {
        throw new Error('The server did not return the saved farm and plot identifiers.');
      }
      setPlotId(savedResult.plot_id);
      await AsyncStorage.removeItem(DRAFT_KEY(farmerId));
      setSavedSignature(JSON.stringify(points));
      setVerifyOpen(false); setSyncStatus('live');
      Alert.alert('Farm boundary saved', `${Number(savedResult.area_hectares || area).toFixed(2)} ha · ${Number(savedResult.perimeter_m || perimeter).toFixed(0)} m · ${points.length} vertices`,
        [{ text: 'OPEN SATELLITE INTELLIGENCE', onPress: () => {
          if (isOwnFarm) router.replace({ pathname: '/satellite-intelligence', params: { plotId: savedResult.plot_id, farmId: savedResult.farm_id } } as any);
          else router.back();
        }}]);
    } catch (e: any) {
      setSyncStatus('failed'); Alert.alert('Save failed', e.message);
    } finally { setSaving(false); }
  };

  const recenter = () => { if (liveLocation) syncMap({ recenter: true }); };
  const zoomIn = () => syncMap({ zoomDelta: 1 });
  const zoomOut = () => syncMap({ zoomDelta: -1 });

  const handleBack = () => {
    if (hasUnsaved) {
      Alert.alert('Unsaved boundary', 'Leave without saving?', [
        { text: 'Stay', style: 'cancel' },
        { text: 'Leave', style: 'destructive', onPress: () => router.back() },
      ]);
    } else router.back();
  };

  if (loading) return <View style={styles.center}><ActivityIndicator color={palette.neon} size="large" /></View>;

  const report = verifyOpen ? buildReport() : null;
  const farmName = isOwnFarm ? 'My Farm Boundary' : (farmerCard?.unique_farmer_id ? `Farm ${farmerCard.unique_farmer_id.slice(-6)}` : 'Farm Boundary');
  const farmerName = isOwnFarm ? 'My Farm' : (farmerCard?.full_name || 'Farmer');

  return (
    <View style={styles.container}>
      {/* HEADER */}
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Pressable onPress={handleBack} hitSlop={10}><Text style={styles.backBtn}>‹</Text></Pressable>
          <View style={{ flex: 1, marginLeft: 8 }}>
            <Text style={styles.farmName} numberOfLines={1}>{farmName}</Text>
            <Text style={styles.farmerName} numberOfLines={1}>Farmer: {farmerName}</Text>
          </View>
          <View style={styles.headerRight}>
            <View style={[styles.gpsPill, { borderColor: gps.color }]}>
              <View style={[styles.dot, { backgroundColor: gps.color }]} />
              <Text style={[styles.gpsPillTxt, { color: gps.color }]}>{gps.short}</Text>
            </View>
            <Pressable onPress={() => setSettingsOpen(true)} style={styles.settingsBtn} hitSlop={6}>
              <Text style={styles.settingsIcon}>⚙</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* MAP — WebView + Leaflet */}
      <View style={styles.mapArea}>
        <WebView
          ref={webViewRef}
          source={{ html: LEAFLET_HTML }}
          style={StyleSheet.absoluteFill}
          onMessage={onWebViewMessage}
          javaScriptEnabled
          domStorageEnabled
          originWhitelist={['*']}
          mixedContentMode="always"
          androidLayerType="hardware"
          cacheEnabled
          setSupportMultipleWindows={false}
        />

        {/* INTELLIGENCE CARD */}
        <View style={styles.intelCard} pointerEvents="box-none">
          <View style={styles.intelRow}>
            <View style={styles.intelCell}><Text style={styles.intelVal}>{area > 0 ? area.toFixed(2) : '0.00'}</Text><Text style={styles.intelLbl}>HECTARES</Text></View>
            <View style={styles.intelDivider} />
            <View style={styles.intelCell}><Text style={styles.intelVal}>{points.length}</Text><Text style={styles.intelLbl}>POINTS</Text></View>
            <View style={styles.intelDivider} />
            <View style={styles.intelCell}><Text style={[styles.intelVal, { color: gps.color }]}>{gps.short}</Text><Text style={styles.intelLbl}>ACCURACY</Text></View>
          </View>
          <View style={styles.intelMeta}>
            <Text style={styles.intelMetaTxt}>{mappingStatus}</Text>
            <Text style={styles.intelMetaDot}>·</Text>
            <View style={[styles.dot, { backgroundColor: SYNC_COLORS[syncStatus], width: 5, height: 5 }]} />
            <Text style={[styles.intelMetaTxt, { color: SYNC_COLORS[syncStatus] }]}>
              {syncStatus === 'live' ? 'Synced' : syncStatus === 'pending' ? 'Offline' : syncStatus === 'syncing' ? 'Syncing' : 'Failed'}
            </Text>
            <Text style={styles.attribTxt}>· © Esri</Text>
          </View>
        </View>

        {/* CONTROLS */}
        <View style={styles.ctrlRail}>
          <Pressable onPress={() => setSatOpen(v => !v)} style={styles.ctrlBtn}>
            <Text style={styles.ctrlIcon}>{MAP_MODES.find(m => m.id === mapType)?.icon}</Text>
          </Pressable>
          <Pressable onPress={recenter} style={styles.ctrlBtn}><Text style={styles.ctrlIcon}>◎</Text></Pressable>
          <Pressable onPress={zoomIn} style={styles.ctrlBtn}><Text style={styles.ctrlIcon}>＋</Text></Pressable>
          <Pressable onPress={zoomOut} style={styles.ctrlBtn}><Text style={styles.ctrlIcon}>－</Text></Pressable>
          <Pressable onPress={() => setBoundaryVisible(v => !v)} style={[styles.ctrlBtn, !boundaryVisible && styles.ctrlBtnOff]}>
            <Text style={styles.ctrlIcon}>{boundaryVisible ? '👁' : '◌'}</Text>
          </Pressable>
        </View>

        {satOpen ? (
          <View style={styles.satMenu}>
            {MAP_MODES.map(m => (
              <Pressable key={m.id} onPress={() => { setMapType(m.id); setSatOpen(false); }}
                style={[styles.satItem, mapType === m.id && { backgroundColor: 'rgba(0,255,136,0.15)' }]}>
                <Text style={styles.satItemIcon}>{m.icon}</Text>
                <Text style={[styles.satItemLbl, mapType === m.id && { color: '#00ff88' }]}>{m.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {/* MODE SELECTOR */}
        <View style={styles.modeFloat}>
          {(['walk', 'draw', 'manual'] as Mode[]).map(m => (
            <Pressable key={m} onPress={() => {
              setMode(m); setRemoveMode(false);
              if (m !== 'walk') { setWalkRunning(false); lastWalkRef.current = null; }
            }} style={[styles.modeBtn, mode === m && styles.modeBtnOn]}>
              <Text style={styles.modeIcon}>{MODE_INFO[m].icon}</Text>
              <Text style={[styles.modeLbl, mode === m && { color: '#000' }]}>{MODE_INFO[m].label}</Text>
            </Pressable>
          ))}
        </View>

        {mode === 'walk' ? (
          <Pressable onPress={() => { setWalkRunning(r => !r); lastWalkRef.current = null; }}
            style={[styles.walkCta, walkRunning && { backgroundColor: '#ff3b5c' }]}>
            <Text style={[styles.walkCtaTxt, walkRunning && { color: '#fff' }]}>
              {walkRunning ? '⏸ STOP WALK' : '▶ START WALK'}
            </Text>
          </Pressable>
        ) : mode === 'manual' ? (
          <Pressable onPress={addAtMe} style={styles.atMeBtn}>
            <Text style={styles.atMeTxt}>＋ ADD AT ME</Text>
          </Pressable>
        ) : null}

        {removeMode ? (
          <View style={styles.removeBanner}>
            <Text style={styles.removeBannerTxt}>Tap a marker to remove · tap EDIT again to exit</Text>
          </View>
        ) : null}

        {!liveLocation && locating ? (
          <View style={styles.gpsOverlay}><ActivityIndicator color={palette.neon} /><Text style={styles.gpsOverlayTxt}>Acquiring GPS…</Text></View>
        ) : null}

        {/* BOTTOM SHEET */}
        <View style={[styles.sheet, { height: sheetExpanded ? 280 : 56 }]}>
          <Pressable onPress={() => setSheetExpanded(v => !v)} style={styles.sheetHandle}>
            <View style={styles.sheetHandleBar} />
          </Pressable>
          <View style={styles.sheetTabs}>
            {(['boundary', 'gps', 'intelligence'] as SheetTab[]).map(t => (
              <Pressable key={t} onPress={() => { setSheetTab(t); if (!sheetExpanded) setSheetExpanded(true); }}
                style={[styles.sheetTab, sheetTab === t && styles.sheetTabOn]}>
                <Text style={[styles.sheetTabTxt, sheetTab === t && { color: '#000' }]}>
                  {t === 'boundary' ? 'BOUNDARY' : t === 'gps' ? 'GPS' : 'INTEL'}
                </Text>
              </Pressable>
            ))}
          </View>
          {sheetExpanded ? (
            <ScrollView style={styles.sheetBody} contentContainerStyle={{ padding: 12, paddingBottom: 24 }}>
              {sheetTab === 'boundary' ? (
                <View style={styles.actionGrid}>
                  <ActionBtn icon="📍" label="Add point" onPress={addAtMe} disabled={!liveLocation || boundaryLocked} styles={styles} />
                  <ActionBtn icon="↶" label="Undo" onPress={undo} disabled={!points.length || boundaryLocked} styles={styles} />
                  <ActionBtn icon="↷" label="Redo" onPress={redo} disabled={!redoStack.length || boundaryLocked} styles={styles} />
                  <ActionBtn icon="✏️" label={removeMode ? 'Cancel remove' : 'Remove point'} onPress={() => setRemoveMode(m => !m)} active={removeMode} disabled={!points.length || boundaryLocked} styles={styles} />
                  <ActionBtn icon="🔗" label="Close boundary" onPress={closePolygon} disabled={points.length < 3 || boundaryLocked} styles={styles} />
                  <ActionBtn icon="🗑️" label="Clear boundary" onPress={clearAll} disabled={!points.length || boundaryLocked} styles={styles} danger />
                  <ActionBtn icon="💾" label="Save draft" onPress={saveDraft} disabled={!points.length} styles={styles} />
                  <ActionBtn icon={boundaryLocked ? '🔓' : '🔒'} label={boundaryLocked ? 'Unlock' : 'Lock'} onPress={() => setBoundaryLocked(l => !l)} active={boundaryLocked} styles={styles} />
                </View>
              ) : null}
              {sheetTab === 'gps' ? (
                <>
                  <ConsoleRow label="Accuracy" value={gps.short} color={gps.color} />
                  <ConsoleRow label="Signal" value={gps.label} color={gps.color} />
                  <ConsoleRow label="Latitude" value={liveLocation ? liveLocation.latitude.toFixed(6) : '—'} mono />
                  <ConsoleRow label="Longitude" value={liveLocation ? liveLocation.longitude.toFixed(6) : '—'} mono />
                  <ConsoleRow label="Vertices" value={String(points.length)} />
                  <ConsoleRow label="Perimeter" value={`${perimeter.toFixed(1)} m`} />
                  <ConsoleRow label="Uncertainty" value={areaUncertaintyHa != null ? `±${areaUncertaintyHa.toFixed(2)} ha` : '—'} color={areaUncertaintyHa != null && areaUncertaintyHa > area * 0.15 ? '#ffb300' : '#00ff88'} />
                  <Text style={styles.sectionLbl}>ACCURACY HISTORY (last {accuracyHistory.length})</Text>
                  <View style={styles.sparkRow}>
                    {accuracyHistory.length === 0 ? <Text style={styles.hint}>Waiting…</Text> :
                      accuracyHistory.map((a, i) => {
                        const pct = Math.max(8, Math.min(100, (a / 30) * 100));
                        const c = a <= 10 ? '#00ff88' : a <= 20 ? '#ffb300' : '#ff3b5c';
                        return <View key={i} style={{ flex: 1, height: `${pct}%`, backgroundColor: c, borderRadius: 1, minHeight: 3 }} />;
                      })}
                  </View>
                </>
              ) : null}
              {sheetTab === 'intelligence' ? (
                <>
                  <ConsoleRow label="Area" value={`${area.toFixed(3)} ha · ${(area * 2.471).toFixed(2)} ac`} />
                  <ConsoleRow label="Perimeter" value={`${perimeter.toFixed(1)} m`} />
                  <ConsoleRow label="Centroid" value={points.length >= 3 ? `${centroid.latitude.toFixed(5)}, ${centroid.longitude.toFixed(5)}` : '—'} mono />
                  <ConsoleRow label="Validity" value={validatePolygon(points) ? `❌ ${validatePolygon(points)}` : points.length >= 3 ? '✅ Valid' : '⏳ Need 3+ points'} color={validatePolygon(points) ? '#ff3b5c' : points.length >= 3 ? '#00ff88' : '#8899a6'} />
                  {overlap?.has_overlap ? (
                    <View style={styles.warnBox}>
                      <Text style={styles.warnTxt}>⚠ Overlaps with {overlap.count} other farm(s)</Text>
                    </View>
                  ) : null}
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                    <Pressable onPress={() => checkOverlap(points)} style={[styles.miniBtn, { flex: 1 }]}>
                      <Text style={styles.miniBtnTxt}>CHECK OVERLAP</Text>
                    </Pressable>
                    <Pressable onPress={async () => { await loadVersions(); setVersionsOpen(true); }} style={[styles.miniBtn, { flex: 1 }]}>
                      <Text style={styles.miniBtnTxt}>HISTORY</Text>
                    </Pressable>
                  </View>
                  <ConsoleRow label="Last NDVI" value={farmerCard?.last_ndvi != null ? Number(farmerCard.last_ndvi).toFixed(2) : '—'} />
                </>
              ) : null}
            </ScrollView>
          ) : null}
        </View>
      </View>

      {/* FOOTER */}
      <View style={styles.footer}>
        <Pressable
          onPress={() => {
            const r = buildReport();
            if (r.errors.length > 0) return Alert.alert('Cannot save', r.errors.join('\n'));
            setVerifyOpen(true);
          }}
          disabled={saving || points.length < 3 || boundaryLocked}
          style={[styles.saveCta, (saving || points.length < 3 || boundaryLocked) && { opacity: 0.5 }]}>
          {saving ? <ActivityIndicator color="#000" /> :
            <Text style={styles.saveCtaTxt}>
              {boundaryLocked ? '🔒 BOUNDARY LOCKED' :
               points.length < 3 ? `ADD ${3 - points.length} MORE POINT${3 - points.length > 1 ? 'S' : ''}` :
               `SAVE FARM BOUNDARY (${area.toFixed(2)} ha)`}
            </Text>}
        </Pressable>
      </View>

      {/* SETTINGS MODAL */}
      <Modal visible={settingsOpen} transparent animationType="fade" onRequestClose={() => setSettingsOpen(false)}>
        <Pressable style={styles.modalBg} onPress={() => setSettingsOpen(false)}>
          <View style={styles.settingsCard}>
            <Text style={styles.settingsTitle}>Settings</Text>
            <Pressable onPress={() => { setSettingsOpen(false); clearAll(); }} style={styles.settingsItem}>
              <Text style={styles.settingsItemTxt}>🗑️ Clear boundary</Text>
            </Pressable>
            <Pressable onPress={() => { setSettingsOpen(false); saveDraft(); }} style={styles.settingsItem}>
              <Text style={styles.settingsItemTxt}>💾 Save draft</Text>
            </Pressable>
            <Pressable onPress={() => setSettingsOpen(false)} style={styles.settingsItem}>
              <Text style={styles.settingsItemTxt}>✕ Close</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      {/* VERIFY MODAL */}
      <Modal visible={verifyOpen} transparent animationType="slide" onRequestClose={() => setVerifyOpen(false)}>
        <View style={styles.verifyBg}>
          <View style={styles.verifyCard}>
            <ScrollView>
              <Text style={styles.verifyTitle}>Verify Boundary</Text>
              <Text style={styles.verifySub}>Name this farm and review its boundary before saving.</Text>
              {isOwnFarm ? (
                <View style={{ marginTop: 16, marginBottom: 8 }}>
                  <Text style={{ color: palette.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 1, marginBottom: 7 }}>FARM NAME</Text>
                  <TextInput
                    value={plotName}
                    onChangeText={setPlotName}
                    placeholder="e.g. North Field, Maize Farm"
                    placeholderTextColor={palette.textMuted}
                    maxLength={60}
                    returnKeyType="done"
                    style={{ backgroundColor: palette.surface, color: palette.text, borderColor: palette.border, borderWidth: 1, borderRadius: 11, paddingHorizontal: 13, paddingVertical: 12, fontSize: 14, fontWeight: '700' }}
                  />
                  <Text style={{ color: palette.textMuted, fontSize: 9, marginTop: 5 }}>This name appears in your farm list and satellite workspace.</Text>
                </View>
              ) : null}
              {report ? (
                <>
                  <CheckRow ok={report.errors.length === 0} text={`Polygon validity — ${report.errors.length === 0 ? 'passed' : 'failed'}`} styles={styles} />
                  <CheckRow ok={report.warnings.filter(w => w.includes('within 0.5m')).length === 0} text={`Duplicate points — ${report.warnings.filter(w => w.includes('within 0.5m')).length === 0 ? 'none' : 'see warnings'}`} styles={styles} />
                  <CheckRow ok={report.gpsStatus === 'good'} text={`GPS accuracy — ${report.gpsShort}`} styles={styles} />
                  <CheckRow ok={true} text={`Area — ${report.area.toFixed(3)} ha · ${report.perimeter.toFixed(0)} m`} styles={styles} />
                  <CheckRow ok={true} text={`Vertices — ${report.vertices}`} styles={styles} />
                  {report.errors.length > 0 ? (
                    <View style={styles.errBox}><Text style={styles.errTitle}>ERRORS</Text>
                      {report.errors.map((e, i) => <Text key={i} style={styles.errTxt}>• {e}</Text>)}
                    </View>
                  ) : null}
                  {report.warnings.length > 0 ? (
                    <View style={styles.warnBox}><Text style={styles.warnTitle}>WARNINGS</Text>
                      {report.warnings.map((w, i) => <Text key={i} style={styles.warnTxt}>• {w}</Text>)}
                    </View>
                  ) : null}
                </>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 20 }}>
                <Pressable onPress={() => setVerifyOpen(false)} style={[styles.modalBtn, { borderColor: palette.border }]}>
                  <Text style={[styles.modalBtnTxt, { color: palette.text }]}>CANCEL</Text>
                </Pressable>
                <Pressable onPress={doSave} disabled={saving || (report?.errors.length ?? 0) > 0}
                  style={[styles.modalBtn, { backgroundColor: palette.neon, borderColor: palette.neon }, (saving || (report?.errors.length ?? 0) > 0) && { opacity: 0.5 }]}>
                  {saving ? <ActivityIndicator color="#000" /> : <Text style={[styles.modalBtnTxt, { color: '#000' }]}>SAVE</Text>}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* VERSIONS MODAL */}
      <Modal visible={versionsOpen} transparent animationType="slide" onRequestClose={() => setVersionsOpen(false)}>
        <View style={styles.verifyBg}>
          <View style={styles.verifyCard}>
            <Text style={styles.verifyTitle}>Boundary History</Text>
            <ScrollView style={{ maxHeight: 400 }}>
              {versions.length === 0 ? <Text style={styles.hint}>No previous versions.</Text> : versions.map((v, i) => (
                <View key={i} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#fff' }}>{Number(v.area_hectares || 0).toFixed(2)} ha</Text>
                  <Text style={{ fontSize: 10, color: '#888' }}>{v.created_at ? new Date(v.created_at).toLocaleString() : '—'}</Text>
                </View>
              ))}
            </ScrollView>
            <Pressable onPress={() => setVersionsOpen(false)} style={[styles.modalBtn, { marginTop: 16 }]}>
              <Text style={styles.modalBtnTxt}>CLOSE</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function ActionBtn({ icon, label, onPress, disabled, active, danger, styles }: any) {
  return (
    <Pressable onPress={onPress} disabled={disabled}
      style={[styles.actionBtn, active && { backgroundColor: 'rgba(0,255,136,0.2)', borderColor: '#00ff88' },
              danger && { borderColor: '#ff3b5c' }, disabled && { opacity: 0.35 }]}>
      <Text style={styles.actionIcon}>{icon}</Text>
      <Text style={[styles.actionLbl, danger && { color: '#ff3b5c' }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

function ConsoleRow({ label, value, mono, color }: any) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)' }}>
      <Text style={{ fontSize: 11, color: '#888' }}>{label}</Text>
      <Text style={[{ fontSize: 12, fontWeight: '600', color: '#fff' }, mono && { fontFamily: 'monospace', fontSize: 11 }, color && { color }]}>{value}</Text>
    </View>
  );
}

function CheckRow({ ok, text, styles }: any) {
  return (
    <View style={styles.checkRow}>
      <Text style={styles.checkIcon}>{ok ? '✅' : '❌'}</Text>
      <Text style={styles.checkTxt}>{text}</Text>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  header: { paddingTop: 56, paddingHorizontal: 14, paddingBottom: 10, backgroundColor: p.obsidian, borderBottomWidth: 1, borderBottomColor: p.border },
  headerRow: { flexDirection: 'row', alignItems: 'center' },
  backBtn: { fontSize: 30, fontWeight: '300', color: p.neon, width: 32, textAlign: 'center' },
  farmName: { fontSize: 15, fontWeight: '900', color: p.text, letterSpacing: 0.3 },
  farmerName: { fontSize: 11, color: p.textMuted, marginTop: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  gpsPill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  gpsPillTxt: { fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  settingsBtn: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: p.border, alignItems: 'center', justifyContent: 'center' },
  settingsIcon: { fontSize: 16, color: p.textMuted },
  mapArea: { flex: 1, position: 'relative' },
  intelCard: { position: 'absolute', top: 10, left: 10, right: 10, backgroundColor: 'rgba(0,0,0,0.82)', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', paddingVertical: 10, paddingHorizontal: 12 },
  intelRow: { flexDirection: 'row', alignItems: 'center' },
  intelCell: { flex: 1, alignItems: 'center' },
  intelVal: { fontSize: 16, fontWeight: '900', color: '#fff', letterSpacing: -0.3 },
  intelLbl: { fontSize: 8, fontWeight: '800', color: '#888', letterSpacing: 1, marginTop: 2 },
  intelDivider: { width: 1, height: 22, backgroundColor: 'rgba(255,255,255,0.08)' },
  intelMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)' },
  intelMetaTxt: { fontSize: 10, fontWeight: '800', color: '#ccc', letterSpacing: 0.3 },
  intelMetaDot: { fontSize: 10, color: '#555' },
  attribTxt: { fontSize: 9, color: '#666', marginLeft: 4 },
  ctrlRail: { position: 'absolute', top: 90, right: 10, gap: 6 },
  ctrlBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.82)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  ctrlBtnOff: { opacity: 0.4 },
  ctrlIcon: { fontSize: 18, color: '#fff', fontWeight: '900' },
  satMenu: { position: 'absolute', top: 132, right: 58, backgroundColor: 'rgba(0,0,0,0.95)', borderRadius: 10, paddingVertical: 4, borderWidth: 1, borderColor: 'rgba(0,255,136,0.3)' },
  satItem: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  satItemIcon: { fontSize: 14 },
  satItemLbl: { fontSize: 11, fontWeight: '700', color: '#ccc' },
  modeFloat: { position: 'absolute', left: 10, right: 10, bottom: 66, flexDirection: 'row', gap: 6 },
  modeBtn: { flex: 1, paddingVertical: 10, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.85)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.15)', alignItems: 'center' },
  modeBtnOn: { backgroundColor: p.neon, borderColor: p.neon },
  modeIcon: { fontSize: 16 },
  modeLbl: { fontSize: 10, fontWeight: '900', color: '#ccc', letterSpacing: 1, marginTop: 2 },
  walkCta: { position: 'absolute', left: 10, right: 10, bottom: 118, paddingVertical: 12, borderRadius: 12, backgroundColor: p.neon, alignItems: 'center' },
  walkCtaTxt: { fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 },
  atMeBtn: { position: 'absolute', left: 10, bottom: 118, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12, backgroundColor: p.neon, alignItems: 'center' },
  atMeTxt: { fontSize: 11, fontWeight: '900', color: '#000', letterSpacing: 1 },
  removeBanner: { position: 'absolute', left: 10, right: 10, bottom: 118, backgroundColor: 'rgba(255,59,92,0.9)', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10 },
  removeBannerTxt: { fontSize: 11, fontWeight: '800', color: '#fff', textAlign: 'center' },
  gpsOverlay: { position: 'absolute', top: '50%', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.75)', marginTop: -20 },
  gpsOverlayTxt: { fontSize: 11, color: '#fff', fontWeight: '700' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(6,11,24,0.98)', borderTopLeftRadius: 18, borderTopRightRadius: 18, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  sheetHandle: { alignItems: 'center', paddingVertical: 8 },
  sheetHandleBar: { width: 36, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)' },
  sheetTabs: { flexDirection: 'row', gap: 4, paddingHorizontal: 10, paddingBottom: 8 },
  sheetTab: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', alignItems: 'center' },
  sheetTabOn: { backgroundColor: p.neon, borderColor: p.neon },
  sheetTabTxt: { fontSize: 9, fontWeight: '900', color: '#aaa', letterSpacing: 1 },
  sheetBody: { flex: 1, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.06)' },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actionBtn: { width: '32%', paddingVertical: 12, paddingHorizontal: 6, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', alignItems: 'center' },
  actionIcon: { fontSize: 18, marginBottom: 4 },
  actionLbl: { fontSize: 9, fontWeight: '900', color: p.text, letterSpacing: 0.5, textAlign: 'center' },
  sectionLbl: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1.5, marginTop: 10, marginBottom: 6 },
  sparkRow: { flexDirection: 'row', alignItems: 'flex-end', height: 40, gap: 2, marginTop: 4, backgroundColor: 'rgba(255,255,255,0.03)', paddingHorizontal: 4, paddingVertical: 4, borderRadius: 6 },
  hint: { fontSize: 11, color: p.textMuted, fontStyle: 'italic' },
  warnBox: { marginTop: 10, padding: 10, borderRadius: 8, backgroundColor: 'rgba(255,59,92,0.1)', borderWidth: 1, borderColor: '#ff3b5c' },
  warnTitle: { fontSize: 10, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1.2, marginBottom: 4 },
  warnTxt: { fontSize: 11, color: p.text, lineHeight: 16 },
  errBox: { marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: 'rgba(255,59,92,0.1)', borderWidth: 1, borderColor: '#ff3b5c' },
  errTitle: { fontSize: 10, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1.2, marginBottom: 6 },
  errTxt: { fontSize: 12, color: p.text, lineHeight: 18 },
  miniBtn: { paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: p.neon, alignItems: 'center' },
  miniBtnTxt: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  footer: { padding: 12, paddingBottom: 20, backgroundColor: p.obsidian, borderTopWidth: 1, borderTopColor: p.border },
  saveCta: { backgroundColor: p.neon, paddingVertical: 16, borderRadius: 14, alignItems: 'center' },
  saveCtaTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
  verifyBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  verifyCard: { backgroundColor: p.obsidian, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '85%' },
  verifyTitle: { fontSize: 22, fontWeight: '900', color: p.text, marginBottom: 4 },
  verifySub: { fontSize: 12, color: p.textMuted, marginBottom: 16 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  checkIcon: { fontSize: 16 },
  checkTxt: { fontSize: 12, color: p.text, flex: 1 },
  modalBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, borderWidth: 1.5, alignItems: 'center' },
  modalBtnTxt: { fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 32 },
  settingsCard: { backgroundColor: p.surface, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: p.border },
  settingsTitle: { fontSize: 18, fontWeight: '900', color: p.text, marginBottom: 12 },
  settingsItem: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  settingsItemTxt: { fontSize: 14, color: p.text },
});
