import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  ActivityIndicator, Alert, RefreshControl,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';
import { REGION_CODE_TO_STATE } from '../src/utils/regionCodes';

const ADMIN_EMAIL = 'darkmoorltd@gmail.com';
const STATES = [
  { code: 'NG-AB', name: 'Abia' }, { code: 'NG-AD', name: 'Adamawa' },
  { code: 'NG-AK', name: 'Akwa Ibom' }, { code: 'NG-AN', name: 'Anambra' },
  { code: 'NG-BA', name: 'Bauchi' }, { code: 'NG-BY', name: 'Bayelsa' },
  { code: 'NG-BE', name: 'Benue' }, { code: 'NG-BO', name: 'Borno' },
  { code: 'NG-CR', name: 'Cross River' }, { code: 'NG-DE', name: 'Delta' },
  { code: 'NG-EB', name: 'Ebonyi' }, { code: 'NG-ED', name: 'Edo' },
  { code: 'NG-EK', name: 'Ekiti' }, { code: 'NG-EN', name: 'Enugu' },
  { code: 'NG-FC', name: 'FCT Abuja' }, { code: 'NG-GO', name: 'Gombe' },
  { code: 'NG-IM', name: 'Imo' }, { code: 'NG-JI', name: 'Jigawa' },
  { code: 'NG-KD', name: 'Kaduna' }, { code: 'NG-KN', name: 'Kano' },
  { code: 'NG-KT', name: 'Katsina' }, { code: 'NG-KE', name: 'Kebbi' },
  { code: 'NG-KO', name: 'Kogi' }, { code: 'NG-KW', name: 'Kwara' },
  { code: 'NG-LA', name: 'Lagos' }, { code: 'NG-NA', name: 'Nasarawa' },
  { code: 'NG-NI', name: 'Niger' }, { code: 'NG-OG', name: 'Ogun' },
  { code: 'NG-ON', name: 'Ondo' }, { code: 'NG-OS', name: 'Osun' },
  { code: 'NG-OY', name: 'Oyo' }, { code: 'NG-PL', name: 'Plateau' },
  { code: 'NG-RI', name: 'Rivers' }, { code: 'NG-SO', name: 'Sokoto' },
  { code: 'NG-TA', name: 'Taraba' }, { code: 'NG-YO', name: 'Yobe' },
  { code: 'NG-ZA', name: 'Zamfara' },
];
const SEVERITIES = ['low', 'medium', 'high', 'outbreak'] as const;

export default function AdminOutbreak() {
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL;
  const styles = createStyles(palette);

  const [tab, setTab] = useState<'alerts' | 'push' | 'pending'>('alerts');
  const [alerts, setAlerts] = useState<any[]>([]);
  const [pending, setPending] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [running, setRunning] = useState(false);

  const [region, setRegion] = useState('NG-LA');
  const [disease, setDisease] = useState('');
  const [cropKey, setCropKey] = useState('');
  const [severity, setSeverity] = useState<'low'|'medium'|'high'|'outbreak'>('high');
  const [days, setDays] = useState('30');
  const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setBusy(true);
    try {
      const [{ data: a }, { data: p }] = await Promise.all([
        supabase.from('disease_alerts').select('*')
          .or('valid_until.is.null,valid_until.gt.' + new Date().toISOString())
          .order('created_at', { ascending: false }),
        supabase.rpc('admin_list_pending_scans', { p_limit: 60 }),
      ]);
      setAlerts(a || []);
      setPending(Array.isArray(p) ? p : (p?.data || []));
    } finally { setBusy(false); }
  }, [isAdmin]);

  const refresh = useCallback(async () => { setRefreshing(true); try { await load(); } finally { setRefreshing(false); } }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const pushAlert = async () => {
    if (!disease.trim()) return Alert.alert('Missing', 'Disease name required');
    try {
      const { data, error } = await supabase.rpc('admin_push_alert', {
        p_region_code: region,
        p_disease_label: disease.trim(),
        p_crop_key: cropKey.trim() || null,
        p_severity: severity,
        p_days: parseInt(days) || 30,
        p_notes: notes.trim() || null,
      });
      if (error) throw error;
      Alert.alert('Alert pushed', `Region ${REGION_CODE_TO_STATE[region] || region} will boost for ${disease}`);
      setDisease(''); setNotes('');
      await load();
    } catch (e: any) { Alert.alert('Failed', e.message); }
  };

  const resolveAlert = (a: any) => {
    Alert.alert('Resolve alert?', `${REGION_CODE_TO_STATE[a.region_code] || a.region_code} — ${a.disease_label}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Resolve', style: 'destructive', onPress: async () => {
        try {
          const { error } = await supabase.rpc('admin_resolve_alert', { p_alert_id: a.id });
          if (error) throw error;
          await load();
        } catch (e: any) { Alert.alert('Failed', e.message); }
      }},
    ]);
  };

  const confirmScan = async (s: any) => {
    try {
      const { error } = await supabase.rpc('admin_confirm_scan', { p_scan_id: s.id });
      if (error) throw error;
      await load();
    } catch (e: any) { Alert.alert('Failed', e.message); }
  };

  const runDetection = async () => {
    setRunning(true);
    try {
      const { data, error } = await supabase.rpc('admin_run_outbreak_detection');
      if (error) throw error;
      Alert.alert('Detection complete', `Created ${data?.created ?? 0} new alert(s)`);
      await load();
    } catch (e: any) { Alert.alert('Failed', e.message); }
    finally { setRunning(false); }
  };

  if (!isAdmin) return <View style={styles.blocked}><Text style={styles.blockedTxt}>Access denied</Text></View>;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Outbreak Control</Text>
        <Text style={styles.sub}>{alerts.length} active · {pending.length} pending confirmation</Text>

        <Pressable onPress={runDetection} disabled={running} style={styles.runBtn}>
          {running ? <ActivityIndicator color="#000" /> : <Text style={styles.runBtnTxt}>RUN DETECTION NOW</Text>}
        </Pressable>

        <View style={styles.tabRow}>
          {(['alerts', 'push', 'pending'] as const).map(t => (
            <Pressable key={t} onPress={() => setTab(t)} style={[styles.tabBtn, tab === t && styles.tabActive]}>
              <Text style={[styles.tabTxt, tab === t && { color: '#000' }]}>
                {t === 'alerts' ? `ALERTS (${alerts.length})` : t === 'pending' ? `PENDING (${pending.length})` : 'PUSH ALERT'}
              </Text>
            </Pressable>
          ))}
        </View>

        {busy && alerts.length === 0 ? <ActivityIndicator color={palette.neon} style={{ marginTop: 30 }} /> : null}

        {tab === 'alerts' ? (
          <>
            {alerts.length === 0 && !busy ? <Text style={styles.empty}>No active alerts.</Text> : null}
            {alerts.map(a => {
              const sevColor = a.severity === 'outbreak' ? '#ff3b5c' :
                               a.severity === 'high' ? '#ff3b5c' :
                               a.severity === 'medium' ? '#ffb300' : '#3b82f6';
              return (
                <View key={a.id} style={[styles.card, { borderLeftColor: sevColor, borderLeftWidth: 4 }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={styles.cardTitle}>{REGION_CODE_TO_STATE[a.region_code] || a.region_code}</Text>
                    <View style={[styles.sevBadge, { borderColor: sevColor }]}>
                      <Text style={[styles.sevTxt, { color: sevColor }]}>{a.severity.toUpperCase()}</Text>
                    </View>
                  </View>
                  <Text style={styles.cardDisease}>{a.disease_label}</Text>
                  {a.crop_key ? <Text style={styles.cardMeta}>Crop: {a.crop_key}</Text> : null}
                  {a.notes ? <Text style={styles.cardMeta}>{a.notes}</Text> : null}
                  <Text style={styles.cardMeta}>Source: {a.source} · Expires {a.valid_until ? new Date(a.valid_until).toLocaleDateString() : '—'}</Text>
                  <Pressable onPress={() => resolveAlert(a)} style={styles.resolveBtn}>
                    <Text style={styles.resolveTxt}>RESOLVE</Text>
                  </Pressable>
                </View>
              );
            })}
          </>
        ) : null}

        {tab === 'push' ? (
          <View style={styles.form}>
            <Text style={styles.label}>REGION</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 12 }}>
              {STATES.map(s => (
                <Pressable key={s.code} onPress={() => setRegion(s.code)} style={[styles.chip, region === s.code && styles.chipOn]}>
                  <Text style={[styles.chipTxt, region === s.code && { color: '#000' }]}>{s.name}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <Text style={styles.label}>DISEASE NAME *</Text>
            <TextInput value={disease} onChangeText={setDisease} style={styles.input} placeholder="Northern Corn Leaf Blight" placeholderTextColor={palette.textDim} />

            <Text style={styles.label}>CROP (optional)</Text>
            <TextInput value={cropKey} onChangeText={setCropKey} style={styles.input} placeholder="maize" placeholderTextColor={palette.textDim} />

            <Text style={styles.label}>SEVERITY</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {SEVERITIES.map(s => (
                <Pressable key={s} onPress={() => setSeverity(s)} style={[styles.sevChip, severity === s && styles.sevChipOn]}>
                  <Text style={[styles.sevChipTxt, severity === s && { color: '#000' }]}>{s.toUpperCase()}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>DURATION (days)</Text>
            <TextInput value={days} onChangeText={setDays} keyboardType="number-pad" style={styles.input} placeholderTextColor={palette.textDim} />

            <Text style={styles.label}>NOTES</Text>
            <TextInput value={notes} onChangeText={setNotes} style={[styles.input, { minHeight: 60 }]} multiline placeholderTextColor={palette.textDim} />

            <Pressable onPress={pushAlert} style={styles.pushBtn}>
              <Text style={styles.pushTxt}>PUSH ALERT</Text>
            </Pressable>
            <Text style={styles.hint}>All farmers in this region will get a L3 confidence boost for this disease for {days || '30'} days.</Text>
          </View>
        ) : null}

        {tab === 'pending' ? (
          <>
            {pending.length === 0 && !busy ? <Text style={styles.empty}>No pending scans in quarantine diseases.</Text> : null}
            {pending.map((s: any) => (
              <View key={s.id} style={styles.card}>
                <Text style={styles.cardDisease}>{s.top_label}</Text>
                <Text style={styles.cardMeta}>Confidence: {Number(s.confidence).toFixed(0)}% · Region: {REGION_CODE_TO_STATE[s.region_code] || s.region_code}</Text>
                <Text style={styles.cardMeta}>Crop: {s.crop_key} · View: {s.view_tag || 'upper_blade'}</Text>
                {s.farmer_name ? <Text style={styles.cardMeta}>Farmer: {s.farmer_name} ({s.farmer_state || 'unknown'})</Text> : null}
                <Text style={styles.cardMeta}>{new Date(s.created_at).toLocaleString()}</Text>
                <Pressable onPress={() => confirmScan(s)} style={styles.confirmBtn}>
                  <Text style={styles.confirmTxt}>CONFIRM SCAN</Text>
                </Pressable>
              </View>
            ))}
          </>
        ) : null}

        <View style={{ height: 60 }} />
      </ScrollView>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  blocked: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  blockedTxt: { fontSize: 18, fontWeight: '900', color: '#ff3b5c' },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 60 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '900', color: p.text },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4, marginBottom: 12 },
  runBtn: { backgroundColor: p.neon, paddingVertical: 14, borderRadius: 10, alignItems: 'center', marginBottom: 12 },
  runBtnTxt: { fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 },
  tabRow: { flexDirection: 'row', gap: 4, marginBottom: 14 },
  tabBtn: { flex: 1, paddingVertical: 10, borderRadius: 8, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  tabActive: { backgroundColor: p.neon, borderColor: p.neon },
  tabTxt: { fontSize: 9, fontWeight: '900', color: p.textMuted, letterSpacing: 0.5 },
  empty: { fontSize: 13, color: p.textMuted, textAlign: 'center', marginTop: 30, fontStyle: 'italic' },
  card: { backgroundColor: p.surface, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: p.border, marginBottom: 10 },
  cardTitle: { fontSize: 14, fontWeight: '900', color: p.text, flex: 1 },
  cardDisease: { fontSize: 15, fontWeight: '800', color: p.text, marginTop: 6 },
  cardMeta: { fontSize: 11, color: p.textMuted, marginTop: 4 },
  sevBadge: { borderWidth: 1.5, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  sevTxt: { fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  resolveBtn: { marginTop: 10, padding: 10, borderRadius: 8, borderWidth: 1.5, borderColor: '#ffb300', alignItems: 'center' },
  resolveTxt: { fontSize: 10, fontWeight: '900', color: '#ffb300', letterSpacing: 1 },
  confirmBtn: { marginTop: 10, padding: 10, borderRadius: 8, backgroundColor: p.neon, alignItems: 'center' },
  confirmTxt: { fontSize: 10, fontWeight: '900', color: '#000', letterSpacing: 1 },
  form: { gap: 4 },
  label: { fontSize: 10, fontWeight: '800', color: p.textMuted, marginTop: 14, marginBottom: 6, letterSpacing: 1 },
  input: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, color: p.text, fontSize: 15 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
  chipOn: { backgroundColor: p.neon, borderColor: p.neon },
  chipTxt: { fontSize: 11, fontWeight: '700', color: p.text },
  sevChip: { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface, alignItems: 'center' },
  sevChipOn: { backgroundColor: p.neon, borderColor: p.neon },
  sevChipTxt: { fontSize: 10, fontWeight: '900', color: p.textMuted, letterSpacing: 0.5 },
  pushBtn: { marginTop: 20, backgroundColor: p.neon, paddingVertical: 16, borderRadius: 12, alignItems: 'center' },
  pushTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
  hint: { fontSize: 11, color: p.textMuted, marginTop: 12, fontStyle: 'italic', textAlign: 'center' },
});
