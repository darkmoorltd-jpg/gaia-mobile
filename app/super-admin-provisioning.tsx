import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from 'src/api/supabase';
import { useAuth } from 'src/store/auth';
import { useTheme } from 'src/theme';

const REVIEWER_EMAIL = 'Tjgguy12@gmail.com';
const DEFAULT_REASON = 'Independent reviewer for GAIA Nigeria Phase 1 identity configuration, legal-policy review and approval governance.';

export default function SuperAdminProvisioning() {
  const router = useRouter();
  const { palette: p } = useTheme();
  const styles = useMemo(() => makeStyles(p), [p]);
  const user = useAuth((s: any) => s.user);
  const [email, setEmail] = useState(REVIEWER_EMAIL);
  const [reason, setReason] = useState(DEFAULT_REASON);
  const [requests, setRequests] = useState<any[]>([]);
  const [selectedRequest, setSelectedRequest] = useState<any>(null);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [attestation, setAttestation] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');

  const loadRequests = useCallback(async () => {
    if (!user?.id) return;
    setLoadingRequests(true);
    try {
      const { data, error } = await supabase.rpc('identity_super_admin_my_provisioning_requests');
      if (error) throw error;
      const rows = Array.isArray(data) ? data : [];
      setRequests(rows);
      setSelectedRequest((current: any) => current ? (rows.find((r: any) => r.id === current.id) || null) : (rows.find((r: any) => r.is_target && r.status === 'pending') || null));
    } catch (e: any) { Alert.alert('Inbox unavailable', e?.message || 'Could not load provisioning requests.'); }
    finally { setLoadingRequests(false); }
  }, [user?.id]);

  useEffect(() => { loadRequests(); }, [loadRequests]);

  const createRequest = async () => {
    if (!user?.id) return Alert.alert('Sign in required', 'Sign in to GAIA before requesting an appointment.');
    if (reason.trim().length < 20) return Alert.alert('Reason required', 'Provide at least 20 characters explaining the appointment.');
    setBusy(true); setResult('');
    try {
      const { data, error } = await supabase.rpc('identity_super_admin_request_provisioning', {
        p_email: email.trim(), p_reason: reason.trim(),
      });
      if (error) throw error;
      setResult('Request created for ' + email.trim() + '. The named account will see it automatically in its provisioning inbox after signing in. No role has been granted yet.');
      await loadRequests();
      Alert.alert('Request created', 'The request is now available in the named reviewer account inbox. No request UUID needs to be shared.');
    } catch (e: any) { Alert.alert('Request blocked', e?.message || 'Could not create provisioning request.'); }
    finally { setBusy(false); }
  };

  const acceptRequest = async () => {
    if (!selectedRequest?.id || !selectedRequest.is_target || selectedRequest.status !== 'pending') return Alert.alert('Select a pending request', 'Only a pending request addressed to this signed-in account can be accepted.');
    if (attestation.trim().length < 40) return Alert.alert('Independence statement required', 'The named reviewer must provide an independence attestation of at least 40 characters.');
    setBusy(true); setResult('');
    try {
      const { data, error } = await supabase.rpc('identity_super_admin_accept_provisioning', {
        p_request_id: selectedRequest.id, p_independence_attestation: attestation.trim(),
      });
      if (error) throw error;
      setResult('Appointment accepted. The authenticated account has been granted the Super Admin role and the event has been audited.');
      await loadRequests();
      Alert.alert('Appointment accepted', 'The database confirmed the role grant for this signed-in account.');
    } catch (e: any) { Alert.alert('Acceptance blocked', e?.message || 'Could not accept this request.'); }
    finally { setBusy(false); }
  };

  const rejectRequest = async () => {
    if (!selectedRequest?.id || !selectedRequest.is_target || selectedRequest.status !== 'pending') return Alert.alert('Select a pending request', 'Only a pending request addressed to this signed-in account can be rejected.');
    if (rejectReason.trim().length < 10) return Alert.alert('Reason required', 'Provide at least 10 characters explaining the rejection.');
    setBusy(true); setResult('');
    try {
      const { data, error } = await supabase.rpc('identity_super_admin_reject_provisioning', {
        p_request_id: selectedRequest.id, p_reason: rejectReason.trim(),
      });
      if (error) throw error;
      setResult('Request rejected. The decision has been recorded in the audit log.');
      await loadRequests();
      Alert.alert('Request rejected', 'The pending appointment was rejected by the signed-in target account.');
    } catch (e: any) { Alert.alert('Rejection blocked', e?.message || 'Could not reject this request.'); }
    finally { setBusy(false); }
  };

  return <View style={styles.root}>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Pressable onPress={() => router.back()}><Text style={styles.back}>‹  BACK</Text></Pressable>
      <Text style={styles.eyebrow}>GAIA · ACCESS GOVERNANCE</Text>
      <Text style={styles.title}>Super Admin Provisioning</Text>
      <Text style={styles.subtitle}>Two-party appointment. The requester cannot grant the target's role. Only the named target can accept or reject while signed into their own account.</Text>
      <View style={styles.identity}><Text style={styles.label}>CURRENTLY SIGNED-IN ACCOUNT</Text><Text style={styles.value}>{user?.email || 'No authenticated account'}</Text></View>

      <View style={styles.card}>
        <Text style={styles.section}>1 · REQUEST AN APPOINTMENT</Text>
        <Text style={styles.helper}>Available only to an existing active Super Admin. The database verifies this; hiding or showing this form is not an authorization control.</Text>
        <Text style={styles.field}>TARGET GAIA ACCOUNT EMAIL</Text>
        <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" style={styles.input} placeholder="reviewer@example.com" placeholderTextColor={p.textMuted} />
        <Text style={styles.field}>APPOINTMENT REASON</Text>
        <TextInput value={reason} onChangeText={setReason} multiline style={[styles.input, styles.multiline]} placeholderTextColor={p.textMuted} />
        <Pressable disabled={busy} onPress={createRequest} style={[styles.primary, busy && styles.disabled]}><Text style={styles.primaryText}>CREATE AUDITED REQUEST</Text></Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.section}>2 · EMAIL-BASED PROVISIONING INBOX</Text>
        <Text style={styles.helper}>Requests addressed to the email of the currently signed-in account appear here automatically. No request ID needs to be copied or shared.</Text>
        <Pressable disabled={loadingRequests || busy} onPress={loadRequests} style={styles.refresh}><Text style={styles.refreshText}>{loadingRequests ? 'LOADING INBOX…' : 'REFRESH INBOX'}</Text></Pressable>
        {requests.length === 0 ? <Text style={styles.empty}>No provisioning requests are associated with this account.</Text> : requests.map((item) => (
          <Pressable key={item.id} onPress={() => setSelectedRequest(item)} style={[styles.requestItem, selectedRequest?.id === item.id && styles.requestSelected]}>
            <View style={styles.requestHeader}><Text style={styles.requestStatus}>{String(item.status).toUpperCase()}</Text><Text style={styles.requestDate}>{new Date(item.requested_at).toLocaleDateString()}</Text></View>
            <Text style={styles.requestCounterparty}>{item.is_target ? 'Requested by ' : 'Invited account '}{item.counterparty_email || 'GAIA account'}</Text>
            <Text style={styles.helper}>{item.reason}</Text>
            {selectedRequest?.id === item.id ? <Text style={styles.selectedLabel}>SELECTED</Text> : null}
          </Pressable>
        ))}
        {selectedRequest?.is_target && selectedRequest.status === 'pending' ? <>
          <Text style={styles.field}>INDEPENDENCE ATTESTATION (MINIMUM 40 CHARACTERS)</Text>
          <TextInput value={attestation} onChangeText={setAttestation} multiline style={[styles.input, styles.multiline]} placeholder="I confirm that I am an independent reviewer and do not operate or control the requester's account..." placeholderTextColor={p.textMuted} />
          <Pressable disabled={busy} onPress={acceptRequest} style={[styles.primary, busy && styles.disabled]}><Text style={styles.primaryText}>ACCEPT & GRANT MY ACCOUNT SUPER ADMIN</Text></Pressable>
          <Text style={[styles.field, { marginTop: 20 }]}>REJECTION REASON</Text>
          <TextInput value={rejectReason} onChangeText={setRejectReason} multiline style={[styles.input, styles.multiline]} placeholder="Explain why you are declining this appointment." placeholderTextColor={p.textMuted} />
          <Pressable disabled={busy} onPress={rejectRequest} style={[styles.reject, busy && styles.disabled]}><Text style={styles.rejectText}>REJECT REQUEST</Text></Pressable>
        </> : <Text style={styles.helper}>Select a pending request addressed to this account to review it.</Text>}
      </View>
      {result ? <View style={styles.notice}><Text style={styles.noticeText}>{result}</Text></View> : null}
      <View style={styles.warning}><Text style={styles.warningTitle}>Governance boundary</Text><Text style={styles.helper}>An attestation is a recorded declaration, not technical proof that two accounts belong to different people. Confirm the reviewer's independence outside the app. No request is auto-approved, and no Nigeria registration configuration is activated by this workflow.</Text></View>
    </ScrollView>
    {busy ? <View style={styles.busy}><ActivityIndicator color={p.neon} /></View> : null}
  </View>;
}

const makeStyles = (p: any) => StyleSheet.create({
  root:{flex:1,backgroundColor:p.obsidian},content:{padding:18,paddingTop:58,paddingBottom:48},
  back:{color:p.textMuted,fontSize:13,fontWeight:'800',marginBottom:18},eyebrow:{color:p.neon,fontSize:10,fontWeight:'900',letterSpacing:2},
  title:{color:p.text,fontSize:28,fontWeight:'900',marginTop:8},subtitle:{color:p.textMuted,fontSize:12,lineHeight:18,marginTop:8,marginBottom:18},
  identity:{padding:14,borderRadius:12,borderWidth:1,borderColor:p.border,backgroundColor:p.surface,marginBottom:14},
  label:{color:p.textMuted,fontSize:9,fontWeight:'900',letterSpacing:1.1},value:{color:p.text,fontSize:13,fontWeight:'800',marginTop:6},
  card:{padding:15,borderRadius:15,borderWidth:1,borderColor:p.border,backgroundColor:p.surface,marginBottom:14},
  section:{color:p.neon,fontSize:11,fontWeight:'900',letterSpacing:1.2},helper:{color:p.textMuted,fontSize:10,lineHeight:16,marginTop:8},
  field:{color:p.textMuted,fontSize:9,fontWeight:'900',letterSpacing:1,marginTop:14,marginBottom:6},
  input:{backgroundColor:p.obsidian,color:p.text,borderColor:p.border,borderWidth:1,borderRadius:9,padding:12,fontSize:12},
  multiline:{minHeight:76,textAlignVertical:'top'},primary:{backgroundColor:p.neon,borderRadius:10,padding:14,alignItems:'center',marginTop:14},
  primaryText:{color:'#06120c',fontSize:10,fontWeight:'900',letterSpacing:.7},disabled:{opacity:.5},
  reject:{borderColor:'#ff6878',borderWidth:1,borderRadius:10,padding:13,alignItems:'center',marginTop:10},
  rejectText:{color:'#ff6878',fontSize:10,fontWeight:'900'},requestBox:{marginTop:14,padding:12,borderRadius:10,backgroundColor:p.obsidian,borderWidth:1,borderColor:p.neon+'66'},
  uuid:{color:p.neon,fontSize:12,fontWeight:'800',marginTop:8},notice:{padding:13,borderRadius:10,backgroundColor:p.neon+'14',borderWidth:1,borderColor:p.neon+'66',marginBottom:14},
  refresh:{padding:10,borderRadius:9,borderWidth:1,borderColor:p.border,alignItems:'center',marginTop:12},refreshText:{color:p.neon,fontSize:10,fontWeight:'900'},empty:{color:p.textMuted,fontSize:11,marginTop:14},
  requestItem:{padding:12,borderRadius:10,borderWidth:1,borderColor:p.border,marginTop:10},requestSelected:{borderColor:p.neon,backgroundColor:p.neon+'10'},requestHeader:{flexDirection:'row',justifyContent:'space-between'},requestStatus:{color:p.neon,fontSize:9,fontWeight:'900'},requestDate:{color:p.textMuted,fontSize:9},requestCounterparty:{color:p.text,fontSize:11,fontWeight:'800',marginTop:7},selectedLabel:{color:p.neon,fontSize:9,fontWeight:'900',marginTop:8},
  noticeText:{color:p.text,fontSize:11,lineHeight:17},warning:{padding:13,borderRadius:11,borderWidth:1,borderColor:'#f5b94266',backgroundColor:'#f5b94212'},
  warningTitle:{color:'#f5b942',fontSize:10,fontWeight:'900',marginBottom:5},busy:{position:'absolute',top:55,right:18,padding:9,borderRadius:20,backgroundColor:p.surface},
});
