import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from 'src/api/supabase';

const API = 'https://gaia-api-xuly.onrender.com';
const dayKey = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
};
const WEEKDAYS = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];

export default function ClinicalAdherence() {
  const router = useRouter();
  const params = useLocalSearchParams<{ patientId?: string; planId?: string }>();
  const staffMode = Boolean(params.patientId && params.planId);
  const followUpMode = String((params as any).view || '') === 'follow-up';
  const [tasks,setTasks] = useState<any[]>([]);
  const [busy,setBusy] = useState(false);
  const [saving,setSaving] = useState(false);
  const [index,setIndex] = useState('0');
  const [cadence,setCadence] = useState<'daily'|'weekly'|'once'>('daily');
  const [weekday,setWeekday] = useState(0);
  const [startsOn,setStartsOn] = useState(dayKey());
  const [endsOn,setEndsOn] = useState('');
  const [note,setNote] = useState('');

  const request = async (path:string, method='GET', body?:any) => {
    const {data} = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error('Session expired. Sign in again.');
    const res = await fetch(API+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    const payload = await res.json().catch(()=>({}));
    if (!res.ok) throw new Error(payload.detail || 'Request failed ('+res.status+')');
    return payload;
  };

  const load = useCallback(async () => {
    setBusy(true);
    try {
      if (followUpMode) {
        const result = await request('/clinical/staff/adherence/follow-up');
        setTasks(result.follow_up || []);
      } else if (staffMode) {
        const result = await request('/clinical/staff/patients/'+encodeURIComponent(String(params.patientId))+'/care-plans');
        const plan = (result.care_plans || []).find((p:any)=>p.id===String(params.planId));
        setTasks(plan ? (plan.interventions || []).map((v:any,i:number)=>({...v,index:i})) : []);
      } else {
        const result = await request('/clinical/adherence/tasks?local_date='+dayKey());
        setTasks(result.tasks || []);
      }
    } catch(e:any) { Alert.alert('Adherence unavailable',e.message || 'Could not load tasks.'); }
    finally { setBusy(false); }
  },[staffMode,followUpMode,params.patientId,params.planId]);
  useFocusEffect(useCallback(()=>{load();},[load]));

  const createTask = async (item:any) => {
    const n=Number(index);
    if (!Number.isInteger(n) || n<0 || n>=tasks.length) { Alert.alert('Invalid intervention','Choose a valid intervention index.'); return; }
    if (cadence==='weekly' && (weekday<0 || weekday>6)) return;
    if (cadence!=='once' && !endsOn.trim()) { Alert.alert('End date required','Recurring daily and weekly tasks must have a defined end date.'); return; }
    setSaving(true);
    try {
      await request('/clinical/staff/care-plans/'+encodeURIComponent(String(params.planId))+'/adherence-tasks','POST',{
        intervention_index:n,cadence,starts_on:startsOn,ends_on:endsOn.trim()||null,weekday:cadence==='weekly'?weekday:null
      });
      Alert.alert('Task scheduled','The patient can now record check-ins against this active care-plan intervention.');
    } catch(e:any) { Alert.alert('Could not schedule task',e.message || 'Try again.'); }
    finally { setSaving(false); }
  };

  const checkIn = async (task:any,status:'completed'|'skipped') => {
    setSaving(true);
    try {
      await request('/clinical/adherence/tasks/'+task.id+'/entries','POST',{entry_date:dayKey(),status,patient_note:note.trim()});
      setNote('');
      await load();
    } catch(e:any) { Alert.alert('Check-in not saved',e.message || 'Try again.'); }
    finally { setSaving(false); }
  };

  return <View style={styles.screen}>
    <View style={styles.header}>
      <Pressable onPress={()=>router.back()}><Text style={styles.back}>‹ Back</Text></Pressable>
      <Text style={styles.eyebrow}>DARKMOORAI • DR. VINC</Text>
      <Text style={styles.title}>{followUpMode?'Adherence Follow-up Queue':staffMode?'Schedule Adherence Tasks':'Today’s Care Tasks'}</Text>
      <Text style={styles.sub}>{followUpMode?'Review scheduled occurrences and patient-reported check-ins. Unrecorded occurrences are not proof of non-adherence.':staffMode?'Create a measurable patient check-in from an active care-plan intervention.':'Record what happened today. A missing check-in is not proof that you did not follow the plan.'}</Text>
    </View>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={busy} onRefresh={load} tintColor="#00e89a" />}>
      {followUpMode ? <>
        <Text style={styles.section}>LAST 7 DAYS · FOLLOW-UP SIGNALS</Text>
        {!tasks.length&&!busy?<View style={styles.card}><Text style={styles.muted}>No adherence tasks are assigned in this queue.</Text></View>:null}
        {tasks.map((task:any)=><View key={task.task_id} style={styles.card}>
          <Text style={styles.planTitle}>{task.title}</Text>
          <Text style={styles.body}>{task.instruction}</Text>
          <Text style={styles.muted}>Patient: {task.patient_user_id}</Text>
          <View style={styles.row}><Text style={styles.status}>DUE {task.due_occurrences_7d}</Text><Text style={styles.status}>DONE {task.completed_7d}</Text><Text style={styles.status}>SKIPPED {task.skipped_7d}</Text><Text style={[styles.status,{color:task.unrecorded_due_7d?'#f4bd50':'#00d68f'}]}>NO ENTRY {task.unrecorded_due_7d}</Text></View>
          <Text style={styles.disclaimer}>{task.data_quality_note}</Text>
        </View>)}
      </> : staffMode ? <>
        <View style={styles.card}>
          <Text style={styles.section}>CARE PLAN INTERVENTIONS</Text>
          {tasks.map((t:any)=><Text key={t.index} style={styles.body}>{t.index}. [{t.type}] {t.instruction}</Text>)}
          <TextInput value={index} onChangeText={setIndex} keyboardType="number-pad" placeholder="Intervention index (0, 1, 2…)" placeholderTextColor="#788a82" style={styles.input}/>
          <Text style={styles.muted}>Selected intervention: {tasks[Number(index)]?.instruction || 'Choose a valid index'}</Text>
          <Text style={styles.section}>SCHEDULE</Text>
          <View style={styles.row}>{(['daily','weekly','once'] as const).map(v=><Pressable key={v} onPress={()=>setCadence(v)} style={[styles.pill,cadence===v&&styles.pillOn]}><Text style={[styles.pillText,cadence===v&&styles.pillTextOn]}>{v.toUpperCase()}</Text></Pressable>)}</View>
          {cadence==='weekly'?<View style={styles.row}>{WEEKDAYS.map((v,i)=><Pressable key={v} onPress={()=>setWeekday(i)} style={[styles.pill,weekday===i&&styles.pillOn]}><Text style={[styles.pillText,weekday===i&&styles.pillTextOn]}>{v.slice(0,3)}</Text></Pressable>)}</View>:null}
          <TextInput value={startsOn} onChangeText={setStartsOn} placeholder="Start date YYYY-MM-DD" placeholderTextColor="#788a82" style={styles.input}/>
          <TextInput value={endsOn} onChangeText={setEndsOn} placeholder={cadence==='once'?"End date YYYY-MM-DD (optional)":"End date YYYY-MM-DD (required)"} placeholderTextColor="#788a82" style={styles.input}/>
          <Pressable disabled={saving} onPress={()=>createTask(tasks[Number(index)])} style={styles.cta}>{saving?<ActivityIndicator color="#04120c"/>:<Text style={styles.ctaText}>SCHEDULE PATIENT TASK</Text>}</Pressable>
          <Text style={styles.disclaimer}>Only schedule tasks that accurately reflect the clinician-approved intervention. Frequency is a scheduling instruction, not a clinical recommendation.</Text>
        </View>
      </>:<>
        <Text style={styles.section}>TODAY · {dayKey()}</Text>
        {!tasks.length&&!busy?<View style={styles.card}><Text style={styles.muted}>No adherence tasks are scheduled for today. Your care team must create tasks from an active care plan.</Text></View>:null}
        {tasks.map(task=><View key={task.id} style={styles.card}>
          <Text style={styles.planTitle}>{task.title}</Text>
          <Text style={styles.body}>{task.instruction}</Text>
          <Text style={styles.muted}>Schedule: {task.cadence==='weekly'?WEEKDAYS[task.weekday]:task.cadence}</Text>
          {task.entry?<><Text style={[styles.status,{color:task.entry.status==='completed'?'#00d68f':'#f4bd50'}]}>{task.entry.status.toUpperCase()} · RECORDED</Text><Text style={styles.muted}>Recorded {new Date(task.entry.created_at).toLocaleString()}</Text></>:<>
            <TextInput value={note} onChangeText={setNote} placeholder="Optional note (what happened?)" placeholderTextColor="#788a82" style={styles.input} multiline/>
            <View style={styles.row}>
              <Pressable disabled={saving} onPress={()=>checkIn(task,'completed')} style={styles.smallCta}><Text style={styles.ctaText}>COMPLETED</Text></Pressable>
              <Pressable disabled={saving} onPress={()=>checkIn(task,'skipped')} style={styles.secondary}><Text style={styles.secondaryText}>SKIPPED</Text></Pressable>
            </View>
          </>}
        </View>)}
      </>}
    </ScrollView>
  </View>;
}

const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#07100e'},header:{padding:20,paddingTop:18},back:{color:'#00e89a',fontWeight:'900',marginBottom:14},eyebrow:{color:'#00e89a',fontSize:10,fontWeight:'900',letterSpacing:2},title:{color:'#f2f8f5',fontSize:24,fontWeight:'900',marginTop:7},sub:{color:'#9aa9a1',fontSize:12,lineHeight:18,marginTop:6},content:{padding:16,paddingBottom:50},card:{backgroundColor:'#101a17',borderWidth:1,borderColor:'#263a32',borderRadius:14,padding:14,marginBottom:12},section:{color:'#d9f8e9',fontSize:11,fontWeight:'900',letterSpacing:1.2,marginVertical:8},input:{backgroundColor:'#0a1410',borderColor:'#2a4036',borderWidth:1,borderRadius:9,padding:12,color:'#f4faf6',marginTop:9,fontSize:13},body:{color:'#d5e1da',fontSize:12,lineHeight:18,marginTop:7},muted:{color:'#91a198',fontSize:10,lineHeight:16,marginTop:7},planTitle:{color:'#f2f8f5',fontSize:15,fontWeight:'900'},status:{fontSize:10,fontWeight:'900',marginTop:12},row:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:7,marginTop:9},pill:{borderWidth:1,borderColor:'#537166',padding:9,borderRadius:8},pillOn:{backgroundColor:'#00e89a',borderColor:'#00e89a'},pillText:{color:'#c7d8cf',fontSize:10,fontWeight:'900'},pillTextOn:{color:'#04120c'},cta:{backgroundColor:'#00e89a',padding:14,borderRadius:10,alignItems:'center',marginTop:12},ctaText:{color:'#04120c',fontWeight:'900',fontSize:10},smallCta:{flex:1,backgroundColor:'#00e89a',padding:12,borderRadius:9,alignItems:'center'},secondary:{flex:1,borderWidth:1,borderColor:'#537166',padding:12,borderRadius:9,alignItems:'center'},secondaryText:{color:'#c7d8cf',fontWeight:'900',fontSize:10},disclaimer:{color:'#82948a',fontSize:9,lineHeight:15,marginTop:10}
});
