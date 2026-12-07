import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  ActivityIndicator, Alert, Modal, Image, Linking, RefreshControl,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';

const ADMIN_EMAIL = 'darkmoorltd@gmail.com';

const CHECK_ITEMS = [
  { key: 'id_matches_name', label: 'ID image matches name and DOB' },
  { key: 'selfie_matches_id', label: 'Selfie matches ID photo' },
  { key: 'farm_photo_real', label: 'Farm photo looks legitimate' },
  { key: 'bank_matches_name', label: 'Bank account name matches farmer name' },
  { key: 'gps_valid', label: 'GPS pin is in a real farm location' },
] as const;

type CheckKey = typeof CHECK_ITEMS[number]['key'];

export default function AdminFarmerReview() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL;
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState('');
  const [imgModal, setImgModal] = useState<{ url: string; label: string } | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [rejectModal, setRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  const load = useCallback(async () => {
    if (!isAdmin || !id) return;
    setBusy(true);
    setError(null);
    const { data: resp, error: err } = await supabase.rpc('admin_farmer_full_review', {
      p_farmer_id: id,
    });
    if (err) {
      setError(err.message);
    } else {
      setData(resp);
      // pre-fill checklist if already saved
      const savedChecklist = resp?.verification?.checklist || {};
      const init: Record<string, boolean> = {};
      CHECK_ITEMS.forEach(c => { init[c.key] = savedChecklist[c.key]?.done === true; });
      setChecklist(init);
      setNotes(resp?.verification?.approval_notes || '');
    }
    setBusy(false);
  }, [isAdmin, id]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }, [load]);

  useEffect(() => { load(); }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const toggleCheck = (k: CheckKey) =>
    setChecklist(prev => ({ ...prev, [k]: !prev[k] }));

  const approve = () => {
    const checkedCount = Object.values(checklist).filter(Boolean).length;
    const msg = checkedCount < CHECK_ITEMS.length
      ? `Only ${checkedCount}/${CHECK_ITEMS.length} checks done. Approve anyway?`
      : 'Approve this farmer verification?';
    Alert.alert(
      'Approve verification?',
      msg,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'APPROVE', onPress: doApprove },
      ],
    );
  };

  const doApprove = async () => {
    if (!id) return;
    setDeciding(true);
    try {
      const checklistPayload: any = {};
      Object.entries(checklist).forEach(([k, v]) => {
        if (v) checklistPayload[k] = { done: true, by: user?.id, at: new Date().toISOString() };
      });
      const { data: r, error: err } = await supabase.rpc('admin_approve_farmer_verification', {
        p_farmer_id: id,
        p_notes: notes.trim() || null,
        p_checklist: checklistPayload,
      });
      if (err) throw err;
      Alert.alert('Approved ✅', 'Farmer is now verified.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (e: any) {
      Alert.alert('Failed', e.message);
    } finally {
      setDeciding(false);
    }
  };

  const doReject = async () => {
    if (!id) return;
    if (rejectReason.trim().length < 3) {
      Alert.alert('Reason required', 'Enter at least a few characters.');
      return;
    }
    setDeciding(true);
    try {
      const { error: err } = await supabase.rpc('admin_reject_farmer_verification', {
        p_farmer_id: id,
        p_reason: rejectReason.trim(),
      });
      if (err) throw err;
      setRejectModal(false);
      Alert.alert('Rejected', 'Farmer notified. They can resubmit.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (e: any) {
      Alert.alert('Failed', e.message);
    } finally {
      setDeciding(false);
    }
  };

  if (!isAdmin) return <View style={styles.blocked}><Text style={styles.blockedTxt}>Access denied</Text></View>;
  if (busy && !data) return <View style={styles.blocked}><ActivityIndicator size="large" color={palette.neon} /></View>;
  if (error) return (
    <View style={styles.blocked}>
      <Text style={styles.blockedTxt}>{error}</Text>
      <Pressable onPress={() => router.back()} style={{ marginTop: 20 }}>
        <Text style={{ color: palette.textMuted }}>Go back</Text>
      </Pressable>
    </View>
  );
  if (!data) return <View style={styles.blocked}><Text style={styles.blockedTxt}>Not found</Text></View>;

  const f = data.farmer || {};
  const v = data.verification || {};
  const agent = data.agent || {};
  const scans = data.scans || [];
  const batches = data.batches || [];

  const age = f.date_of_birth
    ? Math.floor((Date.now() - new Date(f.date_of_birth).getTime()) / (365.25 * 86400000))
    : null;

  const statusColor =
    v.status === 'approved' ? palette.neon :
    v.status === 'pending' ? '#ffb300' :
    v.status === 'rejected' ? '#ff3b5c' : '#888';

  // Collect all images
  const images: { label: string; url: string | null }[] = [
    { label: 'Government ID', url: v.id_image_url || null },
    { label: 'Selfie with ID', url: v.selfie_url || null },
    { label: 'Farmer Portrait', url: f.farmer_portrait_url || null },
    { label: 'ID Document', url: f.id_document_url || null },
    { label: 'Farm Photo', url: f.asset_photo_url || null },
  ].filter(x => x.url);

  const checkedCount = Object.values(checklist).filter(Boolean).length;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={styles.title} numberOfLines={1}>{f.full_name || 'Farmer'}</Text>
            <View style={[styles.statusBadge, { borderColor: statusColor }]}>
              <Text style={[styles.statusTxt, { color: statusColor }]}>{String(v.status || 'pending').toUpperCase()}</Text>
            </View>
          </View>
          <Text style={styles.sub}>
            {[f.state, f.lga, f.ward].filter(Boolean).join(' · ') || 'No location'}
          </Text>
          <Text style={styles.sub}>
            📞 {f.phone || '—'} · 📅 Submitted {v.created_at ? new Date(v.created_at).toLocaleDateString() : '—'}
          </Text>
        </View>

        <ScrollView contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>

          {/* IMAGES */}
          <Text style={styles.sectionLbl}>IMAGES ({images.length})</Text>
          {images.length === 0 ? (
            <Text style={styles.hint}>No images submitted.</Text>
          ) : (
            <View style={styles.imageGrid}>
              {images.map((img, i) => (
                <Pressable key={i} onPress={() => setImgModal({ url: img.url!, label: img.label })}
                  style={styles.imageTile}>
                  <Image source={{ uri: img.url! }} style={styles.imageThumb} />
                  <Text style={styles.imageLbl} numberOfLines={2}>{img.label}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {/* CHECKLIST */}
          <Text style={styles.sectionLbl}>REVIEW CHECKLIST ({checkedCount}/{CHECK_ITEMS.length})</Text>
          <View style={styles.block}>
            {CHECK_ITEMS.map(item => (
              <Pressable key={item.key} onPress={() => toggleCheck(item.key)} style={styles.checkRow}>
                <View style={[styles.checkbox, checklist[item.key] && styles.checkboxOn]}>
                  {checklist[item.key] ? <Text style={styles.checkMark}>✓</Text> : null}
                </View>
                <Text style={styles.checkLabel}>{item.label}</Text>
              </Pressable>
            ))}
          </View>

          {/* IDENTITY */}
          <Text style={styles.sectionLbl}>IDENTITY</Text>
          <View style={styles.block}>
            <KV k="Full name" v={f.full_name || v.full_name || '—'} />
            <KV k="Phone" v={f.phone || v.phone || '—'} />
            <KV k="Date of birth" v={f.date_of_birth || '—'} />
            <KV k="Age" v={age != null ? `${age} years` : '—'} />
            <KV k="Sex" v={f.sex || '—'} />
            <KV k="NIN" v={f.nin || v.nin || '—'} mono />
            <KV k="NIN verified" v={f.nin_verified ? '✅ Yes' : '⏳ No'} />
            <KV k="BVN" v={f.bvn || v.bvn || '—'} mono />
            <KV k="KYC status" v={f.kyc_status || '—'} />
            <KV k="ID type" v={v.id_type || '—'} />
            <KV k="ID number" v={v.id_number || '—'} mono />
          </View>

          {/* LOCATION */}
          <Text style={styles.sectionLbl}>LOCATION</Text>
          <View style={styles.block}>
            <KV k="State" v={f.state || v.state || '—'} />
            <KV k="LGA" v={f.lga || v.lga || '—'} />
            <KV k="Ward" v={f.ward || '—'} />
            <KV k="Community" v={f.community || '—'} />
            <KV k="Address" v={f.address || v.address || '—'} />
            <KV k="GPS" v={f.gps_lat ? `${f.gps_lat}, ${f.gps_lon}` : (v.gps_lat ? `${v.gps_lat}, ${v.gps_lng}` : '—')} mono />
            {(f.gps_lat || v.gps_lat) ? (
              <Pressable onPress={() => Linking.openURL(`https://maps.google.com/?q=${f.gps_lat || v.gps_lat},${f.gps_lon || v.gps_lng}`)} style={styles.actionBtn}>
                <Text style={styles.actionTxt}>OPEN IN MAPS</Text>
              </Pressable>
            ) : null}
          </View>

          {/* FARM */}
          <Text style={styles.sectionLbl}>FARM</Text>
          <View style={styles.block}>
            <KV k="Category" v={f.farmer_category || '—'} />
            <KV k="Primary crop" v={f.primary_crops || '—'} />
            <KV k="Enterprise count" v={f.enterprise_count != null ? `${f.enterprise_count} ${f.enterprise_unit || ''}` : '—'} />
            <KV k="Farm size (acres)" v={f.farm_size_acres != null ? String(f.farm_size_acres) : '—'} />
            <KV k="Land hectares" v={f.land_area_hectares != null ? String(f.land_area_hectares) : '—'} />
            <KV k="Scale" v={f.farm_size_scale || '—'} />
            <KV k="Land tenure" v={f.land_tenure || '—'} />
            <KV k="Title type" v={f.title_type || '—'} />
            <KV k="Farming since" v={f.farming_start_year ? String(f.farming_start_year) : '—'} />
            <KV k="Season" v={f.farming_season || '—'} />
            <KV k="Practices" v={Array.isArray(f.farming_practices) ? f.farming_practices.join(', ') : '—'} />
            <KV k="Livestock breed" v={f.livestock_breed || '—'} />
            <KV k="Vaccination" v={f.vaccination_status || '—'} />
            <KV k="Water source" v={f.water_source || '—'} />
            <KV k="Storage" v={f.storage_type || '—'} />
            <KV k="Equipment" v={Array.isArray(f.farm_assets) ? f.farm_assets.join(', ') : '—'} />
          </View>

          {/* BANK */}
          <Text style={styles.sectionLbl}>BANK</Text>
          <View style={styles.block}>
            <KV k="Bank" v={f.bank_name || '—'} />
            <KV k="Bank code" v={f.bank_code || '—'} mono />
            <KV k="Account #" v={f.bank_account_number || '—'} mono />
            <KV k="Account name" v={f.bank_account_name || '—'} />
            <KV k="Verified at" v={f.bank_verified_at ? new Date(f.bank_verified_at).toLocaleString() : '—'} />
          </View>

          {/* AGENT */}
          {agent.name ? (
            <>
              <Text style={styles.sectionLbl}>REGISTERED BY AGENT</Text>
              <View style={styles.block}>
                <KV k="Agent name" v={agent.name} />
                <KV k="Agent phone" v={agent.phone || '—'} />
                <KV k="Agent email" v={agent.email || '—'} />
              </View>
            </>
          ) : null}

          {/* SCANS */}
          {scans.length > 0 ? (
            <>
              <Text style={styles.sectionLbl}>FARMER SCANS ({scans.length})</Text>
              <View style={styles.block}>
                {scans.slice(0, 10).map((s: any, i: number) => (
                  <View key={i} style={styles.scanRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.scanType}>{String(s.scan_type || 'scan').toUpperCase()}</Text>
                      {s.subject ? <Text style={styles.scanSub}>{s.subject}</Text> : null}
                      {s.result ? <Text style={styles.scanRes} numberOfLines={2}>{s.result}</Text> : null}
                      <Text style={styles.scanDate}>{new Date(s.created_at).toLocaleString()}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          {/* BATCHES */}
          {batches.length > 0 ? (
            <>
              <Text style={styles.sectionLbl}>BATCHES ({batches.length})</Text>
              <View style={styles.block}>
                {batches.map((b: any, i: number) => (
                  <View key={i} style={styles.batchRow}>
                    <Text style={styles.batchCode}>{b.batch_code}</Text>
                    <Text style={styles.batchMeta}>{b.crop_name} · {b.quantity_kg}kg · {b.status}</Text>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          {/* ADMIN NOTES */}
          <Text style={styles.sectionLbl}>ADMIN NOTES (internal)</Text>
          <TextInput value={notes} onChangeText={setNotes} multiline
            placeholder="Optional internal notes on this decision"
            placeholderTextColor={palette.textMuted}
            style={styles.notesInput} />

          <View style={{ height: 120 }} />
        </ScrollView>

        {/* STICKY FOOTER */}
        {v.status === 'pending' || v.status === 'rejected' ? (
          <View style={styles.footer}>
            <Pressable
              onPress={() => { setRejectReason(''); setRejectModal(true); }}
              disabled={deciding}
              style={[styles.footerBtn, { borderColor: '#ff3b5c' }]}>
              <Text style={[styles.footerBtnTxt, { color: '#ff3b5c' }]}>REJECT</Text>
            </Pressable>
            <Pressable
              onPress={approve}
              disabled={deciding}
              style={[styles.footerBtn, { backgroundColor: palette.neon, borderColor: palette.neon }]}>
              {deciding ? <ActivityIndicator color="#000" /> :
                <Text style={[styles.footerBtnTxt, { color: '#000' }]}>APPROVE</Text>}
            </Pressable>
          </View>
        ) : null}

        {/* IMAGE VIEWER */}
        <Modal visible={!!imgModal} transparent animationType="fade" onRequestClose={() => setImgModal(null)}>
          <View style={styles.imgModalBg}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, paddingTop: 60 }}>
              <Pressable onPress={() => setImgModal(null)}><Text style={{ fontSize: 24, color: '#fff' }}>✕</Text></Pressable>
              <Text style={{ fontSize: 15, fontWeight: '900', color: '#fff' }}>{imgModal?.label}</Text>
              <View style={{ width: 40 }} />
            </View>
            {imgModal?.url ? (
              <Image source={{ uri: imgModal.url }} style={{ flex: 1, width: '100%' }} resizeMode="contain" />
            ) : null}
          </View>
        </Modal>

        {/* REJECT MODAL */}
        <Modal visible={rejectModal} transparent animationType="slide" onRequestClose={() => setRejectModal(false)}>
          <View style={styles.rejectBg}>
            <View style={styles.rejectCard}>
              <Text style={styles.rejectTitle}>Reject verification</Text>
              <Text style={styles.rejectHint}>Reason shown to agent + farmer</Text>
              <TextInput value={rejectReason} onChangeText={setRejectReason} multiline
                placeholder="e.g. ID image is blurry and unreadable"
                placeholderTextColor={palette.textMuted}
                style={styles.rejectInput} />
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
                <Pressable onPress={() => setRejectModal(false)}
                  style={[styles.rejectBtn, { borderColor: palette.border }]}>
                  <Text style={[styles.rejectBtnTxt, { color: palette.text }]}>CANCEL</Text>
                </Pressable>
                <Pressable onPress={doReject} disabled={deciding}
                  style={[styles.rejectBtn, { borderColor: '#ff3b5c' }]}>
                  {deciding ? <ActivityIndicator color="#ff3b5c" /> :
                    <Text style={[styles.rejectBtnTxt, { color: '#ff3b5c' }]}>CONFIRM</Text>}
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </KeyboardAvoidingView>
  );
}

function KV({ k, v, mono }: any) {
  return (
    <View style={{ flexDirection: 'row', paddingVertical: 6, alignItems: 'flex-start' }}>
      <Text style={{ fontSize: 12, color: '#444444', width: 130 }}>{k}</Text>
      <Text style={{ flex: 1, fontSize: 13, color: '#000000', fontFamily: mono ? 'monospace' : undefined }}>{v}</Text>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  blocked: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian, padding: 20 },
  blockedTxt: { fontSize: 16, fontWeight: '900', color: '#ff3b5c', textAlign: 'center' },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 8 },
  title: { fontSize: 22, fontWeight: '900', color: p.text, flex: 1 },
  statusBadge: { borderWidth: 1.5, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 6 },
  statusTxt: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4 },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  sectionLbl: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 20, marginBottom: 8 },
  hint: { fontSize: 12, color: p.textMuted, fontStyle: 'italic', marginBottom: 8 },
  block: { backgroundColor: '#ffffff', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)', marginBottom: 8 },
  imageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  imageTile: { width: '31%', aspectRatio: 1, backgroundColor: p.surface, borderRadius: 10, borderWidth: 1, borderColor: p.border, overflow: 'hidden' },
  imageThumb: { width: '100%', height: '75%' },
  imageLbl: { fontSize: 9, fontWeight: '800', color: p.text, textAlign: 'center', padding: 4 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  checkbox: { width: 22, height: 22, borderRadius: 5, borderWidth: 2, borderColor: p.border, alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { borderColor: p.neon, backgroundColor: p.neon },
  checkMark: { fontSize: 14, fontWeight: '900', color: '#000' },
  checkLabel: { flex: 1, fontSize: 13, color: p.text },
  actionBtn: { marginTop: 10, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: p.neon, alignItems: 'center' },
  actionTxt: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  scanRow: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  scanType: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  scanSub: { fontSize: 12, color: p.text, marginTop: 2, fontWeight: '700' },
  scanRes: { fontSize: 11, color: p.textMuted, marginTop: 2 },
  scanDate: { fontSize: 10, color: p.textDim, marginTop: 4 },
  batchRow: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  batchCode: { fontSize: 12, fontWeight: '900', color: p.text, fontFamily: 'monospace' },
  batchMeta: { fontSize: 11, color: p.textMuted, marginTop: 2 },
  notesInput: { backgroundColor: '#ffffff', color: '#000000', padding: 12, borderRadius: 10, fontSize: 13, minHeight: 80, textAlignVertical: 'top', borderWidth: 1, borderColor: 'rgba(0,0,0,0.2)' },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', gap: 10, padding: 16, paddingBottom: 30, backgroundColor: p.obsidian, borderTopWidth: 1, borderTopColor: p.border },
  footerBtn: { flex: 1, paddingVertical: 16, borderRadius: 12, borderWidth: 2, alignItems: 'center' },
  footerBtnTxt: { fontSize: 13, fontWeight: '900', letterSpacing: 1 },
  imgModalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.98)' },
  rejectBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', padding: 20 },
  rejectCard: { backgroundColor: p.surface, padding: 20, borderRadius: 16 },
  rejectTitle: { fontSize: 18, fontWeight: '900', color: p.text, marginBottom: 4 },
  rejectHint: { fontSize: 11, color: p.textMuted, marginBottom: 12 },
  rejectInput: { backgroundColor: '#ffffff', color: '#000000', padding: 12, borderRadius: 10, fontSize: 13, minHeight: 80, textAlignVertical: 'top', borderWidth: 1, borderColor: 'rgba(0,0,0,0.2)' },
  rejectBtn: { flex: 1, paddingVertical: 14, borderWidth: 2, borderRadius: 10, alignItems: 'center' },
  rejectBtnTxt: { fontSize: 11, fontWeight: '900', letterSpacing: 1 },
});
