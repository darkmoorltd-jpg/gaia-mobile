import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';

const ADMIN_EMAIL = 'darkmoorltd@gmail.com';

export default function AdminFarmerOnboarding() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL;
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [stats, setStats] = useState({ registered: 0, phase1Pending: 0, phase2Pending: 0, phase2Approved: 0, phase2Rejected: 0 });
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setBusy(true);
    setLoadError('');
    try {
      const [registry, phase1, phase2] = await Promise.all([
        supabase.from('farmer_registry').select('user_id', { count: 'exact', head: true }),
        supabase.from('farmer_verifications').select('id,status', { count: 'exact' }).in('status', ['pending', 'pending_payment', 'documents_rejected']),
        supabase.rpc('admin_list_pending_verifications', { p_status: 'all' }),
      ]);
      if (registry.error) throw registry.error;
      if (phase1.error) throw phase1.error;
      if (phase2.error) throw phase2.error;
      const phase2Rows = Array.isArray(phase2.data) ? phase2.data : [];
      setStats({
        registered: registry.count || 0,
        phase1Pending: phase1.count || 0,
        phase2Pending: phase2Rows.filter((r: any) => r.status === 'pending').length,
        phase2Approved: phase2Rows.filter((r: any) => r.status === 'approved').length,
        phase2Rejected: phase2Rows.filter((r: any) => r.status === 'rejected').length,
      });
    } catch (e: any) {
      setLoadError(e?.message || 'Could not load farmer onboarding metrics.');
    } finally {
      setBusy(false);
    }
  }, [isAdmin]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }, [load]);

  if (!isAdmin) return <View style={styles.blocked}><Text style={styles.blockedText}>ADMIN ACCESS REQUIRED</Text></View>;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>← ADMIN CONSOLE</Text></Pressable>
        <Text style={styles.eyebrow}>GAIA · NATIONAL FARMER REGISTER</Text>
        <Text style={styles.title}>Farmer Onboarding</Text>
        <Text style={styles.subtitle}>A two-gate approval command centre. Registration approval unlocks farm verification; it does not certify the farm.</Text>

        <View style={styles.metrics}>
          <View style={styles.metric}><Text style={styles.metricValue}>{busy ? '—' : stats.registered.toLocaleString()}</Text><Text style={styles.metricLabel}>REGISTERED RECORDS</Text></View>
          <View style={styles.metric}><Text style={[styles.metricValue, { color: '#ffb547' }]}>{busy ? '—' : stats.phase1Pending.toLocaleString()}</Text><Text style={styles.metricLabel}>PHASE 1 QUEUE</Text></View>
        </View>

        {loadError ? <View style={styles.error}><Text style={styles.errorText}>METRICS UNAVAILABLE · {loadError}</Text></View> : null}

        <View style={styles.flow}>
          <View style={styles.flowNode}><Text style={styles.flowNum}>01</Text><View style={{ flex: 1 }}><Text style={styles.flowTitle}>REGISTRATION REVIEW</Text><Text style={styles.flowCopy}>Identity, personal details, documents and bank-account evidence.</Text></View><View style={[styles.flowDot, { backgroundColor: '#ffb547' }]} /></View>
          <View style={styles.connector} />
          <View style={styles.flowNode}><Text style={styles.flowNum}>02</Text><View style={{ flex: 1 }}><Text style={styles.flowTitle}>FARMER & FARM VERIFICATION</Text><Text style={styles.flowCopy}>Farm profiles, GPS, polygons, enterprises, assets and NDFR data.</Text></View><View style={[styles.flowDot, { backgroundColor: palette.neon }]} /></View>
        </View>

        <Text style={styles.section}>APPROVAL WORKSPACES</Text>
        <Pressable onPress={() => router.push('/admin-farmer-identity' as any)} style={[styles.phaseCard, { borderColor: '#ffb547' }]}>
          <View style={styles.phaseTop}><Text style={[styles.phaseTag, { color: '#ffb547', borderColor: '#ffb547' }]}>GLOBAL IDENTITY</Text><Text style={styles.phaseArrow}>↗</Text></View>
          <Text style={styles.phaseTitle}>Country-scoped Phase 1 Review</Text>
          <Text style={styles.phaseDescription}>Review jurisdiction-configured farmer identity cases, evidence metadata, reviewer recommendations and audit history. Final decisions are enforced by country Admin permissions in the database.</Text>
          <Text style={styles.openAction}>OPEN IDENTITY REVIEW QUEUE →</Text>
        </Pressable>
        <Pressable onPress={() => router.push('/admin-farmers' as any)} style={[styles.phaseCard, { borderColor: '#ffb547' }]}>
          <View style={styles.phaseTop}><Text style={[styles.phaseTag, { color: '#ffb547', borderColor: '#ffb547' }]}>PHASE 01</Text><Text style={styles.phaseArrow}>↗</Text></View>
          <Text style={styles.phaseTitle}>Registration & Identity</Text>
          <Text style={styles.phaseDescription}>Review submitted identity documents, selfie evidence and KYC records. Resolve document issues before the farmer proceeds.</Text>
          <View style={styles.phaseFooter}><Text style={styles.phaseCount}>{busy ? '—' : stats.phase1Pending}</Text><Text style={styles.phaseCountLabel}>records in registration/KYC review</Text></View>
          <Text style={styles.openAction}>OPEN PHASE 1 WORKSPACE →</Text>
        </Pressable>

        <Pressable onPress={() => router.push('/admin-farmer-verifications' as any)} style={[styles.phaseCard, { borderColor: palette.neon }]}>
          <View style={styles.phaseTop}><Text style={[styles.phaseTag, { color: palette.neon, borderColor: palette.neon }]}>PHASE 02</Text><Text style={styles.phaseArrow}>↗</Text></View>
          <Text style={styles.phaseTitle}>Farm & NDFR Verification</Text>
          <Text style={styles.phaseDescription}>Review farm boundaries, GPS evidence, agricultural enterprises, operational data and supporting photos.</Text>
          <View style={styles.phaseStats}>
            <View><Text style={[styles.phaseCount, { color: '#ffb547' }]}>{busy ? '—' : stats.phase2Pending}</Text><Text style={styles.phaseCountLabel}>PENDING</Text></View>
            <View><Text style={[styles.phaseCount, { color: palette.neon }]}>{busy ? '—' : stats.phase2Approved}</Text><Text style={styles.phaseCountLabel}>APPROVED</Text></View>
            <View><Text style={[styles.phaseCount, { color: '#ff526b' }]}>{busy ? '—' : stats.phase2Rejected}</Text><Text style={styles.phaseCountLabel}>REJECTED</Text></View>
          </View>
          <Text style={styles.openAction}>OPEN PHASE 2 WORKSPACE →</Text>
        </Pressable>

        <View style={styles.guardrail}>
          <Text style={styles.guardTitle}>⛨ TWO-GATE CONTROL</Text>
          <Text style={styles.guardCopy}>Phase 1 approval must be recorded before Phase 2 is opened to a farmer. Phase 2 approval is a separate final decision. Never treat identity-document approval as farm verification.</Text>
        </View>
        <Text style={styles.disclaimer}>Queue totals are sourced from the existing registration/KYC and farmer-verification records. This screen is an administrative overview; it does not itself grant approval or enforce the Phase 1 → Phase 2 database transition.</Text>
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 58, paddingBottom: 60 },
  blocked: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  blockedText: { color: '#ff526b', fontSize: 16, fontWeight: '900' },
  back: { color: p.textMuted, fontSize: 11, fontWeight: '900', letterSpacing: 1.2, marginBottom: 22 },
  eyebrow: { color: p.neon, fontSize: 9, fontWeight: '900', letterSpacing: 2.2 },
  title: { color: p.text, fontSize: 30, fontWeight: '900', letterSpacing: -1.2, marginTop: 7 },
  subtitle: { color: p.textMuted, fontSize: 12, lineHeight: 19, marginTop: 8, marginBottom: 20 },
  metrics: { flexDirection: 'row', gap: 10, marginBottom: 18 },
  metric: { flex: 1, padding: 15, borderRadius: 14, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border },
  metricValue: { color: p.text, fontSize: 25, fontWeight: '900' },
  metricLabel: { color: p.textMuted, fontSize: 8, fontWeight: '900', letterSpacing: 1, marginTop: 5 },
  error: { padding: 11, borderRadius: 10, borderWidth: 1, borderColor: '#ff526b', marginBottom: 14 },
  errorText: { color: '#ff526b', fontSize: 10, lineHeight: 16 },
  flow: { padding: 15, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 16, marginBottom: 24 },
  flowNode: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flowNum: { color: p.neon, fontSize: 17, fontWeight: '900' },
  flowTitle: { color: p.text, fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  flowCopy: { color: p.textMuted, fontSize: 10, lineHeight: 15, marginTop: 4 },
  flowDot: { width: 9, height: 9, borderRadius: 5 },
  connector: { height: 20, width: 1, backgroundColor: p.border, marginLeft: 7, marginVertical: 5 },
  section: { color: p.textMuted, fontSize: 9, fontWeight: '900', letterSpacing: 2, marginBottom: 10 },
  phaseCard: { padding: 17, borderRadius: 17, borderWidth: 1.5, backgroundColor: p.surface, marginBottom: 12 },
  phaseTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  phaseTag: { fontSize: 8, fontWeight: '900', letterSpacing: 1.5, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 5 },
  phaseArrow: { color: p.textMuted, fontSize: 18 },
  phaseTitle: { color: p.text, fontSize: 19, fontWeight: '900', marginTop: 14 },
  phaseDescription: { color: p.textMuted, fontSize: 11, lineHeight: 17, marginTop: 6 },
  phaseFooter: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 16 },
  phaseCount: { color: p.text, fontSize: 27, fontWeight: '900' },
  phaseCountLabel: { color: p.textMuted, fontSize: 8, fontWeight: '800', letterSpacing: 1 },
  phaseStats: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: p.border },
  openAction: { color: p.neon, fontSize: 9, fontWeight: '900', letterSpacing: 1.1, marginTop: 17 },
  guardrail: { padding: 15, borderRadius: 13, borderWidth: 1, borderColor: 'rgba(0,255,136,0.35)', backgroundColor: 'rgba(0,255,136,0.05)', marginTop: 8 },
  guardTitle: { color: p.neon, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  guardCopy: { color: p.text, fontSize: 11, lineHeight: 17, marginTop: 7 },
  disclaimer: { color: p.textMuted, fontSize: 9, lineHeight: 14, marginTop: 14 },
});
