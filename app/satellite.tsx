import React, { useCallback, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  RefreshControl, TextInput, Dimensions,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import MapView, { Polygon, Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';
import { parseBoundary, P, polygonCentroid } from '../src/utils/geo';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const ACCENT = '#00F5A0';

function getFarmPoints(farm: any): P[] {
  return parseBoundary(farm?.polygon || farm?.boundary || farm?.geojson || farm?.geometry);
}

export default function SatellitePicker() {
  const router = useRouter();
  const { palette } = useTheme();
  const { user } = useAuth();
  const styles = createStyles(palette);
  const [farms, setFarms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) { setFarms([]); setLoading(false); return; }
    setLoading(true);
    try {
      const [{ data: plotData, error: plotError }, { data: legacyData, error: legacyError }] = await Promise.all([
        supabase.rpc('gaia_list_accessible_farm_plots'),
        supabase.from('farms').select('id,user_id,name,crop,polygon,boundary,area_hectares,centroid_lat,centroid_lng,state,lga,community,created_at')
          .eq('user_id', user.id).order('created_at', { ascending: false }),
      ]);
      if (plotError) throw plotError;
      if (legacyError) throw legacyError;
      const plots = (Array.isArray(plotData) ? plotData : []).map((plot: any) => ({
        ...plot,
        id: plot.plot_id,
        name: plot.plot_name || plot.farm_name || 'Farm plot',
        is_plot: true,
      }));
      const representedFarmIds = new Set(plots.map((plot: any) => String(plot.farm_id)));
      const legacy = (legacyData || [])
        .filter((farm: any) => !representedFarmIds.has(String(farm.id)))
        .map((farm: any) => ({ ...farm, farm_id: farm.id, is_legacy_farm: true }));
      const rows = [...plots, ...legacy];
      setFarms(rows);
      setSelectedId(current => current && rows.some((farm: any) => String(farm.id) === current)
        ? current : (rows[0]?.id ? String(rows[0].id) : null));
    } catch (error) {
      console.warn('Satellite farms load failed:', error);
      setFarms([]);
    } finally { setLoading(false); }
  }, [user]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }, [load]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filteredFarms = useMemo(() => farms.filter(f =>
    String(f.name || f.plot_name || '').toLowerCase().includes(query.toLowerCase()) ||
    String(f.crop || '').toLowerCase().includes(query.toLowerCase()) ||
    String(f.state || '').toLowerCase().includes(query.toLowerCase())
  ), [farms, query]);

  const selectedFarm = farms.find(f => String(f.id) === selectedId) || filteredFarms[0] || farms[0] || null;
  const selectedPoints = useMemo(() => getFarmPoints(selectedFarm), [selectedFarm]);
  const allCoordinates = useMemo(() => farms.flatMap(f => getFarmPoints(f)), [farms]);
  const mapRegion = useMemo(() => {
    const points = selectedPoints.length ? selectedPoints : allCoordinates;
    if (points.length) {
      const lats = points.map(p => p.latitude), lngs = points.map(p => p.longitude);
      const minLat = Math.min(...lats), maxLat = Math.max(...lats);
      const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
      return {
        latitude: (minLat + maxLat) / 2,
        longitude: (minLng + maxLng) / 2,
        latitudeDelta: Math.max(0.008, (maxLat - minLat) * 2.2),
        longitudeDelta: Math.max(0.008, (maxLng - minLng) * 2.2),
      };
    }
    return { latitude: 9.0765, longitude: 8.6753, latitudeDelta: 7.5, longitudeDelta: 7.5 };
  }, [selectedPoints, allCoordinates]);

  const openFarm = (farm: any) => {
    if (!farm) return;
    const hasBoundary = getFarmPoints(farm).length >= 3;
    router.push(hasBoundary
      ? ({ pathname: '/satellite-intelligence', params: { farmId: farm.farm_id || farm.id, ...(farm.is_plot ? { plotId: farm.plot_id || farm.id } : {}) } } as any)
      : ({ pathname: '/farm-mapping', params: { farmerId: user?.id, ...(farm.is_plot ? { plotId: farm.plot_id || farm.id } : {}) } } as any));
  };

  const startMapping = () => router.push('/farm-mapping' as any);
  const farmLabel = (f: any) => f?.name || f?.plot_name || f?.farm_name || 'Unnamed farm';
  const farmArea = (f: any) => Number(f?.area_hectares || f?.area_ha || 0);

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.backButton}><Text style={styles.backText}>‹</Text></Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>DARKMOORAI  /  EARTH OBSERVATION</Text>
          <Text style={styles.title}>Satellite command</Text>
        </View>
        <View style={styles.liveBadge}><View style={styles.liveDot} /><Text style={styles.liveText}>LIVE VIEW</Text></View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={ACCENT} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View style={styles.heroOrb} />
          <Text style={styles.heroKicker}>YOUR LAND. FROM SPACE.</Text>
          <Text style={styles.heroTitle}>Every field has a signal.</Text>
          <Text style={styles.heroBody}>Select a mapped farm to inspect vegetation, moisture, water conditions and satellite history.</Text>
          <View style={styles.heroStats}>
            <View><Text style={styles.statValue}>{farms.length}</Text><Text style={styles.statLabel}>REGISTERED FARMS</Text></View>
            <View style={styles.statDivider} />
            <View><Text style={styles.statValue}>{farms.filter(f => getFarmPoints(f).length >= 3).length}</Text><Text style={styles.statLabel}>MAPPED BOUNDARIES</Text></View>
            <View style={styles.statDivider} />
            <View><Text style={styles.statValue}>5</Text><Text style={styles.statLabel}>SPECTRAL INDICES</Text></View>
          </View>
        </View>

        <View style={styles.sectionHeader}>
          <View><Text style={styles.sectionEyebrow}>GEOSPATIAL OVERVIEW</Text><Text style={styles.sectionTitle}>Your farms on the map</Text></View>
          <Pressable onPress={startMapping} style={styles.addButton}><Text style={styles.addButtonText}>＋ ADD FARM</Text></Pressable>
        </View>

        <View style={styles.mapFrame}>
          <MapView
            style={StyleSheet.absoluteFill}
            initialRegion={mapRegion}
            region={mapRegion}
            mapType="satellite"
            showsCompass
            showsScale
            toolbarEnabled={false}
          >
            {farms.map((farm: any) => {
              const points = getFarmPoints(farm);
              if (points.length < 3) return null;
              const active = String(farm.id) === String(selectedFarm?.id);
              const center = polygonCentroid(points);
              return <React.Fragment key={String(farm.id)}>
                <Polygon coordinates={points} strokeColor={active ? ACCENT : '#80A9A0'} strokeWidth={active ? 3 : 1.5}
                  fillColor={active ? 'rgba(0,245,160,0.22)' : 'rgba(128,169,160,0.10)'} />
                {center ? <Marker coordinate={center} onPress={() => setSelectedId(String(farm.id))}
                  title={farmLabel(farm)} description={farm.crop || 'Farm boundary'} /> : null}
              </React.Fragment>;
            })}
          </MapView>
          <View pointerEvents="none" style={styles.mapOverlayTop}><Text style={styles.mapOverlayText}>SATELLITE BASEMAP  ·  FARM BOUNDARIES</Text></View>
          <View style={styles.mapLegend}><View style={styles.legendDot} /><Text style={styles.legendText}>Selected farm</Text><View style={[styles.legendDot, { backgroundColor: '#80A9A0' }]} /><Text style={styles.legendText}>Other farms</Text></View>
          {farms.length === 0 ? <View style={styles.mapEmpty}><Text style={styles.mapEmptyIcon}>⌖</Text><Text style={styles.mapEmptyText}>Your mapped land will appear here.</Text></View> : null}
        </View>

        <View style={styles.sectionHeader}>
          <View><Text style={styles.sectionEyebrow}>FARM SELECTOR</Text><Text style={styles.sectionTitle}>Choose a field</Text></View>
          <Text style={styles.countText}>{filteredFarms.length} / {farms.length}</Text>
        </View>
        <View style={styles.searchBox}><Text style={styles.searchIcon}>⌕</Text><TextInput value={query} onChangeText={setQuery}
          placeholder="Search farm, crop or location" placeholderTextColor={palette.textMuted} style={styles.searchInput} /></View>

        {loading && farms.length === 0 ? (
          <View style={styles.loadingBox}><ActivityIndicator color={ACCENT} /><Text style={styles.muted}>Loading your farms…</Text></View>
        ) : filteredFarms.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyGlyph}>⌁</Text>
            <Text style={styles.emptyTitle}>{farms.length ? 'No matching farms' : 'Your satellite workspace is empty'}</Text>
            <Text style={styles.emptyBody}>{farms.length ? 'Try another farm name, crop or location.' : 'Map your farm boundary, give it a name and save it. It will appear here ready for satellite analysis.'}</Text>
            {!farms.length ? <Pressable onPress={startMapping} style={styles.primaryButton}><Text style={styles.primaryButtonText}>MAP MY FIRST FARM  →</Text></Pressable> : null}
          </View>
        ) : filteredFarms.map((farm: any) => {
          const points = getFarmPoints(farm);
          const hasBoundary = points.length >= 3;
          const active = String(farm.id) === String(selectedFarm?.id);
          return (
            <Pressable key={String(farm.id)} onPress={() => setSelectedId(String(farm.id))}
              style={[styles.farmCard, active && styles.farmCardActive]}>
              <View style={styles.farmCardTop}>
                <View style={styles.farmIcon}><Text style={styles.farmIconText}>▦</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.farmName}>{farmLabel(farm)}</Text>
                  <Text style={styles.farmMeta}>{[farm.crop, farm.community || farm.lga || farm.state, farmArea(farm) > 0 ? farmArea(farm).toFixed(2) + ' ha' : null].filter(Boolean).join('  ·  ') || 'Farm profile'}</Text>
                </View>
                <View style={[styles.status, hasBoundary ? styles.statusReady : styles.statusPending]}><Text style={[styles.statusText, { color: hasBoundary ? ACCENT : '#FFC15A' }]}>{hasBoundary ? 'MAPPED' : 'NEEDS MAP'}</Text></View>
              </View>
              <View style={styles.cardBottom}>
                <Text style={styles.cardHint}>{hasBoundary ? 'Boundary saved · Ready for observation' : 'Draw and save a boundary to unlock satellite insights'}</Text>
                <Pressable onPress={() => openFarm(farm)} style={[styles.observeButton, !hasBoundary && styles.observeButtonMuted]}>
                  <Text style={styles.observeText}>{hasBoundary ? 'OBSERVE FARM  ↗' : 'MAP BOUNDARY  ↗'}</Text>
                </Pressable>
              </View>
            </Pressable>
          );
        })}

        <View style={styles.footerNote}><Text style={styles.footerNoteText}>Satellite indices are screening signals, not field-confirmed diagnoses. Cloud cover and image resolution affect confidence.</Text></View>
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: '#07110F' },
  topBar: { paddingTop: 54, paddingHorizontal: 18, paddingBottom: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  backButton: { width: 38, height: 38, borderRadius: 13, backgroundColor: '#14231F', alignItems: 'center', justifyContent: 'center' },
  backText: { color: ACCENT, fontSize: 30, lineHeight: 32 },
  eyebrow: { color: '#7E9A91', fontSize: 8, fontWeight: '900', letterSpacing: 1.6 },
  title: { color: '#F2F8F5', fontSize: 21, fontWeight: '900', marginTop: 3, letterSpacing: -0.5 },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(0,245,160,0.25)', backgroundColor: 'rgba(0,245,160,0.08)', paddingHorizontal: 9, paddingVertical: 6 },
  liveDot: { width: 6, height: 6, borderRadius: 6, backgroundColor: ACCENT },
  liveText: { color: ACCENT, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  content: { padding: 18, paddingBottom: 48 },
  hero: { backgroundColor: '#10231D', borderRadius: 24, borderWidth: 1, borderColor: 'rgba(0,245,160,0.18)', padding: 21, overflow: 'hidden', marginBottom: 26 },
  heroOrb: { position: 'absolute', width: 220, height: 220, borderRadius: 120, right: -100, top: -115, backgroundColor: 'rgba(0,245,160,0.09)' },
  heroKicker: { color: ACCENT, fontSize: 9, fontWeight: '900', letterSpacing: 2 },
  heroTitle: { color: '#F2F8F5', fontSize: 27, fontWeight: '900', letterSpacing: -1, marginTop: 10 },
  heroBody: { color: '#A6B9B1', fontSize: 12, lineHeight: 19, marginTop: 8, maxWidth: 300 },
  heroStats: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 23 },
  statValue: { color: '#F2F8F5', fontSize: 22, fontWeight: '900' },
  statLabel: { color: '#78948A', fontSize: 7, fontWeight: '900', letterSpacing: 0.8, marginTop: 3 },
  statDivider: { width: 1, height: 30, backgroundColor: 'rgba(255,255,255,0.12)' },
  sectionHeader: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 12, marginTop: 4 },
  sectionEyebrow: { color: '#78948A', fontSize: 8, fontWeight: '900', letterSpacing: 1.6 },
  sectionTitle: { color: '#F2F8F5', fontSize: 18, fontWeight: '900', marginTop: 4 },
  addButton: { backgroundColor: ACCENT, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  addButtonText: { color: '#04120D', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  countText: { color: '#78948A', fontSize: 10, fontWeight: '800' },
  mapFrame: { height: 260, borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', marginBottom: 26, backgroundColor: '#10231D' },
  mapOverlayTop: { position: 'absolute', top: 12, left: 12, backgroundColor: 'rgba(3,12,9,0.78)', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8 },
  mapOverlayText: { color: '#D7E8E0', fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  mapLegend: { position: 'absolute', bottom: 12, left: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(3,12,9,0.82)', padding: 9, borderRadius: 8 },
  legendDot: { width: 7, height: 7, borderRadius: 6, backgroundColor: ACCENT },
  legendText: { color: '#D7E8E0', fontSize: 8, marginRight: 6 },
  mapEmpty: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(5,15,12,0.72)' },
  mapEmptyIcon: { color: ACCENT, fontSize: 36 },
  mapEmptyText: { color: '#E1EEE8', fontSize: 11, marginTop: 4 },
  searchBox: { height: 44, borderRadius: 12, backgroundColor: '#12211D', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, marginBottom: 12 },
  searchIcon: { color: ACCENT, fontSize: 22, marginRight: 8 },
  searchInput: { flex: 1, color: '#F2F8F5', fontSize: 12 },
  farmCard: { backgroundColor: '#101F1B', borderRadius: 17, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', padding: 14, marginBottom: 10 },
  farmCardActive: { borderColor: 'rgba(0,245,160,0.65)', backgroundColor: '#122820' },
  farmCardTop: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  farmIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: 'rgba(0,245,160,0.10)', alignItems: 'center', justifyContent: 'center' },
  farmIconText: { color: ACCENT, fontSize: 20 },
  farmName: { color: '#F2F8F5', fontSize: 14, fontWeight: '900' },
  farmMeta: { color: '#819A91', fontSize: 10, marginTop: 4 },
  status: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 7, borderWidth: 1 },
  statusReady: { borderColor: 'rgba(0,245,160,0.3)', backgroundColor: 'rgba(0,245,160,0.08)' },
  statusPending: { borderColor: 'rgba(255,193,90,0.3)', backgroundColor: 'rgba(255,193,90,0.08)' },
  statusText: { fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  cardBottom: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.07)', marginTop: 13, paddingTop: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardHint: { color: '#819A91', fontSize: 9, flex: 1, lineHeight: 14 },
  observeButton: { backgroundColor: ACCENT, paddingHorizontal: 11, paddingVertical: 9, borderRadius: 9 },
  observeButtonMuted: { backgroundColor: '#34443E' },
  observeText: { color: '#04120D', fontSize: 8, fontWeight: '900', letterSpacing: 0.4 },
  emptyCard: { backgroundColor: '#101F1B', borderWidth: 1, borderColor: 'rgba(0,245,160,0.2)', borderRadius: 18, padding: 24, alignItems: 'center' },
  emptyGlyph: { color: ACCENT, fontSize: 40, marginBottom: 8 },
  emptyTitle: { color: '#F2F8F5', fontSize: 16, fontWeight: '900', textAlign: 'center' },
  emptyBody: { color: '#91A79E', fontSize: 11, lineHeight: 18, textAlign: 'center', marginTop: 7 },
  primaryButton: { backgroundColor: ACCENT, borderRadius: 11, paddingHorizontal: 18, paddingVertical: 13, marginTop: 18 },
  primaryButtonText: { color: '#04120D', fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  loadingBox: { padding: 25, alignItems: 'center', gap: 9 },
  muted: { color: '#91A79E', fontSize: 11 },
  footerNote: { padding: 12, marginTop: 10, borderLeftWidth: 2, borderLeftColor: ACCENT, backgroundColor: 'rgba(0,245,160,0.04)' },
  footerNoteText: { color: '#819A91', fontSize: 9, lineHeight: 15 },
});
