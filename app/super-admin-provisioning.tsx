import React, { useMemo, useState } from 'react';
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
  const [requestId, setRequestId] = useState('');
  const [attestation, setAttestation] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');

  const createRequest = async () => {
    if (!user?.id) return Alert.alert('Sign in required', 'Sign in to GAIA before requesting an appointment.');
    if (reason.trim().length < 20) return Alert.alert('Reason required', 'Provide at least 20 characters explaining the appointment.');
    setBusy(true); setResult('');
    try {
      const { data, error } = await supabase.rpc('identity_super_admin_request_provisioning', {
        p_email: email.trim(), p_reason: reason.trim(),
      });
      if (error) throw error;
      const id = String(data || '');
      setRequestId(id);
      setResult('Request created. No role has been granted. The named reviewer must sign in to their own GAIA account and accept this request.');
      Alert.alert('Request created', 'Share the request ID with the named reviewer. The reviewer must accept from their own authenticated account.');
    } catch (e: any) { Alert.alert('Request blocked', e?.message || 'Could not create provisioning request.'); }
    finally { setBusy(false); }
  };

  const acceptRequest = async () => {
    if (!requestId.trim()) return Alert.alert('Request ID required', 'Enter the request UUID supplied by the requester.');
    if (attestation.trim().length < 40) return Alert.alert('Independence statement required', 'The named reviewer must provide an independence attestation of at least 40 characters.');
    setBusy(true); setResult('');
    try {
      const { data, error } = await supabase.rpc('identity_super_admin_accept_provisioning', {
        p_request_id: requestId.trim(), p_independence_attestation: attestation.trim(),
      });
      if (error) throw error;
      setResult('Appointment accepted. The authenticated account has been granted the Super Admin role and the event has been audited.');
      Alert.alert('Appointment accepted', 'The database confirmed the role grant for this signed-in account.');
    } catch (e: any) { Alert.alert('Acceptance blocked', e?.message || 'Could not accept this request.'); }
    finally { setBusy(false); }
  };

  const rejectRequest = async () => {
    if (!requestId.trim()) return Alert.alert('Request ID required', 'Enter the request UUID supplied by the requester.');
    if (rejectReason.trim().length < 10) return Alert.alert('Reason required', 'Provide at least 10 characters explaining the rejection.');
    setBusy(true); setResult('');
    try {
      const { data, error } = await supabase.rpc('identity_super_admin_reject_provisioning', {
        p_request_id: requestId.trim(), p_reason: rejectReason.trim(),
      });
      if (error) throw error;
      setResult('Request rejected. The decision has been recorded in the audit log.');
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
        {requestId ? <View style={styles.requestBox}><Text style={styles.label}>REQUEST UUID · SHARE WITH THE NAMED REVIEWER</Text><Text selectable style={styles.uuid}>{requestId}</Text></View> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.section}>2 · TARGET ACCEPTANCE OR REJECTION</Text>
        <Text style={styles.helper}>The reviewer must sign in using the exact account named in the request. A requester cannot accept on their behalf.</Text>
        <Text style={styles.field}>REQUEST UUID</Text>
        <TextInput value={requestId} onChangeText={setRequestId} autoCapitalize="none" autoCorrect={false} style={styles.input} placeholder="Paste request UUID" placeholderTextColor={p.textMuted} />
        <Text style={styles.field}>INDEPENDENCE ATTESTATION (MINIMUM 40 CHARACTERS)</Text>
        <TextInput value={attestation} onChangeText={setAttestation} multiline style={[styles.input, styles.multiline]} placeholder="I confirm that I am an independent reviewer and do not operate or control the requester's account..." placeholderTextColor={p.textMuted} />
        <Pressable disabled={busy} onPress={acceptRequest} style={[styles.primary, busy && styles.disabled]}><Text style={styles.primaryText}>ACCEPT & GRANT MY ACCOUNT SUPER ADMIN</Text></Pressable>
        <Text style={[styles.field, { marginTop: 20 }]}>REJECTION REASON</Text>
        <TextInput value={rejectReason} onChangeText={setRejectReason} multiline style={[styles.input, styles.multiline]} placeholder="Explain why you are declining this appointment." placeholderTextColor={p.textMuted} />
        <Pressable disabled={busy} onPress={rejectRequest} style={[styles.reject, busy && styles.disabled]}><Text style={styles.rejectText}>REJECT REQUEST</Text></Pressable>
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
  noticeText:{color:p.text,fontSize:11,lineHeight:17},warning:{padding:13,borderRadius:11,borderWidth:1,borderColor:'#f5b94266',backgroundColor:'#f5b94212'},
  warningTitle:{color:'#f5b942',fontSize:10,fontWeight:'900',marginBottom:5},busy:{position:'absolute',top:55,right:18,padding:9,borderRadius:20,backgroundColor:p.surface},
});
