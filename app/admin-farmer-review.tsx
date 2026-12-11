import React, { useCallback, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  ActivityIndicator, Alert, Modal, Image, Linking, RefreshControl,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';

const ADMIN_EMAIL = 'darkmoorltd@gmail.com';
const MANDATORY = ['id_matches_name', 'selfie_matches_id', 'location_consistent'] as const;
const OPTIONAL = ['called_farmer', 'nin_manually_verified'] as const;
const ALL_ITEMS = [...MANDATORY, ...OPTIONAL];
const LABELS: Record<string, string> = {
  id_matches_name: 'ID document is legible and matches typed name',
  selfie_matches_id: 'Selfie matches ID photo',
  location_consistent: 'State/LGA consistent with address',
  called_farmer: 'Called farmer to confirm submission',
  nin_manually_verified: 'NIN manually cross-checked against NIMDC slip',
};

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
  const [notes, setNotes] = useState('');
  const [notesDirty, setNotesDirty] = useState(false);
  const [docModal, setDocModal] = useState<{ label: string; url: string } | null>(null);

  const [rejectModal, setRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [deciding, setDeciding] = useState(false);

  const load = useCallback(async () => {
    if (!isAdmin || !id) return;
    setBusy(true);
    try {
      const { data: rpc, error } = await supabase.rpc('admin_review_farmer_verification', { p_farmer_id: id });
      if (error) throw error;
      setData(rpc);
      setNotes(rpc?.verification?.admin_notes || '');
      setNotesDirty(false);
    } catch (e: any) {
      Alert.alert('Load failed', e.message);
    } finally {
      setBusy(false);
    }
  }, [isAdmin, id]);

  const refresh = useCallback(async () => { setRefreshing(true); try { await load(); } finally { setRefreshing(false); } }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const reg = data?.registry || {};
  const ver = data?.verification || {};
  const prof = data?.profile || {};
  const agent = data?.agent || {};
  const enterprises = Array.isArray(data?.enterprises) ? data.enterprises : [];

  const checklist = ver.checklist || {};
  const isDone = (k: string) => checklist[k]?.done === true;
  const mandatoryDone = MANDATORY.every(isDone);
  const doneCount = ALL_ITEMS.filter(isDone).length;

  const toggleCheck = async (k: string) => {
    const next = { ...checklist };
    if (next[k]?.done) delete next[k];
    else next[k] = { done: true, by: user?.id, at: new Date().toISOString() };
    setData({ ...data, verification: { ...ver, checklist: next } });
    try {
      await supabase.rpc('admin_save_verification_checklist', { p_farmer_id: id, p_checklist: next });
    } catch (e: any) {
      Alert.alert('Save failed', e.message);
      await load();
    }
  };

  const saveNotes = async () => {
    try {
      await supabase.from('farmer_verifications').update({ admin_notes: notes }).eq('user_id', id);
      setNotesDirty(false);
      await load();
    } catch (e: any) { Alert.alert('Failed', e.message); }
  };

  const approve = () => {
    if (!mandatoryDone) return Alert.alert('Cannot approve', 'Complete the 3 mandatory checklist items first.');
    Alert.alert('Approve farmer?', `${reg.full_name || 'This farmer'} will be verified and agent earns ₦500.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Approve', onPress: async () => {
        setDeciding(true);
        try {
          const { error } = await supabase.rpc('admin_approve_farmer_verification', {
            p_farmer_id: id,
            p_notes: notes.trim() || null,
          });
          if (error) throw error;
          await load();
          Alert.alert('Approved ✅', 'Agent commission queued (₦500).');
        } catch (e: any) { Alert.alert('Approve failed', e.message); }
        finally { setDeciding(false); }
      }},
    ]);
  };

  const reject = async () => {
    if (rejectReason.trim().length < 3) return Alert.alert('Reason required');
    setDeciding(true);
    try {
      const { error } = await supabase.rpc('admin_reject_farmer_verification', {
        p_farmer_id: id,
        p_reason: rejectReason.trim(),
      });
      if (error) throw error;
      setRejectModal(false);
      setRejectReason('');
      await load();
      Alert.alert('Rejected', 'Farmer will see reason and can resubmit.');
    } catch (e: any) { Alert.alert('Reject failed', e.message); }
    finally { setDeciding(false); }
  };

  const getDocUrl = (stored: string | null | undefined): string | null => {
    if (!stored) return null;
    if (stored.startsWith('http')) return stored;
    return null;
  };

  const docs = useMemo(() => {
    const list: { label: string; url: string }[] = [];
    const add = (label: string, stored: any) => {
      const url = getDocUrl(stored);
      if (url) list.push({ label, url });
    };
    add('ID Document', ver.id_image_url);
    add('Selfie with ID', ver.selfie_url);
    add('Farm Photo', reg.asset_photo_url);
    add('Farmer Portrait', reg.farmer_portrait_url);
    add('Government ID (registry)', reg.id_document_url);
    return list;
  }, [ver, reg]);

  if (!isAdmin) return <View style={styles.blocked}><Text style={styles.blockedTxt}>Access denied</Text></View>;
  if (busy && !data) return <View style={styles.blocked}><ActivityIndicator color={palette.neon} size="large" /></View>;
  if (!data) return <View style={styles.blocked}><Text style={styles.blockedTxt}>Farmer not found</Text></View>;

  const status = String(ver.status || 'pending').toLowerCase();
  const statusColor =
    status === 'approved' ? palette.neon :
    status === 'rejected' ? '#ff3b5c' :
    status === 'needs_fix' ? '#3b82f6' : '#ffb300';
  const age = ver.resubmitted_at || ver.created_at
    ? Math.floor((Date.now() - new Date(ver.resubmitted_at || ver.created_at).getTime()) / 3600000)
    : null;

  const section = (title: string, children: React.ReactNode) => (
    <View key={title}>
      <Text style={styles.sectionLbl}>{title}</Text>
      <View style={styles.block}>{children}</View>
    </View>
  );
  const KV = (k: string, v: any, mono = false) => (
    <View style={styles.kvRow} key={k}>
      <Text style={styles.kvK}>{k}</Text>
      <Text style={[styles.kvV, mono && { fontFamily: 'monospace' }]}>{v ?? '—'}</Text>
    </View>
  );
  const Row = (ok: boolean, text: string) => (
    <View key={text} style={{ flexDirection: 'row', gap: 8, paddingVertical: 6, alignItems: 'flex-start' }}>
      <Text style={{ fontSize: 14 }}>{ok ? '✅' : '⏳'}</Text>
      <Text style={{ flex: 1, fontSize: 12, color: ok ? '#fff' : '#ffb300' }}>{text}</Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={styles.title} numberOfLines={1}>{reg.full_name || 'Farmer'}</Text>
          {age != null && status === 'pending' ? (
            <Text style={{ fontSize: 12, fontWeight: '900', color: age >= 48 ? '#ff3b5c' : age >= 24 ? '#ffb300' : palette.neon }}>
              ⏱ {age}h
            </Text>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, alignItems: 'center' }}>
          <View style={[styles.statusBadge, { borderColor: statusColor }]}>
            <Text style={[styles.statusTxt, { color: statusColor }]}>{status.toUpperCase()}</Text>
          </View>
          {reg.nin_verified ? <Text style={{ fontSize: 14 }}>✅ NIN</Text> : null}
          {reg.unique_farmer_id ? <Text style={styles.mono}>{reg.unique_farmer_id}</Text> : null}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>

        {section('VERIFICATION STATUS', <>
          {Row(!!ver.id_image_url, ver.id_image_url ? 'ID document uploaded' : 'ID document missing')}
          {Row(!!ver.selfie_url, ver.selfie_url ? 'Selfie with ID uploaded' : 'Selfie missing')}
          {Row(!!reg.nin && reg.nin_verified, reg.nin ? `NIN: ${reg.nin}${reg.nin_verified ? ' (verified)' : ' (unverified)'}` : 'NIN not provided')}
          {Row(!!reg.bank_account_number, reg.bank_account_number ? `Bank: ${reg.bank_name || '—'} · ${reg.bank_account_number}` : 'Bank not provided')}
          {Row(!!reg.gps_lat, reg.gps_lat ? `GPS: ${Number(reg.gps_lat).toFixed(4)}, ${Number(reg.gps_lon).toFixed(4)}` : 'GPS missing')}
          {Row(!!reg.asset_photo_url, reg.asset_photo_url ? 'Farm photo uploaded' : 'Farm photo missing')}
          {ver.rejection_reason ? (
            <View style={{ marginTop: 8, padding: 10, backgroundColor: 'rgba(255,59,92,0.1)', borderRadius: 8 }}>
              <Text style={{ fontSize: 11, color: '#ff3b5c', fontWeight: '800' }}>Previous rejection: {ver.rejection_reason}</Text>
            </View>
          ) : null}
        </>)}

        {section('IDENTITY', <>
          {KV('Full name', reg.full_name)}
          {KV('Phone', reg.phone)}
          {KV('Email', prof.email || '—')}
          {KV('Date of birth', reg.date_of_birth || '—')}
          {KV('Age', reg.date_of_birth ? `${Math.floor((Date.now() - new Date(reg.date_of_birth).getTime()) / (365.25 * 86400000))} years` : '—')}
          {KV('Sex', reg.sex || '—')}
          {KV('NIN', reg.nin, true)}
          {KV('NIN verified', reg.nin_verified ? '✅ Yes' : '⏳ No')}
          {KV('BVN', reg.bvn, true)}
          {KV('KYC status', reg.kyc_status || '—')}
        </>)}

        {section('LOCATION', <>
          {KV('State', reg.state)}
          {KV('LGA', reg.lga)}
          {KV('Ward', reg.ward)}
          {KV('Community', reg.community)}
          {KV('Address', reg.address || ver.address)}
          {KV('GPS', reg.gps_lat ? `${Number(reg.gps_lat).toFixed(6)}, ${Number(reg.gps_lon).toFixed(6)}` : '—', true)}
          {reg.gps_lat ? (
            <Pressable onPress={() => Linking.openURL(`https://maps.google.com/?q=${reg.gps_lat},${reg.gps_lon}`)} style={styles.actionBtn}>
              <Text style={styles.actionTxt}>OPEN IN MAPS</Text>
            </Pressable>
          ) : null}
        </>)}

        {section(`FARM ENTERPRISES (${enterprises.length})`, <>
          {enterprises.length === 0 ? <Text style={styles.hint}>No enterprise records captured.</Text> : null}
          {enterprises.map((e: any, i: number) => (
            <View key={i} style={[styles.entCard, e.is_primary && { borderColor: palette.neon }]}>
              <Text style={[styles.entBadge, e.is_primary && { color: palette.neon }]}>
                {e.is_primary ? '★ PRIMARY' : `ENTERPRISE ${i + 1}`}
              </Text>
              {KV('Category', e.category)}
              {KV('Type', e.subcategory)}
              {e.count != null ? KV('Count', `${e.count} ${e.count_unit || ''}`) : null}
              {e.size_acres != null ? KV('Size', `${e.size_acres} acres`) : null}
            </View>
          ))}
          {enterprises.length === 0 ? null : (
            <Text style={styles.hint}>
              Total: {enterprises.reduce((s: number, e: any) => s + (Number(e.size_acres) || 0), 0).toFixed(2)} acres across {enterprises.length} enterprise{enterprises.length > 1 ? 's' : ''}
            </Text>
          )}
        </>)}

        {section('FARM OPERATIONS (PRIMARY)', <>
          {KV('Primary crops', reg.primary_crops)}
          {KV('Farm category', reg.farmer_category)}
          {KV('Farm size (acres)', reg.farm_size_acres)}
          {KV('Size (hectares)', reg.land_area_hectares)}
          {KV('Farm scale', reg.farm_size_scale)}
          {KV('Land tenure', reg.land_tenure)}
          {KV('Title type', reg.title_type)}
          {KV('Title #', reg.title_number)}
          {KV('Orientation', reg.farm_orientation)}
          {KV('Farming start year', reg.farming_start_year)}
          {KV('Season', reg.farming_season)}
          {KV('Current season', reg.current_season)}
          {KV('Expected yield', reg.expected_yield_kg ? `${reg.expected_yield_kg} kg` : '—')}
          {KV('Last harvest', reg.last_harvest_yield_kg ? `${reg.last_harvest_yield_kg} kg` : '—')}
          {KV('Practices', Array.isArray(reg.farming_practices) ? reg.farming_practices.join(', ') : '—')}
          {KV('Water source', reg.water_source)}
          {KV('Storage', reg.storage_type)}
          {KV('Equipment', Array.isArray(reg.farm_assets) ? reg.farm_assets.join(', ') : '—')}
          {reg.livestock_breed ? KV('Livestock breed', reg.livestock_breed) : null}
          {reg.vaccination_status ? KV('Vaccination', reg.vaccination_status) : null}
        </>)}

        {section('BANKING', <>
          {KV('Bank', reg.bank_name)}
          {KV('Account name', reg.bank_account_name)}
          {KV('Account #', reg.bank_account_number, true)}
          {KV('Verified at', reg.bank_verified_at ? new Date(reg.bank_verified_at).toLocaleString() : 'Not verified')}
        </>)}

        {section(`DOCUMENTS (${docs.length})`, <>
          {docs.length === 0 ? <Text style={styles.hint}>No documents on file.</Text> : null}
          {docs.map((d, i) => (
            <Pressable key={i} onPress={() => setDocModal(d)} style={styles.docRow}>
              <Text style={styles.docLabel}>📄 {d.label}</Text>
              <Text style={styles.docOpen}>OPEN →</Text>
            </Pressable>
          ))}
        </>)}

        {section('AGENT PROVENANCE', <>
          {KV('Agent name', agent.name || '—')}
          {KV('Agent phone', agent.phone || '—')}
          {KV('Agent email', agent.email || '—')}
          {KV('Registered at', reg.created_at ? new Date(reg.created_at).toLocaleString() : '—')}
        </>)}

        {section('ADMIN NOTES (internal)', <>
          <TextInput
            value={notes}
            onChangeText={t => { setNotes(t); setNotesDirty(true); }}
            multiline
            placeholder="Internal notes, not shown to farmer"
            placeholderTextColor={palette.textDim}
            style={styles.notesInput}
          />
          {notesDirty ? (
            <Pressable onPress={saveNotes} style={styles.saveNotesBtn}>
              <Text style={styles.saveNotesTxt}>SAVE NOTES</Text>
            </Pressable>
          ) : null}
        </>)}

        {section(`CHECKLIST (${doneCount}/5)`, <>
          <Text style={{ fontSize: 10, fontWeight: '900', color: '#888', letterSpacing: 1.5, marginBottom: 8 }}>
            MANDATORY (blocks approval)
          </Text>
          {MANDATORY.map(k => (
            <Pressable key={k} onPress={() => toggleCheck(k)} style={styles.checkRow}>
              <View style={[styles.cb, isDone(k) && styles.cbOn]}>{isDone(k) ? <Text style={styles.cm}>✓</Text> : null}</View>
              <Text style={styles.cbLabel}>{LABELS[k]}</Text>
            </Pressable>
          ))}
          <Text style={{ fontSize: 10, fontWeight: '900', color: '#888', letterSpacing: 1.5, marginTop: 12, marginBottom: 8 }}>
            OPTIONAL
          </Text>
          {OPTIONAL.map(k => (
            <Pressable key={k} onPress={() => toggleCheck(k)} style={styles.checkRow}>
              <View style={[styles.cb, isDone(k) && styles.cbOn]}>{isDone(k) ? <Text style={styles.cm}>✓</Text> : null}</View>
              <Text style={styles.cbLabel}>{LABELS[k]}</Text>
            </Pressable>
          ))}
        </>)}

        {status !== 'approved' ? (
          <>
            <Text style={styles.sectionLbl}>DECISION</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={() => setRejectModal(true)} style={[styles.decBtn, { borderColor: '#ff3b5c' }]}>
                <Text style={[styles.decTxt, { color: '#ff3b5c' }]}>REJECT</Text>
              </Pressable>
              <Pressable
                onPress={() => mandatoryDone ? approve() : Alert.alert('Checklist incomplete', 'Complete the 3 mandatory items first.')}
                disabled={deciding}
                style={[styles.decBtn, { borderColor: palette.neon, backgroundColor: mandatoryDone ? palette.neon : 'transparent' }]}>
                {deciding ? <ActivityIndicator color="#000" /> : (
                  <Text style={[styles.decTxt, { color: mandatoryDone ? '#000' : palette.neon }]}>APPROVE</Text>
                )}
              </Pressable>
            </View>
          </>
        ) : null}

        <View style={{ height: 100 }} />
      </ScrollView>

      <Modal visible={!!docModal} transparent animationType="fade" onRequestClose={() => setDocModal(null)}>
        <View style={styles.docModalBg}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, paddingTop: 60 }}>
            <Pressable onPress={() => setDocModal(null)}><Text style={{ fontSize: 24, color: '#fff' }}>✕</Text></Pressable>
            <Text style={{ fontSize: 15, fontWeight: '900', color: '#fff' }}>{docModal?.label}</Text>
            <View style={{ width: 30 }} />
          </View>
          {docModal?.url ? (
            <Image source={{ uri: docModal.url }} style={{ flex: 1, width: '100%' }} resizeMode="contain" />
          ) : <Text style={{ color: '#fff', textAlign: 'center', marginTop: 40 }}>No document</Text>}
        </View>
      </Modal>

      <Modal visible={rejectModal} transparent animationType="slide" onRequestClose={() => setRejectModal(false)}>
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Reject verification</Text>
            <Text style={styles.label}>REASON (shown to agent)</Text>
            <TextInput
              value={rejectReason}
              onChangeText={setRejectReason}
              multiline
              placeholder="e.g. Selfie does not match ID photo"
              placeholderTextColor={palette.textDim}
              style={styles.notesInput}
            />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <Pressable onPress={() => setRejectModal(false)} style={[styles.decBtn, { borderColor: palette.border }]}>
                <Text style={[styles.decTxt, { color: palette.text }]}>CANCEL</Text>
              </Pressable>
              <Pressable onPress={reject} disabled={deciding} style={[styles.decBtn, { borderColor: '#ff3b5c' }]}>
                {deciding ? <ActivityIndicator color="#ff3b5c" /> : <Text style={[styles.decTxt, { color: '#ff3b5c' }]}>REJECT</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  blocked: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  blockedTxt: { fontSize: 18, fontWeight: '900', color: '#ff3b5c' },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 8 },
  title: { fontSize: 22, fontWeight: '900', color: p.text, flex: 1 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1.5 },
  statusTxt: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  mono: { fontSize: 11, color: p.textMuted, fontFamily: 'monospace' },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  sectionLbl: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 20, marginBottom: 8 },
  block: { backgroundColor: p.surface, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  kvRow: { flexDirection: 'row', paddingVertical: 6, alignItems: 'flex-start' },
  kvK: { fontSize: 12, color: '#888', width: 120 },
  kvV: { flex: 1, fontSize: 13, color: p.text, fontWeight: '600' },
  hint: { fontSize: 11, color: p.textMuted, fontStyle: 'italic', marginTop: 8 },
  entCard: { padding: 12, marginBottom: 8, borderRadius: 10, borderWidth: 1, borderColor: p.border, backgroundColor: 'rgba(255,255,255,0.02)' },
  entBadge: { fontSize: 10, fontWeight: '900', letterSpacing: 1.5, color: p.textMuted, marginBottom: 6 },
  actionBtn: { marginTop: 10, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: p.neon, alignItems: 'center' },
  actionTxt: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  docRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  docLabel: { fontSize: 13, color: p.text },
  docOpen: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  notesInput: { padding: 12, borderRadius: 10, backgroundColor: p.obsidian, color: p.text, borderWidth: 1, borderColor: p.border, fontSize: 13, minHeight: 80, textAlignVertical: 'top' },
  saveNotesBtn: { marginTop: 8, alignSelf: 'flex-start', paddingHorizontal: 16, paddingVertical: 8, backgroundColor: p.neon, borderRadius: 8 },
  saveNotesTxt: { fontSize: 11, fontWeight: '900', color: '#000', letterSpacing: 1 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  cb: { width: 22, height: 22, borderRadius: 5, borderWidth: 2, borderColor: p.border, alignItems: 'center', justifyContent: 'center' },
  cbOn: { borderColor: p.neon, backgroundColor: p.neon },
  cm: { fontSize: 14, fontWeight: '900', color: '#000' },
  cbLabel: { flex: 1, fontSize: 13, color: p.text },
  decBtn: { flex: 1, paddingVertical: 14, borderWidth: 2, borderRadius: 10, alignItems: 'center' },
  decTxt: { fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  docModalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.97)' },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: p.surface, padding: 20, borderRadius: 16 },
  modalTitle: { fontSize: 18, fontWeight: '900', color: p.text, marginBottom: 12 },
  label: { fontSize: 10, fontWeight: '800', color: p.textMuted, marginBottom: 6, marginTop: 8, letterSpacing: 1 },
});
