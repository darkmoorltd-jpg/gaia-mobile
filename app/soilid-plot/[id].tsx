import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert, RefreshControl } from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useTheme } from '../../src/theme';
import { useAuth } from '../../src/store/auth';
import { supabase } from '../../src/api/supabase';

const TEXTURE_LABELS: Record<string, string> = {
  clay: 'Clay (high water holding, slow drainage)',
  sandy_clay: 'Sandy clay',
  silty_clay: 'Silty clay',
  sandy_clay_loam: 'Sandy clay loam',
  clay_loam: 'Clay loam',
  sandy_loam: 'Sandy loam',
  loam: 'Loam (balanced — ideal for most crops)',
  silt_loam: 'Silt loam',
  silt: 'Silt',
  sand: 'Sand (fast drainage, low fertility retention)',
  loamy_sand: 'Loamy sand',
};

export default function SoilPlot() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const styles = createStyles(palette);

  const [plot, setPlot] = useState<any>(null);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetching, setFetching] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setBusy(true);
    const { data } = await supabase.from('farm_plots').select('*').eq('id', id).maybeSingle();
    setPlot(data);
    setBusy(false);
  }, [id]);

  const refresh = useCallback(async () => { setRefreshing(true); try { await load(); } finally { setRefreshing(false); } }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const fetchSoil = async () => {
    if (!plot) return;
    const lat = plot.centroid_lat;
    const lon = plot.centroid_lon;
    if (lat == null || lon == null) {
      Alert.alert('Missing location', 'This plot needs a centroid before SoilGrids can be queried.');
      return;
    }
    setFetching(true);
    try {
      const { data, error } = await supabase.functions.invoke('soilgrids-fetch', {
        body: { lat, lon, plot_id: plot.id },
      });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.error || 'SoilGrids fetch failed');
      Alert.alert('Soil data loaded', `Quality score: ${data.quality_score}/100`);
      await load();
    } catch (e: any) {
      Alert.alert('Failed', e.message);
    } finally {
      setFetching(false);
    }
  };

  if (busy && !plot) return <View style={styles.center}><ActivityIndicator color={palette.neon} size="large" /></View>;
  if (!plot) return <View style={styles.center}><Text style={{ color: '#ff3b5c', fontWeight: '900' }}>Plot not found</Text></View>;

  const score = Number(plot.soil_quality_score || 0);
  const scoreColor = score >= 70 ? '#00ff88' : score >= 50 ? '#ffb300' : '#ff3b5c';
  const texture = plot.soil_texture_class;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>

        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>

        <Text style={styles.kicker}>SOILID · PLOT INTELLIGENCE</Text>
        <Text style={styles.title}>{plot.plot_name}</Text>
        <Text style={styles.sub}>{plot.crop || 'Crop not set'} · {plot.area_hectares ? `${Number(plot.area_hectares).toFixed(2)} ha` : 'no area'}</Text>

        {score > 0 ? (
          <View style={[styles.scoreCard, { borderColor: scoreColor }]}>
            <Text style={styles.scoreLabel}>SOIL QUALITY SCORE</Text>
            <Text style={[styles.scoreVal, { color: scoreColor }]}>{score.toFixed(0)}</Text>
            <Text style={styles.scoreSub}>/ 100 — computed from pH, organic carbon, nitrogen, CEC</Text>
            {plot.soil_grids_fetched_at ? (
              <Text style={styles.scoreMeta}>Last fetched: {new Date(plot.soil_grids_fetched_at).toLocaleDateString()}</Text>
            ) : null}
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyIcon}>🧪</Text>
            <Text style={styles.emptyTitle}>No soil data yet</Text>
            <Text style={styles.emptyBody}>Fetch from ISRIC SoilGrids (global 250m satellite-derived baseline). Free, instant — no laboratory visit required.</Text>
            <Pressable onPress={fetchSoil} disabled={fetching} style={[styles.cta, fetching && { opacity: 0.5 }]}>
              {fetching ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaTxt}>FETCH SOIL PROFILE</Text>}
            </Pressable>
          </View>
        )}

        {plot.soil_ph != null ? (
          <>
            <Text style={styles.sectionLbl}>PHYSICAL PROPERTIES (0–15 cm topsoil mean)</Text>
            <View style={styles.block}>
              <KV k="pH (H₂O)" v={Number(plot.soil_ph).toFixed(2)} />
              <KV k="Organic carbon" v={`${Number(plot.soil_organic_carbon || 0).toFixed(1)} g/kg`} />
              <KV k="Total nitrogen" v={`${Number(plot.soil_nitrogen || 0).toFixed(2)} g/kg`} />
              <KV k="CEC" v={`${Number(plot.soil_cec || 0).toFixed(1)} cmol/kg`} />
              <KV k="Bulk density" v={`${Number(plot.soil_bulk_density || 0).toFixed(2)} g/cm³`} />
            </View>

            <Text style={styles.sectionLbl}>TEXTURE</Text>
            <View style={styles.block}>
              <KV k="Sand" v={`${Number(plot.soil_sand_pct || 0).toFixed(1)}%`} />
              <KV k="Silt" v={`${Number(plot.soil_silt_pct || 0).toFixed(1)}%`} />
              <KV k="Clay" v={`${Number(plot.soil_clay_pct || 0).toFixed(1)}%`} />
              {texture ? (
                <View style={{ marginTop: 10, padding: 10, backgroundColor: 'rgba(0,255,136,0.08)', borderRadius: 8 }}>
                  <Text style={{ fontSize: 11, fontWeight: '900', color: palette.neon, letterSpacing: 1 }}>CLASSIFICATION</Text>
                  <Text style={{ fontSize: 13, color: palette.text, marginTop: 4 }}>
                    {TEXTURE_LABELS[texture] || texture}
                  </Text>
                </View>
              ) : null}
            </View>
          </>
        ) : null}

        <Text style={styles.sectionLbl}>GROUND TRUTH</Text>
        <View style={styles.gtCard}>
          <Text style={styles.gtTitle}>GAIA Nigerian Soil GroundTruth</Text>
          <Text style={styles.gtBody}>
            SoilGrids gives you a 250m-resolution global baseline. For field-level accuracy, GAIA needs local lab measurements — pH, organic carbon, nitrogen, texture, CEC from this specific plot.
          </Text>
          <Text style={styles.gtBody}>
            Each field sample you add strengthens GAIA's Nigerian soil model and improves predictions for every farmer in your LGA.
          </Text>
          <Pressable style={[styles.cta, { backgroundColor: '#3b82f6', marginTop: 12 }]}>
            <Text style={[styles.ctaTxt, { color: '#fff' }]}>REQUEST FIELD SOIL TEST</Text>
          </Pressable>
        </View>

        <Text style={styles.sectionLbl}>SOIL GRIDS SOURCE</Text>
        <View style={styles.block}>
          <KV k="Provider" v="ISRIC SoilGrids v2.0" />
          <KV k="Resolution" v="250 m (predictive)" />
          <KV k="Model" v="Machine learning + WoSIS training data" />
          <KV k="Note" v="Predictions, not laboratory measurements" />
        </View>

        <Pressable onPress={fetchSoil} disabled={fetching} style={[styles.cta, { marginTop: 16 }, fetching && { opacity: 0.5 }]}>
          {fetching ? <ActivityIndicator color="#000" /> : <Text style={styles.ctaTxt}>REFRESH SOILGRIDS DATA</Text>}
        </Pressable>

        <View style={{ height: 60 }} />
      </ScrollView>
    </View>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flexDirection: 'row', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)' }}>
      <Text style={{ fontSize: 12, color: '#888', width: 130 }}>{k}</Text>
      <Text style={{ flex: 1, fontSize: 13, color: '#fff', fontWeight: '600' }}>{v}</Text>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 60 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  kicker: { fontSize: 11, fontWeight: '800', color: p.neon, letterSpacing: 2 },
  title: { fontSize: 26, fontWeight: '900', color: p.text, letterSpacing: -0.5, marginTop: 6 },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4, marginBottom: 20 },
  scoreCard: { padding: 24, borderRadius: 20, borderWidth: 2, backgroundColor: p.surface, alignItems: 'center', marginBottom: 16 },
  scoreLabel: { fontSize: 10, fontWeight: '900', color: p.textMuted, letterSpacing: 1.5 },
  scoreVal: { fontSize: 64, fontWeight: '900', letterSpacing: -3 },
  scoreSub: { fontSize: 11, color: p.textMuted, marginTop: 4 },
  scoreMeta: { fontSize: 10, color: p.textDim, marginTop: 8 },
  emptyCard: { padding: 24, borderRadius: 16, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface, alignItems: 'center', marginBottom: 16 },
  emptyIcon: { fontSize: 48, marginBottom: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '900', color: p.text, marginBottom: 6 },
  emptyBody: { fontSize: 12, color: p.textMuted, textAlign: 'center', lineHeight: 18, marginBottom: 16 },
  sectionLbl: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 20, marginBottom: 8 },
  block: { backgroundColor: p.surface, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: p.border, marginBottom: 12 },
  gtCard: { padding: 16, borderRadius: 12, backgroundColor: 'rgba(59,130,246,0.08)', borderWidth: 1, borderColor: '#3b82f6', marginBottom: 16 },
  gtTitle: { fontSize: 14, fontWeight: '900', color: '#3b82f6', marginBottom: 8 },
  gtBody: { fontSize: 12, color: p.text, lineHeight: 18, marginBottom: 6 },
  cta: { padding: 16, borderRadius: 12, backgroundColor: p.neon, alignItems: 'center' },
  ctaTxt: { fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 },
});
