import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useTheme } from '../src/theme';
import { supabase } from '../src/api/supabase';

export default function Verify() {
  const router = useRouter();
  const { palette } = useTheme();
  const params = useLocalSearchParams<{ farmerId?: string }>();
  const styles = createStyles(palette);

  const [loading, setLoading] = useState(true);
  const [farmer, setFarmer] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        if (!params.farmerId) {
          setError('No farmer selected');
          setLoading(false);
          return;
        }
        const { data, error: dbErr } = await supabase
          .from('farmer_registry')
          .select('user_id, full_name, phone, state, lga, kyc_status')
          .eq('user_id', params.farmerId)
          .maybeSingle();
        if (dbErr) { setError(dbErr.message); }
        else { setFarmer(data); }
      } catch (e: any) {
        setError(e?.message || 'Failed to load');
      } finally {
        setLoading(false);
      }
    })();
  }, [params.farmerId]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={palette.neon} />
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTxt}>{error}</Text>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backBtnTxt}>GO BACK</Text>
        </Pressable>
      </View>
    );
  }

  if (!farmer) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTxt}>Farmer not found</Text>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backBtnTxt}>GO BACK</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Verify Farmer</Text>
        <Text style={styles.sub}>{farmer.full_name || 'Farmer'}</Text>

        <View style={styles.card}>
          <Text style={styles.cardLbl}>NAME</Text>
          <Text style={styles.cardVal}>{farmer.full_name || '—'}</Text>
          <Text style={styles.cardLbl}>PHONE</Text>
          <Text style={styles.cardVal}>{farmer.phone || '—'}</Text>
          <Text style={styles.cardLbl}>STATE / LGA</Text>
          <Text style={styles.cardVal}>{farmer.state || '—'} / {farmer.lga || '—'}</Text>
          <Text style={styles.cardLbl}>KYC STATUS</Text>
          <Text style={[styles.cardVal, { color: farmer.kyc_status === 'approved' ? palette.neon : '#ffb300' }]}>
            {String(farmer.kyc_status || 'unverified').toUpperCase()}
          </Text>
        </View>

        <Pressable onPress={() => router.push(`/farm-mapping?farmerId=${farmer.user_id}` as any)} style={styles.cta}>
          <Text style={styles.ctaTxt}>DRAW FARM POLYGON</Text>
        </Pressable>

        <Pressable onPress={() => router.push('/wallet' as any)} style={[styles.cta, { backgroundColor: '#3b82f6', marginTop: 10 }]}>
          <Text style={[styles.ctaTxt, { color: '#fff' }]}>TOP UP WALLET</Text>
        </Pressable>

        <View style={{ height: 60 }} />
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian, padding: 20 },
  errorTxt: { fontSize: 14, color: '#ff3b5c', fontWeight: '800', textAlign: 'center', marginBottom: 20 },
  backBtn: { paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: p.neon },
  backBtnTxt: { fontSize: 12, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 60 },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '900', color: p.text },
  sub: { fontSize: 13, color: p.textMuted, marginTop: 4, marginBottom: 20 },
  card: { backgroundColor: p.surface, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: p.border, marginBottom: 20 },
  cardLbl: { fontSize: 10, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginTop: 12 },
  cardVal: { fontSize: 15, fontWeight: '800', color: p.text, marginTop: 4 },
  cta: { backgroundColor: p.neon, paddingVertical: 16, borderRadius: 12, alignItems: 'center' },
  ctaTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
});
