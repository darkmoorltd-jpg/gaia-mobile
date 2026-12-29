import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTheme } from 'src/theme';
import { supabase } from 'src/api/supabase';

const API = (process.env.EXPO_PUBLIC_GAIA_API_URL || 'https://gaia-api-xuly.onrender.com').replace(/\/$/, '');
type CaseRow = { id: string; subject_role: string; operating_country_code?: string; residence_country_code?: string; status: string; updated_at: string };
type Country = { code: string; name: string };

export default function AdminIdentityReview() {
  const router = useRouter();
  const { palette: p } = useTheme();
  const styles = useMemo(() => makeStyles(p), [p]);
  const [token, setToken] = useState('');
  const [countries, setCountries] = useState<Country[]>([]);
  const [country, setCountry] = useState('NG');
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [decision, setDecision] = useState<'approved' | 'rejected' | null>(null);
  const [tab, setTab] = useState<'queue' | 'assignments'>('queue');
  const [assignmentRows, setAssignmentRows] = useState<any[]>([]);
  const [assignmentEvents, setAssignmentEvents] = useState<any[]>([]);
  const [targetAdminId, setTargetAdminId] = useState('');
  const [assignmentCountry, setAssignmentCountry] = useState('NG');
  const [assignmentReason, setAssignmentReason] = useState('');
  const [assignmentNotes, setAssignmentNotes] = useState('');

  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    if (!token) throw new Error('Your session is not ready. Sign in again.');
    const response = await fetch(API + path, { ...init, headers: {
      Authorization: 'Bearer ' + token, Accept: 'application/json', 'Content-Type': 'application/json', ...(init.headers || {}),
    }});
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.detail || 'Identity Admin request failed (' + response.status + ')');
    return payload;
  }, [token]);

  const loadCountries = useCallback(async () => {
    const { data, error } = await supabase.from('countries').select('code,name').order('name');
    if (error) throw error;
    setCountries((data || []) as Country[]);
  }, []);

  const loadQueue = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const payload = await request('/identity/review/queue?role=admin&country_code=' + encodeURIComponent(country));
      setCases(payload.cases || []);
    } catch (e: any) { Alert.alert('Queue unavailable', e.message); setCases([]); }
    finally { setLoading(false); }
  }, [token, country, request]);

  const loadAssignments = useCallback(async () => {
    try {
      const [assignments, history] = await Promise.all([
        request('/identity/admin/assignments'),
        request('/identity/admin/assignment-history'),
      ]);
      setAssignmentRows(assignments.assignments || []);
      setAssignmentEvents(history.events || []);
    } catch (e: any) {
      setAssignmentRows([]); setAssignmentEvents([]);
      Alert.alert('Platform Admin authorization required', e.message);
    }
  }, [request]);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      setToken(data.session?.access_token || '');
      try { await loadCountries(); } catch (e: any) { Alert.alert('Countries unavailable', e.message); }
    })();
    return () => { active = false; };
  }, [loadCountries]);

  useFocusEffect(useCallback(() => {
    if (token && tab === 'queue') loadQueue();
    if (token && tab === 'assignments') loadAssignments();
  }, [token, tab, loadQueue, loadAssignments]));

  const openCase = async (row: CaseRow) => {
    setSelected(row); setDetail(null); setBusy(true);
    try { setDetail(await request('/identity/review/cases/' + row.id + '?role=admin')); }
    catch (e: any) { Alert.alert('Case unavailable', e.message); setSelected(null); }
    finally { setBusy(false); }
  };

  const openEvidence = async (doc: any) => {
    try {
      const payload = await request('/identity/review/cases/' + selected.id + '/documents/' + doc.id + '/download-url?role=admin', { method: 'GET' });
      await Linking.openURL(payload.url);
    } catch (e: any) { Alert.alert('Evidence unavailable', e.message); }
  };

  const submitDecision = async () => {
    if (!selected || !decision) return;
    if (!/^[A-Z0-9_.-]{3,64}$/.test(reason.trim())) {
      Alert.alert('Reason required', 'Enter a reason code (3–64 characters; uppercase letters, numbers, dot, underscore or hyphen).');
      return;
    }
    setBusy(true);
    try {
      await request('/identity/admin/decisions', { method: 'POST', body: JSON.stringify({
        case_id: selected.id, decision, reason_code: reason.trim(), notes: notes.trim() || null,
      })});
      Alert.alert('Decision recorded', 'The final Admin decision has been committed to the identity audit trail.');
      setDecision(null); setReason(''); setNotes(''); setSelected(null); setDetail(null);
      await loadQueue();
    } catch (e: any) { Alert.alert('Decision blocked', e.message); }
    finally { setBusy(false); }
  };

  const renderCase = ({ item }: { item: CaseRow }) => (
    <Pressable onPress={() => openCase(item)} style={styles.card}>
      <View style={styles.rowBetween}><Text style={styles.cardTitle}>{item.subject_role.toUpperCase()} · {item.id.slice(0, 8)}</Text><Text style={styles.status}>{item.status.replace('_', ' ').toUpperCase()}</Text></View>
      <Text style={styles.muted}>{item.operating_country_code || item.residence_country_code || 'COUNTRY UNRESOLVED'} · Updated {new Date(item.updated_at).toLocaleDateString()}</Text>
      <Text style={styles.link}>OPEN CASE →</Text>
    </Pressable>
  );

  return <View style={styles.root}>
    <ScrollView contentContainerStyle={styles.page}>
      <Pressable onPress={() => router.back()}><Text style={styles.back}>‹ CONTROL PANEL</Text></Pressable>
      <Text style={styles.eyebrow}>DARKMOORAI · GLOBAL IDENTITY</Text>
      <Text style={styles.title}>Identity Admin Console</Text>
      <Text style={styles.muted}>Country-scoped review. Automated checks and reviewer recommendations never replace the Admin decision.</Text>
      <Pressable onPress={() => router.push('/global-identity-review' as any)} style={{ backgroundColor: p.neon, borderRadius: 10, padding: 13, alignItems: 'center', marginTop: 14 }}>
        <Text style={{ color: '#06120c', fontSize: 11, fontWeight: '900' }}>OPEN COMPLETE REVIEW WORKSPACE →</Text>
      </Pressable>
      <View style={styles.tabs}>
        <Pressable onPress={() => setTab('queue')} style={[styles.tab, tab === 'queue' && styles.tabActive]}><Text style={styles.tabText}>REVIEW QUEUE</Text></Pressable>
        <Pressable onPress={() => setTab('assignments')} style={[styles.tab, tab === 'assignments' && styles.tabActive]}><Text style={styles.tabText}>ADMIN ASSIGNMENTS</Text></Pressable>
      </View>
      {tab === 'queue' ? <>
        <Text style={styles.label}>JURISDICTION</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.countryStrip}>
          {countries.map(c => <Pressable key={c.code} onPress={() => setCountry(c.code)} style={[styles.countryChip, country === c.code && styles.countryActive]}><Text style={[styles.countryText, country === c.code && styles.countryTextActive]}>{c.code} · {c.name}</Text></Pressable>)}
        </ScrollView>
        <View style={styles.rowBetween}><Text style={styles.section}>Cases awaiting review</Text><Pressable onPress={loadQueue}><Text style={styles.link}>REFRESH</Text></Pressable></View>
        {loading ? <ActivityIndicator color={p.neon} /> : cases.length ? <FlatList data={cases} renderItem={renderCase} keyExtractor={x => x.id} scrollEnabled={false} /> : <View style={styles.empty}><Text style={styles.cardTitle}>No cases in this queue</Text><Text style={styles.muted}>No eligible cases were returned for {country}.</Text></View>}
      </> : <>
        <Text style={styles.section}>Grant country Admin access</Text>
        <Text style={styles.muted}>Authorization is enforced by Postgres against the caller's active super_admin role. Client email and profile metadata are not used as authority.</Text>
        <Text style={styles.label}>TARGET USER UUID</Text>
        <TextInput value={targetAdminId} onChangeText={setTargetAdminId} autoCapitalize="none" placeholder="Supabase auth user UUID" placeholderTextColor={p.textDim} style={styles.input} />
        <Text style={styles.label}>COUNTRY</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.countryStrip}>
          {countries.map(c => <Pressable key={c.code} onPress={() => setAssignmentCountry(c.code)} style={[styles.countryChip, assignmentCountry === c.code && styles.countryActive]}><Text style={[styles.countryText, assignmentCountry === c.code && styles.countryTextActive]}>{c.code} · {c.name}</Text></Pressable>)}
        </ScrollView>
        <Text style={styles.label}>REASON CODE</Text>
        <TextInput value={assignmentReason} onChangeText={setAssignmentReason} autoCapitalize="characters" placeholder="ADMIN_APPOINTMENT" placeholderTextColor={p.textDim} style={styles.input} />
        <Text style={styles.label}>NOTES</Text>
        <TextInput value={assignmentNotes} onChangeText={setAssignmentNotes} multiline placeholder="Appointment authority / context" placeholderTextColor={p.textDim} style={styles.input} />
        <Pressable disabled={busy || !targetAdminId.trim()} onPress={async () => {
          if (!/^[0-9a-f-]{36}$/i.test(targetAdminId.trim()) || !/^[A-Z0-9_.-]{3,64}$/.test(assignmentReason.trim())) { Alert.alert('Invalid assignment', 'Provide a valid auth user UUID and reason code.'); return; }
          setBusy(true);
          try {
            await request('/identity/admin/assignments', { method:'POST', body:JSON.stringify({admin_user_id:targetAdminId.trim(),country_code:assignmentCountry,reason_code:assignmentReason.trim(),notes:assignmentNotes.trim() || null}) });
            setTargetAdminId(''); setAssignmentNotes('');
            Alert.alert('Assignment granted', 'The country Admin grant and audit event were committed.');
            await loadAssignments();
          } catch(e:any) { Alert.alert('Grant denied',e.message); }
          finally { setBusy(false); }
        }} style={[styles.action,styles.approve]}><Text style={styles.actionText}>{busy ? 'PROCESSING…' : 'GRANT COUNTRY ADMIN'}</Text></Pressable>
        <Text style={styles.section}>Existing assignments</Text>
        {assignmentRows.map((a, i) => <View key={a.id || i} style={styles.card}>
          <Text style={styles.cardTitle}>{a.country_code} · {a.admin_user_id}</Text>
          <Text style={styles.muted}>{a.active ? 'ACTIVE' : 'REVOKED'} · Assigned {new Date(a.created_at).toLocaleString()}</Text>
          {a.active ? <Pressable disabled={busy} onPress={async () => {
            if (!/^[A-Z0-9_.-]{3,64}$/.test(assignmentReason.trim())) { Alert.alert('Reason required','Enter a valid reason code in the form above.'); return; }
            setBusy(true);
            try { await request('/identity/admin/assignments/revoke',{method:'POST',body:JSON.stringify({assignment_id:a.id,reason_code:assignmentReason.trim(),notes:assignmentNotes.trim() || null})}); await loadAssignments(); Alert.alert('Assignment revoked','Revocation is recorded in the append-only history.'); }
            catch(e:any){Alert.alert('Revocation denied',e.message);}
            finally{setBusy(false);}
          }} style={styles.action}><Text style={styles.link}>REVOKE ACCESS</Text></Pressable> : null}
        </View>)}
        <Text style={styles.section}>Immutable assignment history</Text>
        {assignmentEvents.map((e:any) => <View key={e.id} style={styles.timeline}><Text style={styles.cardTitle}>{e.action.toUpperCase()} · {e.country_code}</Text><Text style={styles.muted}>Target: {e.admin_user_id} · Actor: {e.actor_user_id}</Text><Text style={styles.muted}>{e.reason_code} · {new Date(e.created_at).toLocaleString()}</Text><Text style={styles.body}>{e.notes || ''}</Text></View>)}
        {!assignmentRows.length && <Text style={styles.muted}>No country Admin assignments exist yet.</Text>}
      </>}
    </ScrollView>

    <Modal visible={!!selected} animationType="slide" onRequestClose={() => { setSelected(null); setDetail(null); }}>
      <View style={styles.root}>
        <ScrollView contentContainerStyle={styles.page}>
          <Pressable onPress={() => { setSelected(null); setDetail(null); }}><Text style={styles.back}>‹ CLOSE CASE</Text></Pressable>
          {busy && !detail ? <ActivityIndicator color={p.neon} /> : null}
          {detail && <>
            <Text style={styles.eyebrow}>IDENTITY CASE</Text><Text style={styles.title}>{detail.case.id.slice(0, 12)}</Text>
            <View style={styles.card}><Text style={styles.cardTitle}>Case summary</Text><Text style={styles.muted}>Role: {detail.case.subject_role} · Status: {detail.case.status}</Text><Text style={styles.muted}>Residence: {detail.case.residence_country_code || '—'} · Nationality: {detail.case.nationality_country_code || '—'} · Operating: {detail.case.operating_country_code || '—'}</Text></View>
            <Text style={styles.section}>Evidence documents</Text>
            {(detail.documents || []).map((d: any) => <View key={d.id} style={styles.card}><Text style={styles.cardTitle}>{d.document_type.replaceAll('_', ' ').toUpperCase()}</Text><Text style={styles.muted}>{d.original_filename} · {d.status} · {d.byte_size} bytes</Text><Pressable disabled={!['scan_clean','under_review','accepted','rejected'].includes(d.status)} onPress={() => openEvidence(d)}><Text style={styles.link}>{['scan_clean','under_review','accepted','rejected'].includes(d.status) ? 'OPEN SECURE EVIDENCE ↗' : 'BLOCKED · SECURITY SCAN NOT CLEARED'}</Text></Pressable></View>)}
            <Text style={styles.section}>Verification results</Text>
            {(detail.verification_attempts || []).map((a: any) => <View key={a.id} style={styles.card}><Text style={styles.cardTitle}>{a.identity_type} · {a.status.toUpperCase()}</Text><Text style={styles.muted}>Provider: {a.provider_key} · Result: {a.result_code || '—'}</Text><Text style={styles.muted}>Evidence digest: {a.evidence_digest || '—'}</Text></View>)}
            <Text style={styles.section}>Reviewer recommendations</Text>
            {(detail.recommendations || []).map((r: any) => <View key={r.id} style={styles.card}><Text style={styles.cardTitle}>{r.recommendation.replaceAll('_', ' ').toUpperCase()}</Text><Text style={styles.muted}>Reason: {r.reason_code} · {new Date(r.created_at).toLocaleString()}</Text><Text style={styles.body}>{r.notes || 'No notes supplied.'}</Text></View>)}
            <Text style={styles.section}>Decision history & audit trail</Text>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Current decision</Text>
              <Text style={styles.muted}>{detail.case.decision_at ? detail.case.status.toUpperCase() + ' · ' + detail.case.decision_reason_code : 'No final decision recorded'}</Text>
              {detail.case.decision_notes ? <Text style={styles.body}>{detail.case.decision_notes}</Text> : null}
            </View>
            {(detail.audit_history || []).map((e: any, i: number) => <View key={i} style={styles.timeline}><Text style={styles.cardTitle}>{e.action.replaceAll('_', ' ').toUpperCase()}</Text><Text style={styles.muted}>{e.actor_type} · {new Date(e.created_at).toLocaleString()}</Text><Text style={styles.muted}>{e.from_status || '—'} → {e.to_status || '—'}</Text></View>)}
            {['manual_review','ministry_review','verification_pending'].includes(detail.case.status) && <View style={styles.card}>
              <Text style={styles.section}>Final Admin decision</Text>
              <Text style={styles.muted}>Approval is subject to server-side evidence and verification gates. Rejection requires a reason code.</Text>
              <Text style={styles.label}>REASON CODE (REQUIRED)</Text>
              <TextInput value={reason} onChangeText={setReason} autoCapitalize="characters" placeholder="e.g. IDENTITY_MISMATCH" placeholderTextColor={p.textDim} style={styles.input} />
              <Text style={styles.label}>DECISION NOTES</Text>
              <TextInput value={notes} onChangeText={setNotes} multiline placeholder="Explain the decision and cite evidence." placeholderTextColor={p.textDim} style={[styles.input, { minHeight: 90 }]} />
              <View style={styles.row}>
                <Pressable disabled={busy} onPress={() => setDecision('approved')} style={[styles.action, styles.approve]}><Text style={styles.actionText}>APPROVE</Text></Pressable>
                <Pressable disabled={busy} onPress={() => setDecision('rejected')} style={[styles.action, styles.reject]}><Text style={styles.actionText}>REJECT</Text></Pressable>
              </View>
            </View>}
          </>}
        </ScrollView>
      </View>
      <Modal transparent visible={!!decision} animationType="fade" onRequestClose={() => setDecision(null)}>
        <View style={styles.confirmBackdrop}><View style={styles.confirmCard}><Text style={styles.cardTitle}>Confirm {decision}</Text><Text style={styles.muted}>This is the final country Admin decision and will be written to the immutable audit trail.</Text><View style={styles.row}><Pressable onPress={() => setDecision(null)} style={styles.action}><Text style={styles.actionText}>CANCEL</Text></Pressable><Pressable disabled={busy} onPress={submitDecision} style={[styles.action, decision === 'approved' ? styles.approve : styles.reject]}><Text style={styles.actionText}>{busy ? 'SAVING…' : 'CONFIRM'}</Text></Pressable></View></View></View>
      </Modal>
    </Modal>
  </View>;
}

const makeStyles = (p: any) => StyleSheet.create({
  root:{flex:1,backgroundColor:p.obsidian}, page:{padding:20,paddingTop:58,paddingBottom:60}, center:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:p.obsidian}, danger:{color:p.danger,fontSize:22,fontWeight:'900'}, eyebrow:{color:p.neon,fontSize:10,fontWeight:'900',letterSpacing:2,marginTop:12}, title:{color:p.text,fontSize:29,fontWeight:'900',marginTop:8,marginBottom:8}, muted:{color:p.textMuted,fontSize:12,lineHeight:18,marginTop:4}, back:{color:p.neon,fontSize:12,fontWeight:'900',marginBottom:14}, tabs:{flexDirection:'row',gap:8,marginVertical:22}, tab:{padding:12,borderRadius:10,borderWidth:1,borderColor:p.border},tabActive:{backgroundColor:p.neonSoft,borderColor:p.neon},tabText:{color:p.text,fontSize:10,fontWeight:'900'},label:{color:p.textMuted,fontSize:10,fontWeight:'900',letterSpacing:1.4,marginTop:16,marginBottom:8},countryStrip:{maxHeight:46,marginBottom:14},countryChip:{paddingHorizontal:12,paddingVertical:10,borderRadius:20,backgroundColor:p.surface,borderWidth:1,borderColor:p.border,marginRight:8},countryActive:{borderColor:p.neon,backgroundColor:p.neonSoft},countryText:{color:p.textMuted,fontSize:11},countryTextActive:{color:p.neon,fontWeight:'900'},rowBetween:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginVertical:12},row:{flexDirection:'row',gap:10,marginTop:14},section:{color:p.text,fontSize:17,fontWeight:'900',marginTop:18,marginBottom:8},card:{backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:14,padding:15,marginBottom:10},cardTitle:{color:p.text,fontSize:13,fontWeight:'900'},status:{color:p.neon,fontSize:9,fontWeight:'900'},link:{color:p.neon,fontSize:10,fontWeight:'900',letterSpacing:1,marginTop:10},empty:{padding:20,borderRadius:14,borderWidth:1,borderColor:p.border,backgroundColor:p.surface,marginTop:10},body:{color:p.text,fontSize:12,lineHeight:18,marginTop:8},timeline:{borderLeftWidth:2,borderLeftColor:p.neon,paddingLeft:12,paddingVertical:8,marginLeft:4},input:{backgroundColor:p.surface,borderColor:p.border,borderWidth:1,borderRadius:10,color:p.text,padding:12,fontSize:13},action:{flex:1,padding:14,borderRadius:10,borderWidth:1,borderColor:p.border,alignItems:'center'},approve:{backgroundColor:p.neon,borderColor:p.neon},reject:{backgroundColor:'#a51f35',borderColor:'#a51f35'},actionText:{color:'#fff',fontSize:11,fontWeight:'900'},confirmBackdrop:{flex:1,backgroundColor:'rgba(0,0,0,0.8)',alignItems:'center',justifyContent:'center',padding:24},confirmCard:{width:'100%',backgroundColor:p.surface,borderRadius:16,padding:20,borderWidth:1,borderColor:p.border},
});
