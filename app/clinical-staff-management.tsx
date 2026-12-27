import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { supabase } from 'src/api/supabase';
import { useAuth } from 'src/store/auth';

const API_BASE='https://gaia-api-xuly.onrender.com';

export default function ClinicalStaffManagement() {
 const router=useRouter(); const user=useAuth((s:any)=>s.user);
 const [staff,setStaff]=useState<any[]>([]); const [assignments,setAssignments]=useState<any[]>([]);
 const [busy,setBusy]=useState(true); const [working,setWorking]=useState(false);
 const [newClinician,setNewClinician]=useState(''); const [clinicianId,setClinicianId]=useState('');
 const [patientId,setPatientId]=useState(''); const [auditByStaff,setAuditByStaff]=useState<Record<string,any[]>>({}); const [expandedAudit,setExpandedAudit]=useState<string|null>(null);

 const call=async(path:string,init:RequestInit={})=>{
  const {data}=await supabase.auth.getSession(); const token=data.session?.access_token;
  if(!token) throw new Error('Sign in again to continue.');
  const res=await fetch(API_BASE+path,{...init,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,...(init.headers||{})}});
  const body=await res.json().catch(()=>({}));
  if(!res.ok) throw new Error(body.detail||'Request failed ('+res.status+')');
  return body;
 };
 const load=useCallback(async()=>{
  if(!user)return; setBusy(true);
  try{const [s,a]=await Promise.all([call('/clinical/staff/access'),call('/clinical/staff/assignments')]);setStaff(s.staff||[]);setAssignments(a.assignments||[]);}
  catch(e:any){Alert.alert('Access management unavailable',e.message||'Clinical administrator access required.');setStaff([]);setAssignments([]);}
  finally{setBusy(false);}
 },[user?.id]);
 useFocusEffect(useCallback(()=>{load();},[load]));

 const grant=async()=>{
  const id=newClinician.trim(); if(id.length!==36){Alert.alert('Invalid user ID','Enter the UUID of an existing GAIA account.');return;}
  setWorking(true);try{await call('/clinical/staff/access',{method:'POST',body:JSON.stringify({user_id:id,staff_role:'clinician'})});setNewClinician('');await load();Alert.alert('Access granted','Clinician access is active. Assign patients before the clinician can view patient alerts.');}
  catch(e:any){Alert.alert('Could not grant access',e.message);}finally{setWorking(false);}
 };
 const toggle=async(row:any)=>{
  const next=!row.is_active;setWorking(true);
  try{await call('/clinical/staff/access/'+encodeURIComponent(row.user_id),{method:'PATCH',body:JSON.stringify({is_active:next})});await load();}
  catch(e:any){Alert.alert('Update failed',e.message);}finally{setWorking(false);}
 };
 const assign=async()=>{
  if(clinicianId.length!==36||patientId.trim().length!==36){Alert.alert('Check account IDs','Both clinician and patient IDs must be valid UUIDs.');return;}
  setWorking(true);try{await call('/clinical/staff/assignments',{method:'POST',body:JSON.stringify({clinician_user_id:clinicianId.trim(),patient_user_id:patientId.trim(),is_active:true})});setPatientId('');await load();Alert.alert('Assignment saved','The clinician can now access this patient’s clinical alert queue.');}
  catch(e:any){Alert.alert('Assignment failed',e.message);}finally{setWorking(false);}
 };
 const toggleAudit=async(id:string)=>{
  if(expandedAudit===id){setExpandedAudit(null);return;} setExpandedAudit(id);
  if(auditByStaff[id])return;
  try{const data=await call('/clinical/staff/access/'+encodeURIComponent(id)+'/audit');setAuditByStaff(current=>({...current,[id]:data.audit||[]}));}
  catch(e:any){Alert.alert('Audit unavailable',e.message);}
 };
 const unassign=async(a:any)=>{
  setWorking(true);try{await call('/clinical/staff/assignments',{method:'POST',body:JSON.stringify({clinician_user_id:a.clinician_user_id,patient_user_id:a.patient_user_id,is_active:false})});await load();}
  catch(e:any){Alert.alert('Could not remove assignment',e.message);}finally{setWorking(false);}
 };
 return <View style={styles.screen}>
  <View style={styles.header}><Pressable onPress={()=>router.back()}><Text style={styles.back}>‹ Back</Text></Pressable><Pressable onPress={()=>router.push('/clinical-command-centre' as any)} style={{alignSelf:'flex-start',backgroundColor:'#00f5a0',paddingVertical:9,paddingHorizontal:12,borderRadius:9,marginBottom:12}}><Text style={{color:'#06100c',fontWeight:'900',fontSize:10}}>OPEN CLINICAL COMMAND CENTRE</Text></Pressable><Text style={styles.eyebrow}>DARKMOORAI • GOVERNANCE</Text><Text style={styles.title}>Clinical Staff Access</Text><Text style={styles.subtitle}>Only active clinical administrators can manage access. Clinicians see only patients assigned to them.</Text></View>
  <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={busy} onRefresh={load} tintColor="#00f5a0"/>}>
   <View style={styles.panel}><Text style={styles.section}>PROVISION A CLINICIAN</Text><Text style={styles.help}>Enter the UUID of an existing GAIA account. This grants clinician access only; it does not create a clinical-admin account.</Text><TextInput value={newClinician} onChangeText={setNewClinician} placeholder="Clinician account UUID" placeholderTextColor="#718078" autoCapitalize="none" style={styles.input}/><Pressable disabled={working} onPress={grant} style={styles.primary}>{working?<ActivityIndicator color="#06100c"/>:<Text style={styles.primaryText}>GRANT CLINICIAN ACCESS</Text>}</Pressable></View>
   <View style={styles.panel}><Text style={styles.section}>ASSIGN A PATIENT</Text><Text style={styles.help}>Use the clinician UUID and patient UUID. Assignment grants the clinician access to that patient’s alert queue and permitted clinical workflows.</Text><TextInput value={clinicianId} onChangeText={setClinicianId} placeholder="Clinician UUID" placeholderTextColor="#718078" autoCapitalize="none" style={styles.input}/><TextInput value={patientId} onChangeText={setPatientId} placeholder="Patient UUID" placeholderTextColor="#718078" autoCapitalize="none" style={styles.input}/><Pressable disabled={working} onPress={assign} style={styles.primary}><Text style={styles.primaryText}>SAVE PATIENT ASSIGNMENT</Text></Pressable></View>
   <Text style={styles.section}>CLINICAL STAFF ({staff.length})</Text>
   {staff.map(row=><View key={row.user_id} style={styles.card}><Text style={styles.name}>{[row.profile?.first_name,row.profile?.last_name].filter(Boolean).join(' ')||'Unlabelled account'}</Text><Text style={styles.meta}>{row.profile?.email||row.user_id}</Text><Text style={styles.meta}>{row.staff_role.toUpperCase()} • {row.is_active?'ACTIVE':'INACTIVE'}</Text>{row.staff_role==='clinician'?<Pressable disabled={working} onPress={()=>toggle(row)} style={styles.secondary}><Text style={styles.secondaryText}>{row.is_active?'DEACTIVATE':'REACTIVATE'}</Text></Pressable>:<Text style={styles.help}>Clinical administrator role is managed out-of-band.</Text>}<Pressable onPress={()=>toggleAudit(row.user_id)} style={styles.secondary}><Text style={styles.secondaryText}>{expandedAudit===row.user_id?'HIDE ACCESS AUDIT':'VIEW ACCESS AUDIT'}</Text></Pressable>{expandedAudit===row.user_id?(auditByStaff[row.user_id]||[]).map(ev=><Text key={ev.id} style={styles.meta}>{String(ev.action).toUpperCase()} • {new Date(ev.created_at).toLocaleString()} • Actor {ev.actor_user_id}</Text>):null}</View>)}
   <Text style={styles.section}>PATIENT ASSIGNMENTS ({assignments.filter(a=>a.is_active).length} ACTIVE)</Text>
   {assignments.filter(a=>a.is_active).map(a=><View key={a.clinician_user_id+':'+a.patient_user_id} style={styles.card}><Text style={styles.meta}>Clinician: {a.clinician_user_id}</Text><Text style={styles.meta}>Patient: {a.patient_user_id}</Text><Pressable disabled={working} onPress={()=>unassign(a)} style={styles.secondary}><Text style={styles.secondaryText}>REMOVE ASSIGNMENT</Text></Pressable></View>)}
   {!busy&&!staff.length?<Text style={styles.help}>No staff records returned. Confirm your account has been provisioned as clinical_admin.</Text>:null}
   <Text style={styles.disclaimer}>Security boundary: the mobile UI is not an authorization control. The API validates the current Supabase user and clinical-admin role on every management request. Clinical-admin bootstrap and promotion are intentionally excluded from this screen.</Text>
  </ScrollView>
 </View>;
}
const styles=StyleSheet.create({screen:{flex:1,backgroundColor:'#07100e'},header:{padding:20,paddingTop:18},back:{color:'#00f5a0',fontWeight:'800',marginBottom:15},eyebrow:{color:'#00f5a0',fontSize:10,fontWeight:'900',letterSpacing:2},title:{color:'#f3f8f6',fontSize:25,fontWeight:'900',marginTop:7},subtitle:{color:'#9eaaa5',fontSize:12,lineHeight:18,marginTop:6},list:{padding:16,paddingBottom:48},panel:{backgroundColor:'#10221b',borderWidth:1,borderColor:'#1e4938',borderRadius:15,padding:15,marginBottom:16},section:{color:'#dff8eb',fontSize:11,fontWeight:'900',letterSpacing:1.2,marginBottom:10},help:{color:'#91a198',fontSize:11,lineHeight:17,marginBottom:10},input:{backgroundColor:'#09130f',borderWidth:1,borderColor:'#30453c',borderRadius:10,padding:12,color:'#f2f7f4',fontSize:12,marginBottom:9},primary:{backgroundColor:'#00f5a0',borderRadius:10,padding:13,alignItems:'center'},primaryText:{color:'#06100c',fontSize:10,fontWeight:'900'},card:{backgroundColor:'#101a17',borderWidth:1,borderColor:'#263832',borderRadius:13,padding:14,marginBottom:9},name:{color:'#f2f7f4',fontWeight:'800',fontSize:14},meta:{color:'#9eaaa5',fontSize:10,marginTop:5},secondary:{alignSelf:'flex-start',borderWidth:1,borderColor:'#537064',borderRadius:8,paddingVertical:9,paddingHorizontal:12,marginTop:10},secondaryText:{color:'#a9ffdc',fontSize:10,fontWeight:'900'},disclaimer:{color:'#87968f',fontSize:10,lineHeight:16,textAlign:'center',marginTop:18}});
