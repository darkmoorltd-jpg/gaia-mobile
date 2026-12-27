import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { supabase } from '../src/api/supabase';
import { useTheme } from '../src/theme';

const API_BASE = 'https://gaia-api-xuly.onrender.com';
type QueueItem = { entity_table: string; entity_id: string; record: Record<string, any> };
type Candidate = Record<string, any> & { candidate_id: string };
const LABELS: Record<string, string> = {
  disease: 'Disease record', host: 'Host relationship', sign: 'Clinical sign',
  diagnostic_test: 'Diagnostic test', management_guidance: 'Management guidance',
};
const pretty = (value: any) => {
  if (value == null || value === '') return 'Not supplied';
  if (typeof value === 'object') return JSON.stringify(value, null, 2);
  return String(value);
};

export default function VeterinaryReviewCentre() {
  const palette = useTheme((s: any) => s.palette);
  const styles = useMemo(() => makeStyles(palette), [palette]);
  const [items, setItems] = useState<QueueItem[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [acceptedCandidates, setAcceptedCandidates] = useState<Candidate[]>([]);
  const [promotionTypes, setPromotionTypes] = useState<Record<string,string>>({});
  const [candidateRationales, setCandidateRationales] = useState<Record<string, string>>({});
  const [reviewer, setReviewer] = useState<{name: string; role: string} | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [rationales, setRationales] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Sign in to access the review centre.');
      const response = await fetch(`${API_BASE}/animalid/veterinary/review-queue?limit=100`, {
        headers: { Authorization: `Bearer ${session.access_token}`, Accept: 'application/json' },
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 403) {
        setItems([]);
        setCandidates([]);
        setAcceptedCandidates([]);
        setReviewer(null);
        throw new Error('Reviewer access is not provisioned for this account. A DarkmoorAI administrator must verify your professional credentials and activate your reviewer profile.');
      }
      if (!response.ok) throw new Error(payload.detail || payload.error || `Review queue unavailable (${response.status}).`);
      setItems(Array.isArray(payload.items) ? payload.items : []);
      const [pendingResponse, acceptedResponse] = await Promise.all([
        fetch(`${API_BASE}/animalid/veterinary/evidence-candidates?review_status=pending&limit=100`, {
          headers: { Authorization: `Bearer ${session.access_token}`, Accept: 'application/json' },
        }),
        fetch(`${API_BASE}/animalid/veterinary/evidence-candidates?review_status=accepted&limit=100`, {
          headers: { Authorization: `Bearer ${session.access_token}`, Accept: 'application/json' },
        }),
      ]);
      const [pendingPayload, acceptedPayload] = await Promise.all([
        pendingResponse.json().catch(() => ({})), acceptedResponse.json().catch(() => ({})),
      ]);
      if (!pendingResponse.ok || !acceptedResponse.ok) {
        throw new Error(pendingPayload.detail || acceptedPayload.detail || 'Evidence candidate queue unavailable.');
      }
      setCandidates(Array.isArray(pendingPayload.items) ? pendingPayload.items : []);
      setAcceptedCandidates(Array.isArray(acceptedPayload.items) ? acceptedPayload.items : []);
      setReviewer(payload.reviewer || null);
    } catch (e: any) {
      setError(e?.message || 'Could not load the review queue.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const decide = async (item: QueueItem, decision: 'approved' | 'rejected') => {
    const rationale = (rationales[item.entity_id] || '').trim();
    if (rationale.length < 20) {
      Alert.alert('Rationale required', 'Enter at least 20 characters explaining the evidence basis for this decision.');
      return;
    }
    Alert.alert(
      decision === 'approved' ? 'Approve evidence?' : 'Reject evidence?',
      decision === 'approved'
        ? 'Approval makes this record eligible for downstream evidence-gated GAIA outputs. Confirm that the source and claim have been independently assessed.'
        : 'This record will be rejected and retained in the audit trail.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: decision === 'approved' ? 'Approve' : 'Reject', style: decision === 'rejected' ? 'destructive' : 'default', onPress: async () => {
          setBusyId(item.entity_id);
          try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.access_token) throw new Error('Your session has expired. Sign in again.');
            const response = await fetch(`${API_BASE}/animalid/veterinary/review`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ entity_table: item.entity_table, entity_id: item.entity_id, decision, rationale }),
            });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(payload.detail || payload.error || `Review failed (${response.status}).`);
            setItems(prev => prev.filter(x => x.entity_id !== item.entity_id));
            setRationales(prev => { const next = { ...prev }; delete next[item.entity_id]; return next; });
            Alert.alert('Review recorded', 'The decision and rationale were written to the veterinary audit trail.');
          } catch (e: any) {
            Alert.alert('Could not record review', e?.message || 'Please try again.');
          } finally { setBusyId(''); }
        }},
      ],
    );
  };

  const decideCandidate = async (item: Candidate, decision: 'accepted' | 'rejected' | 'duplicate' | 'needs_clarification') => {
    const rationale = (candidateRationales[item.candidate_id] || '').trim();
    if (rationale.length < 20) {
      Alert.alert('Rationale required', 'Enter at least 20 characters explaining the source and scientific basis.');
      return;
    }
    const label = decision.replace(/_/g, ' ').toUpperCase();
    Alert.alert(`${label} candidate?`, 'This adjudicates the extracted candidate only. It will NOT promote the claim into canonical veterinary knowledge.',
      [{ text: 'Cancel', style: 'cancel' }, { text: label, onPress: async () => {
        setBusyId(item.candidate_id);
        try {
          const { data: { session } } = await supabase.auth.getSession();
          if (!session?.access_token) throw new Error('Your session has expired. Sign in again.');
          const response = await fetch(`${API_BASE}/animalid/veterinary/evidence-candidates/${item.candidate_id}/review`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ decision, rationale }),
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(payload.detail || `Candidate review failed (${response.status}).`);
          setCandidates(prev => prev.filter(x => x.candidate_id !== item.candidate_id));
          setCandidateRationales(prev => { const next = { ...prev }; delete next[item.candidate_id]; return next; });
          Alert.alert('Candidate adjudicated', 'Decision and rationale recorded. No canonical knowledge was changed.');
        } catch (e: any) {
          Alert.alert('Could not record decision', e?.message || 'Please try again.');
        } finally { setBusyId(''); }
      }}],
    );
  };

  const promoteCandidate = async (item: Candidate) => {
    const guidanceType = (promotionTypes[item.candidate_id] || '').trim();
    if (item.candidate_type === 'management_guidance' &&
        !['treatment','supportive_care','biosecurity','vaccination','prevention','reporting','withdrawal_period','public_health'].includes(guidanceType)) {
      Alert.alert('Guidance type required', 'Enter one valid type: treatment, supportive_care, biosecurity, vaccination, prevention, reporting, withdrawal_period, or public_health.');
      return;
    }
    Alert.alert('Create pending canonical record?', 'This creates a source-linked canonical record in PENDING status. It is not approved and cannot be used in farmer-facing outputs until separately reviewed.',
      [{ text: 'Cancel', style: 'cancel' }, { text: 'PROMOTE TO PENDING', onPress: async () => {
        setBusyId(item.candidate_id);
        try {
          const { data: { session } } = await supabase.auth.getSession();
          if (!session?.access_token) throw new Error('Your session has expired. Sign in again.');
          const body: Record<string,string> = {};
          if (item.candidate_type === 'management_guidance') body.guidance_type = guidanceType;
          const response = await fetch(`${API_BASE}/animalid/veterinary/evidence-candidates/${item.candidate_id}/promote`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(payload.detail || `Promotion failed (${response.status}).`);
          setAcceptedCandidates(prev => prev.filter(x => x.candidate_id !== item.candidate_id));
          Alert.alert('Pending canonical record created', 'The record is awaiting a separate veterinary expert approval.');
          load();
        } catch (e: any) {
          Alert.alert('Promotion blocked', e?.message || 'Please verify the candidate and try again.');
        } finally { setBusyId(''); }
      }}],
    );
  };

  return <View style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={palette.neon} />}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>DARKMOORAI · ANIMALID</Text>
        <Text style={styles.title}>Veterinary Review Centre</Text>
        <Text style={styles.subtitle}>Independent expert review of disease records, host links, clinical signs, diagnostic methods and management guidance.</Text>
      </View>

      {reviewer && <View style={styles.reviewer}>
        <Text style={styles.reviewerLabel}>VERIFIED REVIEWER</Text>
        <Text style={styles.reviewerName}>{reviewer.name}</Text>
        <Text style={styles.muted}>{reviewer.role?.replace(/_/g, ' ')}</Text>
      </View>}

      {error ? <View style={styles.notice}><Text style={styles.noticeTitle}>Access / connection status</Text><Text style={styles.noticeText}>{error}</Text><Pressable style={styles.retry} onPress={load}><Text style={styles.retryText}>RETRY</Text></Pressable></View> : null}
      <View style={styles.stats}><Text style={styles.statNumber}>{items.length + candidates.length + acceptedCandidates.length}</Text><View><Text style={styles.statTitle}>Pending review</Text><Text style={styles.muted}>{items.length} canonical records · {candidates.length} pending candidates · {acceptedCandidates.length} accepted candidates</Text></View></View>

      {loading ? <ActivityIndicator color={palette.neon} size="large" style={{ marginTop: 36 }} /> : null}
      {!loading && !error && items.length === 0 ? <View style={styles.empty}><Text style={styles.emptyTitle}>Queue is clear</Text><Text style={styles.muted}>There are no pending records available to this reviewer.</Text></View> : null}

      {items.map(item => {
        const r = item.record || {};
        const title = r.canonical_name || r.title || r.sign_name || r.test_name || r.breed_name || r.disease_key || LABELS[item.entity_table];
        return <View key={item.entity_id} style={styles.card}>
          <View style={styles.cardTop}><Text style={styles.kind}>{LABELS[item.entity_table] || item.entity_table}</Text><Text style={styles.pending}>PENDING</Text></View>
          <Text style={styles.cardTitle}>{title}</Text>
          {Object.entries(r).filter(([key, value]) => !['created_at','updated_at','disease_id','source_id','metadata','raw_source_record'].includes(key) && value != null && value !== '').slice(0, 14).map(([key, value]) =>
            <View key={key} style={styles.field}><Text style={styles.fieldLabel}>{key.replace(/_/g, ' ').toUpperCase()}</Text><Text selectable style={styles.fieldValue}>{pretty(value)}</Text></View>
          )}
          {r.source_id ? <Text style={styles.source}>SOURCE RECORD LINKED · {String(r.source_id).slice(0, 8)}…</Text> : <Text style={styles.warning}>No source record linked on this row. Verify provenance before approval.</Text>}
          <Text style={styles.rationaleLabel}>REVIEW RATIONALE (MINIMUM 20 CHARACTERS)</Text>
          <TextInput
            value={rationales[item.entity_id] || ''}
            onChangeText={value => setRationales(prev => ({ ...prev, [item.entity_id]: value }))}
            placeholder="Explain the source assessment, scientific basis, limitations and decision…"
            placeholderTextColor={palette.textDim}
            multiline
            textAlignVertical="top"
            style={styles.input}
          />
          <View style={styles.actions}>
            <Pressable disabled={!!busyId} onPress={() => decide(item, 'rejected')} style={[styles.button, styles.reject, !!busyId && styles.disabled]}><Text style={styles.rejectText}>{busyId === item.entity_id ? 'SAVING…' : 'REJECT'}</Text></Pressable>
            <Pressable disabled={!!busyId} onPress={() => decide(item, 'approved')} style={[styles.button, styles.approve, !!busyId && styles.disabled]}><Text style={styles.approveText}>{busyId === item.entity_id ? 'SAVING…' : 'APPROVE'}</Text></Pressable>
          </View>
        </View>;
      })}
      <View style={{ marginTop: 22, marginBottom: 12 }}>
        <Text style={styles.title}>Extracted Evidence Candidates</Text>
        <Text style={styles.subtitle}>Verbatim source passages awaiting expert adjudication. Accepting a candidate does not publish it as verified knowledge.</Text>
      </View>
      {candidates.map(item => (
        <View key={item.candidate_id} style={styles.card}>
          <View style={styles.cardTop}><Text style={styles.kind}>{String(item.candidate_type || 'candidate').replace(/_/g, ' ').toUpperCase()}</Text><Text style={styles.pending}>PENDING</Text></View>
          <Text style={styles.cardTitle}>{item.disease?.canonical_name || 'Disease evidence'}</Text>
          <Text style={styles.fieldLabel}>EXTRACTED CLAIM</Text>
          <Text selectable style={styles.fieldValue}>{item.claim_text}</Text>
          <Text style={[styles.fieldLabel,{marginTop:12}]}>SOURCE / LOCATOR</Text>
          <Text selectable style={styles.fieldValue}>{item.source?.source_name || 'Source record'} · {item.source_locator || 'Section not recorded'}</Text>
          <Text selectable style={styles.source}>{item.source?.source_url || 'Source URL unavailable'}</Text>
          <Text style={styles.fieldLabel}>EXTRACTION METHOD: {item.extraction_method} · VERSION: {item.extractor_version}</Text>
          <Text style={styles.fieldLabel}>HEURISTIC SCORE: {item.extraction_confidence ?? 'Not supplied'} (NOT PROBABILITY)</Text>
          <Text style={styles.rationaleLabel}>REVIEW RATIONALE (MINIMUM 20 CHARACTERS)</Text>
          <TextInput value={candidateRationales[item.candidate_id] || ''} onChangeText={value => setCandidateRationales(prev => ({...prev,[item.candidate_id]:value}))} placeholder="Assess exact wording, source context, scope and limitations…" placeholderTextColor={palette.textDim} multiline textAlignVertical="top" style={styles.input}/>
          <View style={styles.actions}>
            <Pressable disabled={!!busyId} onPress={() => decideCandidate(item,'rejected')} style={[styles.button,styles.reject]}><Text style={styles.rejectText}>REJECT</Text></Pressable>
            <Pressable disabled={!!busyId} onPress={() => decideCandidate(item,'needs_clarification')} style={[styles.button,styles.reject]}><Text style={styles.rejectText}>CLARIFY</Text></Pressable>
          </View>
          <View style={styles.actions}>
            <Pressable disabled={!!busyId} onPress={() => decideCandidate(item,'duplicate')} style={[styles.button,styles.reject]}><Text style={styles.rejectText}>DUPLICATE</Text></Pressable>
            <Pressable disabled={!!busyId} onPress={() => decideCandidate(item,'accepted')} style={[styles.button,styles.approve]}><Text style={styles.approveText}>ACCEPT CANDIDATE</Text></Pressable>
          </View>
        </View>
      ))}
      <View style={{ marginTop: 22, marginBottom: 12 }}>
        <Text style={styles.title}>Accepted Candidates · Promotion Gate</Text>
        <Text style={styles.subtitle}>Accepted extraction candidates can be mapped into pending canonical records. Host and epidemiology candidates remain blocked until structured taxon adjudication is available.</Text>
      </View>
      {acceptedCandidates.map(item => (
        <View key={item.candidate_id} style={styles.card}>
          <View style={styles.cardTop}><Text style={styles.kind}>{String(item.candidate_type || 'candidate').replace(/_/g, ' ').toUpperCase()}</Text><Text style={styles.pending}>ACCEPTED · NOT VERIFIED</Text></View>
          <Text style={styles.cardTitle}>{item.disease?.canonical_name || 'Disease evidence'}</Text>
          <Text style={styles.fieldValue}>{item.claim_text}</Text>
          <Text style={styles.source}>{item.source?.source_name || 'Source record'} · {item.source_locator || 'Locator unavailable'}</Text>
          {item.candidate_type === 'management_guidance' ? <>
            <Text style={styles.rationaleLabel}>GUIDANCE TYPE</Text>
            <TextInput value={promotionTypes[item.candidate_id] || ''} onChangeText={value => setPromotionTypes(prev => ({...prev,[item.candidate_id]:value.toLowerCase().replace(/\\s/g,'_')}))} placeholder="e.g. biosecurity" placeholderTextColor={palette.textDim} autoCapitalize="none" style={[styles.input,{minHeight:46}]}/>
          </> : null}
          <Pressable disabled={!!busyId || !['clinical_sign','diagnostic_test','management_guidance'].includes(item.candidate_type)} onPress={() => promoteCandidate(item)} style={[styles.button,styles.approve,{marginTop:12},!!busyId && styles.disabled]}>
            <Text style={styles.approveText}>{busyId === item.candidate_id ? 'PROMOTING…' : 'CREATE PENDING CANONICAL RECORD'}</Text>
          </Pressable>
        </View>
      ))}
      <Text style={styles.footer}>Approval is a scientific governance action, not an automated diagnosis. Review the primary source, exact claim, species applicability, jurisdiction and evidence limitations before deciding. All decisions are attributable and audited.</Text>
    </ScrollView>
  </View>;
}

function makeStyles(p: any) {
  return StyleSheet.create({
    screen:{flex:1,backgroundColor:p.background||p.obsidian}, content:{padding:18,paddingBottom:44},
    header:{paddingTop:18,paddingBottom:20}, eyebrow:{color:p.neon,fontSize:10,fontWeight:'900',letterSpacing:2},
    title:{color:p.text,fontSize:27,fontWeight:'900',marginTop:8}, subtitle:{color:p.textDim,fontSize:13,lineHeight:20,marginTop:8},
    reviewer:{backgroundColor:p.card||'#151c20',borderColor:p.neon,borderWidth:1,borderRadius:14,padding:14,marginBottom:14},
    reviewerLabel:{color:p.neon,fontSize:9,fontWeight:'900',letterSpacing:1.5}, reviewerName:{color:p.text,fontWeight:'800',fontSize:16,marginTop:5}, muted:{color:p.textDim,fontSize:12,lineHeight:18},
    notice:{padding:14,borderRadius:14,backgroundColor:'#321d1d',borderWidth:1,borderColor:'#8b4242',marginBottom:14}, noticeTitle:{color:'#ffb6b6',fontWeight:'900',marginBottom:5}, noticeText:{color:'#f5dede',fontSize:13,lineHeight:19}, retry:{marginTop:12,alignSelf:'flex-start',paddingVertical:8,paddingHorizontal:14,backgroundColor:'#5a2929',borderRadius:8}, retryText:{color:'#fff',fontWeight:'900',fontSize:11},
    stats:{flexDirection:'row',alignItems:'center',gap:14,padding:15,borderRadius:14,backgroundColor:p.card||'#151c20',marginBottom:16}, statNumber:{fontSize:32,fontWeight:'900',color:p.neon}, statTitle:{color:p.text,fontWeight:'800',fontSize:14},
    empty:{padding:22,backgroundColor:p.card||'#151c20',borderRadius:14,alignItems:'center'}, emptyTitle:{fontSize:17,fontWeight:'900',color:p.text,marginBottom:5},
    card:{backgroundColor:p.card||'#151c20',borderRadius:16,borderWidth:1,borderColor:p.border,padding:15,marginBottom:14},
    cardTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}, kind:{color:p.neon,fontSize:10,fontWeight:'900',letterSpacing:1}, pending:{color:'#e6b65c',fontSize:9,fontWeight:'900'},
    cardTitle:{color:p.text,fontSize:19,fontWeight:'900',marginTop:10,marginBottom:12},
    field:{paddingVertical:7,borderTopWidth:1,borderTopColor:p.border}, fieldLabel:{color:p.textDim,fontSize:9,fontWeight:'800',letterSpacing:.6}, fieldValue:{color:p.text,fontSize:12,lineHeight:18,marginTop:3},
    source:{color:p.neon,fontSize:10,fontWeight:'800',marginTop:10}, warning:{color:'#e6b65c',fontSize:11,marginTop:10,lineHeight:16},
    rationaleLabel:{color:p.textDim,fontSize:9,fontWeight:'900',marginTop:16,marginBottom:7,letterSpacing:.5}, input:{minHeight:100,borderWidth:1,borderColor:p.border,borderRadius:10,padding:11,color:p.text,fontSize:13,backgroundColor:p.obsidian||'#090d0f'},
    actions:{flexDirection:'row',gap:10,marginTop:12}, button:{flex:1,padding:13,borderRadius:10,alignItems:'center'}, reject:{backgroundColor:'#4b2525'}, approve:{backgroundColor:p.neon}, rejectText:{color:'#ffdada',fontWeight:'900',fontSize:11}, approveText:{color:'#06110b',fontWeight:'900',fontSize:11}, disabled:{opacity:.5},
    footer:{color:p.textDim,fontSize:11,lineHeight:17,marginTop:8,paddingHorizontal:4},
  });
}
