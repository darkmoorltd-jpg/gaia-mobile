import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  ActivityIndicator, Alert, Modal, Image, Linking,
  RefreshControl, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';

const ADMIN_EMAIL = 'darkmoorltd@gmail.com';

export default function AdminFarmerReview() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL;
  const styles = createStyles(palette);

  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [decision, setDecision] = useState<null | 'approved' | 'rejected'>(null);
  const [reason, setReason] = useState('');
  const [acting, setActing] = useState(false);

  const load = useCallback(async () => {
    if (!isAdmin || !id) return;
    setBusy(true);
    setError(null);
    try {
      const { data: resp, error: err } = await supabase.rpc('admin_get_verification_detail', {
        p_farmer_id: id,
      });
      if (err) throw err;
      setData(resp);
    } catch (e: any) {
      setError(e.message || 'Failed to load');
    } finally {
      setBusy(false);
    }
  }, [isAdmin, id]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }, [load]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const submitDecision = async () => {
    if (!data || !decision) return;
    if (decision === 'rejected' && reason.trim().length < 3) {
      Alert.alert('Reason required', 'Please provide a rejection reason.');
      return;
    }
    setActing(true);
    try {
      const { data: resp, error: err } = await supabase.rpc('admin_review_verification', {
        p_farmer_id: id,
        p_action: decision,
        p_reason: decision === 'rejected' ? reason.trim() : null,
      });
      if (err) throw err;
      setDecision(null);
      setReason('');
      await load();
      Alert.alert(
        decision === 'approved' ? 'Approved ✅' : 'Rejected',
        decision === 'approved'
          ? `Agent credited ₦${resp.agent_credited || 0}`
          : 'Agent notified of rejection',
        [{ text: 'OK', onPress: () => router.back() }],
      );
    } catch (e: any) {
      Alert.alert('Failed', e.message);
    } finally {
      setActing(false);
    }
  };

  if (!isAdmin) {
    return <View style={styles.blocked}><Text style={styles.blockedTxt}>Access denied</Text></View>;
  }
  if (busy && !data) {
    return <View style={styles.blocked}><ActivityIndicator size="large" color={palette.neon} /></View>;
  }
  if (error) {
    return (
      <View style={styles.blocked}>
        <Text style={styles.blockedTxt}>{error}</Text>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backBtnTxt}>GO BACK</Text>
        </Pressable>
      </View>
    );
  }
  if (!data) return <View style={styles.blocked}><Text style={styles.blockedTxt}>Not found</Text></View>;

  const idn = data.identity || {};
  const kyc = data.kyc || {};
  const addr = data.address || {};
  const farm = data.farm || {};
  const bank = data.banking || {};
  const emg = data.emergency || {};
  const docs = data.documents || {};
  const pay = data.payment || {};
  const agent = data.agent || {};

  const statusColor =
    data.status === 'approved' ? palette.neon :
    data.status === 'pending' ? '#ffb300' :
    data.status === 'rejected' ? '#ff3b5c' : '#888';

  const age = data.submitted_at
    ? Math.floor((Date.now() - new Date(data.submitted_at).getTime()) / 3600000)
    : null;

  const ageOfFarmer = idn.age;

  const Section = ({ title, children }: any) => (
    <View>
      <Text style={styles.sectionLbl}>{title}</Text>
      <View style={styles.block}>{children}</View>
    </View>
  );

  const KV = ({ k, v, mono, action, actionLabel }: any) => (
    <View style={styles.kvRow}>
      <Text style={styles.kvK}>{k}</Text>
      <Text style={[styles.kvV, mono && { fontFamily: 'monospace' }]} numberOfLines={3}>
        {v != null && v !== '' ? String(v) : '—'}
      </Text>
      {action ? (
        <Pressable onPress={action} style={styles.miniBtn}>
          <Text style={styles.miniBtnTxt}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={styles.title} numberOfLines={1}>{idn.full_name || 'Farmer'}</Text>
          {kyc.nin_verified_at ? <Text style={{ fontSize: 18 }}>✅</Text> : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
          <View style={[styles.badge, { borderColor: statusColor }]}>
            <Text style={[styles.badgeTxt, { color: statusColor }]}>
              {String(data.status).toUpperCase()}
            </Text>
          </View>
          {age != null && data.status === 'pending' ? (
            <Text style={[styles.sla, {
              color: age >= 48 ? '#ff3b5c' : age >= 24 ? '#ffb300' : palette.neon,
            }]}>⏱ {age}h in queue</Text>
          ) : null}
        </View>
        {data.rejection_reason ? (
          <View style={styles.rejectBanner}>
            <Text style={styles.rejectLbl}>PREVIOUS REJECTION</Text>
            <Text style={styles.rejectTxt}>{data.rejection_reason}</Text>
          </View>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>

        {Section({ title: 'IDENTITY', children: (
          <>
            <KV k="Full name" v={idn.full_name} />
            <KV k="Email" v={idn.email} />
            <KV k="Phone" v={idn.phone} action={idn.phone ? () => Linking.openURL(`tel:${idn.phone}`) : undefined} actionLabel="Call" />
            <KV k="WhatsApp" v={idn.whatsapp} action={idn.whatsapp ? () => Linking.openURL(`https://wa.me/${idn.whatsapp.replace(/\D/g,'')}`) : undefined} actionLabel="Chat" />
            <KV k="Date of birth" v={idn.date_of_birth ? `${idn.date_of_birth}${ageOfFarmer ? ' (' + ageOfFarmer + ' yrs)' : ''}` : null} />
            <KV k="Gender" v={idn.gender} />
            <KV k="Marital status" v={idn.marital_status} />
          </>
        )})}

        {Section({ title: 'KYC / IDENTITY DOCUMENTS', children: (
          <>
            <KV k="NIN" v={kyc.nin} mono />
            <KV k="NIN verified" v={kyc.nin_verified_at ? '✅ ' + new Date(kyc.nin_verified_at).toLocaleDateString() : '⏳ Not verified'} />
            <KV k="BVN" v={kyc.bvn} mono />
            <KV k="ID type" v={kyc.id_type} />
            <KV k="ID number" v={kyc.id_number} mono />
            <KV k="ID status" v={kyc.id_status} />
            <KV k="Selfie status" v={kyc.selfie_status} />
          </>
        )})}

        {Section({ title: 'ADDRESS', children: (
          <>
            <KV k="State" v={addr.state} />
            <KV k="LGA" v={addr.lga} />
            <KV k="City" v={addr.city} />
            <KV k="Street" v={addr.street_address} />
            <KV k="Full address" v={addr.address} />
            <KV k="Landmark" v={addr.landmark} />
            <KV k="Postal code" v={addr.postal_code} />
            <KV k="Country" v={addr.country} />
          </>
        )})}

        {Section({ title: '🏾 FARM DETAILS', children: (
          <>
            <KV k="Primary crop" v={farm.primary_crops} />
            <KV k="All crops" v={farm.crops} />
            <KV k="Farm state" v={farm.farm_state} />
            <KV k="Farm LGA" v={farm.farm_lga} />
            <KV k="Farm size (acres)" v={farm.farm_size_acres} />
            <KV k="Farm size (text)" v={farm.farm_size_text} />
            <KV k="Farming type" v={farm.farming_type} />
            <KV k="Years experience" v={farm.years_experience} />
            <KV k="Farm address" v={farm.farm_address} />
            <KV k="Household size" v={farm.household_size} />
            <KV k="Literacy level" v={farm.literacy_level === 3 ? 'Literate' : farm.literacy_level === 2 ? 'Semi-literate' : farm.literacy_level === 1 ? 'Illiterate' : null} />
            <KV k="Education" v={farm.education_level === 3 ? 'Tertiary' : farm.education_level === 2 ? 'Secondary' : farm.education_level === 1 ? 'Primary' : farm.education_level === 0 ? 'None' : null} />
            <KV k="Youth (<35)" v={farm.youth ? 'Yes' : 'No'} />
            <KV k="Disability" v={farm.disability} />
            <KV k="GPS" v={farm.gps_lat && farm.gps_lon ? `${Number(farm.gps_lat).toFixed(5)}, ${Number(farm.gps_lon).toFixed(5)}` : null}
              action={farm.gps_lat ? () => Linking.openURL(`https://maps.google.com/?q=${farm.gps_lat},${farm.gps_lon}`) : undefined}
              actionLabel="Map" />
            {farm.farm_polygon ? (
              <Pressable
                onPress={() => Linking.openURL(`https://maps.google.com/?q=${farm.gps_lat},${farm.gps_lon}`)}
                style={styles.actionBtn}>
                <Text style={styles.actionTxt}>🗺️ VIEW FARM POLYGON ({farm.polygon_area_ha} ha)</Text>
              </Pressable>
            ) : null}
            {farm.latest_ndvi ? (
              <KV k="Satellite NDVI" v={`${Number(farm.latest_ndvi).toFixed(3)} · ${farm.latest_ndvi_health}`} />
            ) : null}
          </>
        )})}

        {Section({ title: 'BANKING', children: (
          <>
            <KV k="Bank" v={bank.bank_name} />
            <KV k="Account name" v={bank.account_name} />
            <KV k="Account number" v={bank.account_number} mono />
          </>
        )})}

        {Section({ title: 'EMERGENCY CONTACT', children: (
          <>
            <KV k="Name" v={emg.name} />
            <KV k="Phone" v={emg.phone} action={emg.phone ? () => Linking.openURL(`tel:${emg.phone}`) : undefined} actionLabel="Call" />
            <KV k="Relationship" v={emg.relationship} />
          </>
        )})}

        <Text style={styles.sectionLbl}>📷 DOCUMENTS</Text>
        <View style={styles.docsRow}>
          {docs.id_image_url ? (
            <Pressable onPress={() => Linking.openURL(docs.id_image_url)} style={styles.docTile}>
              <Image source={{ uri: docs.id_image_url }} style={styles.docImg} />
              <Text style={styles.docLbl}>ID DOCUMENT</Text>
            </Pressable>
          ) : (
            <View style={[styles.docTile, styles.docEmpty]}>
              <Text style={styles.docLbl}>NO ID</Text>
            </View>
          )}
          {docs.selfie_url ? (
            <Pressable onPress={() => Linking.openURL(docs.selfie_url)} style={styles.docTile}>
              <Image source={{ uri: docs.selfie_url }} style={styles.docImg} />
              <Text style={styles.docLbl}>SELFIE + ID</Text>
            </Pressable>
          ) : (
            <View style={[styles.docTile, styles.docEmpty]}>
              <Text style={styles.docLbl}>NO SELFIE</Text>
            </View>
          )}
        </View>

        {Section({ title: 'PAYMENT', children: (
          <>
            <KV k="Status" v={pay.payment_status} />
            <KV k="Method" v={pay.payment_method} />
            <KV k="Reference" v={pay.payment_reference} mono />
            <KV k="Fee" v={pay.fee_naira ? `₦${Number(pay.fee_naira).toLocaleString()}` : null} />
          </>
        )})}

        {agent.agent_name ? (
          Section({ title: 'SUBMITTED BY AGENT', children: (
            <>
              <KV k="Agent" v={agent.agent_name} />
              <KV k="Code" v={agent.agent_code} mono />
              <KV k="Zone" v={agent.agent_zone} />
              <KV k="Phone" v={agent.agent_phone} action={agent.agent_phone ? () => Linking.openURL(`tel:${agent.agent_phone}`) : undefined} actionLabel="Call" />
              <KV k="Agent status" v={agent.agent_status} />
              <KV k="Submitted" v={data.submitted_at ? new Date(data.submitted_at).toLocaleString() : null} />
            </>
          )})
        ) : null}

        {data.status === 'pending' ? (
          <View style={styles.decisionRow}>
            <Pressable
              onPress={() => setDecision('rejected')}
              style={[styles.decBtn, { borderColor: '#ff3b5c' }]}>
              <Text style={[styles.decTxt, { color: '#ff3b5c' }]}>REJECT</Text>
            </Pressable>
            <Pressable
              onPress={() => setDecision('approved')}
              style={[styles.decBtn, { borderColor: palette.neon, backgroundColor: palette.neon }]}>
              <Text style={[styles.decTxt, { color: '#000' }]}>APPROVE</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={{ height: 80 }} />
      </ScrollView>

      <Modal visible={!!decision} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {decision === 'approved' ? 'Approve this farmer?' : 'Reject this verification'}
            </Text>
            {decision === 'approved' ? (
              <>
                <Text style={styles.modalBody}>
                  {idn.full_name} will be marked verified. Agent will be credited ₦500 commission.
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 20 }}>
                  <Pressable onPress={() => setDecision(null)} style={[styles.modalBtn, { borderColor: palette.border }]}>
                    <Text style={[styles.modalBtnTxt, { color: palette.text }]}>CANCEL</Text>
                  </Pressable>
                  <Pressable onPress={submitDecision} disabled={acting}
                    style={[styles.modalBtn, { borderColor: palette.neon, backgroundColor: palette.neon }]}>
                    {acting ? <ActivityIndicator color="#000" /> : <Text style={[styles.modalBtnTxt, { color: '#000' }]}>CONFIRM</Text>}
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.modalBody}>Reason shown to agent:</Text>
                <TextInput value={reason} onChangeText={setReason} multiline
                  placeholder="e.g. ID photo illegible, NIN doesn't match name…"
                  placeholderTextColor={palette.textDim} style={styles.notesInput} />
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
                  <Pressable onPress={() => setDecision(null)} style={[styles.modalBtn, { borderColor: palette.border }]}>
                    <Text style={[styles.modalBtnTxt, { color: palette.text }]}>CANCEL</Text>
                  </Pressable>
                  <Pressable onPress={submitDecision} disabled={acting}
                    style={[styles.modalBtn, { borderColor: '#ff3b5c' }]}>
                    {acting ? <ActivityIndicator color="#fff" /> : <Text style={[styles.modalBtnTxt, { color: '#ff3b5c' }]}>REJECT</Text>}
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  blocked: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian, padding: 20 },
  blockedTxt: { fontSize: 15, fontWeight: '800', color: '#ff3b5c', textAlign: 'center', marginBottom: 20 },
  backBtn: { paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: p.neon },
  backBtnTxt: { fontSize: 12, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 8 },
  title: { fontSize: 22, fontWeight: '900', color: p.text, flex: 1 },
  badge: { borderWidth: 1.5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeTxt: { fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  sla: { fontSize: 11, fontWeight: '900' },
  rejectBanner: { marginTop: 12, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#ff3b5c', backgroundColor: 'rgba(255,59,92,0.08)' },
  rejectLbl: { fontSize: 9, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1.5 },
  rejectTxt: { fontSize: 12, color: p.text, marginTop: 4 },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  sectionLbl: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 20, marginBottom: 8 },
  block: { backgroundColor: p.surface, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  kvRow: { flexDirection: 'row', paddingVertical: 5, alignItems: 'flex-start', gap: 6 },
  kvK: { fontSize: 12, color: '#888', width: 130 },
  kvV: { flex: 1, fontSize: 13, color: p.text, fontWeight: '600' },
  miniBtn: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: p.neon },
  miniBtnTxt: { fontSize: 9, fontWeight: '900', color: p.neon, letterSpacing: 0.5 },
  actionBtn: { marginTop: 8, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: p.neon, alignItems: 'center' },
  actionTxt: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  docsRow: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  docTile: { flex: 1, aspectRatio: 0.9, backgroundColor: p.surface, borderRadius: 12, borderWidth: 1, borderColor: p.border, overflow: 'hidden', alignItems: 'center' },
  docEmpty: { justifyContent: 'center' },
  docImg: { width: '100%', flex: 1, resizeMode: 'cover' },
  docLbl: { fontSize: 9, fontWeight: '900', color: p.text, paddingVertical: 6, letterSpacing: 0.5 },
  decisionRow: { flexDirection: 'row', gap: 10, marginTop: 24 },
  decBtn: { flex: 1, paddingVertical: 16, borderRadius: 12, borderWidth: 2, alignItems: 'center' },
  decTxt: { fontSize: 13, fontWeight: '900', letterSpacing: 1.5 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: p.surface, padding: 20, borderRadius: 16 },
  modalTitle: { fontSize: 20, fontWeight: '900', color: p.text, marginBottom: 12 },
  modalBody: { fontSize: 13, color: p.textMuted, lineHeight: 20 },
  notesInput: { marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: p.obsidian, color: p.text, borderWidth: 1, borderColor: p.border, fontSize: 13, minHeight: 80, textAlignVertical: 'top' },
  modalBtn: { flex: 1, paddingVertical: 14, borderRadius: 10, borderWidth: 2, alignItems: 'center' },
  modalBtnTxt: { fontSize: 12, fontWeight: '900', letterSpacing: 1 },
});
