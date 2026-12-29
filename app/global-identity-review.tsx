import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, Linking, Pressable, RefreshControl,
  ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from 'src/api/supabase';
import { useTheme } from 'src/theme';

const API = (process.env.EXPO_PUBLIC_GAIA_API_URL || 'https://gaia-api-xuly.onrender.com').replace(/\/$/, '');
type ReviewRole = 'reviewer' | 'ministry' | 'admin';
type QueueCase = {
  id: string; subject_role: string; residence_country_code?: string;
  operating_country_code?: string; status: string; submitted_at?: string;
  created_at?: string; updated_at?: string;
};
type ReviewDetail = {
  case: any; documents: any[]; verification_attempts: any[];
  recommendations: any[]; review_actions: any[]; audit_history: any[];
};
const DOCUMENT_TYPES = [
  'government_id_front', 'government_id_back', 'proof_of_address',
  'business_registration', 'farmer_evidence', 'agent_credential', 'other',
] as const;

export default function GlobalIdentityReview() {
  const router = useRouter();
  const { palette: p } = useTheme();
  const styles = useMemo(() => makeStyles(p), [p]);
  const [role, setRole] = useState<ReviewRole>('reviewer');
  const [queue, setQueue] = useState<QueueCase[]>([]);
  const [assignedCountries, setAssignedCountries] = useState<string[]>([]);
  const [country, setCountry] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [evidenceReason, setEvidenceReason] = useState('MISSING_EVIDENCE');
  const [recommendationReason, setRecommendationReason] = useState('REVIEW_COMPLETED');
  const [escalationReason, setEscalationReason] = useState('ADMIN_REVIEW_REQUIRED');
  const [decisionReason, setDecisionReason] = useState('IDENTITY_DECISION');
  const [recommendationNotes, setRecommendationNotes] = useState('');
  const [decisionNotes, setDecisionNotes] = useState('');
  const [evidenceMessage, setEvidenceMessage] = useState('');
  const [escalationMessage, setEscalationMessage] = useState('');
  const [requestedTypes, setRequestedTypes] = useState<string[]>([]);
  const [recommendation, setRecommendation] = useState<'recommend_approval' | 'recommend_rejection'>('recommend_approval');
  const [selectedEvidenceIds, setSelectedEvidenceIds] = useState<string[]>([]);
  const [decision, setDecision] = useState<'approved' | 'rejected'>('approved');

  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Your session has expired. Sign in again.');
    const isForm = typeof FormData !== 'undefined' && init.body instanceof FormData;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: 'Bearer ' + session.access_token,
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      ...((init.headers || {}) as Record<string, string>),
    };
    const response = await fetch(API + path, { ...init, headers });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.detail || 'Request failed (' + response.status + ')');
    return body;
  }, []);

  const loadQueue = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError('');
    try {
      const suffix = country ? '&country_code=' + encodeURIComponent(country) : '';
      const result = await request('/identity/review/queue?role=' + role + suffix);
      setQueue(result.cases || []);
      setAssignedCountries(result.assigned_countries || []);
      if (selected && !(result.cases || []).some((x: QueueCase) => x.id === selected)) {
        setSelected(null); setDetail(null);
      }
    } catch (e: any) {
      setQueue([]); setAssignedCountries([]);
      setError(e.message || 'Could not load the identity review queue.');
    } finally { setLoading(false); setRefreshing(false); }
  }, [request, role, country, selected]);

  const loadDetail = useCallback(async (caseId: string, quiet = false) => {
    if (!quiet) setBusy(true);
    setError('');
    try {
      const result = await request('/identity/review/cases/' + caseId + '?role=' + role);
      setDetail(result);
    } catch (e: any) { setError(e.message || 'Could not load this identity case.'); }
    finally { if (!quiet) setBusy(false); }
  }, [request, role]);

  useEffect(() => { loadQueue(); }, [loadQueue]);
  useEffect(() => {
    if (selected) loadDetail(selected);
    else setDetail(null);
  }, [selected, role, loadDetail]);

  const refreshAll = async () => {
    setRefreshing(true);
    await loadQueue(true);
    if (selected) await loadDetail(selected, true);
    setRefreshing(false);
  };

  const perform = async (path: string, payload: any, success: string) => {
    if (!selected) return;
    const reasonCode = path.includes('evidence-requests') ? evidenceReason : path.includes('recommendations') ? recommendationReason : escalationReason;
    if (!reasonCode.trim()) return Alert.alert('Reason required', 'Enter a reason code before submitting this action.');
    setBusy(true);
    try {
      await request(path, { method: 'POST', body: JSON.stringify({ case_id: selected, reason_code: reasonCode.trim().toUpperCase(), ...payload }) });
      Alert.alert('Recorded', success);
      setEvidenceReason('MISSING_EVIDENCE'); setRecommendationReason('REVIEW_COMPLETED'); setEscalationReason('ADMIN_REVIEW_REQUIRED'); setEvidenceMessage(''); setEscalationMessage(''); setRecommendationNotes(''); setSelectedEvidenceIds([]); setRequestedTypes([]);
      await loadDetail(selected, true);
      await loadQueue(true);
    } catch (e: any) { Alert.alert('Action blocked', e.message); }
    finally { setBusy(false); }
  };

  const requestEvidence = () => {
    if (!evidenceMessage.trim() || requestedTypes.length === 0) {
      return Alert.alert('Evidence request incomplete', 'Enter instructions and select at least one document type.');
    }
    perform('/identity/review/evidence-requests', {
      message: evidenceMessage.trim(), requested_document_types: requestedTypes,
    }, 'The applicant can now submit the requested evidence.');
  };

  const submitRecommendation = () => {
    if (!recommendationNotes.trim()) return Alert.alert('Review notes required', 'Explain the evidence supporting your recommendation.');
    perform('/identity/review/recommendations', {
      recommendation, notes: recommendationNotes.trim(), evidence_document_ids: selectedEvidenceIds,
    }, 'Your recommendation was submitted. Only a Country Admin can make the final decision.');
  };

  const escalate = () => {
    if (!escalationMessage.trim()) return Alert.alert('Escalation note required', 'Explain why the case requires Country Admin attention.');
    perform('/identity/review/escalations', { message: escalationMessage.trim() },
      'The case has been escalated. The Country Admin retains final decision authority.');
  };

  const decide = () => {
    if (!decisionNotes.trim()) return Alert.alert('Decision reason required', 'Record the basis for the final Country Admin decision.');
    Alert.alert(
      decision === 'approved' ? 'Approve identity case?' : 'Reject identity case?',
      'This is a final identity decision. It will be recorded against your Country Admin authority and cannot be treated as a reviewer recommendation.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Confirm final decision', style: decision === 'rejected' ? 'destructive' : 'default', onPress: async () => {
          if (!selected || !decisionReason.trim()) return Alert.alert('Reason required', 'Enter a reason code.');
          setBusy(true);
          try {
            await request('/identity/admin/decisions', { method: 'POST', body: JSON.stringify({
              case_id: selected, decision, reason_code: decisionReason.trim().toUpperCase(), notes: decisionNotes.trim(),
            }) });
            Alert.alert('Decision recorded', 'The Country Admin decision was saved and audited.');
            setDecisionReason(''); setDecisionNotes('');
            setSelected(null); setDetail(null);
            await loadQueue(true);
          } catch (e: any) { Alert.alert('Decision blocked', e.message); }
          finally { setBusy(false); }
        } },
      ],
    );
  };

  const openDocument = async (doc: any) => {
    if (!selected) return;
    if (!['scan_clean', 'accepted'].includes(doc.status)) {
      return Alert.alert('Document quarantined', 'This file cannot be opened until the security scanner clears it.');
    }
    setBusy(true);
    try {
      const result = await request('/identity/review/cases/' + selected + '/documents/' + doc.id + '/download-url?role=' + role);
      await Linking.openURL(result.url);
    } catch (e: any) { Alert.alert('Document unavailable', e.message); }
    finally { setBusy(false); }
  };

  const countryOf = (item: QueueCase) => item.operating_country_code || item.residence_country_code || '—';
  const selectedCase = detail?.case;
  const hasReviewHandoff = Boolean((detail?.recommendations?.length || 0) + (detail?.review_actions || []).filter((x: any) => x.action_type === 'escalated_to_admin').length);
  const unresolvedRequests = (detail?.review_actions || []).filter((x: any) => x.action_type === 'evidence_requested');
  const unclearedDocs = (detail?.documents || []).filter((x: any) => !['scan_clean', 'accepted'].includes(x.status));
  const verifiedAttempt = (detail?.verification_attempts || []).some((x: any) => x.status === 'verified');

  const roleButton = (value: ReviewRole, label: string) => (
    <Pressable key={value} onPress={() => { setRole(value); setCountry(''); setSelected(null); setDetail(null); }}
      style={[styles.chip, role === value && styles.chipActive]}>
      <Text style={[styles.chipText, role === value && { color: p.neon }]}>{label}</Text>
    </Pressable>
  );
  const field = (value: string, setter: (v: string) => void, placeholder: string, multiline = false) => (
    <TextInput value={value} onChangeText={setter} placeholder={placeholder}
      placeholderTextColor={p.textMuted} multiline={multiline}
      autoCapitalize={multiline ? 'sentences' : 'characters'} style={[styles.input, multiline && styles.multiline]} />
  );
  const button = (label: string, onPress: () => void, disabled = false, danger = false) => (
    <Pressable onPress={onPress} disabled={disabled || busy}
      style={[styles.button, danger && styles.dangerButton, (disabled || busy) && { opacity: 0.45 }]}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );

  return <View style={styles.root}>
    <ScrollView contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAll} tintColor={p.neon} />}>
      <Pressable onPress={() => router.back()}><Text style={styles.back}>‹  BACK</Text></Pressable>
      <Text style={styles.eyebrow}>DARKMOORAI · GLOBAL IDENTITY</Text>
      <Text style={styles.title}>Identity Casework</Text>
      <Text style={styles.subtitle}>Evidence review, reviewer recommendations and jurisdiction-scoped final decisions.</Text>

      <View style={styles.warning}>
        <Text style={styles.warningTitle}>Authority boundary</Text>
        <Text style={styles.warningText}>Reviewers can inspect cleared evidence, request documents and recommend outcomes. Only an assigned Country Admin can approve or reject an identity case. Provider results never constitute final approval.</Text>
      </View>

      <Text style={styles.section}>WORKSPACE ROLE</Text>
      <View style={styles.chipRow}>
        {roleButton('reviewer', 'REVIEWER')}
        {roleButton('ministry', 'MINISTRY')}
        {roleButton('admin', 'COUNTRY ADMIN')}
      </View>

      <Text style={styles.section}>ASSIGNED JURISDICTIONS</Text>
      <View style={styles.chipRow}>
        <Pressable onPress={() => setCountry('')} style={[styles.chip, !country && styles.chipActive]}>
          <Text style={[styles.chipText, !country && { color: p.neon }]}>ALL</Text>
        </Pressable>
        {assignedCountries.map(code => <Pressable key={code} onPress={() => setCountry(code)}
          style={[styles.chip, country === code && styles.chipActive]}>
          <Text style={[styles.chipText, country === code && { color: p.neon }]}>{code}</Text>
        </Pressable>)}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? <ActivityIndicator color={p.neon} style={{ marginVertical: 24 }} /> : null}

      <Text style={styles.section}>OPEN CASES · {queue.length}</Text>
      {!loading && queue.length === 0 ? <View style={styles.empty}>
        <Text style={styles.cardTitle}>No cases in this queue</Text>
        <Text style={styles.muted}>No open cases are visible for the selected role and assigned jurisdictions.</Text>
      </View> : null}
      {queue.map(item => <Pressable key={item.id} onPress={() => setSelected(item.id)}
        style={[styles.caseRow, selected === item.id && styles.caseSelected]}>
        <View style={styles.caseHead}>
          <Text style={styles.caseCountry}>{countryOf(item)}</Text>
          <Text style={styles.status}>{String(item.status || '').replaceAll('_', ' ').toUpperCase()}</Text>
        </View>
        <Text style={styles.cardTitle}>{item.subject_role || 'Identity'} · {item.id.slice(0, 8).toUpperCase()}</Text>
        <Text style={styles.muted}>Updated {item.updated_at ? new Date(item.updated_at).toLocaleString() : '—'}</Text>
      </Pressable>)}

      {selected && selectedCase ? <>
        <View style={styles.divider} />
        <Text style={styles.section}>CASE DETAIL</Text>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{countryOf({
            id: selectedCase.id, subject_role: selectedCase.subject_role,
            residence_country_code: selectedCase.residence_country_code,
            operating_country_code: selectedCase.operating_country_code, status: selectedCase.status,
          })} · {String(selectedCase.subject_role || 'identity').toUpperCase()}</Text>
          <Text style={styles.muted}>Case ID: {selectedCase.id}</Text>
          <Text style={styles.muted}>Status: {selectedCase.status}</Text>
          <Text style={styles.muted}>Submitted: {selectedCase.submitted_at ? new Date(selectedCase.submitted_at).toLocaleString() : 'Not recorded'}</Text>
        </View>

        <Text style={styles.section}>DOCUMENT EVIDENCE</Text>
        {(detail?.documents || []).map(doc => <View key={doc.id} style={styles.docRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>{doc.document_type}</Text>
            <Text style={styles.muted}>{doc.original_filename || doc.id}</Text>
            <Text style={[styles.docStatus, { color: ['scan_clean', 'accepted'].includes(doc.status) ? p.neon : '#f5b942' }]}>{String(doc.status).toUpperCase()}</Text>
          </View>
          {button('OPEN', () => openDocument(doc), !['scan_clean', 'accepted'].includes(doc.status))}
        </View>)}
        {detail?.documents?.length === 0 ? <Text style={styles.muted}>No documents submitted.</Text> : null}

        <Text style={styles.section}>VERIFICATION EVIDENCE</Text>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{verifiedAttempt ? 'A verified attempt exists' : 'No successful verification attempt'}</Text>
          {(detail?.verification_attempts || []).map((attempt: any) => <Text key={attempt.id} style={styles.muted}>
            {attempt.identity_type || 'Identity'} · {attempt.provider_key || 'Provider'} · {attempt.status} · {attempt.result_code || 'No result code'}
          </Text>)}
        </View>

        <Text style={styles.section}>REVIEW HISTORY</Text>
        {(detail?.recommendations || []).map((item: any) => <View key={item.id} style={styles.history}>
          <Text style={styles.cardTitle}>{String(item.recommendation).replaceAll('_', ' ').toUpperCase()}</Text>
          <Text style={styles.muted}>{item.reason_code} · {item.notes || 'No notes'}</Text>
        </View>)}
        {(detail?.review_actions || []).map((item: any) => <View key={item.id} style={styles.history}>
          <Text style={styles.cardTitle}>{String(item.action_type).replaceAll('_', ' ').toUpperCase()}</Text>
          <Text style={styles.muted}>{item.reason_code} · {item.message || ''}</Text>
          {item.requested_document_types?.length ? <Text style={styles.muted}>Requested: {item.requested_document_types.join(', ')}</Text> : null}
        </View>)}
        {(detail?.audit_history || []).slice(0, 12).map((item: any, index: number) => <Text key={index} style={styles.auditLine}>
          {item.action} · {item.from_status || '—'} → {item.to_status || '—'} · {new Date(item.created_at).toLocaleString()}
        </Text>)}

        {role !== 'admin' ? <>
          <Text style={styles.section}>REQUEST ADDITIONAL EVIDENCE</Text>
          <View style={styles.card}>
            <Text style={styles.muted}>Select only supported document categories. The applicant upload endpoint enforces the same allowlist and scanning rules.</Text>
            <View style={styles.typeGrid}>
              {DOCUMENT_TYPES.map(type => {
                const active = requestedTypes.includes(type);
                return <Pressable key={type} onPress={() => setRequestedTypes(old => active ? old.filter(x => x !== type) : [...old, type])}
                  style={[styles.chip, active && styles.chipActive]}>
                  <Text style={[styles.chipText, active && { color: p.neon }]}>{type.replaceAll('_', ' ')}</Text>
                </Pressable>;
              })}
            </View>
            {field(evidenceMessage, setEvidenceMessage, 'Explain exactly what evidence is missing…', true)}
            {field(evidenceReason, setEvidenceReason, 'REASON_CODE')}
            {button('SEND EVIDENCE REQUEST', requestEvidence, requestedTypes.length === 0 || !evidenceMessage.trim())}
          </View>

          <Text style={styles.section}>REVIEWER RECOMMENDATION</Text>
          <View style={styles.card}>
            <Text style={styles.muted}>Select the exact cleared documents that support your recommendation. Unscanned or quarantined files cannot be attached.</Text>
            {(detail?.documents || []).filter((doc: any) => ['scan_clean', 'accepted'].includes(doc.status)).map((doc: any) => {
              const active = selectedEvidenceIds.includes(doc.id);
              return <Pressable key={doc.id} onPress={() => setSelectedEvidenceIds(old => active ? old.filter(id => id !== doc.id) : [...old, doc.id])}
                style={[styles.evidenceChoice, active && styles.evidenceChoiceActive]}>
                <Text style={[styles.chipText, active && { color: p.neon }]}>{active ? '✓ ' : '+ '}{doc.document_type} · {doc.original_filename || doc.id.slice(0, 8)}</Text>
              </Pressable>;
            })}
            <View style={styles.chipRow}>
              <Pressable onPress={() => setRecommendation('recommend_approval')} style={[styles.chip, recommendation === 'recommend_approval' && styles.chipActive]}>
                <Text style={[styles.chipText, recommendation === 'recommend_approval' && { color: p.neon }]}>RECOMMEND APPROVAL</Text>
              </Pressable>
              <Pressable onPress={() => setRecommendation('recommend_rejection')} style={[styles.chip, recommendation === 'recommend_rejection' && styles.chipActive]}>
                <Text style={[styles.chipText, recommendation === 'recommend_rejection' && { color: p.neon }]}>RECOMMEND REJECTION</Text>
              </Pressable>
            </View>
            {field(recommendationNotes, setRecommendationNotes, 'Evidence-based reviewer notes…', true)}
            {field(recommendationReason, setRecommendationReason, 'REASON_CODE')}
            {button('SUBMIT RECOMMENDATION', submitRecommendation, !recommendationNotes.trim())}
          </View>

          <Text style={styles.section}>ESCALATE TO COUNTRY ADMIN</Text>
          <View style={styles.card}>
            {field(escalationMessage, setEscalationMessage, 'Explain why this case requires Admin attention…', true)}
            {field(escalationReason, setEscalationReason, 'REASON_CODE')}
            {button('ESCALATE CASE', escalate, !escalationMessage.trim())}
          </View>
        </> : <>
          <Text style={styles.section}>COUNTRY ADMIN FINAL DECISION</Text>
          <View style={styles.warning}>
            <Text style={styles.warningTitle}>Decision prerequisites</Text>
            <Text style={styles.warningText}>Reviewer handoff: {hasReviewHandoff ? 'Recorded' : 'Missing'}\nVerified identity attempt: {verifiedAttempt ? 'Present' : 'Missing'}\nUncleared documents: {unclearedDocs.length}\nEvidence requests recorded: {unresolvedRequests.length}</Text>
            <Text style={styles.muted}>The database is authoritative and may reject this decision if any prerequisite is unmet, including requested documents not yet cleared.</Text>
          </View>
          <View style={styles.card}>
            <View style={styles.chipRow}>
              <Pressable onPress={() => setDecision('approved')} style={[styles.chip, decision === 'approved' && styles.chipActive]}>
                <Text style={[styles.chipText, decision === 'approved' && { color: p.neon }]}>APPROVE</Text>
              </Pressable>
              <Pressable onPress={() => setDecision('rejected')} style={[styles.chip, decision === 'rejected' && styles.chipActive]}>
                <Text style={[styles.chipText, decision === 'rejected' && { color: '#ff7777' }]}>REJECT</Text>
              </Pressable>
            </View>
            {field(decisionReason, setDecisionReason, 'REASON_CODE')}
            {field(decisionNotes, setDecisionNotes, 'Final decision rationale…', true)}
            {button('RECORD FINAL DECISION', decide, !decisionReason.trim() || !decisionNotes.trim(), decision === 'rejected')}
          </View>
        </>}
      </> : null}
      <View style={{ height: 36 }} />
    </ScrollView>
    {busy ? <View pointerEvents="none" style={styles.busy}><ActivityIndicator color={p.neon} /></View> : null}
  </View>;
}

const makeStyles = (p: any) => StyleSheet.create({
  root: { flex: 1, backgroundColor: p.obsidian },
  content: { padding: 18, paddingTop: 58, paddingBottom: 42 },
  back: { color: p.textMuted, fontSize: 13, fontWeight: '800', marginBottom: 18 },
  eyebrow: { color: p.neon, fontSize: 10, fontWeight: '900', letterSpacing: 2 },
  title: { color: p.text, fontSize: 29, fontWeight: '900', marginTop: 7 },
  subtitle: { color: p.textMuted, fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 18 },
  section: { color: p.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 1.5, marginTop: 18, marginBottom: 9 },
  warning: { backgroundColor: '#f5b94214', borderColor: '#f5b94255', borderWidth: 1, borderRadius: 13, padding: 13, marginBottom: 12 },
  warningTitle: { color: '#f5b942', fontSize: 11, fontWeight: '900', marginBottom: 5 },
  warningText: { color: p.textMuted, fontSize: 11, lineHeight: 17 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { paddingVertical: 9, paddingHorizontal: 11, borderRadius: 9, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface, marginBottom: 4 },
  chipActive: { borderColor: p.neon, backgroundColor: p.neon + '12' },
  chipText: { color: p.textMuted, fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  caseRow: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 12, padding: 13, marginBottom: 8 },
  caseSelected: { borderColor: p.neon },
  caseHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  caseCountry: { color: p.neon, fontWeight: '900', fontSize: 12 },
  status: { color: '#f5b942', fontSize: 9, fontWeight: '900' },
  card: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 12, padding: 13, marginBottom: 9, gap: 8 },
  cardTitle: { color: p.text, fontSize: 12, fontWeight: '900', marginBottom: 4 },
  muted: { color: p.textMuted, fontSize: 11, lineHeight: 16 },
  docRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 11, padding: 11, marginBottom: 7 },
  docStatus: { fontSize: 9, fontWeight: '900', marginTop: 4 },
  history: { borderLeftWidth: 2, borderLeftColor: p.neon, paddingLeft: 10, paddingVertical: 7, marginBottom: 6 },
  auditLine: { color: p.textMuted, fontSize: 10, paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: p.border },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  evidenceChoice: { borderWidth: 1, borderColor: p.border, borderRadius: 8, padding: 9, marginTop: 5 },
  evidenceChoiceActive: { borderColor: p.neon, backgroundColor: p.neon + '12' },
  input: { backgroundColor: p.obsidian, borderColor: p.border, borderWidth: 1, borderRadius: 10, padding: 12, color: p.text, fontSize: 12 },
  multiline: { minHeight: 82, textAlignVertical: 'top' },
  button: { backgroundColor: p.neon, borderRadius: 10, paddingVertical: 13, paddingHorizontal: 14, alignItems: 'center', marginTop: 5 },
  dangerButton: { backgroundColor: '#b93842' },
  buttonText: { color: '#06120c', fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  empty: { borderWidth: 1, borderColor: p.border, borderRadius: 12, padding: 16, backgroundColor: p.surface },
  error: { color: '#ff7777', fontSize: 12, marginVertical: 10 },
  divider: { height: 1, backgroundColor: p.border, marginTop: 22 },
  busy: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#00000044', alignItems: 'center', justifyContent: 'center' },
});
