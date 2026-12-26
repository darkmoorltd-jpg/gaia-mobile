import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, Modal, Pressable, RefreshControl, ScrollView,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';

const API_BASE = 'https://gaia-api-xuly.onrender.com';

type ReviewStatus = 'queued' | 'in_review' | 'approved' | 'rejected' | 'needs_revision' | 'withdrawn';
type Decision = 'approve' | 'reject' | 'request_revision' | 'abstain';
type Submission = {
  id: string; domain: 'veterinary' | 'aquaculture'; entity_type: string;
  target_schema: string; target_table: string; target_id: string;
  submission_reason: string; evidence_summary?: string | null;
  entity_snapshot: Record<string, any>; entity_version: number;
  status: ReviewStatus; required_approvals: number;
  assigned_reviewer_ids: string[]; created_at: string;
  approval_count?: number; evidence_count?: number;
};
type Detail = Submission & {
  evidence: Array<{ id: string; source_title: string; source_url?: string; doi?: string;
    publication_year?: number; source_type: string; exact_passage: string;
    page_or_section?: string; applicability: Record<string, any>; evidence_role: string }>;
  decisions: Array<{ decision: Decision; rationale: string; created_at: string; reviewer_name?: string }>;
  audit: Array<{ event_type: string; occurred_at: string; event_payload: Record<string, any> }>;
  snapshot_hash: string;
};

const FILTERS: Array<{ key: string; label: string }> = [
  { key: 'all', label: 'All' }, { key: 'queued', label: 'Queued' },
  { key: 'in_review', label: 'In review' }, { key: 'needs_revision', label: 'Needs revision' },
  { key: 'approved', label: 'Approved' },
];
const labelize = (v: string) => (v || '').replace(/_/g, ' ').replace(/\b\w/g, (x) => x.toUpperCase());
const dateLabel = (v?: string) => v ? new Date(v).toLocaleDateString() : '—';

export default function ScientificReviewScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const styles = useMemo(() => makeStyles(palette), [palette]);
  const user = useAuth((s) => s.user);
  const [tab, setTab] = useState<'inbox' | 'mine' | 'benchmarks'>('inbox');
  const [filter, setFilter] = useState('all');
  const [rows, setRows] = useState<Submission[]>([]);
  const [summary, setSummary] = useState({ queued: 0, in_review: 0, approved: 0, reviewers_verified: 0, pending_benchmarks: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Detail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [decision, setDecision] = useState<Decision>('approve');
  const [rationale, setRationale] = useState('');
  const [methodology, setMethodology] = useState('');
  const [conflict, setConflict] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error('Your session has expired. Sign in again.');
    const response = await fetch(API_BASE + path, {
      ...init,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...((init.headers || {}) as Record<string, string>) },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.detail || body.message || 'Review service returned HTTP ' + response.status);
    return body;
  }, []);

  const load = useCallback(async (quiet = false) => {
    if (!user) return;
    if (!quiet) setLoading(true);
    setError('');
    try {
      const [overview, list] = await Promise.all([
        api('/scientific-review/overview'),
        api('/scientific-review/submissions?scope=' + tab + '&status=' + filter),
      ]);
      setSummary(overview.summary || overview);
      setRows(list.items || list.submissions || []);
    } catch (e: any) {
      setError(e?.message || 'Unable to load the scientific review workspace.');
      setRows([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [api, filter, tab, user]);

  useEffect(() => { load(); }, [load]);

  const openDetail = async (row: Submission) => {
    setDetailLoading(true);
    setSelected(null);
    try {
      const d = await api('/scientific-review/submissions/' + row.id);
      setSelected(d.submission ? { ...d.submission, evidence: d.evidence || [], decisions: d.decisions || [], audit: d.audit || [], snapshot_hash: d.snapshot_hash || '' } : d);
      setRationale(''); setMethodology(''); setConflict(''); setDecision('approve');
    } catch (e: any) {
      Alert.alert('Cannot open review', e?.message || 'Review details could not be loaded.');
    } finally { setDetailLoading(false); }
  };

  const submitDecision = () => {
    if (!selected) return;
    if (rationale.trim().length < 30) {
      Alert.alert('Rationale required', 'Provide at least 30 characters explaining the scientific basis for your decision.');
      return;
    }
    Alert.alert(
      'Submit independent review?',
      'Your decision and rationale will be permanently recorded in the scientific audit trail.',
      [{ text: 'Cancel', style: 'cancel' }, { text: 'Submit review', onPress: async () => {
        setSubmitting(true);
        try {
          await api('/scientific-review/submissions/' + selected.id + '/decision', {
            method: 'POST',
            body: JSON.stringify({
              decision, rationale: rationale.trim(), methodology_notes: methodology.trim() || null,
              conflicts_of_interest: conflict.trim() || null, evidence_ids: selected.evidence.map(x => x.id),
              reviewed_snapshot_hash: selected.snapshot_hash,
            }),
          });
          Alert.alert('Review recorded', 'Your independent decision has been submitted.');
          setSelected(null); await load(true);
        } catch (e: any) {
          Alert.alert('Review not submitted', e?.message || 'The review service rejected this decision.');
        } finally { setSubmitting(false); }
      }}]
    );
  };

  const statusColor = (status: string) => status === 'approved' ? palette.neon : status === 'rejected' ? palette.danger : status === 'needs_revision' ? palette.warning : palette.textMuted;

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(true); }} tintColor={palette.neon} />}
      >
        <Pressable style={styles.back} onPress={() => router.back()}>
          <MaterialCommunityIcons name="arrow-left" size={18} color={palette.textMuted} />
          <Text style={styles.backText}>CONTROL PANEL</Text>
        </Pressable>
        <View style={styles.heroRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>GAIA SCIENTIFIC GOVERNANCE</Text>
            <Text style={styles.title}>Review & Validation</Text>
            <Text style={styles.subtitle}>Independent expert oversight for GAIA's veterinary and aquaculture knowledge.</Text>
          </View>
          <View style={styles.brainIcon}><MaterialCommunityIcons name="microscope" size={27} color={palette.neon} /></View>
        </View>

        <View style={styles.metrics}>
          <Metric label="QUEUED" value={summary.queued} icon="inbox-outline" styles={styles} />
          <Metric label="IN REVIEW" value={summary.in_review} icon="clipboard-check-outline" styles={styles} />
          <Metric label="APPROVED" value={summary.approved} icon="shield-check-outline" styles={styles} />
        </View>
        <View style={styles.trustStrip}>
          <MaterialCommunityIcons name="account-group-outline" size={17} color={palette.neon} />
          <Text style={styles.trustText}>{summary.reviewers_verified} verified reviewers</Text>
          <View style={styles.dot} />
          <Text style={styles.trustText}>{summary.pending_benchmarks} benchmark cases awaiting adjudication</Text>
        </View>

        <View style={styles.tabs}>
          {([{ key: 'inbox', label: 'Review inbox' }, { key: 'mine', label: 'Assigned to me' }, { key: 'benchmarks', label: 'Benchmarks' }] as const).map(t => (
            <Pressable key={t.key} onPress={() => setTab(t.key)} style={[styles.tab, tab === t.key && styles.tabActive]}>
              <Text style={[styles.tabText, tab === t.key && styles.tabTextActive]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {FILTERS.map(f => (
            <Pressable key={f.key} onPress={() => setFilter(f.key)} style={[styles.filter, filter === f.key && styles.filterActive]}>
              <Text style={[styles.filterText, filter === f.key && styles.filterTextActive]}>{f.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>{tab === 'benchmarks' ? 'Benchmark adjudication' : tab === 'mine' ? 'Your assigned reviews' : 'Scientific review queue'}</Text>
          <Text style={styles.count}>{rows.length} ITEMS</Text>
        </View>

        {loading ? <ActivityIndicator color={palette.neon} style={{ marginTop: 28 }} /> : null}
        {!loading && error ? (
          <View style={styles.errorCard}>
            <MaterialCommunityIcons name="cloud-alert-outline" size={25} color={palette.warning} />
            <Text style={styles.errorTitle}>Review service unavailable</Text>
            <Text style={styles.errorText}>{error}</Text>
            <Text style={styles.errorHint}>The screen is ready, but the authenticated reviewer API must be deployed before submissions or decisions can be loaded.</Text>
            <Pressable onPress={() => load()} style={styles.retry}><Text style={styles.retryText}>RETRY</Text></Pressable>
          </View>
        ) : null}
        {!loading && !error && rows.length === 0 ? (
          <View style={styles.empty}>
            <MaterialCommunityIcons name="clipboard-text-search-outline" size={30} color={palette.textDim} />
            <Text style={styles.emptyTitle}>No reviews in this view</Text>
            <Text style={styles.emptyText}>New submissions appear here after they enter the scientific review workflow.</Text>
          </View>
        ) : null}
        {!loading && !error ? rows.map(row => (
          <Pressable key={row.id} onPress={() => openDetail(row)} style={styles.rowCard}>
            <View style={styles.rowTop}>
              <View style={[styles.domainTag, row.domain === 'veterinary' ? styles.vetTag : styles.aquaTag]}>
                <Text style={styles.domainText}>{row.domain === 'veterinary' ? 'VETERINARY' : 'AQUACULTURE'}</Text>
              </View>
              <View style={[styles.status, { borderColor: statusColor(row.status) + '66' }]}>
                <View style={[styles.statusDot, { backgroundColor: statusColor(row.status) }]} />
                <Text style={[styles.statusText, { color: statusColor(row.status) }]}>{labelize(row.status)}</Text>
              </View>
            </View>
            <Text style={styles.rowTitle}>{labelize(row.entity_type)}</Text>
            <Text style={styles.rowReason} numberOfLines={2}>{row.submission_reason}</Text>
            <View style={styles.rowFoot}>
              <Text style={styles.rowMeta}>VERSION {row.entity_version} · {dateLabel(row.created_at)}</Text>
              <Text style={styles.rowMeta}>{row.approval_count || 0}/{row.required_approvals} APPROVALS</Text>
              <MaterialCommunityIcons name="chevron-right" size={18} color={palette.textDim} />
            </View>
          </Pressable>
        )) : null}
        <View style={{ height: 45 }} />
      </ScrollView>

      <Modal visible={!!selected || detailLoading} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSelected(null)}>
        <View style={styles.modalRoot}>
          <View style={styles.modalHead}>
            <Pressable onPress={() => setSelected(null)} style={styles.close}><MaterialCommunityIcons name="close" size={22} color={palette.text} /></Pressable>
            <Text style={styles.modalEyebrow}>INDEPENDENT SCIENTIFIC REVIEW</Text>
            <Text style={styles.modalTitle}>Evidence dossier</Text>
          </View>
          {detailLoading ? <ActivityIndicator color={palette.neon} style={{ marginTop: 60 }} /> : selected ? (
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
              <View style={styles.dossierTop}>
                <Text style={styles.dossierDomain}>{selected.domain.toUpperCase()} · {labelize(selected.entity_type)}</Text>
                <Text style={styles.dossierReason}>{selected.submission_reason}</Text>
                <Text style={styles.dossierMeta}>{selected.target_schema}.{selected.target_table} · v{selected.entity_version}</Text>
              </View>
              <Text style={styles.blockTitle}>KNOWLEDGE SNAPSHOT</Text>
              {Object.entries(selected.entity_snapshot || {}).slice(0, 12).map(([k,v]) => (
                <View key={k} style={styles.snapshotLine}><Text style={styles.snapshotKey}>{labelize(k)}</Text><Text style={styles.snapshotValue}>{typeof v === 'object' ? JSON.stringify(v) : String(v)}</Text></View>
              ))}
              <Text style={styles.blockTitle}>SOURCE EVIDENCE ({selected.evidence.length})</Text>
              {selected.evidence.map((e, i) => (
                <View key={e.id} style={styles.evidenceCard}>
                  <Text style={styles.evidenceType}>{labelize(e.evidence_role)} · {e.source_type.toUpperCase()}</Text>
                  <Text style={styles.evidenceTitle}>{e.source_title}</Text>
                  {e.doi ? <Text style={styles.evidenceMeta}>DOI: {e.doi}</Text> : null}
                  {e.page_or_section ? <Text style={styles.evidenceMeta}>{e.page_or_section}</Text> : null}
                  <Text style={styles.quote}>“{e.exact_passage}”</Text>
                  <Text style={styles.evidenceMeta}>Applicability: {JSON.stringify(e.applicability || {})}</Text>
                </View>
              ))}
              <Text style={styles.blockTitle}>PRIOR REVIEW DECISIONS ({selected.decisions.length})</Text>
              {selected.decisions.map((d,i) => (
                <View key={i} style={styles.decisionHistory}>
                  <Text style={styles.decisionHistoryTitle}>{labelize(d.decision)} · {d.reviewer_name || 'Verified reviewer'}</Text>
                  <Text style={styles.evidenceMeta}>{d.rationale}</Text>
                </View>
              ))}
              <Text style={styles.blockTitle}>YOUR SCIENTIFIC ASSESSMENT</Text>
              <Text style={styles.fieldLabel}>DECISION</Text>
              <View style={styles.decisionOptions}>
                {(['approve','reject','request_revision','abstain'] as Decision[]).map(d => (
                  <Pressable key={d} onPress={() => setDecision(d)} style={[styles.decisionOption, decision === d && styles.decisionOptionActive]}>
                    <Text style={[styles.decisionOptionText, decision === d && styles.decisionOptionTextActive]}>{labelize(d)}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.fieldLabel}>SCIENTIFIC RATIONALE · MINIMUM 30 CHARACTERS</Text>
              <TextInput value={rationale} onChangeText={setRationale} multiline placeholder="Explain the evidence, methods, population and limitations supporting your decision…" placeholderTextColor={palette.textDim} style={styles.textArea} />
              <Text style={styles.fieldLabel}>METHODOLOGY NOTES (OPTIONAL)</Text>
              <TextInput value={methodology} onChangeText={setMethodology} multiline placeholder="Diagnostic validity, sampling, statistical interpretation…" placeholderTextColor={palette.textDim} style={styles.textArea} />
              <Text style={styles.fieldLabel}>CONFLICT OF INTEREST (DECLARE NONE OR DESCRIBE)</Text>
              <TextInput value={conflict} onChangeText={setConflict} placeholder="No conflict declared / describe relevant interest" placeholderTextColor={palette.textDim} style={styles.input} />
              <View style={styles.auditNotice}>
                <MaterialCommunityIcons name="fingerprint" size={19} color={palette.neon} />
                <Text style={styles.auditText}>This review is bound to a versioned knowledge snapshot. Your decision, evidence references and rationale become part of GAIA's append-only audit record.</Text>
              </View>
              <Pressable disabled={submitting} onPress={submitDecision} style={[styles.submit, submitting && { opacity: 0.6 }]}>
                {submitting ? <ActivityIndicator color={palette.obsidian} /> : <Text style={styles.submitText}>SUBMIT INDEPENDENT REVIEW</Text>}
              </Pressable>
              <View style={{ height: 50 }} />
            </ScrollView>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

function Metric({ label, value, icon, styles }: any) {
  return (
    <View style={styles.metric}>
      <MaterialCommunityIcons name={icon} size={19} color="#00FF88" />
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

const makeStyles = (p: any) => StyleSheet.create({
  root: { flex: 1, backgroundColor: p.obsidian },
  content: { padding: 18, paddingTop: 58, paddingBottom: 60 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 22 },
  backText: { color: p.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 1.6 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  eyebrow: { color: p.neon, fontSize: 9, fontWeight: '900', letterSpacing: 1.8, marginBottom: 7 },
  title: { color: p.text, fontSize: 26, fontWeight: '900', letterSpacing: -0.7 },
  subtitle: { color: p.textMuted, fontSize: 12, lineHeight: 18, marginTop: 7, maxWidth: 290 },
  brainIcon: { width: 58, height: 58, borderRadius: 18, backgroundColor: p.surface, borderWidth: 1, borderColor: p.borderHi, alignItems: 'center', justifyContent: 'center' },
  metrics: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  metric: { flex: 1, backgroundColor: p.surface, borderRadius: 13, borderWidth: 1, borderColor: p.border, padding: 12, minHeight: 94 },
  metricValue: { color: p.text, fontSize: 25, fontWeight: '900', marginTop: 7 },
  metricLabel: { color: p.textMuted, fontSize: 8, fontWeight: '900', letterSpacing: 1.1, marginTop: 2 },
  trustStrip: { backgroundColor: p.surface, borderRadius: 10, borderWidth: 1, borderColor: p.border, padding: 11, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7, marginBottom: 18 },
  trustText: { color: p.textMuted, fontSize: 10, fontWeight: '700' },
  dot: { width: 4, height: 4, borderRadius: 3, backgroundColor: p.textDim },
  tabs: { flexDirection: 'row', backgroundColor: p.surface, borderRadius: 11, padding: 4, borderWidth: 1, borderColor: p.border, marginBottom: 13 },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 8 },
  tabActive: { backgroundColor: p.neonSoft },
  tabText: { color: p.textMuted, fontSize: 10, fontWeight: '800' },
  tabTextActive: { color: p.neon },
  filters: { gap: 7, paddingBottom: 17 },
  filter: { borderRadius: 20, paddingHorizontal: 13, paddingVertical: 8, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface },
  filterActive: { borderColor: p.neon, backgroundColor: p.neonSoft },
  filterText: { color: p.textMuted, fontSize: 10, fontWeight: '800' },
  filterTextActive: { color: p.neon },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  sectionTitle: { color: p.text, fontSize: 15, fontWeight: '900' },
  count: { color: p.textDim, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  rowCard: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 14, padding: 14, marginBottom: 9 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 13 },
  domainTag: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6 },
  vetTag: { backgroundColor: 'rgba(59,130,246,0.13)' },
  aquaTag: { backgroundColor: 'rgba(0,255,136,0.10)' },
  domainText: { color: p.textMuted, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 20, paddingHorizontal: 8, paddingVertical: 4 },
  statusDot: { width: 5, height: 5, borderRadius: 4 },
  statusText: { fontSize: 9, fontWeight: '800' },
  rowTitle: { color: p.text, fontSize: 15, fontWeight: '900' },
  rowReason: { color: p.textMuted, fontSize: 11, lineHeight: 16, marginTop: 5 },
  rowFoot: { borderTopWidth: 1, borderTopColor: p.border, marginTop: 12, paddingTop: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowMeta: { color: p.textDim, fontSize: 8, fontWeight: '800', flex: 1 },
  errorCard: { backgroundColor: p.surface, borderColor: p.warning, borderWidth: 1, borderRadius: 14, padding: 17, alignItems: 'flex-start', marginTop: 8 },
  errorTitle: { color: p.text, fontSize: 14, fontWeight: '900', marginTop: 9 },
  errorText: { color: p.textMuted, fontSize: 11, lineHeight: 17, marginTop: 6 },
  errorHint: { color: p.textDim, fontSize: 10, lineHeight: 15, marginTop: 8 },
  retry: { marginTop: 13, backgroundColor: p.neon, borderRadius: 8, paddingHorizontal: 17, paddingVertical: 9 },
  retryText: { color: p.obsidian, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  empty: { backgroundColor: p.surface, borderRadius: 14, padding: 25, alignItems: 'center', borderWidth: 1, borderColor: p.border },
  emptyTitle: { color: p.text, fontSize: 14, fontWeight: '900', marginTop: 9 },
  emptyText: { color: p.textMuted, fontSize: 11, textAlign: 'center', lineHeight: 16, marginTop: 5 },
  modalRoot: { flex: 1, backgroundColor: p.obsidian },
  modalHead: { paddingTop: 24, paddingHorizontal: 18, paddingBottom: 15, borderBottomWidth: 1, borderBottomColor: p.border },
  close: { alignSelf: 'flex-end', padding: 5 },
  modalEyebrow: { color: p.neon, fontSize: 9, fontWeight: '900', letterSpacing: 1.6, marginTop: 4 },
  modalTitle: { color: p.text, fontSize: 22, fontWeight: '900', marginTop: 5 },
  modalContent: { padding: 18, paddingBottom: 50 },
  dossierTop: { backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, borderRadius: 13, padding: 14, marginBottom: 16 },
  dossierDomain: { color: p.neon, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  dossierReason: { color: p.text, fontSize: 14, fontWeight: '800', lineHeight: 20, marginTop: 8 },
  dossierMeta: { color: p.textDim, fontSize: 9, marginTop: 8 },
  blockTitle: { color: p.textMuted, fontSize: 9, fontWeight: '900', letterSpacing: 1.4, marginTop: 16, marginBottom: 9 },
  snapshotLine: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: p.border, gap: 12 },
  snapshotKey: { width: '38%', color: p.textDim, fontSize: 10, fontWeight: '800' },
  snapshotValue: { flex: 1, color: p.text, fontSize: 10, lineHeight: 15 },
  evidenceCard: { backgroundColor: p.surface, borderRadius: 11, borderWidth: 1, borderColor: p.border, padding: 13, marginBottom: 8 },
  evidenceType: { color: p.neon, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  evidenceTitle: { color: p.text, fontSize: 12, fontWeight: '900', marginTop: 6 },
  evidenceMeta: { color: p.textMuted, fontSize: 9, lineHeight: 14, marginTop: 5 },
  quote: { color: p.text, fontSize: 11, lineHeight: 17, fontStyle: 'italic', marginTop: 10, padding: 10, backgroundColor: p.surfaceAlt || p.surface, borderRadius: 8 },
  decisionHistory: { backgroundColor: p.surface, borderRadius: 9, borderWidth: 1, borderColor: p.border, padding: 11, marginBottom: 7 },
  decisionHistoryTitle: { color: p.text, fontSize: 11, fontWeight: '900' },
  fieldLabel: { color: p.textMuted, fontSize: 9, fontWeight: '900', letterSpacing: 1, marginTop: 12, marginBottom: 7 },
  decisionOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  decisionOption: { borderWidth: 1, borderColor: p.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 9, backgroundColor: p.surface },
  decisionOptionActive: { borderColor: p.neon, backgroundColor: p.neonSoft },
  decisionOptionText: { color: p.textMuted, fontSize: 9, fontWeight: '800' },
  decisionOptionTextActive: { color: p.neon },
  textArea: { minHeight: 90, textAlignVertical: 'top', padding: 12, backgroundColor: p.surface, borderColor: p.border, borderWidth: 1, borderRadius: 10, color: p.text, fontSize: 11, marginBottom: 6 },
  input: { padding: 12, backgroundColor: p.surface, borderColor: p.border, borderWidth: 1, borderRadius: 10, color: p.text, fontSize: 11 },
  auditNotice: { flexDirection: 'row', gap: 9, alignItems: 'flex-start', backgroundColor: p.neonSoft, padding: 12, borderRadius: 10, marginTop: 14 },
  auditText: { flex: 1, color: p.textMuted, fontSize: 10, lineHeight: 15 },
  submit: { backgroundColor: p.neon, borderRadius: 10, alignItems: 'center', paddingVertical: 15, marginTop: 15 },
  submitText: { color: p.obsidian, fontSize: 10, fontWeight: '900', letterSpacing: 1.1 },
});
