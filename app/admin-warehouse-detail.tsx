import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  ActivityIndicator, Alert, Modal, Image, Linking, RefreshControl,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';
import MapView, { Marker } from 'react-native-maps';

const MANDATORY = ['docs_match_cac', 'bank_matches_cac', 'has_real_photo', 'site_photos_15', 'site_video', 'site_gps_confirmed'] as const;
const OPTIONAL = ['spoke_to_contact', 'called_ref_1', 'called_ref_2'] as const;
const ALL_ITEMS = [...MANDATORY, ...OPTIONAL];

// Keys must match warehouse-register.tsx FLAG_LABELS and its edit-mode field checks.
const INFO_FIELDS = [
  { key: 'company_name', label: 'Registered company name' },
  { key: 'cac_registration', label: 'CAC registration number' },
  { key: 'tin', label: 'Tax Identification Number (TIN)' },
  { key: 'contact_person', label: 'Primary contact full name' },
  { key: 'contact_phone', label: 'Primary contact phone number' },
  { key: 'contact_email', label: 'Primary contact email address' },
  { key: 'address', label: 'Registered office street address' },
  { key: 'gps', label: 'Registered office GPS coordinates' },
  { key: 'warehouse_lga', label: 'Warehouse Local Government Area (LGA)' },
  { key: 'doc_cac_cert', label: 'CAC Certificate document' },
  { key: 'doc_tin_cert', label: 'TIN Certificate document' },
  { key: 'doc_director_id', label: 'Director government-issued ID' },
  { key: 'doc_utility_bill', label: 'Office utility bill' },
  { key: 'doc_letterhead', label: 'Company letterhead and stamp' },
  { key: 'bank_name', label: 'Payout bank name' },
  { key: 'bank_account_number', label: 'Payout bank account number' },
  { key: 'bank_account_name', label: 'Payout bank account name' },
  { key: 'total_capacity_tonnes', label: 'Total warehouse storage capacity (tonnes)' },
  { key: 'facility_count', label: 'Number of warehouse facilities' },
  { key: 'cold_storage_available', label: 'Cold-storage availability' },
  { key: 'refrigeration_capacity_tonnes', label: 'Refrigeration capacity (tonnes)' },
  { key: 'loading_facilities', label: 'Loading and unloading facilities' },
  { key: 'security_arrangements', label: 'Warehouse security arrangements' },
  { key: 'unit_types', label: 'Warehouse unit types' },
  { key: 'references', label: 'Business references' },
];

const ITEM_LABELS: Record<string, string> = {
  docs_match_cac: 'Documents match CAC name',
  bank_matches_cac: 'Bank account name matches CAC',
  has_real_photo: 'At least 1 document is a photo (not scan)',
  site_photos_15: 'At least 15 current warehouse photos reviewed',
  site_video: 'Warehouse walkthrough video reviewed',
  site_gps_confirmed: 'GPS pin and physical company address verified',
  spoke_to_contact: 'Spoke to contact by phone',
  called_ref_1: 'Called reference 1',
  called_ref_2: 'Called reference 2',
};

const SLOT_LABELS: Record<string, string> = {
  cac_cert: 'CAC Certificate',
  tin_cert: 'TIN Certificate',
  director_id: 'Director ID',
  utility_bill: 'Utility Bill',
  letterhead: 'Letterhead + Stamp',
};

const REJECT_REASONS = [
  'CAC number does not match documents',
  'Bank account name does not match CAC',
  'Documents illegible or incomplete',
  'Could not reach contact',
  'Other (explain below)',
];

export default function AdminWarehouseDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { palette } = useTheme();
  const user = useAuth((s: any) => s.user);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [company, setCompany] = useState<any>(null);
  const [activities, setActivities] = useState<any[]>([]);
  const [auditEvents, setAuditEvents] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [riskFlags, setRiskFlags] = useState<any[]>([]);
  const [inspections, setInspections] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [inspectorId, setInspectorId] = useState('');
  const [inspectorNote, setInspectorNote] = useState('');
  const [riskNote, setRiskNote] = useState('');
  const [signedDocs, setSignedDocs] = useState<{ slot: string; url: string; ext: string }[]>([]);
  const [sitePhotoUrls, setSitePhotoUrls] = useState<string[]>([]);
  const [siteVideoUrl, setSiteVideoUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [notes, setNotes] = useState('');
  const [notesDirty, setNotesDirty] = useState(false);

  const [docModal, setDocModal] = useState<number | null>(null);
  const [decision, setDecision] = useState<null | 'approved' | 'rejected' | 'requested_info'>(null);
  const [reason, setReason] = useState('');
  const [allowResubmit, setAllowResubmit] = useState(true);
  const [needsInfoFields, setNeedsInfoFields] = useState<string[]>([]);
  const [deciding, setDeciding] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!user?.id) { setIsAdmin(false); return; }
    supabase.rpc('is_admin').then(({ data, error }) => { if (alive) setIsAdmin(!error && data === true); });
    return () => { alive = false; };
  }, [user?.id]);

  const load = useCallback(async () => {
    if (isAdmin !== true || !id) return;
    setBusy(true);
    try {
      const [{ data: co }, { data: acts }, { data: audit }] = await Promise.all([
        supabase.from('warehouse_companies').select('*').eq('id', id).maybeSingle(),
        supabase.from('warehouse_review_actions').select('*').eq('company_id', id).order('created_at', { ascending: false }).limit(50),
        supabase.from('warehouse_compliance_audit_events').select('*').eq('company_id',id).order('created_at',{ascending:false}).limit(100),
      ]);
      setCompany(co);
      setActivities(acts || []);
      setAuditEvents(audit || []);
      if (co?.id) {
        await supabase.rpc('gaia_assess_warehouse_risk_extended', { p_company_id: co.id });
        const [{ data: payRows }, { data: riskRows }, { data: inspectionRows }, { data: assignmentRows }] = await Promise.all([
          supabase.from('warehouse_registration_payments').select('*').eq('company_id', co.id).order('created_at', { ascending: false }),
          supabase.from('warehouse_risk_flags').select('*').eq('company_id', co.id).order('generated_at', { ascending: false }),
          supabase.from('warehouse_inspections').select('*').eq('company_id', co.id).order('created_at', { ascending: false }),
          supabase.from('warehouse_inspection_assignments').select('*').eq('company_id',co.id).order('created_at',{ascending:false}),
        ]);
        setPayments(payRows || []); setRiskFlags(riskRows || []); setInspections(inspectionRows || []); setAssignments(assignmentRows || []);
      }
      if (co?.admin_notes != null) setNotes(co.admin_notes);
      setNotesDirty(false);

      // Signed URLs for documents
      const docs = Array.isArray(co?.verification_documents) ? co!.verification_documents : [];
      if (docs.length > 0) {
        const signed = await Promise.all(
          docs.map(async (d: any) => {
            const { data } = await supabase.storage.from('warehouse-docs').createSignedUrl(d.path, 60 * 60 * 24);
            const ext = (d.path || '').split('.').pop()?.toLowerCase() || 'jpg';
            return { slot: d.slot, url: data?.signedUrl || '', ext };
          }),
        );
        setSignedDocs(signed.filter(s => s.url));
        const facility = Array.isArray(co?.facility_photos) ? co.facility_photos : [];
        const photoUrls = await Promise.all(facility.map(async (p: any) => { const { data } = await supabase.storage.from('warehouse-docs').createSignedUrl(p.path, 3600); return data?.signedUrl || ''; }));
        setSitePhotoUrls(photoUrls.filter(Boolean));
        if (co?.site_video_path) { const { data } = await supabase.storage.from('warehouse-docs').createSignedUrl(co.site_video_path, 3600); setSiteVideoUrl(data?.signedUrl || null); } else setSiteVideoUrl(null);
      } else {
        setSignedDocs([]);
        setSitePhotoUrls([]);
        setSiteVideoUrl(null);
      }
      const facility = Array.isArray(co?.facility_photos) ? co.facility_photos : [];
      const photoUrls = await Promise.all(facility.map(async (p: any) => { const { data } = await supabase.storage.from('warehouse-docs').createSignedUrl(p.path, 3600); return data?.signedUrl || ''; }));
      setSitePhotoUrls(photoUrls.filter(Boolean));
      if (co?.site_video_path) { const { data } = await supabase.storage.from('warehouse-docs').createSignedUrl(co.site_video_path, 3600); setSiteVideoUrl(data?.signedUrl || null); } else setSiteVideoUrl(null);
    } finally {
      setBusy(false);
    }
  }, [isAdmin, id]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }, [load]);

  // Initial load + mark viewed
  useEffect(() => {
    (async () => {
      await load();
      if (id) { try { await supabase.rpc('admin_mark_viewed', { p_company_id: id }); } catch {} }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Realtime: refresh on any change to this company
  useEffect(() => {
    if (!isAdmin || !id) return;
    const ch = supabase.channel(`admin_wh_${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'warehouse_companies', filter: `id=eq.${id}` }, () => { load(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [isAdmin, id, load]);

  const checklist = company?.checklist || {};
  const isDone = (k: string) => checklist[k]?.done === true;
  const mandatoryDone = MANDATORY.every(isDone);
  const latestPayment = payments[0] || null;
  const verifiedPaymentRow = payments.find(p => p.status === 'completed' && !!p.paystack_transaction_id && Number(p.amount_kobo) === 2000000 && p.currency === 'NGN' && p.company_id === company?.id) || null;
  const paymentForDisplay = verifiedPaymentRow || latestPayment;
  const paymentChecks = paymentForDisplay ? {
    transaction: paymentForDisplay.status === 'completed' && !!paymentForDisplay.paystack_transaction_id,
    reference: typeof paymentForDisplay.reference === 'string' && paymentForDisplay.reference.length >= 8,
    company: paymentForDisplay.company_id === company?.id,
    amount: Number(paymentForDisplay.amount_kobo) === 2000000,
    currency: paymentForDisplay.currency === 'NGN',
  } : { transaction: false, reference: false, company: false, amount: false, currency: false };
  const paymentVerified = Object.values(paymentChecks).every(Boolean) && paymentForDisplay?.status === 'completed';
  const doneCount = ALL_ITEMS.filter(isDone).length;

  const toggleCheck = async (key: string) => {
    if (!company) return;
    const next = { ...checklist };
    if (next[key]?.done) { delete next[key]; }
    else { next[key] = { done: true, by: user?.id, at: new Date().toISOString() }; }
    setCompany({ ...company, checklist: next });
    try {
      await supabase.rpc('admin_save_checklist', { p_company_id: company.id, p_checklist: next });
    } catch (e: any) {
      Alert.alert('Save failed', e.message);
      await load();
    }
  };

  const saveNotes = async () => {
    if (!company) return;
    try {
      await supabase.rpc('admin_save_notes', { p_company_id: company.id, p_notes: notes });
      setNotesDirty(false);
      await load();
    } catch (e: any) {
      Alert.alert('Notes save failed', e.message);
    }
  };

  const submitDecision = async () => {
    if (!company || !decision) return;
    if ((decision === 'rejected' || decision === 'requested_info') && reason.trim().length < 3) {
      Alert.alert('Reason required', 'Enter at least a few characters.');
      return;
    }
    if (decision === 'approved' && (!mandatoryDone || !paymentVerified || !company.registration_fee_paid_at || !company.cac_verified_at || sitePhotoUrls.length < 15 || !siteVideoUrl || company.head_office_lat == null || company.head_office_lon == null || company.site_location_accuracy_m == null || Number(company.site_location_accuracy_m) > 50)) {
      Alert.alert('Cannot approve', 'Approval requires verified CAC, reconciled ₦20,000 payment (all five checks), all six mandatory checks, 15 photos, video and valid GPS.');
      return;
    }
    setDeciding(true);
    try {
      const { error } = await supabase.rpc('admin_review_warehouse', {
        p_company_id: company.id,
        p_action: decision,
        p_reason: decision === 'approved' ? null : reason.trim(),
        p_allow_resubmit: decision !== 'approved' ? allowResubmit : false,
        p_needs_info_fields: decision === 'requested_info' ? needsInfoFields : null,
      });
      if (error) throw error;
      setDecision(null);
      setReason('');
      setAllowResubmit(true);
      await load();
      Alert.alert(
        decision === 'approved' ? 'Approved' :
        decision === 'rejected' ? 'Rejected' :
        'Info requested',
        decision === 'approved'
          ? 'Warehouse application approved. Payment was already reconciled.'
          : 'Applicant has been notified.',
      );
    } catch (e: any) {
      Alert.alert('Decision failed', e.message);
    } finally {
      setDeciding(false);
    }
  };

  if (isAdmin === null) return <View style={styles.blocked}><ActivityIndicator color={palette.neon} /></View>;
  if (!isAdmin) {
    return <View style={styles.blocked}><Text style={styles.blockedText}>Access denied</Text></View>;
  }
  if (busy && !company) {
    return <View style={styles.blocked}><ActivityIndicator color={palette.neon} /></View>;
  }
  if (!company) {
    return (
      <View style={styles.blocked}>
        <Text style={styles.blockedText}>Not found</Text>
        <Pressable onPress={() => router.back()} style={{ marginTop: 16 }}>
          <Text style={{ color: palette.textMuted }}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  const statusColor =
    company.verification_status === 'approved' ? palette.neon :
    company.verification_status === 'pending' ? '#ffb300' :
    company.verification_status === 'needs_info' ? '#3b82f6' :
    company.verification_status === 'rejected' ? '#ff3b5c' : '#888';

  const sla = (() => {
    if (company.reviewed_at) return null;
    const hours = Math.floor((Date.now() - new Date(company.created_at).getTime()) / 3600000);
    return hours;
  })();

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>BACK</Text></Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={styles.title} numberOfLines={1}>{company.company_name}</Text>
          {sla != null ? (
            <Text style={[styles.slaTxt, { color: sla >= 48 ? '#ff3b5c' : sla >= 24 ? '#ffb300' : palette.neon }]}>
              ⏱ {sla}h
            </Text>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 6, alignItems: 'center' }}>
          <View style={[styles.statusBadge, { borderColor: statusColor }]}>
            <Text style={[styles.statusTxt, { color: statusColor }]}>
              {String(company.verification_status).replace('_',' ').toUpperCase()}
            </Text>
          </View>
          <Text style={styles.meta}>{company.cac_registration || '—'}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon} />}
      >
        <Text style={styles.sectionLabel}>APPLICATION OVERVIEW</Text>
        <View style={styles.block}>
          <KV k="Application ID" v={'WH-'+String(company.id).slice(0,8).toUpperCase()} mono/>
          <KV k="Company" v={company.company_name||'—'}/>
          <KV k="CAC number" v={company.cac_registration||'—'} mono/>
          <KV k="Application date" v={new Date(company.created_at).toLocaleString()}/>
          <KV k="Application status" v={String(company.verification_status||'pending').toUpperCase()}/>
          <KV k="Payment status" v={paymentVerified?'PAYMENT VERIFIED':latestPayment?String(latestPayment.status).toUpperCase():'NOT INITIATED'}/>
          <KV k="CAC status" v={company.cac_verified_at?'VERIFIED':'NOT VERIFIED'}/>
          <KV k="Review officer" v={company.reviewed_by||'Unassigned'}/>
          <KV k="Last reviewed" v={company.reviewed_at?new Date(company.reviewed_at).toLocaleString():'Not reviewed'}/>
          <KV k="Application age" v={sla==null?'Reviewed':sla+' hours'}/>
        </View>

        {/* VERIFICATION STATUS */}
        <Text style={styles.sectionLabel}>VERIFICATION STATUS</Text>
        <View style={styles.block}>
          <Row ok={!!company.cac_verified_at} text={
            company.cac_verified_at
              ? `CAC verified${company.cac_verified_name ? ` as "${company.cac_verified_name}"` : ''}`
              : 'CAC not auto-verified — check documents manually'
          } />
          <Row ok={!!company.bank_verified_at} text={
            company.bank_verified_at
              ? `Bank verified on ${new Date(company.bank_verified_at).toLocaleDateString()}`
              : 'Bank not verified'
          } />
          <Row ok={signedDocs.length > 0} text={`${signedDocs.length} of ${Array.isArray(company.verification_documents) ? company.verification_documents.length : 0} documents uploaded`} />
          <Row ok={!!company.agreement_signed_at} text={
            company.agreement_signed_at
              ? `Agreement signed ${new Date(company.agreement_signed_at).toLocaleDateString()} — "${company.agreement_signature || ''}" (v${company.agreement_version || '?'})`
              : 'Agreement not signed'
          } />
          <Row ok={paymentVerified && !!company.registration_fee_paid_at} text={paymentVerified && company.registration_fee_paid_at ? 'PAYMENT VERIFIED — ₦20,000 reconciled' : 'Payment not verified / reconciliation required'} />
        </View>

        {/* PAYMENT RECONCILIATION */}
        <Text style={styles.sectionLabel}>PAYMENT VERIFICATION · ₦20,000</Text>
        <View style={styles.block}>
          <Text style={{color: paymentVerified ? palette.neon : '#ffb300',fontWeight:'900',fontSize:15,marginBottom:10}}>{paymentVerified ? '✓ PAYMENT VERIFIED' : '⚠ PAYMENT NOT VERIFIED'}</Text>
          {([
            ['Paystack transaction verified',paymentChecks.transaction],
            ['Paystack reference reconciled to GAIA payment record',paymentChecks.reference],
            ['Company ID matches application',paymentChecks.company],
            ['Amount equals 2,000,000 kobo',paymentChecks.amount],
            ['Currency is NGN',paymentChecks.currency],
          ] as [string,boolean][]).map(([label,ok])=><Row key={label} ok={ok} text={label}/>)}
          {paymentForDisplay ? <>
            <KV k="Reference" v={paymentForDisplay.reference || '—'} mono/>
            <KV k="Provider" v="Paystack"/>
            <KV k="Transaction ID" v={paymentForDisplay.paystack_transaction_id || '—'} mono/>
            <KV k="Amount" v={'₦'+(Number(paymentForDisplay.amount_kobo||0)/100).toLocaleString()}/>
            <KV k="Currency" v={paymentForDisplay.currency || '—'}/>
            <KV k="Status" v={String(paymentForDisplay.status).toUpperCase()}/>
            <KV k="Initiated" v={new Date(paymentForDisplay.created_at).toLocaleString()}/>
            <KV k="Confirmed" v={paymentForDisplay.paid_at ? new Date(paymentForDisplay.paid_at).toLocaleString() : '—'}/>
          </> : <Text style={styles.emptyText}>No payment attempts recorded.</Text>}
        </View>
        <Text style={styles.sectionLabel}>PAYMENT HISTORY ({payments.length})</Text>
        <View style={styles.block}>
          {payments.length===0 ? <Text style={styles.emptyText}>No payment history.</Text> : payments.map(p=><View key={p.id} style={styles.actRow}>
            <View style={styles.actDot}/>
            <View style={{flex:1}}>
              <Text style={styles.actAction}>{String(p.status).toUpperCase()} · ₦{(Number(p.amount_kobo||0)/100).toLocaleString()}</Text>
              <Text style={styles.actDetail}>{p.reference} · {p.currency}</Text>
              <Text style={styles.actTime}>{new Date(p.created_at).toLocaleString()} {p.paystack_transaction_id ? '· Tx '+p.paystack_transaction_id : ''}</Text>
            </View>
          </View>)}
        </View>

        {/* COMPANY */}
        <Text style={styles.sectionLabel}>COMPANY</Text>
        <View style={styles.block}>
          <KV k="Name" v={company.company_name} />
          <KV k="CAC" v={company.cac_registration} mono />
          <KV k="TIN" v={company.tin || '—'} mono />
          <KV k="Years" v={String(company.years_in_business ?? 0)} />
        </View>

        {/* CONTACT */}
        <Text style={styles.sectionLabel}>CONTACT</Text>
        <View style={styles.block}>
          <KV k="Name" v={company.contact_person || '—'} />
          <KV k="Role" v={company.contact_role || '—'} />
          <KV k="Phone" v={company.contact_phone || '—'} action={() => Linking.openURL(`tel:${company.contact_phone}`)} actionLabel="Call" />
          <KV k="Email" v={company.contact_email || '—'} action={() => Linking.openURL(`mailto:${company.contact_email}`)} actionLabel="Mail" />
        </View>

        {/* LOCATION */}
        <Text style={styles.sectionLabel}>LOCATION</Text>
        <View style={styles.block}>
          <KV k="State" v={company.state || company.head_office_state || '—'} />
          <KV k="LGA" v={company.warehouse_lga || 'Not supplied'} />
          <KV k="Address" v={company.address || company.head_office_address || '—'} />
          <KV k="GPS accuracy" v={company.site_location_accuracy_m==null?'Not captured':'±'+company.site_location_accuracy_m+'m'} />
          <KV k="GPS captured" v={company.site_location_captured_at?new Date(company.site_location_captured_at).toLocaleString():'—'} />
          {company.head_office_lat != null && company.head_office_lon != null ? (
            <KV
              k="GPS"
              v={`${Number(company.head_office_lat).toFixed(6)}, ${Number(company.head_office_lon).toFixed(6)}`}
              mono
              action={() => Linking.openURL(`https://maps.google.com/?q=${company.head_office_lat},${company.head_office_lon}`)}
              actionLabel="Map"
            />
          ) : (
            <KV k="GPS" v="Not captured" />
          )}
        </View>

        {company.head_office_lat != null && company.head_office_lon != null ? (
          <View style={{ height: 210, borderRadius: 12, overflow: 'hidden', marginBottom: 16 }}>
            <MapView style={{ flex: 1 }} initialRegion={{ latitude: Number(company.head_office_lat), longitude: Number(company.head_office_lon), latitudeDelta: 0.006, longitudeDelta: 0.006 }}>
              <Marker coordinate={{ latitude: Number(company.head_office_lat), longitude: Number(company.head_office_lon) }} title={company.company_name} description="Owner-captured registration pin" />
            </MapView>
          </View>
        ) : null}
        <Text style={styles.sectionLabel}>PHYSICAL FACILITY EVIDENCE ({sitePhotoUrls.length}/15)</Text>
        <View style={styles.docsGrid}>
          {sitePhotoUrls.map((url, index) => <Pressable key={url} onPress={() => Linking.openURL(url)} style={styles.docTile}><Image source={{ uri: url }} style={styles.docThumb} /><Text style={styles.docLabel}>SITE PHOTO {index + 1}</Text></Pressable>)}
        </View>
        <View style={styles.block}>
          <Row ok={sitePhotoUrls.length >= 15} text={sitePhotoUrls.length + ' warehouse photos available; minimum 15'} />
          <Row ok={!!siteVideoUrl} text={siteVideoUrl ? 'Warehouse walkthrough video uploaded' : 'Warehouse walkthrough video missing'} />
          {siteVideoUrl ? <Pressable onPress={() => Linking.openURL(siteVideoUrl!)}><Text style={{ color: palette.neon, fontWeight: '800', paddingVertical: 10 }}>OPEN WAREHOUSE WALKTHROUGH VIDEO</Text></Pressable> : null}
        </View>

        {/* DOCUMENTS */}
        <Text style={styles.sectionLabel}>DOCUMENTS ({signedDocs.length})</Text>
        <View style={styles.docsGrid}>
          {signedDocs.length === 0 ? (
            <Text style={styles.emptyText}>No documents uploaded.</Text>
          ) : signedDocs.map((d, i) => (
            <Pressable key={i} onPress={() => setDocModal(i)} style={styles.docTile}>
              {d.ext === 'pdf' ? (
                <Text style={styles.docIcon}>📄</Text>
              ) : (
                <Image source={{ uri: d.url }} style={styles.docThumb} />
              )}
              <Text style={styles.docLabel} numberOfLines={2}>
                {SLOT_LABELS[d.slot] || d.slot}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* BANK */}
        <Text style={styles.sectionLabel}>BANK ACCOUNT</Text>
        <View style={styles.block}>
          <KV k="Bank" v={company.bank_name || '—'} />
          <KV k="Account" v={company.bank_account_number ? `••••${String(company.bank_account_number).slice(-4)}` : '—'} mono />
          <KV k="Account name" v={company.bank_account_name || '—'} />
          <KV k="Verified" v={company.bank_verified_at ? new Date(company.bank_verified_at).toLocaleDateString() : 'Not verified'} />
        </View>

        {/* CAPACITY */}
        <Text style={styles.sectionLabel}>CAPACITY</Text>
        <View style={styles.block}>
          <KV k="Total tonnes" v={company.total_capacity_tonnes != null ? String(company.total_capacity_tonnes) : '—'} />
          <KV k="Facilities" v={String(company.facility_count ?? 0)} />
          <KV k="Unit types" v={Array.isArray(company.unit_types) && company.unit_types.length ? company.unit_types.map((t: string) => t.toUpperCase()).join(', ') : '—'} />
          <KV k="Cold storage" v={company.cold_storage_available==null?'Not declared':company.cold_storage_available?'Available':'Not available'} />
          <KV k="Refrigeration capacity" v={company.refrigeration_capacity_tonnes==null?'—':company.refrigeration_capacity_tonnes+' tonnes'} />
          <KV k="Loading facilities" v={company.loading_facilities?JSON.stringify(company.loading_facilities):'Not declared'} />
          <KV k="Security arrangements" v={company.security_arrangements?JSON.stringify(company.security_arrangements):'Not declared'} />
        </View>

        {/* REFERENCES */}
        <Text style={styles.sectionLabel}>REFERENCES</Text>
        <View style={styles.block}>
          {company.reference_1 ? (
            <>
              <KV k="Ref 1 — Name" v={company.reference_1.name} />
              <KV k="Ref 1 — Phone" v={company.reference_1.phone} action={() => Linking.openURL(`tel:${company.reference_1.phone}`)} actionLabel="Call" />
            </>
          ) : <Text style={styles.emptyText}>No reference 1 provided</Text>}
          {company.reference_2 ? (
            <>
              <KV k="Ref 2 — Name" v={company.reference_2.name} />
              <KV k="Ref 2 — Phone" v={company.reference_2.phone} action={() => Linking.openURL(`tel:${company.reference_2.phone}`)} actionLabel="Call" />
            </>
          ) : null}
        </View>

        {/* RISK ASSESSMENT */}
        <Text style={styles.sectionLabel}>RISK & FRAUD SIGNALS ({riskFlags.filter(x=>['open','confirmed'].includes(x.status)).length})</Text>
        <View style={styles.block}>
          <Text style={{fontWeight:'900',color:riskFlags.some(x=>x.severity==='high'&&['open','confirmed'].includes(x.status))?'#ff3b5c':riskFlags.some(x=>x.status==='open')?'#ffb300':palette.neon,marginBottom:8}}>
            {riskFlags.some(x=>x.severity==='high'&&['open','confirmed'].includes(x.status))?'HIGH RISK — INVESTIGATION REQUIRED':riskFlags.some(x=>x.status==='open')?'INVESTIGATION REQUIRED':'NO OPEN AUTOMATED FLAGS'}
          </Text>
          {riskFlags.length===0?<Text style={styles.emptyText}>No automated risk signals currently recorded. This is not a guarantee of legitimacy.</Text>:riskFlags.map(flag=><View key={flag.id} style={{paddingVertical:10,borderBottomWidth:1,borderColor:palette.border}}>
            <Text style={{color:flag.severity==='high'?'#ff3b5c':'#ffb300',fontWeight:'900'}}>{flag.severity.toUpperCase()} · {flag.rule_key}</Text>
            <Text style={styles.checkLabel}>{flag.summary}</Text>
            <Text style={styles.actTime}>Status: {flag.status} · {new Date(flag.generated_at).toLocaleString()}</Text>
            {['open','confirmed'].includes(flag.status)?<>
              <TextInput value={riskNote} onChangeText={setRiskNote} placeholder="Record evidence-based review note (required)" placeholderTextColor={palette.textMuted} style={styles.notesInput}/>
              <View style={{flexDirection:'row',gap:8,flexWrap:'wrap'}}>
                {(['false_positive','confirmed','resolved'] as const).map(s=><Pressable key={s} onPress={async()=>{try{const {error}=await supabase.rpc('warehouse_review_risk_flag',{p_flag_id:flag.id,p_status:s,p_note:riskNote.trim()});if(error)throw error;setRiskNote('');await load();}catch(e:any){Alert.alert('Risk review failed',e.message);}}} style={[styles.decBtn,{borderColor:s==='confirmed'?'#ff3b5c':palette.neon}]}><Text style={[styles.decTxt,{color:s==='confirmed'?'#ff3b5c':palette.neon}]}>{s.replace('_',' ').toUpperCase()}</Text></Pressable>)}
              </View>
            </>:<Text style={styles.actDetail}>Reviewed: {flag.review_note || '—'}</Text>}
          </View>)}
        </View>

        {/* INDEPENDENT INSPECTIONS */}
        <Text style={styles.sectionLabel}>INDEPENDENT WAREHOUSE INSPECTION ({inspections.length})</Text>
        <View style={styles.block}>
          <Row ok={!company.physical_inspection_required || inspections.some(x=>x.status==='verified')} text={company.physical_inspection_required?'Physical inspection is mandatory':'Physical inspection is optional for this application'}/>
          <Pressable onPress={async()=>{try{const next=!company.physical_inspection_required;const {error}=await supabase.rpc('warehouse_set_inspection_requirement',{p_company_id:company.id,p_required:next});if(error)throw error;await load();}catch(e:any){Alert.alert('Inspection requirement update failed',e.message);}}} style={styles.saveNotesBtn}><Text style={styles.saveNotesTxt}>{company.physical_inspection_required?'MAKE INSPECTION OPTIONAL':'REQUIRE PHYSICAL INSPECTION'}</Text></Pressable>
                    <Text style={styles.checkGroup}>ASSIGN INDEPENDENT INSPECTOR</Text>
          <TextInput value={inspectorId} onChangeText={setInspectorId} placeholder="Inspector user UUID (must have warehouse_inspector role)" placeholderTextColor={palette.textMuted} autoCapitalize="none" style={styles.notesInput}/>
          <TextInput value={inspectorNote} onChangeText={setInspectorNote} placeholder="Reason for inspector access (audit note)" placeholderTextColor={palette.textMuted} style={styles.notesInput}/>
          <Pressable onPress={async()=>{try{const {error}=await supabase.rpc('warehouse_grant_inspector_role',{p_user_id:inspectorId.trim(),p_note:inspectorNote.trim()});if(error)throw error;Alert.alert('Inspector role granted','The selected user can now be assigned inspection visits.');}catch(e:any){Alert.alert('Role grant failed',e.message);}}} style={[styles.saveNotesBtn,{marginBottom:8}]}><Text style={styles.saveNotesTxt}>GRANT INSPECTOR ROLE (SUPER ADMIN)</Text></Pressable>
          <Pressable onPress={async()=>{try{const {error}=await supabase.rpc('warehouse_assign_inspector',{p_company_id:company.id,p_inspector_id:inspectorId.trim(),p_scheduled_for:null});if(error)throw error;setInspectorId('');await load();Alert.alert('Inspector assigned','The inspector can now open the assigned field inspection form.');}catch(e:any){Alert.alert('Assignment failed',e.message);}}} style={styles.saveNotesBtn}><Text style={styles.saveNotesTxt}>ASSIGN INSPECTOR</Text></Pressable>
          {assignments.map(a=><Text key={a.id} style={styles.actDetail}>Inspector {a.inspector_id} · {a.status} · {new Date(a.created_at).toLocaleString()}</Text>)}
          {inspections.length===0?<Text style={styles.emptyText}>No independent inspection submitted.</Text>:inspections.map(ins=><View key={ins.id} style={{paddingVertical:10,borderBottomWidth:1,borderColor:palette.border}}>
            <Text style={styles.actAction}>{String(ins.status).toUpperCase()} · {String(ins.recommendation).toUpperCase()}</Text>
            <KV k="Inspector" v={ins.inspector_id}/>
            <KV k="Distance from registered pin" v={ins.distance_from_registered_m==null?'Unavailable':Math.round(Number(ins.distance_from_registered_m))+' metres'}/>
            <KV k="GPS accuracy" v={ins.gps_accuracy_m==null?'—':'±'+ins.gps_accuracy_m+'m'}/>
            <KV k="Address / signage / operational" v={[ins.address_confirmed?'Address ✓':'Address ✕',ins.signage_present?'Signage ✓':'Signage ✕',ins.facility_operational?'Operational ✓':'Not operational'].join(' · ')}/>
            <KV k="Measured capacity" v={ins.capacity_measured_tonnes==null?'—':ins.capacity_measured_tonnes+' tonnes'}/>
            <Text style={styles.actDetail}>{ins.observations}</Text>
            {ins.status==='submitted'?<View style={{flexDirection:'row',gap:8}}>
              <Pressable onPress={async()=>{try{const {error}=await supabase.rpc('warehouse_review_inspection',{p_inspection_id:ins.id,p_status:'verified',p_note:'Independent inspection evidence reviewed by authorised admin.'});if(error)throw error;await load();}catch(e:any){Alert.alert('Inspection review failed',e.message);}}} style={[styles.decBtn,{borderColor:palette.neon}]}><Text style={[styles.decTxt,{color:palette.neon}]}>VERIFY INSPECTION</Text></Pressable>
              <Pressable onPress={async()=>{try{const {error}=await supabase.rpc('warehouse_review_inspection',{p_inspection_id:ins.id,p_status:'failed',p_note:'Inspection failed admin evidence review.'});if(error)throw error;await load();}catch(e:any){Alert.alert('Inspection review failed',e.message);}}} style={[styles.decBtn,{borderColor:'#ff3b5c'}]}><Text style={[styles.decTxt,{color:'#ff3b5c'}]}>FAIL</Text></Pressable>
            </View>:null}
          </View>)}
        </View>

        {/* NOTES */}
        <Text style={styles.sectionLabel}>ADMIN NOTES (internal)</Text>
        <TextInput
          value={notes}
          onChangeText={t => { setNotes(t); setNotesDirty(true); }}
          multiline
          placeholder="Internal notes — not visible to applicant"
          placeholderTextColor={palette.textMuted}
          style={styles.notesInput}
        />
        {notesDirty ? (
          <Pressable onPress={saveNotes} style={styles.saveNotesBtn}>
            <Text style={styles.saveNotesTxt}>SAVE NOTES</Text>
          </Pressable>
        ) : null}

        {/* CHECKLIST */}
        <Text style={styles.sectionLabel}>VERIFICATION CHECKLIST ({doneCount}/{ALL_ITEMS.length})</Text>
        <View style={styles.block}>
          <Text style={styles.checkGroup}>MANDATORY — PHYSICAL DUE DILIGENCE (blocks approval)</Text>
          {MANDATORY.map(k => (
            <Pressable key={k} onPress={() => toggleCheck(k)} style={styles.checkRow}>
              <View style={[styles.checkbox, isDone(k) && styles.checkboxOn]}>
                {isDone(k) ? <Text style={styles.checkMark}>✓</Text> : null}
              </View>
              <Text style={styles.checkLabel}>{ITEM_LABELS[k]}</Text>
            </Pressable>
          ))}
          <Text style={[styles.checkGroup, { marginTop: 12 }]}>OPTIONAL</Text>
          {OPTIONAL.map(k => (
            <Pressable key={k} onPress={() => toggleCheck(k)} style={styles.checkRow}>
              <View style={[styles.checkbox, isDone(k) && styles.checkboxOn]}>
                {isDone(k) ? <Text style={styles.checkMark}>✓</Text> : null}
              </View>
              <Text style={styles.checkLabel}>{ITEM_LABELS[k]}</Text>
            </Pressable>
          ))}
        </View>

        {/* ACTIVITY LOG */}
        <Text style={styles.sectionLabel}>ACTIVITY LOG</Text>
        <View style={styles.block}>
          {activities.length === 0 ? <Text style={styles.emptyText}>No activity yet.</Text> : activities.map(a => (
            <View key={a.id} style={styles.actRow}>
              <View style={styles.actDot} />
              <View style={{ flex: 1 }}>
                <Text style={styles.actAction}>{a.action.toUpperCase()}</Text>
                {a.details?.reason ? <Text style={styles.actDetail}>"{a.details.reason}"</Text> : null}
                <Text style={styles.actTime}>{new Date(a.created_at).toLocaleString()}</Text>
              </View>
            </View>
          ))}
        </View>

        <Text style={styles.sectionLabel}>APPEND-ONLY COMPLIANCE AUDIT TRAIL ({auditEvents.length})</Text>
        <View style={styles.block}>
          {auditEvents.length===0?<Text style={styles.emptyText}>No audit events recorded yet.</Text>:auditEvents.map(ev=><View key={ev.id} style={styles.actRow}>
            <View style={styles.actDot}/>
            <View style={{flex:1}}>
              <Text style={styles.actAction}>{String(ev.event_type).replace(/_/g,' ').toUpperCase()}</Text>
              <Text style={styles.actDetail}>{ev.actor_type.toUpperCase()} · {ev.actor_id||'SYSTEM'}</Text>
              <Text style={styles.actDetail}>{JSON.stringify(ev.event_data||{})}</Text>
              <Text style={styles.actTime}>{new Date(ev.created_at).toLocaleString()}</Text>
            </View>
          </View>)}
        </View>

        {/* DECISION BUTTONS */}
        {company.verification_status !== 'approved' ? (
          <>
            <Text style={styles.sectionLabel}>DECISION</Text>
            <View style={styles.decisionRow}>
              <Pressable onPress={() => setDecision('rejected')} style={[styles.decBtn, { borderColor: '#ff3b5c' }]}>
                <Text style={[styles.decTxt, { color: '#ff3b5c' }]}>REJECT</Text>
              </Pressable>
              <Pressable onPress={() => { setDecision('requested_info'); setNeedsInfoFields([]); }} style={[styles.decBtn, { borderColor: '#3b82f6' }]}>
                <Text style={[styles.decTxt, { color: '#3b82f6' }]}>REQUEST INFO</Text>
              </Pressable>
              <Pressable
                onPress={() => mandatoryDone && paymentVerified ? setDecision('approved') : Alert.alert('Cannot approve', 'Payment must be reconciled and all six mandatory checks must pass.')}
                style={[styles.decBtn, { borderColor: palette.neon, backgroundColor: mandatoryDone && paymentVerified ? palette.neon : 'transparent' }]}
              >
                <Text style={[styles.decTxt, { color: mandatoryDone && paymentVerified ? '#000' : palette.neon }]}>APPROVE</Text>
              </Pressable>
            </View>
          </>
        ) : null}

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* DOCUMENT MODAL */}
      <Modal visible={docModal != null} transparent animationType="fade" onRequestClose={() => setDocModal(null)}>
        <View style={styles.docModalBg}>
          <View style={styles.docModalHeader}>
            <Pressable onPress={() => setDocModal(null)}><Text style={styles.docModalClose}>✕</Text></Pressable>
            <Text style={styles.docModalTitle}>
              {docModal != null ? (SLOT_LABELS[signedDocs[docModal]?.slot] || signedDocs[docModal]?.slot) : ''}
            </Text>
            <View style={{ width: 40 }} />
          </View>

          {docModal != null && signedDocs[docModal] ? (
            <>
              {signedDocs[docModal].ext === 'pdf' ? (
                <View style={styles.pdfWrap}>
                  <Text style={{ fontSize: 60 }}>📄</Text>
                  <Text style={styles.pdfHint}>PDF document</Text>
                  <Pressable
                    onPress={() => Linking.openURL(signedDocs[docModal!].url)}
                    style={styles.pdfBtn}
                  >
                    <Text style={styles.pdfBtnTxt}>OPEN IN BROWSER</Text>
                  </Pressable>
                </View>
              ) : (
                <Image
                  source={{ uri: signedDocs[docModal].url }}
                  style={styles.docFull}
                  resizeMode="contain"
                />
              )}

              <View style={styles.docNav}>
                <Pressable
                  disabled={docModal === 0}
                  onPress={() => setDocModal(docModal! - 1)}
                  style={[styles.docNavBtn, docModal === 0 && { opacity: 0.3 }]}
                >
                  <Text style={styles.docNavTxt}>← PREV</Text>
                </Pressable>
                <Text style={styles.docCount}>{docModal + 1} / {signedDocs.length}</Text>
                <Pressable
                  disabled={docModal === signedDocs.length - 1}
                  onPress={() => setDocModal(docModal! + 1)}
                  style={[styles.docNavBtn, docModal === signedDocs.length - 1 && { opacity: 0.3 }]}
                >
                  <Text style={styles.docNavTxt}>NEXT →</Text>
                </Pressable>
              </View>
            </>
          ) : null}
        </View>
      </Modal>

      {/* DECISION MODAL */}
      <Modal visible={!!decision} transparent animationType="slide">
        <View style={styles.decModalBg}>
          <View style={styles.decModalCard}>
            <Text style={styles.decModalTitle}>
              {decision === 'approved' ? 'Approve application?' :
               decision === 'rejected' ? 'Reject application' :
               'Request more info'}
            </Text>

            {decision === 'approved' ? (
              <Text style={styles.decModalHint}>
                Applicant will be able to pay the ₦20,000 registration fee and start listing units.
                Checklist: {doneCount}/6 ({mandatoryDone ? 'all mandatory done ✓' : 'MANDATORY INCOMPLETE'}).
              </Text>
            ) : (
              <>
                <Text style={styles.decModalLabel}>REASON (shown to applicant)</Text>
                {REJECT_REASONS.map(r => (
                  <Pressable
                    key={r}
                    onPress={() => setReason(prev => prev === r ? '' : r)}
                    style={styles.reasonRow}
                  >
                    <View style={[styles.radio, reason === r && styles.radioOn]}>
                      {reason === r ? <View style={styles.radioDot} /> : null}
                    </View>
                    <Text style={styles.reasonTxt}>{r}</Text>
                  </Pressable>
                ))}

                <TextInput
                  value={reason}
                  onChangeText={setReason}
                  multiline
                  placeholder="Additional detail…"
                  placeholderTextColor={palette.textMuted}
                  style={styles.reasonInput}
                />

                {decision === 'requested_info' ? (
                  <>
                    <Text style={[styles.decModalLabel, { marginTop: 16 }]}>WHICH FIELDS NEED FIXING?</Text>
                    {INFO_FIELDS.map(f => {
                      const checked = needsInfoFields.includes(f.key);
                      return (
                        <Pressable
                          key={f.key}
                          onPress={() => setNeedsInfoFields(prev =>
                            checked ? prev.filter(x => x !== f.key) : [...prev, f.key],
                          )}
                          style={styles.fieldCheckRow}
                        >
                          <View style={[styles.fieldCheckbox, checked && styles.fieldCheckboxOn]}>
                            {checked ? <Text style={styles.fieldCheckMark}>✓</Text> : null}
                          </View>
                          <Text style={styles.fieldCheckLabel}>{f.label}</Text>
                        </Pressable>
                      );
                    })}
                  </>
                ) : null}

                <Pressable onPress={() => setAllowResubmit(a => !a)} style={styles.resubmitRow}>
                  <View style={[styles.checkbox, allowResubmit && styles.checkboxOn]}>
                    {allowResubmit ? <Text style={styles.checkMark}>✓</Text> : null}
                  </View>
                  <Text style={styles.resubmitTxt}>Allow applicant to edit and resubmit</Text>
                </Pressable>
              </>
            )}

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 20 }}>
              <Pressable onPress={() => { setDecision(null); setReason(''); setNeedsInfoFields([]); }} style={[styles.decModalBtn, { borderColor: palette.border }]}>
                <Text style={[styles.decModalBtnTxt, { color: palette.text }]}>CANCEL</Text>
              </Pressable>
              <Pressable
                onPress={submitDecision}
                disabled={deciding}
                style={[styles.decModalBtn, {
                  borderColor: decision === 'approved' ? palette.neon : decision === 'rejected' ? '#ff3b5c' : '#3b82f6',
                  backgroundColor: decision === 'approved' ? palette.neon : 'transparent',
                }]}
              >
                {deciding ? <ActivityIndicator color={decision === 'approved' ? '#000' : palette.text} /> : (
                  <Text style={[styles.decModalBtnTxt, { color: decision === 'approved' ? '#000' : decision === 'rejected' ? '#ff3b5c' : '#3b82f6' }]}>
                    {decision === 'approved' ? 'CONFIRM APPROVE' :
                     decision === 'rejected' ? 'CONFIRM REJECT' :
                     'SEND REQUEST'}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Row({ ok, text }: { ok: boolean; text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, paddingVertical: 6, alignItems: 'flex-start' }}>
      <Text style={{ fontSize: 14 }}>{ok ? '✅' : '⏳'}</Text>
      <Text style={{ flex: 1, fontSize: 12, color: ok ? '#fff' : '#ffb300' }}>{text}</Text>
    </View>
  );
}

function KV({ k, v, mono, action, actionLabel }: { k: string; v: string; mono?: boolean; action?: () => void; actionLabel?: string }) {
  return (
    <View style={{ flexDirection: 'row', paddingVertical: 6, alignItems: 'center' }}>
      <Text style={{ fontSize: 12, color: '#888', width: 110 }}>{k}</Text>
      <Text style={{ flex: 1, fontSize: 13, color: '#fff', fontFamily: mono ? 'monospace' : undefined }}>{v}</Text>
      {action ? (
        <Pressable onPress={action} style={{ paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: '#00ff88', borderRadius: 6 }}>
          <Text style={{ fontSize: 10, color: '#00ff88', fontWeight: '900' }}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const createStyles = (p: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: p.obsidian },
  blocked: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.obsidian },
  blockedText: { fontSize: 20, fontWeight: '900', color: '#ff3b5c' },
  header: { paddingHorizontal: 20, paddingTop: 60, paddingBottom: 12 },
  back: { fontSize: 11, fontWeight: '800', color: p.textMuted, letterSpacing: 1.5, marginBottom: 8 },
  title: { fontSize: 22, fontWeight: '900', color: p.text, flex: 1 },
  slaTxt: { fontSize: 13, fontWeight: '900', marginLeft: 8 },
  meta: { fontSize: 12, color: p.textMuted, fontFamily: 'monospace' },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1.5 },
  statusTxt: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  sectionLabel: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 2, marginTop: 24, marginBottom: 8 },
  block: { backgroundColor: p.surface, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: p.border },
  emptyText: { fontSize: 12, color: p.textMuted, fontStyle: 'italic' },
  docsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  docTile: { width: '30%', aspectRatio: 0.85, backgroundColor: p.surface, borderRadius: 10, borderWidth: 1, borderColor: p.border, padding: 6, alignItems: 'center', justifyContent: 'center' },
  docThumb: { width: '100%', height: '70%', borderRadius: 6, resizeMode: 'cover' },
  docIcon: { fontSize: 36, marginVertical: 8 },
  docLabel: { fontSize: 10, color: p.text, textAlign: 'center', marginTop: 4, fontWeight: '700' },
  notesInput: { padding: 12, borderRadius: 10, backgroundColor: '#0f1729', color: '#ffffff', borderWidth: 1, borderColor: p.border, fontSize: 13, minHeight: 80, textAlignVertical: 'top' },
  saveNotesBtn: { marginTop: 8, alignSelf: 'flex-start', paddingHorizontal: 16, paddingVertical: 10, backgroundColor: p.neon, borderRadius: 8 },
  saveNotesTxt: { fontSize: 11, fontWeight: '900', color: '#000', letterSpacing: 1 },
  checkGroup: { fontSize: 10, fontWeight: '900', color: p.textMuted, letterSpacing: 1.5, marginBottom: 8 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  checkbox: { width: 22, height: 22, borderRadius: 5, borderWidth: 2, borderColor: p.border, alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { borderColor: p.neon, backgroundColor: p.neon },
  checkMark: { fontSize: 14, fontWeight: '900', color: '#000' },
  checkLabel: { flex: 1, fontSize: 13, color: p.text },
  actRow: { flexDirection: 'row', gap: 10, paddingVertical: 6 },
  actDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: p.neon, marginTop: 5 },
  actAction: { fontSize: 11, fontWeight: '900', color: p.neon, letterSpacing: 1 },
  actDetail: { fontSize: 11, color: p.text, marginTop: 2, fontStyle: 'italic' },
  actTime: { fontSize: 10, color: p.textMuted, marginTop: 2 },
  decisionRow: { flexDirection: 'row', gap: 8 },
  decBtn: { flex: 1, paddingVertical: 14, borderWidth: 2, borderRadius: 10, alignItems: 'center' },
  decTxt: { fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  docModalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.97)' },
  docModalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, paddingTop: 60 },
  docModalClose: { fontSize: 24, color: '#fff', width: 40 },
  docModalTitle: { fontSize: 15, fontWeight: '900', color: '#fff' },
  docFull: { flex: 1, width: '100%' },
  pdfWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  pdfHint: { fontSize: 14, color: '#888' },
  pdfBtn: { paddingHorizontal: 24, paddingVertical: 14, backgroundColor: p.neon, borderRadius: 10 },
  pdfBtnTxt: { fontSize: 12, fontWeight: '900', color: '#000', letterSpacing: 1 },
  docNav: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, paddingBottom: 40 },
  docNavBtn: { paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderColor: '#fff', borderRadius: 8 },
  docNavTxt: { fontSize: 11, fontWeight: '900', color: '#fff', letterSpacing: 1 },
  docCount: { fontSize: 13, color: '#888', fontWeight: '800' },
  decModalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', padding: 20 },
  decModalCard: { backgroundColor: p.surface, padding: 20, borderRadius: 16, maxHeight: '85%' },
  decModalTitle: { fontSize: 20, fontWeight: '900', color: p.text, marginBottom: 12 },
  decModalHint: { fontSize: 13, color: p.textMuted, lineHeight: 20, marginBottom: 16 },
  decModalLabel: { fontSize: 10, fontWeight: '900', color: p.textMuted, letterSpacing: 1.5, marginBottom: 8 },
  reasonRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: p.border, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: p.neon },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: p.neon },
  reasonTxt: { flex: 1, fontSize: 13, color: p.text },
  fieldCheckRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  fieldCheckbox: { width: 20, height: 20, borderRadius: 4, borderWidth: 2, borderColor: p.border, alignItems: 'center', justifyContent: 'center' },
  fieldCheckboxOn: { borderColor: '#3b82f6', backgroundColor: '#3b82f6' },
  fieldCheckMark: { fontSize: 12, fontWeight: '900', color: '#fff' },
  fieldCheckLabel: { flex: 1, fontSize: 12, color: p.text },
  reasonInput: { marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: p.obsidian, color: p.text, borderWidth: 1, borderColor: p.border, fontSize: 13, minHeight: 60, textAlignVertical: 'top' },
  resubmitRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  resubmitTxt: { flex: 1, fontSize: 12, color: p.text },
  decModalBtn: { flex: 1, paddingVertical: 14, borderRadius: 10, borderWidth: 1.5, alignItems: 'center' },
  decModalBtnTxt: { fontSize: 11, fontWeight: '900', letterSpacing: 1 },
});
