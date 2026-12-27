import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert, Share, Modal } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';
import { PRIVACY_NOTICE_TEXT, TERMS_TEXT, PRIVACY_NOTICE_VERSION, TERMS_VERSION } from 'src/legal/farmer-legal';

export default function MyData() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const user = useAuth((s) => s.user);

  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<'privacy' | 'terms'>('privacy');

  const load = useCallback(async () => {
    if (!user) return;
    setBusy(true);
    try {
      const { data: d } = await supabase.rpc('farmer_my_data');
      const { data: consentStatus } = await supabase.rpc('farmer_my_consent_status');
      setData({ ...(d || {}), consent: consentStatus || {} });
    } catch {}
    setBusy(false);
  }, [user]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const exportData = async () => {
    if (!data) return;
    try {
      const json = JSON.stringify(data, null, 2);
      await Share.share({ message: json, title: 'My GAIA Data' });
    } catch {}
  };

  const withdrawConsent = () => {
    Alert.alert(
      'Withdraw optional sensitive-data consent?',
      'This withdraws your explicit consent for optional disability and/or vulnerability data. It does not withdraw the Privacy Notice acknowledgement or stop processing that relies on another lawful basis. The affected optional fields may be removed or no longer used.',
      [
        { text: 'Keep consent', style: 'cancel' },
        { text: 'Withdraw consent', style: 'destructive', onPress: async () => {
          setWithdrawing(true);
          const { error } = await supabase.rpc('farmer_withdraw_data_consent', {
            p_reason: 'Farmer initiated withdrawal from My Data',
          });
          setWithdrawing(false);
          if (error) Alert.alert('Unable to withdraw', error.message);
          else {
            Alert.alert('Withdrawal recorded', 'Your consent withdrawal has been recorded. Contact darkmoorltd@gmail.com for questions or to exercise other data rights.');
            load();
          }
        }},
      ],
    );
  };

  const requestDeletion = () => {
    Alert.alert(
      'Request account deletion?',
      'Under NDPA 2023, you can request deletion of your data. GAIA will process this within 30 days. Some data may be retained for legal/compliance reasons.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Request Deletion', style: 'destructive', onPress: async () => {
          setDeleting(true);
          const { error } = await supabase.from('data_deletion_requests').insert({
            user_id: user?.id, reason: 'User-initiated DSAR', status: 'pending',
          });
          setDeleting(false);
          if (error) Alert.alert('Failed', error.message);
          else Alert.alert('Request submitted', 'The GAIA team will process your request within 30 days.');
        }},
      ],
    );
  };

  if (busy) return <View style={styles.center}><ActivityIndicator color={palette.neon} /></View>;

  const profile = data?.profile || {};
  const registry = data?.registry || {};
  const consent = data?.consent || {};
  const audit = data?.audit || [];
  const grievances = data?.grievances || [];

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>My Data</Text>
        <Text style={styles.sub}>NDPA 2023 · Right of Access</Text>

        <Text style={styles.sectionLabel}>ACCOUNT</Text>
        <View style={styles.card}>
          <KV k="Email" v={user?.email} styles={styles} />
          <KV k="Name" v={`${profile.first_name || ''} ${profile.last_name || ''}`.trim() || '—'} styles={styles} />
          <KV k="Phone" v={profile.phone || '—'} styles={styles} />
          <KV k="State" v={profile.state || '—'} styles={styles} />
          <KV k="LGA" v={profile.lga || '—'} styles={styles} />
          <KV k="NIN" v={registry.nin ? `••••••${registry.nin.slice(-4)}` : '—'} styles={styles} />
          <KV k="NIN Verified" v={registry.nin_verified ? '✅ Yes' : 'No'} styles={styles} />
        </View>

        <Text style={styles.sectionLabel}>FARM</Text>
        <View style={styles.card}>
          <KV k="Primary Crop" v={registry.crop || '—'} styles={styles} />
          <KV k="Farm Size" v={registry.farm_size_acres ? `${registry.farm_size_acres} acres` : '—'} styles={styles} />
          <KV k="GPS Point" v={registry.gps_lat ? '📍 Captured' : 'Not captured'} styles={styles} />
          <KV k="Polygon" v={registry.farm_polygon ? '🗺️ Drawn' : 'Not drawn'} styles={styles} />
          <KV k="Land Tenure" v={registry.land_tenure || '—'} styles={styles} />
          <KV k="Cooperative" v={registry.is_coop_member ? 'Yes' : 'No'} styles={styles} />
        </View>

        <Text style={styles.sectionLabel}>PRIVACY & CONSENT STATUS</Text>
        <View style={styles.card}>
          <KV k="Privacy Notice Acknowledgement" v={consent.notice_acknowledged ? '✅ Acknowledged' : 'Not acknowledged'} styles={styles} />
          <KV k="Acknowledged At" v={consent.notice_acknowledged_at ? new Date(consent.notice_acknowledged_at).toLocaleDateString() : '—'} styles={styles} />
          <KV k="Optional sensitive-data consent" v={consent.sensitive_consent_active ? 'Active' : 'Not active'} styles={styles} />
          <KV k="Sensitive-data categories" v={(consent.sensitive_data_categories || []).join(', ') || '—'} styles={styles} />
        </View>

        <Text style={styles.sectionLabel}>CHANGE HISTORY ({audit.length})</Text>
        <View style={styles.card}>
          {audit.length === 0 ? <Text style={styles.empty}>No changes yet.</Text> :
            audit.slice(0, 10).map((a: any, i: number) => (
              <KV key={i} k={a.action} v={new Date(a.at).toLocaleDateString()} styles={styles} />
            ))}
        </View>

        <Text style={styles.sectionLabel}>MY GRIEVANCES ({grievances.length})</Text>
        <View style={styles.card}>
          {grievances.length === 0 ? <Text style={styles.empty}>None.</Text> :
            grievances.map((g: any, i: number) => (
              <Pressable key={i} onPress={() => router.push('/grievance' as any)}>
                <KV k={g.subject} v={g.status.toUpperCase()} styles={styles} />
              </Pressable>
            ))}
        </View>

        <Text style={styles.sectionLabel}>YOUR RIGHTS</Text>
        <View style={styles.card}>
          <KV k="Privacy notice" v={PRIVACY_NOTICE_VERSION} styles={styles} />
          <KV k="Terms of use" v={TERMS_VERSION} styles={styles} />
          <Pressable onPress={() => { setLegalTab('privacy'); setLegalOpen(true); }} style={styles.actionBtn}>
            <Text style={styles.actionTxt}>READ PRIVACY NOTICE</Text>
          </Pressable>
          <Pressable onPress={() => { setLegalTab('terms'); setLegalOpen(true); }} style={styles.actionBtn}>
            <Text style={styles.actionTxt}>READ TERMS OF USE</Text>
          </Pressable>
        </View>
        <Pressable onPress={exportData} style={styles.actionBtn}>
          <Text style={styles.actionTxt}>📥 EXPORT MY DATA</Text>
        </Pressable>
        <Pressable onPress={requestDeletion} disabled={deleting} style={[styles.actionBtn, { borderColor: palette.danger }]}>
          <Text style={[styles.actionTxt, { color: palette.danger }]}>{deleting ? 'REQUESTING…' : '🗑️ REQUEST DELETION'}</Text>
        </Pressable>
        <Pressable onPress={() => router.push('/grievance' as any)} style={styles.actionBtn}>
          <Text style={styles.actionTxt}>📮 FILE A GRIEVANCE</Text>
        </Pressable>
        {consent.sensitive_consent_active ? (
          <Pressable onPress={withdrawConsent} disabled={withdrawing} style={[styles.actionBtn, { borderColor: palette.danger }]}>
            <Text style={[styles.actionTxt, { color: palette.danger }]}>{withdrawing ? 'WITHDRAWING…' : 'WITHDRAW OPTIONAL SENSITIVE-PRIVACY & CONSENT STATUS'}</Text>
          </Pressable>
        ) : null}

        <View style={{ height: 60 }} />

        <Modal visible={legalOpen} animationType="slide" onRequestClose={() => setLegalOpen(false)}>
          <View style={{ flex: 1, backgroundColor: palette.obsidian, paddingTop: 52 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 18, borderBottomWidth: 1, borderBottomColor: palette.border }}>
              <Text style={{ color: palette.neon, fontWeight: '900' }}>{legalTab === 'privacy' ? 'PRIVACY NOTICE' : 'TERMS OF USE'}</Text>
              <Pressable onPress={() => setLegalOpen(false)}><Text style={{ color: palette.neon, fontWeight: '900' }}>CLOSE ✕</Text></Pressable>
            </View>
            <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 50 }}>
              <Text selectable style={{ color: palette.text, fontSize: 13, lineHeight: 21 }}>
                {legalTab === 'privacy' ? PRIVACY_NOTICE_TEXT : TERMS_TEXT}
              </Text>
            </ScrollView>
          </View>
        </Modal>
      </ScrollView>
    </View>
  );
}

function KV({ k, v, styles }: any) {
  return (
    <View style={styles.row}>
      <Text style={styles.k}>{k}</Text>
      <Text style={styles.v} numberOfLines={2}>{v ?? '—'}</Text>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 56 },
  back: { fontSize: 11, fontWeight: '700', letterSpacing: 1.5, color: p.textMuted, marginBottom: 12 },
  title: { fontSize: 28, fontWeight: '900', color: p.text, letterSpacing: -1 },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4, marginBottom: 20 },
  sectionLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 2, color: p.neon, marginTop: 20, marginBottom: 8 },
  card: { backgroundColor: p.surface, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: p.border },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  k: { fontSize: 12, color: p.textMuted, flex: 1 },
  v: { fontSize: 12, color: p.text, fontWeight: '700', flex: 1.2, textAlign: 'right' },
  empty: { fontSize: 12, color: p.textMuted, fontStyle: 'italic', textAlign: 'center', paddingVertical: 10 },
  actionBtn: { marginTop: 10, padding: 16, borderRadius: 12, borderWidth: 1.5, borderColor: p.borderHi, alignItems: 'center' },
  actionTxt: { fontSize: 12, fontWeight: '900', letterSpacing: 1, color: p.neon },
});
