import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from 'src/api/supabase';
import { useAuth } from 'src/store/auth';
import { useTheme } from 'src/theme';

const API = (process.env.EXPO_PUBLIC_GAIA_API_URL || 'https://gaia-api-xuly.onrender.com').replace(/\/$/, '');
type Jurisdiction = { country_code: string; readiness_status?: string; platform_status?: string; platform_ready?: boolean; legal_requirements_status?: string; provider_integration_status?: string; jurisdiction_class?: string; review_status?: string; identity_rules_status?: string; privacy_regime?: string; legal_evidence_reference?: string; metadata?: any; capabilities?: any[]; submissions?: any[] };
type Tab = 'directory' | 'submissions' | 'assignments' | 'audit';

export default function GlobalIdentityAdmin() {
  const router = useRouter();
  const { palette: p } = useTheme();
  const styles = useMemo(() => makeStyles(p), [p]);
  const user = useAuth((s: any) => s.user);
  const [tab, setTab] = useState<Tab>('directory');
  const [rows, setRows] = useState<Jurisdiction[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [audit, setAudit] = useState<any[]>([]);
  const [platformReadyCount, setPlatformReadyCount] = useState(0);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [selected, setSelected] = useState<Jurisdiction | null>(null);
  const [countryCode, setCountryCode] = useState('NG');
  const [legalUrl, setLegalUrl] = useState('');
  const [identityTypes, setIdentityTypes] = useState('');
  const [documentTypes, setDocumentTypes] = useState('');
  const [verificationMethods, setVerificationMethods] = useState('');
  const [privacyRegime, setPrivacyRegime] = useState('');
  const [jurisdictionClass, setJurisdictionClass] = useState('');
  const [manualReview, setManualReview] = useState<boolean | null>(null);
  const [dataResidency, setDataResidency] = useState<boolean | null>(null);
  const [targetEmail, setTargetEmail] = useState('');
  const [reason, setReason] = useState('COUNTRY_ADMIN_ASSIGNMENT');
  const [busy, setBusy] = useState(false);

  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Your session has expired. Sign in again.');
    const response = await fetch(API + path, { ...init, headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token, ...(init.headers || {}) } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.detail || 'Request failed (' + response.status + ')');
    return body;
  }, []);

  const load = useCallback(async (quiet = false) => {
    if (!user?.id) return;
    if (!quiet) setLoading(true);
    setError('');
    try {
      // Registry data is read-only here; privileged mutations stay behind API/RPC authorization.
      const [capabilities, configs, readiness, platformReadiness] = await Promise.all([
        // Safe-read projection; raw jurisdiction profile rows remain RLS-protected.
        supabase.from('country_operational_capabilities_public').select('country_code,capability_key,status,provider_key,last_tested_at,verified_at').order('country_code'),
        request('/identity/country-config/submissions'),
        request('/identity/countries/readiness'),
        request('/identity/admin/platform-readiness'),
      ]);
      if (capabilities.error) throw new Error('Public jurisdiction capability projection unavailable: ' + capabilities.error.message);
      const caps = capabilities.data || [];
      const configsList = configs.submissions || [];
      const readinessByCode = new Map((readiness.countries || []).map((x: any) => [x.country_code, x]));
      const platformByCode = new Map((platformReadiness.jurisdictions || []).map((x: any) => [x.country_code, x]));
      setPlatformReadyCount(Number(platformReadiness.platform_ready_jurisdictions || 0));
      // The authorised platform-readiness RPC is the scope source. Do not let
      // the public capability projection expand a Country Admin's directory.
      const codes = (platformReadiness.jurisdictions || []).map((x: any) => x.country_code).sort();
      const merged = codes.map((code: string) => {
        const readinessRow: any = readinessByCode.get(code) || {};
        const platformRow: any = platformByCode.get(code) || {};
        return {
          country_code: code,
          platform_status: platformRow.platform_status || 'unavailable',
          platform_ready: Boolean(platformRow.platform_ready),
          legal_requirements_status: platformRow.legal_requirements_status || 'not_assessed',
          provider_integration_status: platformRow.provider_integration_status || 'deferred',
          readiness_status: readinessRow.identity_readiness_status || 'not_configured',
          readiness_reason_code: readinessRow.readiness_reason_code || null,
          approved_policy_count: readinessRow.approved_policy_count || 0,
          verified_provider_count: readinessRow.verified_provider_count || 0,
          jurisdiction_class: 'See authorised legal evidence detail',
          review_status: readinessRow.jurisdiction_review_status || 'not_reviewed',
          identity_rules_status: readinessRow.identity_rules_status || 'not_reviewed',
          capabilities: caps.filter((x: any) => x.country_code === code),
          submissions: configsList.filter((x: any) => x.country_code === code),
        };
      });
      setRows(merged);
      setSubmissions(configsList);
      try {
        const a = await request('/identity/admin/assignments');
        setAssignments(a.assignments || []);
        setIsSuperAdmin(true);
        const h = await request('/identity/admin/audit?limit=100&offset=0');
        setAudit(h.events || []);
      } catch (adminError: any) {
        // Assignment listing is Super Admin-only. Country Admins use the scoped
        // audit query after selecting their assigned jurisdiction.
        setIsSuperAdmin(false);
        setAssignments([]);
        setAudit([]);
      }
    } catch (e: any) { setError(e.message || 'Could not load identity control plane.'); }
    finally { setLoading(false); setRefreshing(false); }
  }, [request, user?.id]);

  useEffect(() => { load(); }, [load]);
  const filtered = useMemo(() => rows.filter((r) => {
    const name = String(r.metadata?.country_name || r.metadata?.name || '').toLowerCase();
    return (r.country_code + ' ' + name).toLowerCase().includes(query.toLowerCase());
  }), [rows, query]);

  const statusFor = (r: Jurisdiction) => {
    if (r.platform_status === 'platform_ready') return { label: 'PLATFORM READY', color: p.neon };
    if (r.platform_status === 'suspended') return { label: 'SUSPENDED', color: '#ff6b70' };
    const active = r.submissions?.some((s: any) => s.status === 'activated');
    const approved = r.submissions?.some((s: any) => s.status === 'approved');
    const pending = r.submissions?.some((s: any) => s.status === 'pending_review' || s.status === 'submitted');
    const readinessLabels: Record<string, { label: string; color: string }> = {
      operational: { label: 'OPERATIONAL', color: p.neon },
      manual_review_only: { label: 'MANUAL REVIEW ONLY', color: '#65a9ff' },
      provider_integration_pending: { label: 'PROVIDER PENDING', color: '#f5b942' },
      testing: { label: 'TESTING', color: '#65a9ff' },
      configuration_in_progress: { label: 'CONFIG IN PROGRESS', color: '#f5b942' },
      suspended: { label: 'SUSPENDED', color: '#ff6b70' },
    };
    const readinessStatus = r.readiness_status;
    if (readinessStatus && readinessLabels[readinessStatus]) return readinessLabels[readinessStatus];
    if (active) return { label: 'CONFIGURED · NOT VERIFIED', color: '#f5b942' };
    if (approved) return { label: 'APPROVED · NOT ACTIVE', color: '#f5b942' };
    if (pending) return { label: 'UNDER REVIEW', color: '#65a9ff' };
    return { label: 'NOT CONFIGURED', color: '#ff9b71' };
  };

  const submit = async () => {
    if (!/^[A-Z]{2}$/.test(countryCode) || !legalUrl.startsWith('https://') || !jurisdictionClass.trim() || !privacyRegime.trim() || !identityTypes.trim() || !documentTypes.trim() || !verificationMethods.trim() || manualReview === null || dataResidency === null) return Alert.alert('Incomplete evidence', 'Provide the jurisdiction classification, verified privacy regime, identity/document types, permitted verification methods, explicit manual-review and data-residency decisions, and an HTTPS legal evidence reference. Do not guess; leave the submission unsubmitted until evidence is available.');
    setBusy(true);
    try {
      const configuration = {
        jurisdiction_class: jurisdictionClass,
        privacy_regime: privacyRegime,
        data_residency_required: dataResidency,
        manual_review_allowed: manualReview,
        identity_types: identityTypes.split(',').map(x => x.trim()).filter(Boolean),
        document_types: documentTypes.split(',').map(x => x.trim()).filter(Boolean),
        verification_methods: verificationMethods.split(',').map(x => x.trim()).filter(Boolean),
        policy_requirements: [],
      };
      await request('/identity/country-config/submissions', { method: 'POST', body: JSON.stringify({ country_code: countryCode, configuration, legal_evidence_reference: legalUrl, reason_code: 'COUNTRY_POLICY_SUBMISSION', notes: 'Submitted through GAIA Global Identity Admin.' }) });
      Alert.alert('Submitted', 'Country configuration entered the review queue. It is not operational until reviewed and activated.');
      setLegalUrl('');
      await load(true);
      setTab('submissions');
    } catch (e: any) { Alert.alert('Submission rejected', e.message); }
    finally { setBusy(false); }
  };

  const review = async (item: any, decision: 'approved' | 'rejected') => {
    Alert.alert(decision === 'approved' ? 'Approve configuration?' : 'Reject configuration?', 'A platform Super Admin must review legal evidence and policy completeness.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Continue', onPress: async () => {
        setBusy(true);
        try {
          await request('/identity/country-config/submissions/' + item.id + '/review', { method: 'POST', body: JSON.stringify({ decision, reason_code: decision === 'approved' ? 'LEGAL_POLICY_REVIEW_PASSED' : 'LEGAL_POLICY_REVIEW_FAILED', notes: 'Reviewed in GAIA Global Identity Admin.' }) });
          await load(true);
        } catch (e: any) { Alert.alert('Review blocked', e.message); }
        finally { setBusy(false); }
      } },
    ]);
  };

  const activate = async (item: any) => {
    Alert.alert('Activate jurisdiction policy?', 'Activation requires an approved latest revision and a distinct authorised Super Admin who is neither submitter nor reviewer. This does not certify a government provider as operational.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Activate', onPress: async () => {
        setBusy(true);
        try {
          await request('/identity/country-config/submissions/' + item.id + '/activate', { method: 'POST' });
          await load(true);
        } catch (e: any) { Alert.alert('Activation blocked', e.message); }
        finally { setBusy(false); }
      } },
    ]);
  };

  const grant = async () => {
    const normalizedEmail = targetEmail.trim().toLowerCase();
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(normalizedEmail)) return Alert.alert('Invalid email', 'Enter the email address of an existing GAIA account.');
    setBusy(true);
    try {
      await request('/identity/admin/assignments', { method: 'POST', body: JSON.stringify({ admin_email: normalizedEmail, country_code: countryCode, reason_code: reason, notes: 'Granted from Global Identity Admin.' }) });
      setTargetEmail('');
      await load(true);
      Alert.alert('Assignment created', 'Country Admin assignment recorded and audited for ' + normalizedEmail + '. The account must already exist.');
    } catch (e: any) { Alert.alert('Assignment blocked', e.message); }
    finally { setBusy(false); }
  };

  const revoke = (item: any) => Alert.alert('Revoke Country Admin?', 'This will remove the active country-scoped assignment.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Revoke', style: 'destructive', onPress: async () => {
      setBusy(true);
      try { await request('/identity/admin/assignments/revoke', { method: 'POST', body: JSON.stringify({ assignment_id: item.id, reason_code: 'ADMIN_ASSIGNMENT_REVOKED', notes: 'Revoked from Global Identity Admin.' }) }); await load(true); }
      catch (e: any) { Alert.alert('Revocation blocked', e.message); }
      finally { setBusy(false); }
    } },
  ]);

  const metric = (label: string, value: string | number) => <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
  const badge = (label: string, color: string) => <Text style={[styles.badge, { color, borderColor: color + '66' }]}>{label}</Text>;
  const nav = (key: Tab, label: string) => <Pressable key={key} onPress={() => setTab(key)} style={[styles.tab, tab === key && styles.tabActive]}><Text style={[styles.tabText, tab === key && { color: p.neon }]}>{label}</Text></Pressable>;

  return <View style={styles.root}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(true); }} tintColor={p.neon} />}>
      <Pressable onPress={() => router.back()}><Text style={styles.back}>‹  BACK</Text></Pressable>
      <Text style={styles.eyebrow}>DARKMOORAI · GLOBAL CONTROL PLANE</Text>
      <Text style={styles.title}>Global Identity</Text>
      <Text style={styles.subtitle}>Jurisdiction readiness, evidence governance and identity operations.</Text>
      <Pressable onPress={() => router.push('/super-admin-provisioning' as any)} style={{ backgroundColor: p.neon + '18', borderColor: p.neon, borderWidth: 1, borderRadius: 11, padding: 13, marginBottom: 16, alignItems: 'center' }}>
        <Text style={{ color: p.neon, fontSize: 10, fontWeight: '900', letterSpacing: 0.8 }}>SUPER ADMIN PROVISIONING →</Text>
      </Pressable>
      <View style={styles.metrics}>{metric('JURISDICTIONS', rows.length || '—')}{metric('PLATFORM READY', platformReadyCount)}{metric('SUBMISSIONS', submissions.length)}</View>
      <View style={styles.warning}><Text style={styles.warningTitle}>Operational integrity</Text><Text style={styles.warningText}>Platform-ready means GAIA administration and identity workflows are available for the jurisdiction. Legal requirements remain unassessed until supported evidence is reviewed. Government-provider verification is deliberately deferred and is never implied by platform readiness.</Text></View>
      <Pressable onPress={() => router.push('/global-identity-review' as any)} style={{ backgroundColor: p.neon, borderRadius: 11, padding: 14, marginBottom: 16, alignItems: 'center' }}>
        <Text style={{ color: '#06120c', fontSize: 11, fontWeight: '900', letterSpacing: 0.7 }}>OPEN IDENTITY CASEWORK →</Text>
      </Pressable>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>{nav('directory','Directory')}{nav('submissions','Evidence & Review')}{isSuperAdmin ? nav('assignments','Admins') : null}{nav('audit','Audit')}</ScrollView>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? <ActivityIndicator color={p.neon} style={{ marginTop: 30 }} /> : null}

      {tab === 'directory' && <>
        <TextInput value={query} onChangeText={setQuery} placeholder="Search country code or jurisdiction…" placeholderTextColor={p.textMuted} style={styles.search} autoCapitalize="none" />
        <Text style={styles.section}>{filtered.length} OF {rows.length} JURISDICTIONS</Text>
        {filtered.map(r => {
          const s = statusFor(r);
          const providers = (r.capabilities || []).filter(c => Boolean(c.provider_key));
          const verifiedProviders = providers.filter(c => c.status === 'verified').length;
          return <Pressable key={r.country_code} onPress={async () => {
              setSelected(r);
              setCountryCode(r.country_code);
              try {
                const detail = await request('/identity/admin/jurisdictions/' + r.country_code);
                setSelected({ ...r, ...(detail.profile || {}), capabilities: detail.capabilities || [], submissions: detail.submissions || [] });
                if (!isSuperAdmin) {
                  const scopedAudit = await request('/identity/admin/audit?country_code=' + r.country_code + '&limit=100&offset=0');
                  setAudit(scopedAudit.events || []);
                }
                setTab('submissions');
              } catch (e: any) { Alert.alert('Jurisdiction detail unavailable', e.message); }
            }} style={styles.row}>
            <View style={styles.code}><Text style={styles.codeText}>{r.country_code}</Text></View>
            <View style={{ flex: 1 }}><Text style={styles.rowTitle}>{r.metadata?.country_name || r.metadata?.name || r.country_code}</Text><Text style={styles.rowMeta}>{r.jurisdiction_class || 'Class unassessed'} · {r.review_status || 'not reviewed'}</Text><Text style={styles.rowMeta}>Legal: {(r.legal_requirements_status || 'not_assessed').toUpperCase()} · Providers: {(r.provider_integration_status || 'deferred').toUpperCase()}</Text><Text style={styles.rowMeta}>Provider integrations verified: {verifiedProviders}/{providers.length || 0}{providers.length === 0 ? ' · none registered' : ''}</Text></View>
            {badge(s.label, s.color)}
          </Pressable>;
        })}
      </>}

      {tab === 'submissions' && <>
        <Text style={styles.section}>COUNTRY CONFIGURATION SUBMISSIONS</Text>
        {submissions.length === 0 ? <Text style={styles.empty}>No legal evidence submissions yet. Start by preparing the first jurisdiction configuration below.</Text> : submissions.map(item => <View key={item.id} style={styles.card}>
          <View style={styles.cardHead}><Text style={styles.cardTitle}>{item.country_code} · REV {item.revision}</Text>{badge(String(item.status || 'unknown').toUpperCase(), item.status === 'activated' ? p.neon : '#f5b942')}</View>
          <Text style={styles.rowMeta}>Submitted {item.submitted_at ? new Date(item.submitted_at).toLocaleString() : '—'}</Text>
          {item.legal_evidence_reference ? <Pressable onPress={() => Linking.openURL(item.legal_evidence_reference)}><Text style={styles.link}>OPEN LEGAL EVIDENCE ↗</Text></Pressable> : null}
          {item.review_notes ? <Text style={styles.rowMeta}>Review notes: {item.review_notes}</Text> : null}
          {isSuperAdmin && item.status === 'pending_review' ? <View style={styles.actions}><Pressable onPress={() => review(item,'rejected')} style={styles.secondary}><Text style={styles.secondaryText}>Reject</Text></Pressable><Pressable onPress={() => review(item,'approved')} style={styles.primary}><Text style={styles.primaryText}>Approve</Text></Pressable></View> : null}
          {isSuperAdmin && item.status === 'approved' ? <Pressable onPress={() => activate(item)} style={styles.primary}><Text style={styles.primaryText}>Activate approved revision</Text></Pressable> : null}
        </View>)}
        <Text style={styles.section}>SUBMIT JURISDICTION EVIDENCE</Text>
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>ISO 3166-1 ALPHA-2 CODE</Text><TextInput value={countryCode} onChangeText={v => setCountryCode(v.toUpperCase())} maxLength={2} autoCapitalize="characters" style={styles.input} placeholder="NG" placeholderTextColor={p.textMuted} />
          <Text style={styles.fieldLabel}>LEGAL / REGULATORY EVIDENCE URL (HTTPS)</Text><TextInput value={legalUrl} onChangeText={setLegalUrl} autoCapitalize="none" style={styles.input} placeholder="https://official.gov/legal-framework" placeholderTextColor={p.textMuted} />
          <Text style={styles.fieldLabel}>JURISDICTION CLASS</Text><TextInput value={jurisdictionClass} onChangeText={setJurisdictionClass} style={styles.input} />
          <Text style={styles.fieldLabel}>PRIVACY REGIME (VERIFIED LEGAL BASIS REQUIRED)</Text><TextInput value={privacyRegime} onChangeText={setPrivacyRegime} style={styles.input} />
          <Text style={styles.fieldLabel}>IDENTITY TYPES (COMMA SEPARATED)</Text><TextInput value={identityTypes} onChangeText={setIdentityTypes} style={styles.input} />
          <Text style={styles.fieldLabel}>ACCEPTED DOCUMENT TYPES</Text><TextInput value={documentTypes} onChangeText={setDocumentTypes} style={styles.input} />
          <Text style={styles.fieldLabel}>VERIFICATION METHODS</Text><TextInput value={verificationMethods} onChangeText={setVerificationMethods} style={styles.input} />
          <Pressable onPress={() => setManualReview(v => v === null ? true : v === true ? false : null)} style={styles.toggle}><Text style={styles.rowMeta}>Manual review permitted</Text>{badge(manualReview === null ? 'UNASSESSED' : manualReview ? 'YES' : 'NO', manualReview === null ? '#f5b942' : manualReview ? p.neon : '#ff9b71')}</Pressable>
          <Pressable onPress={() => setDataResidency(v => v === null ? true : v === true ? false : null)} style={styles.toggle}><Text style={styles.rowMeta}>Data residency required</Text>{badge(dataResidency === null ? 'UNASSESSED' : dataResidency ? 'YES' : 'NO', dataResidency === null ? '#f5b942' : dataResidency ? p.neon : '#ff9b71')}</Pressable>
          <Text style={styles.helper}>Policy requirement clauses are intentionally not auto-generated. They must be sourced, mapped to legal evidence and added through the reviewed policy workflow before activation. Unknown values remain unassessed; cycle each legal boolean control through Yes, No and Unassessed.</Text>
          <Pressable disabled={busy} onPress={submit} style={[styles.primary, busy && { opacity: .5 }]}><Text style={styles.primaryText}>{busy ? 'SUBMITTING…' : 'SUBMIT FOR PLATFORM REVIEW'}</Text></Pressable>
        </View>
      </>}

      {tab === 'assignments' && isSuperAdmin && <>
        <Text style={styles.section}>COUNTRY ADMIN ASSIGNMENTS</Text>
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>COUNTRY CODE</Text><TextInput value={countryCode} onChangeText={v => setCountryCode(v.toUpperCase())} maxLength={2} style={styles.input} />
          <Text style={styles.fieldLabel}>EXISTING GAIA ACCOUNT EMAIL</Text><TextInput value={targetEmail} onChangeText={setTargetEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" style={styles.input} placeholder="admin@example.com" placeholderTextColor={p.textMuted} />
          <Text style={styles.fieldLabel}>REASON CODE</Text><TextInput value={reason} onChangeText={setReason} style={styles.input} />
          <Pressable onPress={grant} disabled={busy} style={styles.primary}><Text style={styles.primaryText}>GRANT COUNTRY ADMIN BY EMAIL</Text></Pressable>
        </View>
        {assignments.map((a,i) => <View key={a.id || i} style={styles.row}><View style={{flex:1}}><Text style={styles.rowTitle}>{a.country_code} · {a.admin_user_id}</Text><Text style={styles.rowMeta}>{a.status || 'active'} · {a.created_at || ''}</Text></View><Pressable onPress={() => revoke(a)}><Text style={styles.danger}>REVOKE</Text></Pressable></View>)}
      </>}

      {tab === 'audit' && isSuperAdmin && <>
        <Text style={styles.section}>UNIFIED GLOBAL IDENTITY AUDIT HISTORY</Text>
        {audit.length === 0 ? <Text style={styles.empty}>No assignment events returned.</Text> : audit.map((e,i) => <View key={e.id || i} style={styles.row}><View style={{flex:1}}><Text style={styles.rowTitle}>{e.action || e.event_type || 'ADMIN EVENT'} · {e.country_code || 'GLOBAL'}</Text><Text style={styles.rowMeta}>{e.created_at ? new Date(e.created_at).toLocaleString() : '—'} · {e.actor_user_id || 'System'}</Text><Text style={styles.rowMeta}>{e.reason_code || ''} {e.notes || ''}</Text></View></View>)}
        <Text style={styles.helper}>This feed combines configuration submissions, legal reviews, activations and Country Admin assignment events. Platform Super Admins see the global feed; Country Admins see only the jurisdiction selected from their authorised assignment.</Text>
      </>}
      <View style={{height:36}} />
    </ScrollView>
    {busy ? <View pointerEvents="none" style={styles.busy}><ActivityIndicator color={p.neon} /></View> : null}
  </View>;
}

const makeStyles = (p: any) => StyleSheet.create({
  root:{flex:1,backgroundColor:p.obsidian},content:{padding:18,paddingTop:58,paddingBottom:40},
  back:{color:p.textMuted,fontSize:13,fontWeight:'800',marginBottom:18},eyebrow:{color:p.neon,fontSize:10,fontWeight:'900',letterSpacing:2},
  title:{color:p.text,fontSize:30,fontWeight:'900',marginTop:7},subtitle:{color:p.textMuted,fontSize:13,lineHeight:19,marginTop:6,marginBottom:18},
  metrics:{flexDirection:'row',gap:8,marginBottom:14},metric:{flex:1,backgroundColor:p.surface,borderColor:p.border,borderWidth:1,borderRadius:13,padding:12},
  metricValue:{color:p.text,fontSize:21,fontWeight:'900'},metricLabel:{color:p.textMuted,fontSize:9,fontWeight:'800',letterSpacing:1,marginTop:5},
  warning:{backgroundColor:'#f5b94214',borderColor:'#f5b94255',borderWidth:1,borderRadius:13,padding:13,marginBottom:18},
  warningTitle:{color:'#f5b942',fontSize:11,fontWeight:'900',marginBottom:5},warningText:{color:p.textMuted,fontSize:11,lineHeight:17},
  tabs:{gap:8,marginBottom:18},tab:{paddingVertical:10,paddingHorizontal:14,borderRadius:9,borderWidth:1,borderColor:p.border},tabActive:{borderColor:p.neon,backgroundColor:p.neon+'12'},tabText:{color:p.textMuted,fontSize:11,fontWeight:'800'},
  search:{backgroundColor:p.surface,borderColor:p.border,borderWidth:1,borderRadius:11,padding:14,color:p.text,marginBottom:14},
  section:{color:p.textMuted,fontSize:10,fontWeight:'900',letterSpacing:1.6,marginTop:12,marginBottom:10},
  row:{flexDirection:'row',alignItems:'center',gap:11,backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:12,padding:12,marginBottom:8},
  code:{width:40,height:40,borderRadius:10,backgroundColor:p.neon+'18',alignItems:'center',justifyContent:'center'},codeText:{color:p.neon,fontWeight:'900'},
  rowTitle:{color:p.text,fontSize:12,fontWeight:'800'},rowMeta:{color:p.textMuted,fontSize:10,marginTop:4},badge:{borderWidth:1,borderRadius:20,paddingHorizontal:8,paddingVertical:5,fontSize:8,fontWeight:'900',overflow:'hidden'},
  card:{backgroundColor:p.surface,borderColor:p.border,borderWidth:1,borderRadius:14,padding:14,marginBottom:10},cardHead:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},cardTitle:{color:p.text,fontSize:12,fontWeight:'900'},
  link:{color:p.neon,fontSize:10,fontWeight:'900',marginTop:10},actions:{flexDirection:'row',gap:8,marginTop:12},primary:{backgroundColor:p.neon,borderRadius:10,padding:13,alignItems:'center',marginTop:12,flex:1},primaryText:{color:'#07130d',fontSize:10,fontWeight:'900',letterSpacing:1},
  secondary:{borderColor:'#ff9b71',borderWidth:1,borderRadius:10,padding:13,alignItems:'center',flex:1},secondaryText:{color:'#ff9b71',fontSize:10,fontWeight:'900'},
  fieldLabel:{color:p.textMuted,fontSize:9,fontWeight:'900',letterSpacing:1.1,marginTop:12,marginBottom:6},input:{backgroundColor:p.obsidian,color:p.text,borderColor:p.border,borderWidth:1,borderRadius:9,padding:12,fontSize:12},
  toggle:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingVertical:11,borderBottomColor:p.border,borderBottomWidth:1},helper:{color:p.textMuted,fontSize:10,lineHeight:16,marginTop:12},
  empty:{color:p.textMuted,fontSize:12,lineHeight:18,padding:14},error:{color:'#ff806f',fontSize:11,marginBottom:10},danger:{color:'#ff5f70',fontSize:9,fontWeight:'900'},busy:{position:'absolute',right:18,top:54,backgroundColor:p.surface,borderRadius:20,padding:8},
});