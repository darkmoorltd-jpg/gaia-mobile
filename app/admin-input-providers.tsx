import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator,
  RefreshControl, Alert, Modal, Image, Linking, TextInput,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';

const ADMIN_EMAIL = 'darkmoorltd@gmail.com';
const fmt = (s?: string) => s ? new Date(s).toLocaleString() : '—';

type Tab = 'pending' | 'approved' | 'rejected' | 'needs_resubmission' | 'all';

const NAFDAC_CATS = ['pesticides', 'herbicides', 'vet_drugs', 'feed'];

export default function AdminInputProviders() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = createStyles(palette);
  const user = useAuth((s: any) => s.user);
  const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL;

  const [tab, setTab] = useState<Tab>('pending');
  const [providers, setProviders] = useState<any[]>([]);
  const [busy, setBusy] = useState(true);
  const [ref, setRef] = useState(false);
  const [selected, setSelected] = useState<any | null>(null);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [acting, setActing] = useState(false);

  // Proper reject modal (Alert.prompt doesn't work on Android)
  const [rejectModal, setRejectModal] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [allowResubmit, setAllowResubmit] = useState(true);

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setBusy(true);
    const { data } = await supabase.rpc('admin_list_input_providers', { p_status: tab });
    setProviders(Array.isArray(data) ? data : []);
    setBusy(false);
    setRef(false);
  }, [isAdmin, tab]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Fetch signed URLs when a provider is selected (private bucket)
  const loadSignedUrls = async (prov: any) => {
    const fields = [
      'cac_certificate_url', 'owner_id_url', 'bank_statement_url', 'consent_form_url',
      'nafdac_cert_url', 'nasc_cert_url', 'state_license_cert_url',
    ];
    const urls: Record<string, string> = {};
    for (const f of fields) {
      const path = prov[f];
      if (path) {
        // Handle both new (path) and legacy (full URL) storage
        const cleanPath = path.startsWith('http') ? path.split('/input-provider-docs/').pop()?.split('/InputDocs/').pop() || '' : path;
        if (cleanPath) {
          try {
            const { data } = await supabase.storage.from('input-provider-docs').createSignedUrl(cleanPath, 3600);
            if (data?.signedUrl) urls[f] = data.signedUrl;
          } catch {}
        }
      }
    }
    setSignedUrls(urls);
  };

  const openDetail = (p: any) => {
    setSelected(p);
    setSignedUrls({});
    loadSignedUrls(p);
  };

  const approve = async (p: any) => {
    // Show what's missing (client-side preview; server validates too)
    const missing: string[] = [];
    if (!p.cac_certificate_url) missing.push('CAC Certificate');
    if (!p.owner_id_url) missing.push('Owner ID');
    if (!p.bank_statement_url) missing.push('Bank Statement');
    if (!p.consent_form_url) missing.push('Consent Form');

    const cats: string[] = p.categories || [];
    const needsNafdac = cats.some(c => NAFDAC_CATS.includes(c));
    const needsNasc = cats.includes('seeds');
    if (needsNafdac && !p.nafdac_reg_number) missing.push('NAFDAC Registration');
    if (needsNafdac && !p.nafdac_cert_url) missing.push('NAFDAC Certificate');
    if (needsNasc && !p.nasc_reg_number) missing.push('NASC Certification');
    if (needsNasc && !p.nasc_cert_url) missing.push('NASC Certificate');

    if (missing.length > 0) {
      Alert.alert('Cannot approve', 'Missing: ' + missing.join(', '));
      return;
    }

    Alert.alert(
      'Approve provider?',
      p.business_name + ' will be able to accept orders.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'APPROVE', onPress: async () => {
          setActing(true);
          const { error } = await supabase.rpc('admin_approve_input_provider', { p_id: p.id });
          setActing(false);
          if (error) { Alert.alert('Failed', error.message); return; }
          Alert.alert('Approved', p.business_name + ' is now live.');
          setSelected(null);
          load();
        }},
      ],
    );
  };

  const openRejectModal = (p: any) => {
    setRejectModal(p);
    setRejectReason('');
    setAllowResubmit(true);
  };

  const confirmReject = async () => {
    if (!rejectModal) return;
    if (rejectReason.trim().length < 3) {
      Alert.alert('Reason required', 'Enter at least 3 characters.');
      return;
    }
    setActing(true);
    const { error } = await supabase.rpc('admin_reject_input_provider', {
      p_id: rejectModal.id,
      p_reason: rejectReason.trim(),
      p_allow_resubmit: allowResubmit,
    });
    setActing(false);
    if (error) { Alert.alert('Failed', error.message); return; }
    Alert.alert('Rejected', rejectModal.business_name + ' was rejected.');
    setRejectModal(null);
    setSelected(null);
    load();
  };

  const allowResubmission = async (p: any) => {
    setActing(true);
    const { error } = await supabase.rpc('admin_allow_input_resubmission', { p_id: p.id });
    setActing(false);
    if (error) { Alert.alert('Failed', error.message); return; }
    setSelected(null);
    load();
    Alert.alert('Allowed', 'Provider can now edit and resubmit.');
  };

  if (!isAdmin) return <View style={styles.blocked}><Text style={styles.blockedText}>Access denied</Text></View>;

  const TAB_LABELS: Record<Tab, string> = {
    pending: 'PENDING',
    approved: 'APPROVED',
    rejected: 'REJECTED',
    needs_resubmission: 'RESUBMIT',
    all: 'ALL',
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={ref} onRefresh={() => { setRef(true); load(); }} tintColor="#b388ff" />
        }
      >
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <Text style={styles.title}>Input Providers</Text>
        <Text style={styles.sub}>{providers.length} provider(s)</Text>

        <View style={styles.tabBar}>
          {(['pending','approved','rejected','needs_resubmission','all'] as Tab[]).map(t => (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              style={[styles.tabBtn, tab === t && styles.tabBtnOn]}
            >
              <Text style={[styles.tabText, tab === t && styles.tabTextOn]}>
                {TAB_LABELS[t]}
              </Text>
            </Pressable>
          ))}
        </View>

        {busy && providers.length === 0 ? <ActivityIndicator color="#b388ff" /> : null}
        {!busy && providers.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No {tab.replace('_',' ')} providers.</Text>
          </View>
        ) : null}

        {providers.map(p => {
          const statusColor =
            p.status === 'approved' ? '#00ff88' :
            p.status === 'rejected' ? '#ff3b5c' :
            p.status === 'suspended' ? '#ff3b5c' : '#ffb300';
          const docsCount = [p.cac_certificate_url, p.owner_id_url, p.bank_statement_url, p.consent_form_url].filter(Boolean).length;
          const docsColor = docsCount === 4 ? '#00ff88' : docsCount > 0 ? '#ffb300' : '#ff3b5c';

          const cats: string[] = p.categories || [];
          const needsNafdac = cats.some(c => NAFDAC_CATS.includes(c));
          const needsNasc = cats.includes('seeds');
          const hasNafdac = !!p.nafdac_reg_number;
          const hasNasc = !!p.nasc_reg_number;

          return (
            <Pressable key={p.id} onPress={() => openDetail(p)} style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>{p.business_name}</Text>
                <Text style={styles.meta} numberOfLines={1}>{p.user_email || '—'}</Text>
                <Text style={styles.meta} numberOfLines={1}>📍 {p.city || '—'}, {p.state || '—'}</Text>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                  <View style={[styles.chip, { borderColor: statusColor }]}>
                    <Text style={[styles.chipText, { color: statusColor }]}>
                      {p.status.toUpperCase()}
                    </Text>
                  </View>
                  <View style={[styles.chip, { borderColor: docsColor }]}>
                    <Text style={[styles.chipText, { color: docsColor }]}>DOCS {docsCount}/4</Text>
                  </View>
                  {needsNafdac ? (
                    <View style={[styles.chip, { borderColor: hasNafdac ? '#00ff88' : '#ff3b5c' }]}>
                      <Text style={[styles.chipText, { color: hasNafdac ? '#00ff88' : '#ff3b5c' }]}>
                        NAFDAC {hasNafdac ? '✓' : '✗'}
                      </Text>
                    </View>
                  ) : null}
                  {needsNasc ? (
                    <View style={[styles.chip, { borderColor: hasNasc ? '#00ff88' : '#ff3b5c' }]}>
                      <Text style={[styles.chipText, { color: hasNasc ? '#00ff88' : '#ff3b5c' }]}>
                        NASC {hasNasc ? '✓' : '✗'}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          );
        })}
        <View style={{ height: 80 }} />
      </ScrollView>

      {/* ── PROVIDER DETAIL MODAL ── */}
      <Modal visible={!!selected} animationType="slide" transparent onRequestClose={() => setSelected(null)}>
        <View style={styles.modalBg}>
          <View style={styles.modalSheet}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Pressable onPress={() => setSelected(null)}>
                <Text style={styles.back}>CLOSE</Text>
              </Pressable>
              <Text style={styles.title} numberOfLines={2}>{selected?.business_name}</Text>
              <Text style={styles.sub}>{selected?.user_email}</Text>

              <Text style={styles.sectionLabel}>BUSINESS</Text>
              <Text style={styles.kv}><Text style={styles.k}>CAC: </Text>{selected?.business_reg_number || '—'}</Text>
              <Text style={styles.kv}><Text style={styles.k}>Categories: </Text>{(selected?.categories || []).join(', ') || '—'}</Text>

              <Text style={styles.sectionLabel}>LOCATION</Text>
              <Text style={styles.kv}><Text style={styles.k}>Address: </Text>{selected?.address || '—'}</Text>
              <Text style={styles.kv}><Text style={styles.k}>City: </Text>{selected?.city || '—'}</Text>
              <Text style={styles.kv}><Text style={styles.k}>LGA: </Text>{selected?.lga || '—'}</Text>
              <Text style={styles.kv}><Text style={styles.k}>State: </Text>{selected?.state || '—'}</Text>

              {selected?.gps_lat && selected?.gps_lon ? (
                <Pressable
                  onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${selected.gps_lat},${selected.gps_lon}`)}
                  style={styles.mapBtn}
                >
                  <Text style={styles.mapBtnText}>
                    🗺️ View Store on Google Maps ({Number(selected.gps_lat).toFixed(4)}, {Number(selected.gps_lon).toFixed(4)})
                  </Text>
                </Pressable>
              ) : (
                <Text style={[styles.kv, { color: '#ff3b5c' }]}>⚠️ No GPS location captured</Text>
              )}

              <Text style={styles.sectionLabel}>CONTACT</Text>
              <Text style={styles.kv}><Text style={styles.k}>Phone: </Text>{selected?.phone || '—'}</Text>

              <Text style={styles.sectionLabel}>BANK</Text>
              <Text style={styles.kv}><Text style={styles.k}>Bank: </Text>{selected?.bank_name || '—'}</Text>
              <Text style={styles.kv}><Text style={styles.k}>Account #: </Text>{selected?.bank_account_number || '—'}</Text>
              <Text style={styles.kv}><Text style={styles.k}>Account Name: </Text>{selected?.bank_account_name || '—'}</Text>
              {selected?.bank_account_name && selected?.business_name && (
                <Text style={[
                  styles.kv,
                  { color: selected.bank_account_name.toUpperCase() === selected.business_name.toUpperCase() ? '#00ff88' : '#ffb300' }
                ]}>
                  {selected.bank_account_name.toUpperCase() === selected.business_name.toUpperCase()
                    ? '✅ Bank name matches business name'
                    : '⚠️ Bank name may not match business name'}
                </Text>
              )}

              {/* REGULATORY CHECKLIST */}
              <Text style={styles.sectionLabel}>REGULATORY COMPLIANCE</Text>
              <View style={styles.checklist}>
                {(() => {
                  const cats: string[] = selected?.categories || [];
                  const needsNafdac = cats.some(c => NAFDAC_CATS.includes(c));
                  const needsNasc = cats.includes('seeds');
                  return (
                    <>
                      {needsNafdac && (
                        <>
                          <View style={styles.checkRow}>
                            <Text style={selected?.nafdac_reg_number ? styles.checkOn : styles.checkOff}>
                              {selected?.nafdac_reg_number ? '✓' : '✗'}
                            </Text>
                            <Text style={styles.checkLabel}>NAFDAC Registration Number</Text>
                            <Text style={styles.checkValue}>{selected?.nafdac_reg_number || '—'}</Text>
                          </View>
                          <View style={styles.checkRow}>
                            <Text style={selected?.nafdac_cert_url ? styles.checkOn : styles.checkOff}>
                              {selected?.nafdac_cert_url ? '✓' : '✗'}
                            </Text>
                            <Text style={styles.checkLabel}>NAFDAC Certificate</Text>
                          </View>
                        </>
                      )}
                      {needsNasc && (
                        <>
                          <View style={styles.checkRow}>
                            <Text style={selected?.nasc_reg_number ? styles.checkOn : styles.checkOff}>
                              {selected?.nasc_reg_number ? '✓' : '✗'}
                            </Text>
                            <Text style={styles.checkLabel}>NASC Certification Number</Text>
                            <Text style={styles.checkValue}>{selected?.nasc_reg_number || '—'}</Text>
                          </View>
                          <View style={styles.checkRow}>
                            <Text style={selected?.nasc_cert_url ? styles.checkOn : styles.checkOff}>
                              {selected?.nasc_cert_url ? '✓' : '✗'}
                            </Text>
                            <Text style={styles.checkLabel}>NASC Certificate</Text>
                          </View>
                        </>
                      )}
                      {!needsNafdac && !needsNasc && (
                        <Text style={styles.checkLabel}>No regulated categories selected</Text>
                      )}
                    </>
                  );
                })()}
              </View>

              {selected?.nafdac_reg_number && (
                <Pressable
                  onPress={() => Linking.openURL(`https://www.nafdac.gov.ng/?s=${encodeURIComponent(selected.nafdac_reg_number)}`)}
                  style={styles.verifyLink}
                >
                  <Text style={styles.verifyLinkText}>🔎 Verify NAFDAC number →</Text>
                </Pressable>
              )}

              <Text style={styles.sectionLabel}>KYC DOCUMENTS</Text>
              <View style={styles.checklist}>
                <View style={styles.checkRow}>
                  <Text style={selected?.cac_certificate_url ? styles.checkOn : styles.checkOff}>
                    {selected?.cac_certificate_url ? '✓' : '✗'}
                  </Text>
                  <Text style={styles.checkLabel}>CAC Certificate</Text>
                </View>
                <View style={styles.checkRow}>
                  <Text style={selected?.owner_id_url ? styles.checkOn : styles.checkOff}>
                    {selected?.owner_id_url ? '✓' : '✗'}
                  </Text>
                  <Text style={styles.checkLabel}>Owner ID</Text>
                </View>
                <View style={styles.checkRow}>
                  <Text style={selected?.bank_statement_url ? styles.checkOn : styles.checkOff}>
                    {selected?.bank_statement_url ? '✓' : '✗'}
                  </Text>
                  <Text style={styles.checkLabel}>Bank Statement</Text>
                </View>
                <View style={styles.checkRow}>
                  <Text style={selected?.consent_form_url ? styles.checkOn : styles.checkOff}>
                    {selected?.consent_form_url ? '✓' : '✗'}
                  </Text>
                  <Text style={styles.checkLabel}>Signed Consent Form</Text>
                </View>
              </View>

              {/* DOCUMENT PREVIEWS (signed URLs) */}
              <Text style={styles.sectionLabel}>UPLOADED DOCUMENTS</Text>
              {[
                { key: 'cac_certificate_url', label: 'CAC Certificate' },
                { key: 'owner_id_url', label: 'Owner ID' },
                { key: 'bank_statement_url', label: 'Bank Statement' },
                { key: 'consent_form_url', label: 'Signed Consent Form' },
                { key: 'nafdac_cert_url', label: 'NAFDAC Certificate' },
                { key: 'nasc_cert_url', label: 'NASC Certificate' },
                { key: 'state_license_cert_url', label: 'State License' },
              ].map(item => {
                const url = signedUrls[item.key];
                if (!url) return null;
                return (
                  <View key={item.key} style={styles.docBlock}>
                    <Text style={styles.docTitle}>{item.label}</Text>
                    <Pressable onPress={() => Linking.openURL(url)}>
                      <Image source={{ uri: url }} style={styles.docImage} resizeMode="cover" />
                    </Pressable>
                    <Text style={styles.docLink}>Tap image to enlarge →</Text>
                  </View>
                );
              })}

              <Text style={styles.sectionLabel}>STORE PHOTOS</Text>
              {(selected?.store_images || []).length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {(selected?.store_images || []).map((img: string, i: number) => (
                    <Pressable key={i} onPress={() => Linking.openURL(img)}>
                      <Image source={{ uri: img }} style={styles.storeImage} />
                    </Pressable>
                  ))}
                </ScrollView>
              ) : (
                <Text style={styles.noImages}>No store photos uploaded.</Text>
              )}

              <Text style={styles.sectionLabel}>STATUS</Text>
              <Text style={styles.kv}><Text style={styles.k}>Status: </Text>{(selected?.status || '').toUpperCase()}</Text>
              <Text style={styles.kv}><Text style={styles.k}>Tier: </Text>{(selected?.tier_id || 'starter').toUpperCase()}</Text>
              <Text style={styles.kv}><Text style={styles.k}>Fee Paid: </Text>{selected?.onboarding_fee_paid ? 'YES' : 'NO'}</Text>
              <Text style={styles.kv}><Text style={styles.k}>Applied: </Text>{fmt(selected?.created_at)}</Text>
              {selected?.approved_at && (
                <Text style={styles.kv}><Text style={styles.k}>Approved: </Text>{fmt(selected.approved_at)}</Text>
              )}
              {selected?.rejection_reason ? (
                <Text style={styles.kv}><Text style={styles.k}>Rejection: </Text>{selected.rejection_reason}</Text>
              ) : null}

              {/* DECISION */}
              {selected?.status === 'pending' ? (
                <>
                  <Text style={styles.sectionLabel}>DECISION</Text>
                  <Pressable
                    disabled={acting}
                    onPress={() => approve(selected)}
                    style={[styles.approveBtn, acting && { opacity: 0.5 }]}
                  >
                    <Text style={styles.approveTxt}>✅ APPROVE PROVIDER</Text>
                  </Pressable>
                  <Pressable
                    disabled={acting}
                    onPress={() => openRejectModal(selected)}
                    style={[styles.rejectBtn, acting && { opacity: 0.5 }]}
                  >
                    <Text style={styles.rejectTxt}>❌ REJECT PROVIDER</Text>
                  </Pressable>
                </>
              ) : null}

              {selected?.status === 'rejected' ? (
                <>
                  <Text style={styles.sectionLabel}>ACTIONS</Text>
                  {selected?.resubmission_requested ? (
                    <Pressable
                      disabled={acting}
                      onPress={() => allowResubmission(selected)}
                      style={[styles.approveBtn, acting && { opacity: 0.5 }, { backgroundColor: '#3b82f6', marginTop: 16 }]}
                    >
                      <Text style={[styles.approveTxt, { color: '#fff' }]}>🔄 ALLOW RESUBMISSION</Text>
                    </Pressable>
                  ) : (
                    <Text style={[styles.kv, { color: '#888', fontStyle: 'italic' }]}>
                      Waiting for provider to request resubmission
                    </Text>
                  )}
                </>
              ) : null}

              <View style={{ height: 60 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── REJECT MODAL (works on Android + iOS) ── */}
      <Modal visible={!!rejectModal} animationType="slide" transparent onRequestClose={() => setRejectModal(null)}>
        <View style={styles.modalBg}>
          <View style={styles.rejectModal}>
            <Text style={styles.title}>Reject {rejectModal?.business_name}?</Text>
            <Text style={[styles.sub, { marginBottom: 20 }]}>
              The provider will see this reason and can request resubmission.
            </Text>

            <Text style={styles.fieldLabel}>REASON *</Text>
            <TextInput
              value={rejectReason}
              onChangeText={setRejectReason}
              multiline
              placeholder="e.g., CAC certificate doesn't match business name"
              placeholderTextColor={palette.textDim}
              style={styles.rejectInput}
            />

            <Pressable
              onPress={() => setAllowResubmit(!allowResubmit)}
              style={styles.resubmitRow}
            >
              <View style={[styles.checkbox, allowResubmit && styles.checkboxOn]}>
                {allowResubmit ? <Text style={styles.checkMark}>✓</Text> : null}
              </View>
              <Text style={styles.resubmitText}>Allow resubmission</Text>
            </Pressable>

            <Pressable
              onPress={confirmReject}
              disabled={acting || rejectReason.trim().length < 3}
              style={[
                styles.approveBtn,
                { backgroundColor: '#ff3b5c', marginTop: 20 },
                (acting || rejectReason.trim().length < 3) && { opacity: 0.5 },
              ]}
            >
              {acting ? <ActivityIndicator color="#fff" /> : (
                <Text style={[styles.approveTxt, { color: '#fff' }]}>CONFIRM REJECT</Text>
              )}
            </Pressable>
            <Pressable
              onPress={() => setRejectModal(null)}
              style={{ marginTop: 16, alignItems: 'center', padding: 12 }}
            >
              <Text style={{ color: palette.textMuted }}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  scroll: { padding: 20, paddingTop: 60, paddingBottom: 80 },
  back: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '900', color: p.text },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4, marginBottom: 16 },
  tabBar: { flexDirection: 'row', gap: 4, marginBottom: 16, backgroundColor: p.surface, borderRadius: 10, padding: 4, borderWidth: 1, borderColor: p.border },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 6, alignItems: 'center' },
  tabBtnOn: { backgroundColor: 'rgba(179,136,255,0.15)' },
  tabText: { fontSize: 9, fontWeight: '800', color: p.textDim, letterSpacing: 0.5 },
  tabTextOn: { color: '#b388ff' },
  empty: { padding: 24, borderRadius: 14, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, alignItems: 'center' },
  emptyText: { fontSize: 12, color: p.textMuted },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 14, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  name: { fontSize: 15, fontWeight: '800', color: p.text },
  meta: { fontSize: 11, color: p.textMuted, marginTop: 3 },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: p.border },
  chipText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5, color: p.textMuted },
  chevron: { fontSize: 22, color: p.textDim },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: p.abyss, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '94%' },
  rejectModal: { backgroundColor: p.abyss, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, marginHorizontal: 8 },
  sectionLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 2, color: '#b388ff', marginTop: 20, marginBottom: 8 },
  kv: { fontSize: 13, color: p.text, marginBottom: 6 },
  k: { color: p.textMuted, fontWeight: '700' },
  mapBtn: { marginTop: 8, padding: 12, borderRadius: 10, backgroundColor: 'rgba(179,136,255,0.1)', borderWidth: 1, borderColor: '#b388ff', alignItems: 'center' },
  mapBtnText: { fontSize: 12, fontWeight: '800', color: '#b388ff' },
  verifyLink: { marginTop: 8, padding: 12, borderRadius: 10, backgroundColor: 'rgba(59,130,246,0.1)', borderWidth: 1, borderColor: '#3b82f6', alignItems: 'center' },
  verifyLinkText: { fontSize: 12, fontWeight: '800', color: '#3b82f6' },
  checklist: { padding: 12, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.2)', borderWidth: 1, borderColor: p.border },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  checkOn: { fontSize: 16, fontWeight: '900', color: '#00ff88', width: 24 },
  checkOff: { fontSize: 16, fontWeight: '900', color: '#ff3b5c', width: 24 },
  checkLabel: { fontSize: 13, color: p.text, flex: 1 },
  checkValue: { fontSize: 12, color: p.textMuted, fontFamily: 'monospace' },
  docBlock: { marginTop: 12 },
  docTitle: { fontSize: 12, fontWeight: '800', color: p.text, marginBottom: 6 },
  docImage: { width: '100%', height: 200, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.2)' },
  docLink: { fontSize: 11, color: '#b388ff', fontWeight: '700', marginTop: 6 },
  storeImage: { width: 140, height: 100, borderRadius: 10, marginRight: 8 },
  noImages: { fontSize: 12, color: p.textMuted, fontStyle: 'italic', marginTop: 6 },
  approveBtn: { padding: 16, borderRadius: 12, backgroundColor: '#00ff88', alignItems: 'center', marginTop: 10 },
  approveTxt: { fontSize: 13, fontWeight: '900', color: '#000', letterSpacing: 1 },
  rejectBtn: { padding: 16, borderRadius: 12, borderWidth: 1.5, borderColor: '#ff3b5c', alignItems: 'center', marginTop: 8 },
  rejectTxt: { fontSize: 13, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1 },
  blocked: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  blockedText: { fontSize: 20, fontWeight: '900', color: p.danger },
  fieldLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1.5, color: p.textMuted, marginBottom: 6 },
  rejectInput: { padding: 14, borderRadius: 12, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, color: p.text, fontSize: 14, minHeight: 100, textAlignVertical: 'top' },
  resubmitRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16, padding: 12 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: '#b388ff', alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { backgroundColor: '#b388ff' },
  checkMark: { fontSize: 14, fontWeight: '900', color: '#000' },
  resubmitText: { fontSize: 13, color: p.text },
});
