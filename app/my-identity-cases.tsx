import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from 'src/api/supabase';
import { useTheme } from 'src/theme';

const API = (process.env.EXPO_PUBLIC_GAIA_API_URL || 'https://gaia-api-xuly.onrender.com').replace(/\/$/, '');

export default function MyIdentityCases() {
  const router = useRouter();
  const { palette: p } = useTheme();
  const styles = useMemo(() => makeStyles(p), [p]);
  const [cases, setCases] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Sign in to view your identity cases.');
      const response = await fetch(API + '/identity/onboarding/cases', {
        headers: { Accept: 'application/json', Authorization: 'Bearer ' + session.access_token },
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.detail || 'Could not load identity cases.');
      setCases(body.cases || []);
    } catch (e: any) { setError(e.message || 'Identity cases are unavailable.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  return <View style={styles.root}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={p.neon} />}>
      <Pressable onPress={() => router.back()}><Text style={styles.back}>‹ BACK</Text></Pressable>
      <Text style={styles.eyebrow}>DARKMOORAI · IDENTITY</Text>
      <Text style={styles.title}>My Identity Cases</Text>
      <Text style={styles.subtitle}>Track your identity onboarding requests and respond when a reviewer asks for additional evidence.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? <ActivityIndicator color={p.neon} style={{ marginVertical: 25 }} /> : null}
      {!loading && !cases.length ? <View style={styles.card}>
        <Text style={styles.cardTitle}>No identity cases found</Text>
        <Text style={styles.muted}>When you submit an identity onboarding request, its status will appear here.</Text>
      </View> : null}
      {cases.map(item => <View key={item.id} style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.country}>{item.operating_country_code || item.residence_country_code || '—'}</Text>
          <Text style={styles.status}>{String(item.status || '').replaceAll('_', ' ').toUpperCase()}</Text>
        </View>
        <Text style={styles.cardTitle}>{String(item.subject_role || 'identity').toUpperCase()} · {item.id.slice(0, 8).toUpperCase()}</Text>
        <Text style={styles.muted}>Last updated: {item.updated_at ? new Date(item.updated_at).toLocaleString() : '—'}</Text>
        <Pressable onPress={() => router.push({ pathname: '/identity-evidence-response' as any, params: { caseId: item.id } })}
          style={styles.button}>
          <Text style={styles.buttonText}>VIEW REQUESTED EVIDENCE →</Text>
        </Pressable>
      </View>)}
      <View style={{ height: 30 }} />
    </ScrollView>
  </View>;
}

const makeStyles = (p: any) => StyleSheet.create({
  root: { flex: 1, backgroundColor: p.obsidian },
  content: { padding: 18, paddingTop: 58, paddingBottom: 40 },
  back: { color: p.textMuted, fontSize: 13, fontWeight: '800', marginBottom: 18 },
  eyebrow: { color: p.neon, fontSize: 10, fontWeight: '900', letterSpacing: 2 },
  title: { color: p.text, fontSize: 29, fontWeight: '900', marginTop: 7 },
  subtitle: { color: p.textMuted, fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 18 },
  card: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 12, padding: 14, marginBottom: 9 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 7 },
  country: { color: p.neon, fontSize: 11, fontWeight: '900' },
  status: { color: '#f5b942', fontSize: 9, fontWeight: '900' },
  cardTitle: { color: p.text, fontSize: 12, fontWeight: '900', marginBottom: 5 },
  muted: { color: p.textMuted, fontSize: 11, lineHeight: 16 },
  button: { backgroundColor: p.neon, borderRadius: 9, padding: 12, alignItems: 'center', marginTop: 12 },
  buttonText: { color: '#06120c', fontSize: 10, fontWeight: '900' },
  error: { color: '#ff7777', fontSize: 12, marginVertical: 10 },
});
