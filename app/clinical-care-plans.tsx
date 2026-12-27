import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from 'src/api/supabase';

const API = 'https://gaia-api-xuly.onrender.com';

export default function ClinicalCarePlans() {
  const router = useRouter();
  const params = useLocalSearchParams<{ patientId?: string }>();
  const patientId = String(params.patientId || '');
  const staffMode = Boolean(patientId);
  const [plans, setPlans] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [context, setContext] = useState('');
  const [goal, setGoal] = useState('');
  const [instruction, setInstruction] = useState('');
  const [reviewDate, setReviewDate] = useState('');
  const [responseNote, setResponseNote] = useState('');

  const request = async (path: string, method = 'GET', body?: any) => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error('Session expired. Sign in again.');
    const res = await fetch(API + path, {
      method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(payload.detail || 'Request failed (' + res.status + ')');
    return payload;
  };

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const result = staffMode
        ? await request('/clinical/staff/patients/' + encodeURIComponent(patientId) + '/care-plans')
        : await request('/clinical/care-plans');
      setPlans(result.care_plans || []);
    } catch (e: any) {
      Alert.alert('Care plans unavailable', e.message || 'Could not load care plans.');
    } finally { setBusy(false); }
  }, [patientId, staffMode]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const createPlan = async () => {
    if (title.trim().length < 3 || !goal.trim() || !instruction.trim()) {
      Alert.alert('Incomplete plan', 'Enter a title, at least one goal and one intervention.');
      return;
    }
    setSaving(true);
    try {
      const result = await request('/clinical/staff/care-plans', 'POST', {
        patient_user_id: patientId, title: title.trim(), clinical_context: context.trim(),
        goals: [goal.trim()],
        interventions: [{ type: 'nutrition', instruction: instruction.trim(), frequency: 'As agreed with patient' }],
        review_date: reviewDate.trim() || null,
      });
      setTitle(''); setContext(''); setGoal(''); setInstruction(''); setReviewDate('');
      await load();
      Alert.alert('Draft created', 'Review the draft below. Submit it only after confirming the contents with the patient.');
    } catch (e: any) { Alert.alert('Could not create care plan', e.message || 'Try again.'); }
    finally { setSaving(false); }
  };

  const staffAction = async (id: string, action: 'submit' | 'activate' | 'complete') => {
    setSaving(true);
    try { await request('/clinical/staff/care-plans/' + id + '/' + action, 'POST'); await load(); }
    catch (e: any) { Alert.alert('Action unavailable', e.message || 'Try again.'); }
    finally { setSaving(false); }
  };

  const patientAction = async (id: string, action: 'accept' | 'request_changes') => {
    if (action === 'request_changes' && responseNote.trim().length < 5) {
      Alert.alert('More detail required', 'Explain the changes you want in at least five characters.');
      return;
    }
    setSaving(true);
    try { await request('/clinical/care-plans/' + id + '/response', 'POST', { action, note: responseNote.trim() }); setResponseNote(''); await load(); }
    catch (e: any) { Alert.alert('Response not saved', e.message || 'Try again.'); }
    finally { setSaving(false); }
  };

  const statusColor = (s: string) => s === 'active' ? '#00d68f' : s === 'pending_patient' ? '#f4bd50' : s === 'change_requested' ? '#ff9b54' : s === 'completed' ? '#8aa0ad' : '#aab7b0';

  return <View style={styles.screen}>
    <View style={styles.header}>
      <Pressable onPress={() => router.back()}><Text style={styles.back}>‹ Back</Text></Pressable>
      <Text style={styles.eyebrow}>DARKMOORAI • DR. VINC</Text>
      <Text style={styles.title}>{staffMode ? 'Care Plan Authoring' : 'My Care Plans'}</Text>
      <Text style={styles.sub}>{staffMode ? 'Clinician-authored plans require patient acceptance and clinician activation.' : 'Review plans submitted by your care team. A plan is not active until your clinician activates it.'}</Text>
    </View>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={busy} onRefresh={load} tintColor="#00e89a" />}>
      {staffMode ? <View style={styles.card}>
        <Text style={styles.section}>CREATE CLINICIAN DRAFT</Text>
        <TextInput value={title} onChangeText={setTitle} placeholder="Plan title" placeholderTextColor="#788a82" style={styles.input} />
        <TextInput value={context} onChangeText={setContext} placeholder="Clinical context (optional)" placeholderTextColor="#788a82" multiline style={[styles.input,styles.multiline]} />
        <TextInput value={goal} onChangeText={setGoal} placeholder="Patient goal" placeholderTextColor="#788a82" multiline style={styles.input} />
        <TextInput value={instruction} onChangeText={setInstruction} placeholder="Nutrition intervention / instruction" placeholderTextColor="#788a82" multiline style={[styles.input,styles.multiline]} />
        <TextInput value={reviewDate} onChangeText={setReviewDate} placeholder="Review date YYYY-MM-DD (optional)" placeholderTextColor="#788a82" style={styles.input} />
        <Pressable disabled={saving} onPress={createPlan} style={styles.cta}>{saving ? <ActivityIndicator color="#04120c" /> : <Text style={styles.ctaText}>CREATE DRAFT</Text>}</Pressable>
        <Text style={styles.disclaimer}>Only qualified, authorized clinicians should create or approve clinical plans. AI-generated suggestions are not clinician-approved care.</Text>
      </View> : null}

      <Text style={styles.section}>{staffMode ? 'PATIENT PLAN HISTORY' : 'YOUR PLANS'} ({plans.length})</Text>
      {!plans.length && !busy ? <View style={styles.card}><Text style={styles.muted}>No care plans have been recorded.</Text></View> : null}
      {plans.map(plan => <View key={plan.id} style={styles.card}>
        <View style={styles.row}><Text style={styles.planTitle}>{plan.title}</Text><Text style={[styles.status,{color:statusColor(plan.status)}]}>{String(plan.status).replaceAll('_',' ').toUpperCase()}</Text></View>
        {plan.clinical_context ? <Text style={styles.muted}>{plan.clinical_context}</Text> : null}
        <Text style={styles.subhead}>GOALS</Text>
        {(plan.goals || []).map((g: string, i: number) => <Text key={i} style={styles.body}>• {g}</Text>)}
        <Text style={styles.subhead}>INTERVENTIONS</Text>
        {(plan.interventions || []).map((v: any, i: number) => <Text key={i} style={styles.body}>• {v.instruction}{v.frequency ? ' — ' + v.frequency : ''}</Text>)}
        {plan.review_date ? <Text style={styles.muted}>Review date: {plan.review_date}</Text> : null}
        {plan.patient_response_note ? <Text style={styles.muted}>Patient response: {plan.patient_response_note}</Text> : null}
        <Text style={styles.muted}>Version {plan.version} · Updated {plan.updated_at ? new Date(plan.updated_at).toLocaleString() : '—'}</Text>
        {!staffMode && plan.status === 'pending_patient' ? <>
          <TextInput value={responseNote} onChangeText={setResponseNote} placeholder="Optional response / requested changes" placeholderTextColor="#788a82" style={styles.input} multiline />
          <View style={styles.row}>
            <Pressable disabled={saving} onPress={() => patientAction(plan.id,'accept')} style={styles.smallCta}><Text style={styles.ctaText}>ACCEPT PLAN</Text></Pressable>
            <Pressable disabled={saving} onPress={() => patientAction(plan.id,'request_changes')} style={styles.secondary}><Text style={styles.secondaryText}>REQUEST CHANGES</Text></Pressable>
          </View>
        </> : null}
        {staffMode && plan.status === 'draft' ? <Pressable disabled={saving} onPress={() => staffAction(plan.id,'submit')} style={styles.cta}><Text style={styles.ctaText}>SUBMIT FOR PATIENT ACCEPTANCE</Text></Pressable> : null}
        {staffMode && plan.status === 'accepted' ? <Pressable disabled={saving} onPress={() => staffAction(plan.id,'activate')} style={styles.cta}><Text style={styles.ctaText}>CLINICIAN ACTIVATE</Text></Pressable> : null}
        {staffMode && plan.status === 'active' ? <>
          <Pressable onPress={() => router.push({ pathname: '/clinical-adherence' as any, params: { patientId, planId: plan.id } })} style={styles.cta}><Text style={styles.ctaText}>SCHEDULE ADHERENCE TASKS</Text></Pressable>
          <Pressable disabled={saving} onPress={() => staffAction(plan.id,'complete')} style={styles.secondary}><Text style={styles.secondaryText}>MARK COMPLETED</Text></Pressable>
        </> : null}
        {!staffMode && plan.status === 'active' ? <Pressable onPress={() => router.push('/clinical-adherence' as any)} style={styles.cta}><Text style={styles.ctaText}>VIEW TODAY’S CARE TASKS</Text></Pressable> : null}
      </View>)}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
 screen:{flex:1,backgroundColor:'#07100e'},header:{padding:20,paddingTop:18},back:{color:'#00e89a',fontWeight:'900',marginBottom:14},eyebrow:{color:'#00e89a',fontSize:10,fontWeight:'900',letterSpacing:2},title:{color:'#f2f8f5',fontSize:25,fontWeight:'900',marginTop:7},sub:{color:'#9aa9a1',fontSize:12,lineHeight:18,marginTop:6},content:{padding:16,paddingBottom:50},card:{backgroundColor:'#101a17',borderWidth:1,borderColor:'#263a32',borderRadius:14,padding:14,marginBottom:12},section:{color:'#d9f8e9',fontSize:11,fontWeight:'900',letterSpacing:1.2,marginBottom:12},input:{backgroundColor:'#0a1410',borderColor:'#2a4036',borderWidth:1,borderRadius:9,padding:12,color:'#f4faf6',marginBottom:9,fontSize:13},multiline:{minHeight:65,textAlignVertical:'top'},cta:{backgroundColor:'#00e89a',padding:14,borderRadius:10,alignItems:'center',marginTop:7},ctaText:{color:'#04120c',fontWeight:'900',fontSize:10,letterSpacing:.5},smallCta:{flex:1,backgroundColor:'#00e89a',padding:12,borderRadius:9,alignItems:'center'},secondary:{borderWidth:1,borderColor:'#537166',padding:12,borderRadius:9,alignItems:'center',marginTop:8},secondaryText:{color:'#c7d8cf',fontWeight:'900',fontSize:10},row:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8,marginTop:8},planTitle:{color:'#f2f8f5',fontSize:15,fontWeight:'900',flex:1},status:{fontSize:9,fontWeight:'900'},subhead:{color:'#00e89a',fontSize:9,fontWeight:'900',letterSpacing:1,marginTop:13,marginBottom:4},body:{color:'#d5e1da',fontSize:12,lineHeight:18,marginTop:3},muted:{color:'#91a198',fontSize:10,lineHeight:16,marginTop:7},disclaimer:{color:'#82948a',fontSize:9,lineHeight:15,marginTop:10}
});
