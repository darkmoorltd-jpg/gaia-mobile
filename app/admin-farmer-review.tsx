import React, { useCallback, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  ActivityIndicator, Alert, Modal, Image, Linking, RefreshControl,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';
import FarmPolygonPreview from '../src/components/FarmPolygonPreview';

const ADMIN_EMAIL = 'darkmoorltd@gmail.com';

// Never render complete NIN/BVN values in privileged review screens.
function maskIdentityNumber(value: unknown): string {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (!digits) return '—';
  if (digits.length <= 4) return '•'.repeat(digits.length);
  return '•'.repeat(digits.length - 4) + digits.slice(-4);
}


async function refreshVerificationImageUrl(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  const match = url.match(/\/object\/sign\/(verifications|farmer-assets)\/(.+?)(?:\?|$)/);
  if (!match) return url;
  try {
    const bucket = match[1];
    const path = decodeURIComponent(match[2]);
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 60 * 60);
    return error ? url : (data?.signedUrl || url);
  } catch {
    return url;
  }
}

export default function AdminFarmerReview() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL;
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [detail, setDetail] = useState<any>(null);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [decision, setDecision] = useState<null | 'approved' | 'rejected'>(null);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [docModal, setDocModal] = useState<{ url: string; label: string } | null>(null);

  const load = useCallback(async () => {
    if (!isAdmin || !id) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('admin_farmer_verification_detail', { p_farmer_id: id });
      if (error) {
        console.error('detail load failed:', error);
        setDetail(null);
      } else {
        const photoKeys = ['portrait_url', 'id_document_url', 'asset_photo_url', 'selfie_url', 'id_image_url'];
        const refreshedPhotos = { ...(data?.photos || {}) };
        await Promise.all(photoKeys.map(async key => {
          refreshedPhotos[key] = await refreshVerificationImageUrl(refreshedPhotos[key]);
        }));
        const { data: consentAudit, error: consentError } = await supabase.rpc('admin_farmer_consent_audit', { p_farmer_id: id });
        if (consentError) console.warn('consent audit load failed:', consentError.message);
        const { data: identityAudit, error: identityAuditError } = await supabase.rpc('admin_farmer_identity_audit', { p_farmer_id: id });
        if (identityAuditError) console.warn('identity audit load failed:', identityAuditError.message);
        setDetail({ ...data, photos: refreshedPhotos, consent: consentAudit || { valid: false, history: [] }, identity_audit: identityAudit || {} });
      }
    } finally { setBusy(false); }
  }, [isAdmin, id]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }, [load]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const approve = async () => {
    setSubmitting(true);
    try {
      const { error } = await supabase.rpc('admin_approve_farmer_verification', { p_farmer_id: id });
      if (error) throw error;
      setDecision(null);
      Alert.alert('Approved ✅', 'Farmer verified. Agent notified.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (e: any) { Alert.alert('Failed', e.message); }
    finally { setSubmitting(false); }
  };

  const reject = async () => {
    if (reason.trim().length < 3) { Alert.alert('Reason required'); return; }
    setSubmitting(true);
    try {
      const { error } = await supabase.rpc('admin_reject_farmer_verification', {
        p_farmer_id: id, p_reason: reason.trim(),
      });
      if (error) throw error;
      setDecision(null); setReason('');
      Alert.alert('Rejected', 'Agent notified with reason.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (e: any) { Alert.alert('Failed', e.message); }
    finally { setSubmitting(false); }
  };

  if (!isAdmin) return <View style={styles.blocked}><Text style={styles.blockedTxt}>Access denied</Text></View>;
  if (busy && !detail) return <View style={styles.blocked}><ActivityIndicator color={palette.neon} /></View>;
  if (!detail) return <View style={styles.blocked}><Text style={styles.blockedTxt}>Farmer not found</Text></View>;

  const idn = detail.identity || {};
  const loc = detail.location || {};
  const farms = detail.farms || [];
  const banks = detail.bank_accounts || [];
  const enterprises = detail.enterprises || [];
  const farmOps = detail.farm_ops || {};
  const demog = detail.demographics || {};
  const photos = detail.photos || {};
  const verif = detail.verification || {};
  const agent = detail.agent || {};
  const financial = detail.financial || {};
  const cooperative = detail.cooperative || {};
  const market = detail.market || {};
  const inputs = detail.inputs || {};
  const ndfrComplete = detail.ndfr_complete === true;
  const consent = detail.consent || {};

  const statusColor =
    verif.status === 'approved' ? palette.neon :
    verif.status === 'pending' ? '#ffb300' :
    verif.status === 'rejected' ? '#ff3b5c' : '#888';

  const polygonCount = farms.filter((f: any) => f.polygon_geojson).length;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <View style={styles.headerRow}>
          <Text style={styles.title} numberOfLines={1}>{idn.full_name || 'Farmer'}</Text>
          <View style={[styles.statusPill, { borderColor: statusColor }]}>
            <Text style={[styles.statusTxt, { color: statusColor }]}>
              {String(verif.status || 'pending').toUpperCase()}
            </Text>
          </View>
        </View>
        <Text style={styles.sub}>
          {[loc.state, loc.lga, loc.ward].filter(Boolean).join(' · ') || 'No location'}
        </Text>
        {ndfrComplete ? (
          <View style={{ flexDirection: 'row', marginTop: 6, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: 'rgba(0,255,136,0.15)', borderWidth: 1, borderColor: palette.neon }}>
            <Text style={{ fontSize: 9, fontWeight: '900', color: palette.neon, letterSpacing: 1 }}>🏛️ NDFR COMPLETE</Text>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', marginTop: 6, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: 'rgba(255,179,0,0.12)', borderWidth: 1, borderColor: '#ffb300' }}>
            <Text style={{ fontSize: 9, fontWeight: '900', color: '#ffb300', letterSpacing: 1 }}>⏳ NDFR PARTIAL</Text>
          </View>
        )}
        {idn.unique_farmer_id ? (
          <Text style={styles.uidText}>ID: {idn.unique_farmer_id}</Text>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}>

        {/* VERIFICATION */}
        <Text style={styles.sectionLbl}>VERIFICATION</Text>
        <View style={styles.block}>
          <Row label="Status" value={String(verif.status || '—').toUpperCase()} />
          <Row label="Submitted" value={verif.submitted_at ? new Date(verif.submitted_at).toLocaleString() : '—'} />
          {verif.approved_at ? <Row label="Approved" value={new Date(verif.approved_at).toLocaleString()} /> : null}
          <Row label="NIN verified" value={idn.nin_verified ? '✅ Yes' : '⏳ No'} />
          <Row label="KYC status" value={String(idn.kyc_status || '—')} />
          {verif.rejection_reason ? (
            <View style={styles.rejectBanner}>
              <Text style={styles.rejectLbl}>REJECTED</Text>
              <Text style={styles.rejectTxt}>{verif.rejection_reason}</Text>
            </View>
          ) : null}
        </View>

        {/* CONSENT AUDIT */}
        <Text style={styles.sectionLbl}>PRIVACY NOTICE & CONSENT RECORDS</Text>
        <View style={styles.block}>
          <Row label="Status" value={consent?.valid ? '✅ ACKNOWLEDGED · CURRENT VERSIONS' : '⚠️ ACKNOWLEDGEMENT MISSING OR OUTDATED'} />
          <Row label="Current notice" value={`v${consent?.current_privacy_version || '—'}`} />
          {consent?.latest ? (
            <>
              <Row label="Privacy notice version" value={`v${consent.latest.privacy_notice_version}`} />
              <Row label="Terms version" value={consent.latest.terms_version} />
              <Row label="Method" value={consent.latest.method} />
              <Row label="BVN provider disclosure" value={consent.latest.bvn_provider_disclosure_acknowledged ? 'ACKNOWLEDGED' : 'NOT RECORDED'} />
              <Row label="Timestamp" value={new Date(consent.latest.timestamp).toLocaleString()} />
              {consent.latest_sensitive ? (
                <>
                  <Row label="Sensitive data consent" value={consent.latest_sensitive.status === 'withdrawn' ? 'WITHDRAWN' : consent.latest_sensitive.sensitive_data_explicit ? 'EXPLICITLY ACCEPTED' : 'NOT RECORDED'} />
                  <Row label="Sensitive categories" value={(consent.latest_sensitive.sensitive_data_categories || []).join(', ') || '—'} />
                  <Row label="Sensitive consent time" value={new Date(consent.latest_sensitive.captured_at).toLocaleString()} />
                </>
              ) : <Row label="Sensitive data consent" value="NOT RECORDED" />}
              <Row label="IP address" value={consent.latest.ip_address || '(not captured)'} mono />
              {consent.latest.captured_by_agent ? (
                <Row label="Captured by" value={`Agent (id ${consent.latest.captured_by_agent.slice(0,8)}…)`} />
              ) : null}
            </>
          ) : (
            <Row label="Consent" value="❌ NEVER RECORDED" />
          )}
        </View>

        {Array.isArray(consent?.history) && consent.history.length > 0 ? (
          <>
            <Text style={styles.sectionLbl}>CONSENT AUDIT TRAIL ({consent.history.length})</Text>
            {consent.history.map((h: any) => (
              <View key={h.id} style={styles.block}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 13, fontWeight: '900', color: ['granted','acknowledged'].includes(h.status) ? '#00ff88' : '#ff3b5c' }}>
                    {String(h.status).toUpperCase()} · {String(h.record_type || 'legacy').replace(/_/g, ' ').toUpperCase()}
                  </Text>
                  <Text style={{ fontSize: 10, color: '#888', fontFamily: 'monospace' }}>
                    {new Date(h.timestamp).toLocaleString()}
                  </Text>
                </View>
                <Row label="Notice" value={`v${h.privacy_notice_version} · form ${h.consent_version}`} />
                <Row label="Method" value={h.method} />
                <Row label="IP" value={h.ip_address || '(not captured)'} mono />
                {h.user_agent ? (
                  <Row label="User agent" value={String(h.user_agent).slice(0, 80) + (String(h.user_agent).length > 80 ? '…' : '')} />
                ) : null}
                {h.device ? (
                  <Row label="Device" value={
                    [h.device.device_model, h.device.device_os, 'v' + (h.device.device_os_version || '?')]
                      .filter(Boolean).join(' · ')
                  } />
                ) : null}
                {h.agent_name ? <Row label="Captured by" value={`Agent ${h.agent_name}`} /> : null}
                {h.withdrawn_at ? <Row label="Withdrawn" value={new Date(h.withdrawn_at).toLocaleString()} /> : null}
                {h.withdrawal_reason ? <Row label="Reason" value={h.withdrawal_reason} /> : null}
              </View>
            ))}
          </>
        ) : null}

        {/* IDENTITY */}
        <Text style={styles.sectionLbl}>IDENTITY</Text>
        <View style={styles.block}>
          <Row label="Full name" value={idn.full_name || '—'} />
          <Row label="Phone" value={idn.phone || '—'} />
          <Row label="Date of birth" value={idn.date_of_birth || '—'} />
          <Row label="Age" value={idn.age ? `${idn.age} years` : '—'} />
          <Row label="Sex" value={idn.sex || '—'} />
          <Row label="NIN" value={maskIdentityNumber(idn.nin)} mono />
          <Row label="NIN verified" value={detail.identity_audit?.nin_verified ? 'VERIFIED' : 'NOT VERIFIED'} />
          <Row label="BVN" value={maskIdentityNumber(idn.bvn)} mono />
          <Row label="BVN verified" value={detail.identity_audit?.bvn_verified ? 'VERIFIED' : 'NOT VERIFIED'} />
          <Row label="BVN verified at" value={detail.identity_audit?.bvn_verified_at ? new Date(detail.identity_audit.bvn_verified_at).toLocaleString() : '—'} />
          <Row label="BVN provider" value={detail.identity_audit?.bvn_provider || '—'} />
          {verif.id_type ? <Row label="ID type" value={verif.id_type} /> : null}
          {verif.id_number ? <Row label="ID #" value={/nin|bvn/i.test(String(verif.id_type || "")) ? maskIdentityNumber(verif.id_number) : verif.id_number} mono /> : null}
        </View>

        {/* LOCATION */}
        <Text style={styles.sectionLbl}>LOCATION</Text>
        <View style={styles.block}>
          <Row label="State" value={loc.state || '—'} />
          <Row label="LGA" value={loc.lga || '—'} />
          <Row label="Ward" value={loc.ward || '—'} />
          <Row label="Community" value={loc.community || '—'} />
          {loc.gps_lat ? (
            <Row label="GPS" value={`${loc.gps_lat}, ${loc.gps_lon}`} mono
              action={() => Linking.openURL(`https://maps.google.com/?q=${loc.gps_lat},${loc.gps_lon}`)}
              actionLabel="Map" />
          ) : null}
        </View>

        {/* FARMS */}
        <Text style={styles.sectionLbl}>FARMS ({farms.length}) · {polygonCount} with polygons</Text>
        {farms.length === 0 ? (
          <View style={styles.block}>
            <Text style={styles.emptyTxt}>No farms drawn yet.</Text>
          </View>
        ) : null}
        {farms.map((farm: any) => (
          <View key={farm.id} style={[styles.farmCard, farm.is_primary && styles.farmCardPrimary]}>
            <View style={styles.farmHeader}>
              <Text style={styles.farmName}>{farm.name}</Text>
              {farm.is_primary ? <Text style={styles.primaryBadge}>★ PRIMARY</Text> : null}
            </View>
            {farm.polygon_geojson ? (
              <FarmPolygonPreview
                geojson={farm.polygon_geojson}
                areaHectares={farm.area_hectares}
                perimeterMeters={farm.perimeter_meters}
                verticesCount={farm.vertices_count}
                height={200}
              />
            ) : (
              <View style={styles.noPolygonBox}>
                <Text style={styles.noPolygonTxt}>⚠ No polygon drawn</Text>
              </View>
            )}
            <View style={styles.farmMetaRow}>
              <Text style={styles.farmMeta}>📐 {farm.area_hectares ? farm.area_hectares.toFixed(2) + ' ha' : '—'}</Text>
              <Text style={styles.farmMeta}>📍 {farm.vertices_count || 0} vertices</Text>
              {farm.centroid_lat ? (
                <Pressable onPress={() => Linking.openURL(`https://maps.google.com/?q=${farm.centroid_lat},${farm.centroid_lon}`)}>
                  <Text style={styles.farmLink}>MAP →</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ))}

        {/* BANK ACCOUNTS */}
        <Text style={styles.sectionLbl}>BANK ACCOUNTS ({banks.length})</Text>
        {banks.length === 0 ? (
          <View style={styles.block}><Text style={styles.emptyTxt}>No bank accounts on file.</Text></View>
        ) : null}
        {banks.map((b: any) => (
          <View key={b.id} style={styles.block}>
            <View style={styles.inlineHeader}>
              <Text style={styles.bankName}>{b.bank_name}</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {b.is_default ? <Text style={styles.primaryBadge}>★ DEFAULT</Text> : null}
                {b.is_verified ? <Text style={styles.verifiedBadge}>✅</Text> : null}
              </View>
            </View>
            <Row label="Account" value={b.account_number} mono />
            <Row label="Name" value={b.account_name} />
          </View>
        ))}

        {/* ENTERPRISES */}
        <Text style={styles.sectionLbl}>ENTERPRISES ({enterprises.length})</Text>
        {enterprises.length === 0 ? (
          <View style={styles.block}><Text style={styles.emptyTxt}>No enterprises captured.</Text></View>
        ) : null}
        {enterprises.map((e: any, i: number) => (
          <View key={i} style={styles.block}>
            <View style={styles.inlineHeader}>
              <Text style={styles.bankName}>{e.category} · {e.subcategory}</Text>
              {e.is_primary ? <Text style={styles.primaryBadge}>★ PRIMARY</Text> : null}
            </View>
            {e.size_acres != null ? <Row label="Size (acres)" value={String(e.size_acres)} /> : null}
            {e.count != null ? <Row label="Count" value={`${e.count} ${e.count_unit || ''}`} /> : null}
          </View>
        ))}

        {/* FARM OPERATIONS */}
        <Text style={styles.sectionLbl}>FARM OPERATIONS</Text>
        <View style={styles.block}>
          <Row label="Land tenure" value={farmOps.land_tenure || '—'} />
          <Row label="Title type" value={farmOps.title_type || '—'} />
          <Row label="Title #" value={farmOps.title_number || '—'} mono />
          <Row label="Orientation" value={farmOps.farm_orientation || '—'} />
          <Row label="Season" value={farmOps.farming_season || '—'} />
          <Row label="Water source" value={farmOps.water_source || '—'} />
          <Row label="Storage" value={farmOps.storage_type || '—'} />
          {Array.isArray(farmOps.farming_practices) && farmOps.farming_practices.length > 0 ? (
            <Row label="Practices" value={farmOps.farming_practices.join(', ')} />
          ) : null}
          {Array.isArray(farmOps.assets) && farmOps.assets.length > 0 ? (
            <Row label="Assets" value={farmOps.assets.join(', ')} />
          ) : null}
          {farmOps.livestock_breed ? <Row label="Breed" value={farmOps.livestock_breed} /> : null}
          {farmOps.vaccination_status ? <Row label="Vaccination" value={farmOps.vaccination_status} /> : null}
        </View>

        {/* DEMOGRAPHICS */}
        <Text style={styles.sectionLbl}>DEMOGRAPHICS</Text>
        <View style={styles.block}>
          <Row label="Household size" value={String(demog.household_size || '—')} />
          <Row label="Literacy" value={
            demog.literacy_level === 3 ? 'Literate' :
            demog.literacy_level === 2 ? 'Semi-literate' :
            demog.literacy_level === 1 ? 'Illiterate' : '—'
          } />
          <Row label="Education" value={
            demog.education_level === 3 ? 'Tertiary' :
            demog.education_level === 2 ? 'Secondary' :
            demog.education_level === 1 ? 'Primary' :
            demog.education_level === 0 ? 'None' : '—'
          } />
          <Row label="Youth (<35)" value={demog.youth ? 'Yes' : 'No'} />
          {demog.disability ? <Row label="Disability" value={demog.disability} /> : null}
          {Array.isArray(demog.vulnerability_status) && demog.vulnerability_status.length > 0 ? (
            <Row label="Vulnerability" value={demog.vulnerability_status.join(', ')} />
          ) : null}
        </View>

        {/* FINANCIAL */}
        <Text style={styles.sectionLbl}>FINANCIAL ACCESS</Text>
        <View style={styles.block}>
          <Row label="Credit access" value={financial.has_credit_access ? '✅ Yes' : 'No'} />
          <Row label="Insurance" value={financial.has_insurance ? '✅ Yes' : 'No'} />
          {financial.has_insurance ? (
            <>
              <Row label="Provider" value={financial.insurance_provider || '—'} />
              <Row label="Policy #" value={financial.insurance_policy_number || '—'} mono />
            </>
          ) : null}
          <Row label="Subsidy received" value={financial.received_subsidy ? '✅ Yes' : 'No'} />
          {financial.other_income_source ? (
            <Row label="Other income" value={financial.other_income_source} />
          ) : null}
        </View>

        {/* COOPERATIVE */}
        {cooperative.is_member ? (
          <>
            <Text style={styles.sectionLbl}>COOPERATIVE</Text>
            <View style={styles.block}>
              <Row label="Coop name" value={cooperative.coop_name || '—'} />
              <Row label="Role" value={cooperative.coop_role || '—'} />
              <Row label="Joined" value={String(cooperative.joined_year || '—')} />
            </View>
          </>
        ) : null}

        {/* MARKET */}
        <Text style={styles.sectionLbl}>MARKET ACCESS</Text>
        <View style={styles.block}>
          <Row label="Sells to" value={
            Array.isArray(market.sells_to) && market.sells_to.length > 0
              ? market.sells_to.join(', ')
              : '—'
          } />
          <Row label="Contract farming" value={market.has_contract_farming ? '✅ Yes' : 'No'} />
          {market.has_contract_farming ? (
            <Row label="Contract buyer" value={market.contract_buyer || '—'} />
          ) : null}
        </View>

        {/* INPUTS */}
        <Text style={styles.sectionLbl}>INPUT USAGE</Text>
        <View style={styles.block}>
          <Row label="Fertilizer" value={inputs.fertilizer_brand || '—'} />
          <Row label="Kg/season" value={inputs.fertilizer_kg ? String(inputs.fertilizer_kg) : '—'} />
          <Row label="Seed source" value={inputs.seed_source || '—'} />
          <Row label="Pesticides" value={inputs.pesticide_usage || '—'} />
        </View>

        {/* PHOTOS */}
        <Text style={styles.sectionLbl}>PHOTOS & DOCUMENTS</Text>
        <View style={styles.docGrid}>
          <DocTile label="Portrait" url={photos.portrait_url} onOpen={setDocModal} />
          <DocTile label="ID document" url={photos.id_document_url} onOpen={setDocModal} />
          <DocTile label="ID image" url={photos.id_image_url} onOpen={setDocModal} />
          <DocTile label="Selfie + ID" url={photos.selfie_url} onOpen={setDocModal} />
          <DocTile label="Farm photo" url={photos.asset_photo_url} onOpen={setDocModal} />
        </View>

        {/* AGENT */}
        <Text style={styles.sectionLbl}>REGISTERED BY AGENT</Text>
        <View style={styles.block}>
          <Row label="Agent name" value={agent.agent_name || '—'} />
          <Row label="Agent phone" value={agent.agent_phone || '—'}
            action={agent.agent_phone ? () => Linking.openURL(`tel:${agent.agent_phone}`) : undefined}
            actionLabel="Call" />
          <Row label="Agent email" value={agent.agent_email || '—'} />
        </View>

        {/* DECISION */}
        {verif.status === 'pending' ? (
          <>
            <Text style={styles.sectionLbl}>DECISION</Text>
            <View style={styles.decisionRow}>
              <Pressable onPress={() => { setDecision('rejected'); setReason(''); }} style={[styles.decBtn, { borderColor: '#ff3b5c' }]}>
                <Text style={[styles.decTxt, { color: '#ff3b5c' }]}>REJECT</Text>
              </Pressable>
              <Pressable onPress={() => setDecision('approved')} style={[styles.decBtn, { borderColor: palette.neon, backgroundColor: palette.neon }]}>
                <Text style={[styles.decTxt, { color: '#000' }]}>APPROVE</Text>
              </Pressable>
            </View>
          </>
        ) : verif.status === 'approved' ? (
          <>
            <Text style={styles.sectionLbl}>REVOKE</Text>
            <Pressable onPress={() => { setDecision('rejected'); setReason(''); }}
              style={[styles.decBtn, { borderColor: '#ff3b5c', flex: 0, alignSelf: 'flex-start', paddingHorizontal: 24 }]}>
              <Text style={[styles.decTxt, { color: '#ff3b5c' }]}>REVOKE APPROVAL</Text>
            </Pressable>
          </>
        ) : null}

        <View style={{ height: 80 }} />
      </ScrollView>

      {/* Photo viewer modal */}
      <Modal visible={!!docModal} transparent animationType="fade" onRequestClose={() => setDocModal(null)}>
        <View style={styles.modalBgFull}>
          <View style={styles.modalHeader}>
            <Pressable onPress={() => setDocModal(null)}><Text style={{ fontSize: 24, color: '#fff' }}>✕</Text></Pressable>
            <Text style={{ fontSize: 15, fontWeight: '900', color: '#fff' }}>{docModal?.label}</Text>
            <View style={{ width: 40 }} />
          </View>
          {docModal?.url ? (
            <Image source={{ uri: docModal.url }} style={{ flex: 1, width: '100%' }} resizeMode="contain" />
          ) : (
            <Text style={{ color: '#fff', textAlign: 'center', marginTop: 40 }}>No image</Text>
          )}
          {docModal?.url ? (
            <Pressable onPress={() => Linking.openURL(docModal!.url)} style={styles.modalOpenBtn}>
              <Text style={{ color: palette.neon, fontWeight: '900', letterSpacing: 1 }}>OPEN IN BROWSER</Text>
            </Pressable>
          ) : null}
        </View>
      </Modal>

      {/* Decision modal */}
      <Modal visible={!!decision} transparent animationType="slide">
        <View style={styles.modalBgCenter}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {decision === 'approved' ? 'Approve farmer?' : 'Reject farmer'}
            </Text>

            {decision === 'approved' ? (
              <>
                <Text style={styles.hint}>
                  This will mark {idn.full_name} as verified. Agent will be notified and commission credited.
                </Text>
                <View style={styles.summaryBox}>
                  <Text style={styles.summaryTxt}>
                    ✓ {farms.length} farm{farms.length !== 1 ? 's' : ''} ({polygonCount} with polygons){'\n'}
                    ✓ {banks.length} bank account{banks.length !== 1 ? 's' : ''}{'\n'}
                    ✓ {enterprises.length} enterprise{enterprises.length !== 1 ? 's' : ''}{'\n'}
                    ✓ NIN: {idn.nin || '—'}
                  </Text>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.hint}>Reason (visible to agent):</Text>
                <TextInput
                  value={reason}
                  onChangeText={setReason}
                  multiline
                  placeholder="e.g. NIN photo illegible — please retake"
                  placeholderTextColor="#888888"
                  style={styles.reasonInput}
                />
              </>
            )}

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <Pressable onPress={() => { setDecision(null); setReason(''); }}
                style={[styles.decBtn, { borderColor: palette.border }]}>
                <Text style={[styles.decTxt, { color: palette.text }]}>CANCEL</Text>
              </Pressable>
              <Pressable
                onPress={decision === 'approved' ? approve : reject}
                disabled={submitting}
                style={[styles.decBtn, {
                  borderColor: decision === 'approved' ? palette.neon : '#ff3b5c',
                  backgroundColor: decision === 'approved' ? palette.neon : 'transparent',
                }]}>
                {submitting
                  ? <ActivityIndicator color={decision === 'approved' ? '#000' : '#ff3b5c'} />
                  : <Text style={[styles.decTxt, { color: decision === 'approved' ? '#000' : '#ff3b5c' }]}>
                      {decision === 'approved' ? 'CONFIRM APPROVE' : 'CONFIRM REJECT'}
                    </Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Row({ label, value, mono, action, actionLabel }: any) {
  return (
    <View style={{ flexDirection: 'row', paddingVertical: 6, alignItems: 'center' }}>
      <Text style={{ fontSize: 12, color: '#888', width: 120 }}>{label}</Text>
      <Text style={{ flex: 1, fontSize: 13, color: '#fff',
        fontFamily: mono ? 'monospace' : undefined }}>{value ?? '—'}</Text>
      {action ? (
        <Pressable onPress={action} style={{ paddingHorizontal: 8, paddingVertical: 3,
          borderWidth: 1, borderColor: '#00ff88', borderRadius: 6 }}>
          <Text style={{ fontSize: 10, color: '#00ff88', fontWeight: '900' }}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function DocTile({ label, url, onOpen }: any) {
  return (
    <Pressable onPress={() => url && onOpen({ url, label })}
      style={{ width: '30%', aspectRatio: 0.9, backgroundColor: '#1a1a1a',
        borderRadius: 10, borderWidth: 1, borderColor: url ? '#00ff88' : '#333',
        padding: 6, alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
      {url
        ? <Image source={{ uri: url }} style={{ width: '100%', height: '70%', borderRadius: 6 }} />
        : <Text style={{ fontSize: 20 }}>—</Text>}
      <Text style={{ fontSize: 9, color: url ? '#fff' : '#666',
        textAlign: 'center', marginTop: 4, fontWeight: '700' }} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  blocked: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  blockedTxt: { fontSize: 18, fontWeight: '900', color: '#ff3b5c' },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 22, fontWeight: '900', color: p.text, flex: 1, paddingRight: 8 },
  sub: { fontSize: 12, color: p.textMuted, marginTop: 4 },
  uidText: { fontSize: 10, color: p.textDim, marginTop: 4, fontFamily: 'monospace' },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, borderWidth: 1.5 },
  statusTxt: { fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  sectionLbl: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 20, marginBottom: 8 },
  block: { backgroundColor: p.surface, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: p.border, marginBottom: 8 },
  emptyTxt: { fontSize: 12, color: p.textMuted, fontStyle: 'italic' },
  hint: { fontSize: 12, color: p.textMuted, lineHeight: 18, marginBottom: 8 },
  rejectBanner: { marginTop: 10, padding: 12, borderRadius: 10, backgroundColor: 'rgba(255,59,92,0.12)', borderWidth: 1, borderColor: '#ff3b5c' },
  rejectLbl: { fontSize: 10, fontWeight: '900', color: '#ff3b5c', letterSpacing: 1.5 },
  rejectTxt: { fontSize: 13, color: p.text, marginTop: 4 },
  inlineHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  bankName: { fontSize: 14, fontWeight: '900', color: p.text, flex: 1 },
  primaryBadge: { fontSize: 9, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  verifiedBadge: { fontSize: 12 },
  farmCard: { backgroundColor: p.surface, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: p.border, marginBottom: 10 },
  farmCardPrimary: { borderColor: p.neon, borderWidth: 1.5 },
  farmHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  farmName: { fontSize: 14, fontWeight: '900', color: p.text, flex: 1 },
  noPolygonBox: { padding: 20, borderRadius: 8, borderStyle: 'dashed', borderWidth: 1.5, borderColor: '#ff3b5c', alignItems: 'center', marginVertical: 4 },
  noPolygonTxt: { fontSize: 12, fontWeight: '900', color: '#ff3b5c' },
  farmMetaRow: { flexDirection: 'row', gap: 14, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' },
  farmMeta: { fontSize: 11, color: p.textMuted, fontWeight: '700' },
  farmLink: { fontSize: 10, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  docGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  decisionRow: { flexDirection: 'row', gap: 8 },
  decBtn: { flex: 1, paddingVertical: 14, borderWidth: 2, borderRadius: 10, alignItems: 'center' },
  decTxt: { fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  modalBgFull: { flex: 1, backgroundColor: 'rgba(0,0,0,0.97)' },
  modalBgCenter: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', padding: 20 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, paddingTop: 60 },
  modalOpenBtn: { padding: 20, alignItems: 'center' },
  modalCard: { backgroundColor: p.surface, padding: 20, borderRadius: 16 },
  modalTitle: { fontSize: 18, fontWeight: '900', color: p.text, marginBottom: 12 },
  summaryBox: { marginTop: 12, padding: 14, backgroundColor: 'rgba(0,255,136,0.08)', borderRadius: 10, borderWidth: 1, borderColor: 'rgba(0,255,136,0.3)' },
  summaryTxt: { fontSize: 12, color: p.neon, lineHeight: 20, fontWeight: '700' },
  reasonInput: { padding: 12, borderRadius: 10, backgroundColor: p.obsidian, color: p.text, borderWidth: 1, borderColor: p.border, fontSize: 13, minHeight: 80, textAlignVertical: 'top' },
});
