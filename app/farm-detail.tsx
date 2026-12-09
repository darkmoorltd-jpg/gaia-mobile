import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
  Pressable,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../src/theme';
import { supabase } from '../src/api/supabase';
import { parseBoundary, polygonArea, P } from '../src/utils/geo';

export default function FarmDetail() {
  const router = useRouter();
  // FIX #1: id IS the params — define it once and use it, never reference undefined `params`
  const { id } = useLocalSearchParams<{ id: string }>();
  const { palette } = useTheme();
  const styles = createStyles(palette);

  const [farm, setFarm] = useState<any>(null);
  const [points, setPoints] = useState<P[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('farms')
      .select('id, name, crop, polygon, area_hectares, centroid_lat, centroid_lng, created_at')
      .eq('id', id)
      .maybeSingle();
    if (!error && data) {
      setFarm(data);
      // FIX #3: parseBoundary handles GeoJSON + arrays + object arrays
      setPoints(parseBoundary(data.polygon));
    } else {
      setFarm(null);
    }
    setLoading(false);
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const handleDelete = () => {
    Alert.alert(
      'Delete farm?',
      'This will permanently remove the boundary and farm record.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (!farm) return;
            const { error } = await supabase.from('farms').delete().eq('id', farm.id);
            if (error) Alert.alert('Delete failed', error.message);
            else router.replace('/farms' as any);
          },
        },
      ],
    );
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={palette.neon} size="large" />
      </View>
    );
  }

  if (!farm) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyTxt}>Farm not found</Text>
        <Pressable
          onPress={() => router.replace('/farms' as any)}
          style={[styles.cta, { marginTop: 20 }]}
        >
          <Text style={styles.ctaTxt}>BACK TO FARMS</Text>
        </Pressable>
      </View>
    );
  }

  const area = polygonArea(points);
  const created = farm.created_at
    ? new Date(farm.created_at).toLocaleDateString()
    : '—';

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.back}>BACK</Text>
        </Pressable>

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
          {farm.centroid_lat != null ? (
            <>
              <View style={styles.divider} />
              <Text style={styles.label}>CENTROID</Text>
              <Text style={styles.valueMono}>
                {Number(farm.centroid_lat).toFixed(5)},{' '}
                {Number(farm.centroid_lng ?? farm.centroid_lon).toFixed(5)}
              </Text>
            </>
          ) : null}
        </View>

        {/* FIX #2: remap passes farm ID so FarmMapping opens in edit mode */}
        <Pressable
          onPress={() =>
            router.push(`/farm-mapping?farmerId=${farm.id}` as any)
          }
          style={[styles.cta, { borderWidth: 1.5, backgroundColor: 'transparent', borderColor: palette.neon }]}
        >
          <Text style={[styles.ctaTxt, { color: palette.neon }]}>
            RE-MAP BOUNDARY
          </Text>
        </Pressable>

        <Pressable
          onPress={() =>
            router.push(`/satellite-intelligence?farmId=${farm.id}` as any)
          }
          style={[styles.cta, { marginTop: 12, backgroundColor: '#3b82f6' }]}
        >
          <Text style={[styles.ctaTxt, { color: '#fff' }]}>
            🛰️ SATELLITE INTELLIGENCE
          </Text>
        </Pressable>

        <Pressable
          onPress={handleDelete}
          style={[
            styles.cta,
            {
              marginTop: 12,
              backgroundColor: 'transparent',
              borderWidth: 1.5,
              borderColor: '#ff3b5c',
            },
          ]}
        >
          <Text style={[styles.ctaTxt, { color: '#ff3b5c' }]}>
            DELETE FARM
          </Text>
        </Pressable>

        <View style={{ height: 60 }} />
      </ScrollView>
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
    emptyTxt: { fontSize: 14, color: p.textMuted },
    scroll: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 40 },
    back: {
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 1.5,
      color: p.textMuted,
      marginBottom: 12,
    },
    headerRow: { flexDirection: 'row', alignItems: 'flex-start' },
    kicker: {
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 2,
      color: p.neon,
    },
    title: {
      fontSize: 30,
      fontWeight: '900',
      color: p.text,
      letterSpacing: -1,
      marginTop: 6,
    },
    subtitle: {
      fontSize: 13,
      color: p.neon,
      marginTop: 4,
      fontWeight: '600',
    },
    statCard: {
      marginTop: 20,
      backgroundColor: p.surface,
      padding: 20,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: p.border,
    },
    statRow: { flexDirection: 'row', justifyContent: 'space-between' },
    stat: { alignItems: 'center', flex: 1 },
    statVal: {
      fontSize: 22,
      fontWeight: '900',
      color: p.neon,
      letterSpacing: -0.5,
    },
    statLbl: {
      fontSize: 9,
      color: p.textMuted,
      fontWeight: '800',
      letterSpacing: 1,
      marginTop: 4,
    },
    infoCard: {
      marginTop: 16,
      backgroundColor: p.surface,
      padding: 16,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: p.border,
    },
    label: {
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1.5,
      color: p.textMuted,
      marginBottom: 6,
    },
    value: { fontSize: 14, color: p.text, fontWeight: '600' },
    valueMono: {
      fontSize: 13,
      color: p.text,
      fontFamily: 'monospace',
    },
    divider: {
      height: 1,
      backgroundColor: p.border,
      marginVertical: 12,
    },
    cta: {
      marginTop: 20,
      paddingVertical: 16,
      borderRadius: 12,
      backgroundColor: p.neon,
      alignItems: 'center',
    },
    ctaTxt: {
      fontSize: 13,
      fontWeight: '900',
      color: '#000',
      letterSpacing: 1,
    },
  });
