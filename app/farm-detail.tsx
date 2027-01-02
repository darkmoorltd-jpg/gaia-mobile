import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, ActivityIndicator, Alert,
  Pressable, Image, Dimensions,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import MapView, { UrlTile, Polygon, Marker } from 'react-native-maps';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../src/theme';
import { supabase } from '../src/api/supabase';
import { parseBoundary, polygonArea, boundingBox, P } from '../src/utils/geo';
import { FarmPhoto, uploadFarmPhoto, listFarmPhotos } from '../src/lib/farmPhotos';
import {
  FarmHealthScore,
  WeatherStrip,
  IrrigationAdvisory,
  YieldBenchmark,
} from '../src/components/farm/FarmIntelligence';

const { width: SW } = Dimensions.get('window');

export default function FarmDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);

  const [farm, setFarm] = useState<any>(null);
  const [points, setPoints] = useState<P[]>([]);
  const [photos, setPhotos] = useState<FarmPhoto[]>([]);
  const [intelligence, setIntelligence] = useState<any>({
    health: null, weather: null, advisory: null, benchmark: null,
  });
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('farms')
      .select('id, name, crop, polygon, boundary, area_hectares, centroid_lat, centroid_lng, centroid_lon, created_at')
      .eq('id', id)
      .maybeSingle();
    if (!error && data) {
      setFarm(data);
      setPoints(parseBoundary(data.boundary || data.polygon));
      try { setPhotos(await listFarmPhotos(id)); } catch {}

      // Fetch all farm intelligence in parallel
      try {
        const [healthR, weatherR, advR, benchR] = await Promise.all([
          supabase.rpc('get_farm_health_score', { p_farm_id: id }),
          supabase.functions.invoke('weather-fetch', { body: { farm_id: id } }),
          supabase.rpc('get_irrigation_advisory', { p_farm_id: id }),
          supabase.rpc('get_yield_benchmark', { p_farm_id: id }),
        ]);
        setIntelligence({
          health: healthR.data,
          weather: weatherR.data,
          advisory: advR.data,
          benchmark: benchR.data,
        });
      } catch {}
    } else {
      setFarm(null);
    }
    setLoading(false);
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const refreshWeather = async () => {
    if (!farm) return;
    setWeatherLoading(true);
    try {
      const { data } = await supabase.functions.invoke('weather-fetch', {
        body: { farm_id: farm.id, force: true },
      });
      setIntelligence((prev: any) => ({ ...prev, weather: data }));
    } catch (e: any) {
      Alert.alert('Weather fetch failed', e.message);
    } finally {
      setWeatherLoading(false);
    }
  };

  const addPhoto = async () => {
    if (!farm) return;
    const r = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });
    if (r.canceled) return;
    setUploading(true);
    try {
      const p = await uploadFarmPhoto(farm.id, r.assets[0].uri);
      if (p) setPhotos((prev) => [p, ...prev]);
    } catch (e: any) {
      Alert.alert('Upload failed', e.message);
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = () => {
    Alert.alert('Delete farm?', 'This permanently removes the boundary and farm record.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        if (!farm) return;
        const { error } = await supabase.from('farms').delete().eq('id', farm.id);
        if (error) Alert.alert('Delete failed', error.message);
        else router.replace('/farms' as any);
      }},
    ]);
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator color={palette.neon} size="large" /></View>;
  }
  if (!farm) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyTxt}>Farm not found</Text>
        <Pressable onPress={() => router.replace('/farms' as any)} style={[styles.cta, { marginTop: 20 }]}>
          <Text style={styles.ctaTxt}>BACK TO FARMS</Text>
        </Pressable>
      </View>
    );
  }

  const area = polygonArea(points);
  const bbox = boundingBox(points);
  const created = farm.created_at ? new Date(farm.created_at).toLocaleDateString() : '—';
  const centroidLat = farm.centroid_lat;
  const centroidLon = farm.centroid_lng ?? farm.centroid_lon;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>

        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>FARM</Text>
            <Text style={styles.title}>{farm.name}</Text>
            {farm.crop ? <Text style={styles.subtitle}>{farm.crop}</Text> : null}
          </View>
        </View>

        <View style={styles.statCard}>
          <View style={styles.statRow}>
            <View style={styles.stat}>
              <Text style={styles.statVal}>{points.length}</Text>
              <Text style={styles.statLbl}>POINTS</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statVal}>{area.toFixed(3)}</Text>
              <Text style={styles.statLbl}>HECTARES</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statVal}>{(area * 2.471).toFixed(2)}</Text>
              <Text style={styles.statLbl}>ACRES</Text>
            </View>
          </View>
        </View>

        <FarmHealthScore health={intelligence.health} />

        <WeatherStrip weather={intelligence.weather} onRefresh={refreshWeather} loading={weatherLoading} />

        <IrrigationAdvisory advisory={intelligence.advisory} />

        {/* MAP PREVIEW */}
        {bbox ? (
          <View style={styles.mapBox}>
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
              {points.length >= 3 ? (
                <Polygon
                  coordinates={points}
                  strokeColor={palette.neon}
                  fillColor={palette.neon + '30'}
                  strokeWidth={3}
                />
              ) : null}
              {centroidLat != null && centroidLon != null ? (
                <Marker
                  coordinate={{ latitude: centroidLat, longitude: centroidLon }}
                  anchor={{ x: 0.5, y: 0.5 }}
                >
                  <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: palette.neon, borderWidth: 2, borderColor: '#fff' }} />
                </Marker>
              ) : null}
            </MapView>
            <Pressable
              onPress={() => router.push(`/satellite-intelligence?farmId=${farm.id}` as any)}
              style={styles.mapOverlayBtn}
            >
              <Text style={styles.mapOverlayTxt}>OPEN SATELLITE →</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.noMap}>
            <Text style={styles.noMapTxt}>No boundary drawn yet</Text>
            <Pressable
              onPress={() => router.push(`/farm-mapping?farmerId=${farm.id}` as any)}
              style={[styles.cta, { marginTop: 12 }]}
            >
              <Text style={styles.ctaTxt}>DRAW BOUNDARY</Text>
            </Pressable>
          </View>
        )}

        {/* PHOTO GALLERY */}
        <View style={styles.sectionHead}>
          <Text style={styles.sectionLbl}>PHOTOS ({photos.length})</Text>
          <Pressable onPress={addPhoto} disabled={uploading} style={styles.addBtn}>
            {uploading ? <ActivityIndicator color="#000" size="small" /> : <Text style={styles.addTxt}>+ ADD PHOTO</Text>}
          </Pressable>
        </View>

        {photos.length === 0 ? (
          <View style={styles.emptyPhotos}>
            <Text style={styles.emptyPhotosTxt}>No photos yet — capture the farm state</Text>
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
            {photos.map((ph) => (
              <View key={ph.id} style={styles.photoWrap}>
                <Image source={{ uri: ph.url }} style={styles.photo} />
                <Text style={styles.photoDate}>{new Date(ph.uploaded_at).toLocaleDateString()}</Text>
              </View>
            ))}
          </ScrollView>
        )}

        <YieldBenchmark benchmark={intelligence.benchmark} />

        <View style={styles.infoCard}>
          <Text style={styles.label}>CREATED</Text>
          <Text style={styles.value}>{created}</Text>
          <View style={styles.divider} />
          <Text style={styles.label}>FARM ID</Text>
          <Text style={styles.valueMono}>{farm.id}</Text>
          {farm.crop ? (
            <>
              <View style={styles.divider} />
              <Text style={styles.label}>PRIMARY CROP</Text>
              <Text style={styles.value}>{farm.crop}</Text>
            </>
          ) : null}
          {centroidLat != null ? (
            <>
              <View style={styles.divider} />
              <Text style={styles.label}>CENTROID</Text>
              <Text style={styles.valueMono}>
                {Number(centroidLat).toFixed(5)}, {Number(centroidLon).toFixed(5)}
              </Text>
            </>
          ) : null}
        </View>

        <Pressable
          onPress={() => router.push(`/survey-plan?farmId=${farm.id}` as any)}
          style={[styles.cta, { backgroundColor: '#00c853' }]}
        >
          <Text style={[styles.ctaTxt, { color: '#000' }]}>📐 VIEW SURVEY PLAN</Text>
        </Pressable>

        <Pressable
          onPress={() => router.push(`/farm-mapping?farmerId=${farm.id}` as any)}
          style={[styles.cta, { borderWidth: 1.5, backgroundColor: 'transparent', borderColor: palette.neon, marginTop: 12 }]}
        >
          <Text style={[styles.ctaTxt, { color: palette.neon }]}>RE-MAP BOUNDARY</Text>
        </Pressable>

        <Pressable
          onPress={() => router.push(`/satellite-intelligence?farmId=${farm.id}` as any)}
          style={[styles.cta, { marginTop: 12, backgroundColor: '#3b82f6' }]}
        >
          <Text style={[styles.ctaTxt, { color: '#fff' }]}>🛰️ SATELLITE INTELLIGENCE</Text>
        </Pressable>

        <Pressable
          onPress={handleDelete}
          style={[styles.cta, { marginTop: 12, backgroundColor: 'transparent', borderWidth: 1.5, borderColor: '#ff3b5c' }]}
        >
          <Text style={[styles.ctaTxt, { color: '#ff3b5c' }]}>DELETE FARM</Text>
        </Pressable>

        <View style={{ height: 60 }} />
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian, padding: 20 },
  emptyTxt: { fontSize: 14, color: p.textMuted },
  scroll: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 40 },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start' },
  kicker: { fontSize: 11, fontWeight: '800', letterSpacing: 2, color: p.neon },
  title: { fontSize: 30, fontWeight: '900', color: p.text, letterSpacing: -1, marginTop: 6 },
  subtitle: { fontSize: 13, color: p.neon, marginTop: 4, fontWeight: '600' },
  statCard: { marginTop: 20, backgroundColor: p.surface, padding: 20, borderRadius: 14, borderWidth: 1, borderColor: p.border },
  statRow: { flexDirection: 'row', justifyContent: 'space-between' },
  stat: { alignItems: 'center', flex: 1 },
  statVal: { fontSize: 22, fontWeight: '900', color: p.neon, letterSpacing: -0.5 },
  statLbl: { fontSize: 9, color: p.textMuted, fontWeight: '800', letterSpacing: 1, marginTop: 4 },
  mapBox: { marginTop: 16, height: 180, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: p.borderHi, position: 'relative' },
  mapOverlayBtn: { position: 'absolute', bottom: 10, right: 10, backgroundColor: 'rgba(0,0,0,0.7)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  mapOverlayTxt: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  noMap: { marginTop: 16, backgroundColor: p.surface, padding: 20, borderRadius: 14, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  noMapTxt: { fontSize: 13, color: p.textMuted },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 24, marginBottom: 10 },
  sectionLbl: { fontSize: 11, fontWeight: '900', letterSpacing: 2, color: p.neon },
  addBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: p.neon },
  addTxt: { fontSize: 10, fontWeight: '900', color: '#000', letterSpacing: 1 },
  emptyPhotos: { padding: 20, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  emptyPhotosTxt: { fontSize: 12, color: p.textMuted, fontStyle: 'italic' },
  photoWrap: { width: 110 },
  photo: { width: 110, height: 110, borderRadius: 10, backgroundColor: p.surface },
  photoDate: { fontSize: 9, color: p.textMuted, marginTop: 4, textAlign: 'center' },
  infoCard: { marginTop: 20, backgroundColor: p.surface, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: p.border },
  label: { fontSize: 10, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 6 },
  value: { fontSize: 14, color: p.text, fontWeight: '600' },
  valueMono: { fontSize: 13, color: p.text, fontFamily: 'monospace' },
  divider: { height: 1, backgroundColor: p.border, marginVertical: 12 },
  cta: { marginTop: 20, paddingVertical: 16, borderRadius: 12, backgroundColor: p.neon, alignItems: 'center' },
  ctaTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
});
