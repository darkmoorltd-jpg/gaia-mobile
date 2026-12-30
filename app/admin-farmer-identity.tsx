import React,{useCallback,useMemo,useState} from 'react';
import {ActivityIndicator,Alert,Linking,Pressable,RefreshControl,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {useFocusEffect,useRouter} from 'expo-router';
import {useTheme} from '../src/theme';
import {useAuth} from '../src/store/auth';
import {supabase} from '../src/api/supabase';

export default function AdminFarmerIdentity(){
 const router=useRouter();const {palette}=useTheme();const user=useAuth((s:any)=>s.user);
 const styles=useMemo(()=>StyleSheet.create({container:{flex:1,backgroundColor:palette.obsidian},scroll:{padding:20,paddingTop:56,paddingBottom:60},back:{color:palette.textMuted,fontWeight:'900',marginBottom:20},title:{color:palette.text,fontSize:26,fontWeight:'900'},copy:{color:palette.textMuted,fontSize:11,lineHeight:17,marginTop:6},section:{color:palette.neon,fontSize:10,fontWeight:'900',marginTop:20,marginBottom:8},card:{padding:14,backgroundColor:palette.surface,borderColor:palette.border,borderWidth:1,borderRadius:12,marginBottom:9},row:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8},name:{color:palette.text,fontWeight:'900',fontSize:14},status:{color:'#ffb547',fontWeight:'900',fontSize:9},chip:{padding:9,borderWidth:1,borderColor:palette.border,borderRadius:8},chipOn:{borderColor:palette.neon},chipText:{color:palette.text,fontWeight:'900'},button:{padding:13,borderWidth:1,borderColor:palette.neon,borderRadius:9,alignItems:'center',flex:1},buttonText:{color:palette.neon,fontWeight:'900',fontSize:10},input:{backgroundColor:palette.obsidian,color:palette.text,borderWidth:1,borderColor:palette.border,borderRadius:9,padding:12,marginTop:10},notice:{padding:12,borderWidth:1,borderColor:palette.border,borderRadius:10,marginVertical:12},link:{color:palette.neon,fontSize:10,fontWeight:'900',marginTop:7}}),[palette]);
 const [assignments,setAssignments]=useState<any[]>([]);const [country,setCountry]=useState('');const [rows,setRows]=useState<any[]>([]);const [detail,setDetail]=useState<any>(null);const [maskedIdentifiers,setMaskedIdentifiers]=useState<any>(null);const [signed,setSigned]=useState<Record<string,string>>({});const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [decision,setDecision]=useState<'approved'|'rejected'|null>(null);const [reason,setReason]=useState('');const [notes,setNotes]=useState('');const [correctionFields,setCorrectionFields]=useState<string[]>([]);const [correctionDocs,setCorrectionDocs]=useState<string[]>([]);const [fieldInstructions,setFieldInstructions]=useState<Record<string,string>>({});const [correctionMessage,setCorrectionMessage]=useState('');
 const loadAssignments=useCallback(async()=>{const {data,error}=await supabase.rpc('identity_admin_my_country_assignments');if(error)throw error;const list=Array.isArray(data)?data:[];setAssignments(list);if(!country&&list[0]?.country_code)setCountry(list[0].country_code);},[country]);
 const loadQueue=useCallback(async()=>{if(!country)return;setLoading(true);try{const {data,error}=await supabase.rpc('identity_admin_farmer_case_queue',{p_country_code:country,p_status:null,p_limit:100,p_offset:0});if(error)throw error;setRows(Array.isArray(data)?data:[]);}catch(e:any){Alert.alert('Queue unavailable',e.message);}finally{setLoading(false);}},[country]);
 useFocusEffect(useCallback(()=>{loadAssignments().catch((e:any)=>Alert.alert('Admin access unavailable',e.message));},[loadAssignments]));
 useFocusEffect(useCallback(()=>{loadQueue();},[loadQueue]));
 const openCase=async(id:string)=>{setCorrectionFields([]);setCorrectionDocs([]);setFieldInstructions({});setCorrectionMessage('');setMaskedIdentifiers(null);setBusy(true);try{const {data,error}=await supabase.rpc('identity_admin_farmer_case_detail',{p_case_id:id});if(error)throw error;setDetail(data);const {data:maskedData,error:maskedError}=await supabase.rpc('identity_admin_farmer_case_identifiers_masked',{p_case_id:id});if(maskedError)throw maskedError;setMaskedIdentifiers(maskedData);const urls:Record<string,string>={};for(const d of data.documents||[]){const {data:signedData,error:signedError}=await supabase.storage.from('identity-onboarding-documents').createSignedUrl(d.storage_path,300);if(!signedError&&signedData?.signedUrl)urls[d.id]=signedData.signedUrl;}setSigned(urls);}catch(e:any){Alert.alert('Could not open case',e.message);}finally{setBusy(false);}};
 const toggleValue=(list:string[],value:string,setter:(v:string[])=>void)=>setter(list.includes(value)?list.filter(x=>x!==value):[...list,value]);
 const requestCorrections=async()=>{
  if(!detail)return;
  if(!correctionFields.length&&!correctionDocs.length)return Alert.alert('Select corrections','Choose at least one field or document.');
  setBusy(true);
  try{
   const {error}=await supabase.rpc('identity_admin_request_farmer_corrections',{
    p_case_id:detail.case.id,
    p_field_keys:correctionFields,
    p_document_types:correctionDocs,
    p_field_instructions:Object.fromEntries(correctionFields.filter(k=>fieldInstructions[k]?.trim()).map(k=>[k,fieldInstructions[k].trim()])),
    p_message:correctionMessage.trim()||null,
    p_reason_code:'CORRECTION_REQUIRED'
   });
   if(error)throw error;
   Alert.alert('Correction request sent','The farmer can edit only the selected fields and replace only the selected documents. All other approved/unchallenged fields remain locked.');
   setCorrectionFields([]);setCorrectionDocs([]);setFieldInstructions({});setCorrectionMessage('');
   setDetail(null);await loadQueue();
  }catch(e:any){Alert.alert('Could not send correction request',e.message||'Request failed.');}
  finally{setBusy(false);}
 };
 const decide=async()=>{if(!detail||!decision)return;if(reason.trim().length<3)return Alert.alert('Reason required','Enter a reason code.');setBusy(true);try{const {error}=await supabase.rpc('admin_decide_identity_case',{p_case_id:detail.case.id,p_decision:decision,p_reason_code:reason.trim().toUpperCase().replace(/[^A-Z0-9_.-]/g,'_').slice(0,64),p_notes:notes.trim()||null});if(error)throw error;Alert.alert('Decision recorded','Phase 1 decision saved.');setDecision(null);setDetail(null);setMaskedIdentifiers(null);setReason('');setNotes('');await loadQueue();}catch(e:any){Alert.alert('Decision blocked',e.message);}finally{setBusy(false);}};
 if(!user)return <View style={styles.container}><Text style={styles.title}>Sign in required</Text></View>;
 return <View style={styles.container}><ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={false} onRefresh={loadQueue} tintColor={palette.neon}/>}>
 <Pressable onPress={()=>{if(detail){setDetail(null);setMaskedIdentifiers(null);setSigned({});}else router.back();}}><Text style={styles.back}>BACK</Text></Pressable>
 <Text style={styles.title}>Phase 1 Identity Review</Text><Text style={styles.copy}>Country-scoped Admin console. Identity credentials are masked by the database; only authorised Admins can access this route and submit final decisions. Full identifiers are not exposed by this console.</Text>
 {!detail?<><Text style={styles.section}>YOUR COUNTRY ASSIGNMENTS</Text><View style={[styles.row,{justifyContent:'flex-start',flexWrap:'wrap'}]}>{assignments.filter(a=>a.active&&!a.revoked_at).map(a=><Pressable key={a.id} onPress={()=>setCountry(a.country_code)} style={[styles.chip,country===a.country_code&&styles.chipOn]}><Text style={styles.chipText}>{a.country_code}</Text></Pressable>)}</View>
 {loading?<ActivityIndicator color={palette.neon} style={{margin:20}}/>:rows.length===0?<Text style={styles.copy}>No Phase 1 cases in this country queue.</Text>:rows.map(row=><Pressable key={row.id} onPress={()=>openCase(row.id)} style={styles.card}><View style={styles.row}><Text style={styles.name}>{row.payload?.full_name||row.payload?.legal_name||'Farmer applicant'}</Text><Text style={styles.status}>{String(row.status).toUpperCase()}</Text></View><Text style={styles.copy}>{row.country_code} · Config v{row.configuration_revision||'—'} · {row.document_count} evidence files</Text><Text style={styles.copy}>Reviewer: {row.recommendation||'No recommendation yet'}</Text></Pressable>)}</>:<>
 <Text style={styles.name}>{detail.case.payload?.full_name||detail.case.payload?.legal_name||'Farmer applicant'}</Text><Text style={styles.copy}>Case {detail.case.id} · {detail.case.nationality_country_code||detail.case.residence_country_code} · {detail.case.status}</Text>
 <Text style={styles.section}>IDENTITY CREDENTIALS · MASKED VIEW ONLY</Text><View style={styles.card}><View style={styles.row}><Text style={styles.name}>NIN</Text><Text style={styles.status}>{maskedIdentifiers?.nin_present?'ON FILE':'NOT PROVIDED'}</Text></View><Text style={styles.name}>{maskedIdentifiers?.nin_masked||'•••••••••••'}</Text><View style={[styles.row,{marginTop:12}]}><Text style={styles.name}>BVN</Text><Text style={styles.status}>{maskedIdentifiers?.bvn_present?'ON FILE':maskedIdentifiers?.bvn_not_applicable_reason==='MINOR_UNDER_18'?'NOT APPLICABLE':'NOT PROVIDED'}</Text></View><Text style={styles.name}>{maskedIdentifiers?.bvn_masked||'•••••••••••'}</Text><Text style={styles.copy}>Identifiers are encrypted at rest. This console returns only the final four digits. No full NIN/BVN is displayed or copied into the case payload. Verification status: {maskedIdentifiers?.verification_status||'unavailable'}; manual review does not equal government verification.</Text></View>
 {['manual_review','ministry_review','verification_pending','submitted','documents_pending'].includes(detail.case.status)?<><Text style={styles.section}>APPLICANT DATA · SELECT FIELDS TO RETURN</Text>{(detail.case.configuration_snapshot?.registration_form?.fields||[]).map((field:any)=>{
  const key=String(field.key||'');const selected=correctionFields.includes(key);const value=detail.case.payload?.[key];
  return <View key={key} style={styles.card}>
   <Pressable onPress={()=>toggleValue(correctionFields,key,setCorrectionFields)} style={styles.row}>
    <Text style={styles.name}>{selected?'☑':'☐'} {field.label||key}</Text>
    <Text style={styles.status}>{selected?'CORRECTION REQUESTED':'LOCKED · OK'}</Text>
   </Pressable>
   <Text style={styles.copy}>{value===undefined||value===null?'—':typeof value==='object'?JSON.stringify(value):String(value)}</Text>
   {selected?<TextInput value={fieldInstructions[key]||''} onChangeText={v=>setFieldInstructions(s=>({...s,[key]:v}))} placeholder="Instruction for this field (optional)" placeholderTextColor={palette.textDim} style={styles.input}/>:null}
  </View>;
 })}
 <Text style={styles.section}>EVIDENCE METADATA · SELECT FILES TO REPLACE</Text>
 <View style={styles.card}>{[...(detail.case.configuration_snapshot?.registration_form?.required_documents||[]),...(detail.documents||[]).map((d:any)=>({type:d.document_type,label:d.document_type}))].filter((doc:any,index:number,all:any[])=>all.findIndex((x:any)=>String(x.type||'')===String(doc.type||''))===index).map((doc:any)=>{
  const type=String(doc.type||'');const selected=correctionDocs.includes(type);const latest=(detail.documents||[]).filter((d:any)=>d.document_type===type).sort((a:any,b:any)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime())[0];
  return <Pressable key={type} onPress={()=>toggleValue(correctionDocs,type,setCorrectionDocs)} style={[styles.row,{paddingVertical:9}]}>
   <View style={{flex:1}}><Text style={styles.name}>{selected?'☑':'☐'} {doc.label||type}</Text><Text style={styles.copy}>Current file: {latest?.original_filename||'Not uploaded'} · {latest?.status||'Missing'}</Text></View>
   <Text style={styles.status}>{selected?'REPLACE':'LOCKED · OK'}</Text>
  </Pressable>;
 })}</View>
 <Text style={styles.section}>MESSAGE TO FARMER</Text>
 <TextInput value={correctionMessage} onChangeText={setCorrectionMessage} placeholder="Explain exactly what needs correction..." placeholderTextColor={palette.textDim} multiline style={[styles.input,{minHeight:86,textAlignVertical:'top'}]}/>
 <Pressable disabled={busy} onPress={requestCorrections} style={[styles.button,{marginBottom:14,backgroundColor:palette.surface}]}>{busy?<ActivityIndicator color={palette.neon}/>:<Text style={styles.buttonText}>SEND SELECTED CORRECTIONS →</Text>}</Pressable>
 </>:<View style={styles.notice}><Text style={styles.copy}>Correction requests are available while the case is under review. Current case status: {detail.case.status}.</Text></View>}<Text style={styles.section}>EVIDENCE METADATA</Text>{(detail.documents||[]).map((d:any)=><View key={d.id} style={styles.card}><Text style={styles.name}>{d.document_type}</Text><Text style={styles.copy}>{d.original_filename} · {d.status} · {Math.ceil(d.byte_size/1024)} KB</Text><Text style={styles.copy}>Document hash: {d.sha256_hex}</Text>{signed[d.id]?<Pressable onPress={()=>Linking.openURL(signed[d.id])}><Text style={styles.link}>OPEN SECURE DOCUMENT PREVIEW (5 MIN)</Text></Pressable>:<Text style={styles.copy}>Preview unavailable for this Admin assignment.</Text>}</View>)}
 <Text style={styles.section}>REVIEWER RECOMMENDATIONS</Text>{(detail.recommendations||[]).length?(detail.recommendations||[]).map((r:any)=><View key={r.id} style={styles.card}><Text style={styles.name}>{r.recommendation}</Text><Text style={styles.copy}>{r.reason_code} · {r.notes||'No notes'}</Text></View>):<Text style={styles.copy}>No reviewer recommendation recorded.</Text>}
 <Text style={styles.section}>AUDIT HISTORY</Text>{(detail.audit||[]).map((a:any)=><Text key={a.id} style={styles.copy}>{a.action} · {a.from_status||'—'} → {a.to_status||'—'}</Text>)}
 <View style={styles.notice}><Text style={styles.name}>FINAL DECISION CONTROL</Text><Text style={styles.copy}>Only the assigned country Admin can decide. Approval is blocked until required documents are security-cleared and a reviewer recommendation or escalation is recorded. Provider verification is not fabricated for farmer manual review.</Text></View>
 {['manual_review','ministry_review','verification_pending'].includes(detail.case.status)?<View style={styles.row}><Pressable onPress={()=>setDecision('approved')} style={styles.button}><Text style={styles.buttonText}>APPROVE</Text></Pressable><Pressable onPress={()=>setDecision('rejected')} style={styles.button}><Text style={[styles.buttonText,{color:'#ff526b'}]}>REJECT</Text></Pressable></View>:null}
 </>}
 </ScrollView>
 {decision?<View style={{padding:20,backgroundColor:palette.surface,borderTopWidth:1,borderColor:palette.border}}><Text style={styles.name}>Confirm {decision}</Text><TextInput value={reason} onChangeText={setReason} placeholder="Reason code" placeholderTextColor={palette.textDim} autoCapitalize="characters" style={styles.input}/><TextInput value={notes} onChangeText={setNotes} placeholder="Notes (optional)" placeholderTextColor={palette.textDim} multiline style={styles.input}/><View style={styles.row}><Pressable onPress={()=>setDecision(null)} style={styles.button}><Text style={styles.buttonText}>CANCEL</Text></Pressable><Pressable onPress={decide} disabled={busy} style={[styles.button,{backgroundColor:palette.neon}]}>{busy?<ActivityIndicator color="#001b10"/>:<Text style={[styles.buttonText,{color:'#001b10'}]}>CONFIRM</Text>}</Pressable></View></View>:null}
 </View>;
}