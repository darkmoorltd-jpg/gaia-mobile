import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { useTheme } from '../../src/theme';
import { useAuth } from '../../src/store/auth';
import { supabase } from '../../src/api/supabase';

type Field = { key:string; label:string; type?:string; required?:boolean; options?:string[]; placeholder?:string; };
type DocRequirement = { type:string; label?:string; required?:boolean; description?:string; };

function sha256(ascii:string) {
  const K:number[]=[]; const primes:number[]=[];
  for(let n=2;primes.length<64;n++){let prime=true;for(let d=2;d*d<=n;d++)if(n%d===0){prime=false;break;}if(prime)primes.push(n);}
  for(const prime of primes)K.push((Math.pow(prime,1/3)%1*0x100000000)|0);
  const msg=unescape(encodeURIComponent(ascii));const bitLen=msg.length*8;const padLen=(56-(msg.length+1)%64+64)%64;
  const data=msg+'\x80'+String.fromCharCode(...new Array(padLen).fill(0))+String.fromCharCode((bitLen>>>24)&255,(bitLen>>>16)&255,(bitLen>>>8)&255,bitLen&255);
  const H=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const rr=(x:number,n:number)=>(x>>>n)|(x<<(32-n));
  for(let i=0;i<data.length;i+=64){const w=new Array(64).fill(0);
    for(let j=0;j<16;j++)w[j]=((data.charCodeAt(i+j*4)&255)<<24)|((data.charCodeAt(i+j*4+1)&255)<<16)|((data.charCodeAt(i+j*4+2)&255)<<8)|(data.charCodeAt(i+j*4+3)&255);
    for(let j=16;j<64;j++){const a=w[j-15],b=w[j-2];w[j]=(w[j-16]+(rr(a,7)^rr(a,18)^(a>>>3))+w[j-7]+(rr(b,17)^rr(b,19)^(b>>>10)))|0;}
    let [a,b,c,d,e,f,g,h]=H;
    for(let j=0;j<64;j++){const t1=(h+(rr(e,6)^rr(e,11)^rr(e,25))+((e&f)^(~e&g))+K[j]+w[j])|0;const t2=((rr(a,2)^rr(a,13)^rr(a,22))+((a&b)^(a&c)^(b&c)))|0;h=g;g=f;f=e;e=(d+t1)|0;d=c;c=b;b=a;a=(t1+t2)|0;}
    [a,b,c,d,e,f,g,h].forEach((v,j)=>H[j]=(H[j]+v)|0);
  }
  return H.map(x=>(x>>>0).toString(16).padStart(8,'0')).join('');
}

function normalizeNgPhone(input:string) {
  const digits=input.replace(/\D/g,'');
  if(input.trim().startsWith('+234')&&digits.length===13)return input.trim();
  if(digits.length===11&&digits.startsWith('0'))return '+234'+digits.slice(1);
  if(digits.length===10&&/^[789]/.test(digits))return '+234'+digits;
  if(digits.length===13&&digits.startsWith('234'))return '+'+digits;
  throw new Error('Enter a valid Nigerian mobile number, e.g. 08012345678 or +2348012345678.');
}

export default function AgentRegister(){
  const router=useRouter();const {palette}=useTheme();const agent=useAuth((s:any)=>s.user);
  const styles=useMemo(()=>makeStyles(palette),[palette]);
  const [config,setConfig]=useState<any>(null);const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);
  const [payload,setPayload]=useState<Record<string,any>>({});const [nin,setNin]=useState('');const [bvn,setBvn]=useState('');
  const [docs,setDocs]=useState<Record<string,string>>({});const [intakeId,setIntakeId]=useState<string|null>(null);
  const [intakeStatus,setIntakeStatus]=useState('');const [farmerAuthorized,setFarmerAuthorized]=useState(false);const [notice,setNotice]=useState('');const [resumeRef,setResumeRef]=useState('');
  const fields:Field[]=config?.configuration?.registration_form?.fields||[];
  const documentRequirements:DocRequirement[]=config?.configuration?.registration_form?.required_documents||[];

  useEffect(()=>{let live=true;(async()=>{setLoading(true);try{
    if(!agent?.id)throw new Error('Agent authentication is required.');
    const {data,error}=await supabase.rpc('identity_farmer_registration_config',{p_country_code:'NG'});
    if(error)throw error;if(live)setConfig(data);
  }catch(e:any){if(live)setNotice(e.message||'Could not load Nigeria Phase 1 configuration.');}
  finally{if(live)setLoading(false);}})();return()=>{live=false;};},[agent?.id]);

  const setField=(key:string,value:any)=>setPayload(p=>({...p,[key]:value}));
  const applicantAge=()=>{const value=String(payload.date_of_birth||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;const d=new Date(value+'T12:00:00');if(Number.isNaN(d.getTime())||d.getFullYear()!==Number(value.slice(0,4))||d.getMonth()+1!==Number(value.slice(5,7))||d.getDate()!==Number(value.slice(8,10)))return null;const now=new Date();let a=now.getFullYear()-d.getFullYear();if(now.getMonth()<d.getMonth()||(now.getMonth()===d.getMonth()&&now.getDate()<d.getDate()))a--;return a;};
  const normalizedPayload=()=>({...payload,phone:normalizeNgPhone(String(payload.phone||''))});

  const validate=()=>{
    for(const f of fields){if(f.required&&String(payload[f.key]??'').trim()==='')throw new Error(f.label+' is required.');}
    normalizeNgPhone(String(payload.phone||''));
    const a=applicantAge();if(a===null)throw new Error('Enter a valid date of birth in YYYY-MM-DD format.');
    if(!/^\d{11}$/.test(nin.replace(/[\s-]/g,'')))throw new Error('NIN must contain exactly 11 digits.');
    if(a>=18&&!/^\d{11}$/.test(bvn.replace(/[\s-]/g,'')))throw new Error('BVN must contain exactly 11 digits for adults.');
    if(a<18&&bvn.trim())throw new Error('BVN must not be collected for applicants under 18.');
    for(const d of documentRequirements.filter(x=>x.required!==false)){
      if(!docs[d.type])throw new Error((d.label||d.type)+' is required.');
    }
  };

  const createIntake=async()=>{
    if(!farmerAuthorized)throw new Error('Confirm that the farmer expressly authorised this assisted registration.');
    const clean=normalizedPayload();
    const {data,error}=await supabase.rpc('identity_agent_intake_create',{
      p_phone_e164:clean.phone,p_payload:clean,p_nin:nin,p_bvn:bvn||null,
      p_farmer_authorized:true,p_consent_version:'NG-AGENT-ASSISTED-PHASE1-1.0'
    });
    if(error)throw error;
    setIntakeId(data.intake_id);setIntakeStatus(data.status||'draft');setPayload(clean);
    return data.intake_id as string;
  };

  const saveDraft=async()=>{
    if(!intakeId)throw new Error('Create the assisted intake first.');
    const clean=normalizedPayload();
    const {error:sensitiveError}=await supabase.rpc('identity_agent_intake_update_sensitive',{
      p_intake_id:intakeId,p_phone_e164:clean.phone,p_nin:nin,p_bvn:bvn||null
    });
    if(sensitiveError)throw sensitiveError;
    const {error}=await supabase.rpc('identity_agent_intake_save_payload',{p_intake_id:intakeId,p_payload:clean});
    if(error)throw error;
    setPayload(clean);
  };

  const uploadDocument=async(doc:DocRequirement)=>{
    if(!intakeId||!agent?.id||intakeStatus!=='draft')return Alert.alert('Create an editable intake first.');
    try{
      const picked=await DocumentPicker.getDocumentAsync({type:['application/pdf','image/jpeg','image/png','image/webp'],copyToCacheDirectory:true,multiple:false});
      if(picked.canceled||!picked.assets?.[0])return;
      const file=picked.assets[0];if(!file.size||file.size>10*1024*1024)throw new Error('File must be between 1 byte and 10 MB.');
      const mime=file.mimeType||'application/octet-stream';if(!['application/pdf','image/jpeg','image/png','image/webp'].includes(mime))throw new Error('Unsupported file type.');
      const blob=await(await fetch(file.uri)).blob();const bytes=await blob.arrayBuffer();
      const binary=Array.from(new Uint8Array(bytes)).map(b=>String.fromCharCode(b)).join('');
      const digest=sha256(binary);const ext=(file.name.split('.').pop()||'bin').replace(/[^a-zA-Z0-9]/g,'').toLowerCase();
      const path=agent.id+'/'+intakeId+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.'+ext;
      const {error:uploadError}=await supabase.storage.from('identity-onboarding-documents').upload(path,blob,{contentType:mime,upsert:false});
      if(uploadError)throw uploadError;
      const {data,error}=await supabase.rpc('identity_agent_intake_document_register',{
        p_intake_id:intakeId,p_document_type:doc.type,p_storage_path:path,p_filename:file.name.slice(0,180),
        p_mime_type:mime,p_byte_size:file.size,p_sha256_hex:digest
      });
      if(error){await supabase.storage.from('identity-onboarding-documents').remove([path]);throw error;}
      setDocs(d=>({...d,[doc.type]:data.status}));
      Alert.alert('Evidence uploaded','Stored privately and awaiting security scanning. The canonical scanner runs after the farmer claims the intake; Admin approval remains blocked until all uploaded documents are cleared.');
    }catch(e:any){Alert.alert('Upload failed',e.message||'Could not upload evidence.');}
  };

  const resumeIntake=async()=>{
    const id=resumeRef.trim();
    if(!/^[0-9a-f-]{36}$/i.test(id))return Alert.alert('Invalid reference','Enter the complete intake reference UUID.');
    setBusy(true);
    try{
      const {data,error}=await supabase.rpc('identity_agent_intake_resume',{p_intake_id:id});
      if(error)throw error;
      setIntakeId(data.intake_id);setIntakeStatus(data.status||'');setPayload(data.payload||{});setDocs(data.documents||{});
      setNotice('Assisted intake restored. Re-enter NIN and BVN before saving or submitting; they are never returned by the resume endpoint.');
    }catch(e:any){Alert.alert('Could not load intake',e.message||'Check that this intake belongs to your Agent account.');}
    finally{setBusy(false);}
  };

  const refreshStatus=async()=>{
    if(!intakeId)return;setBusy(true);
    try{const {data,error}=await supabase.rpc('identity_agent_intake_resume',{p_intake_id:intakeId});if(error)throw error;
      setPayload(data.payload||{});setDocs(data.documents||{});setIntakeStatus(data.status||'');setNotice('Latest intake and document scan statuses loaded.');
    }catch(e:any){Alert.alert('Refresh failed',e.message||'Could not refresh.');}
    finally{setBusy(false);}
  };

  const submit=async()=>{
    setBusy(true);try{
      if(!intakeId)throw new Error('Create the assisted intake first.');
      if(intakeStatus!=='draft')throw new Error('This intake is already submitted or claimed.');
      validate();await saveDraft();
      const {data,error}=await supabase.rpc('identity_agent_intake_submit',{p_intake_id:intakeId});if(error)throw error;
      setIntakeStatus(data.status||'awaiting_farmer_claim');
      Alert.alert('Agent intake submitted','The application is encrypted and waiting for the farmer to create their own GAIA account and verify the same Nigerian phone number. Only then can the farmer claim it and it enter the Admin review queue.',[{text:'Done'}]);
    }catch(e:any){Alert.alert('Submission blocked',e.message||'Could not submit.');}
    finally{setBusy(false);}
  };

  const cancelIntake=async()=>{
    if(!intakeId)return;Alert.alert('Cancel draft?','This will cancel the current draft. It cannot be claimed.',[
      {text:'Keep draft',style:'cancel'},
      {text:'Cancel draft',style:'destructive',onPress:async()=>{setBusy(true);try{const {error}=await supabase.rpc('identity_agent_intake_cancel',{p_intake_id:intakeId});if(error)throw error;setIntakeId(null);setIntakeStatus('');setDocs({});setPayload({});setNin('');setBvn('');setNotice('Draft cancelled. You can start a new assisted intake.');}catch(e:any){Alert.alert('Cancel failed',e.message);}finally{setBusy(false);}}}
    ]);
  };

  const renderField=(f:Field)=>{
    const value=payload[f.key]??'';
    if(f.type==='select')return <View key={f.key} style={styles.field}><Text style={styles.label}>{f.label}{f.required?' *':''}</Text><View style={styles.options}>{(f.options||[]).map(o=><Pressable key={o} onPress={()=>setField(f.key,o)} disabled={intakeStatus!=='draft'&&!!intakeId} style={[styles.option,value===o&&styles.optionOn]}><Text style={[styles.optionText,value===o&&styles.optionTextOn]}>{o}</Text></Pressable>)}</View></View>;
    return <View key={f.key} style={styles.field}><Text style={styles.label}>{f.label}{f.required?' *':''}</Text><TextInput editable={!intakeId||intakeStatus==='draft'} value={String(value)} onChangeText={v=>setField(f.key,v)} placeholder={f.placeholder||(f.type==='date'?'YYYY-MM-DD':f.label)} placeholderTextColor={palette.textDim} keyboardType={f.type==='number'?'numeric':f.type==='email'?'email-address':f.type==='phone'?'phone-pad':'default'} multiline={f.type==='textarea'} autoCapitalize={f.type==='email'?'none':'sentences'} style={[styles.input,f.type==='textarea'&&{minHeight:80,textAlignVertical:'top'}]}/></View>;
  };

  if(!agent)return <View style={styles.center}><Text style={styles.title}>Agent sign-in required</Text></View>;
  return <KeyboardAvoidingView style={styles.container} behavior={Platform.OS==='ios'?'padding':undefined}><ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
    <Pressable onPress={()=>router.back()}><Text style={styles.back}>← BACK</Text></Pressable>
    <Text style={styles.eyebrow}>GAIA · NIGERIA ONLY · PHASE 01</Text><Text style={styles.title}>Agent-assisted farmer registration</Text>
    <Text style={styles.copy}>The Agent uses the same Nigeria Phase 1 configuration, fields, NIN/BVN rules and document requirements as farmer self-registration. The Agent creates a pending encrypted intake, not a farmer account. The farmer must create their own GAIA account, verify the same phone number, and claim the intake. This preserves account ownership and uses GAIA's verified-phone system; phone-based Supabase Auth login is disabled.</Text>
    {loading?<ActivityIndicator color={palette.neon} style={{margin:24}}/>:null}
    {!loading&&config?.registration_enabled!==true?<View style={styles.notice}><Text style={styles.noticeTitle}>REGISTRATION DISABLED</Text><Text style={styles.copy}>Nigeria has no activated Phase 1 configuration. No intake can be created until the configuration is legally reviewed and activated. This workflow will not bypass that gate.</Text><Text style={styles.copy}>Platform: {config?.platform_status||'unknown'} · Legal: {config?.legal_requirements_status||'not configured'} · Provider: {config?.provider_integration_status||'deferred'}</Text></View>:null}
    {config?.registration_enabled===true?<>
      <View style={styles.notice}><Text style={styles.noticeTitle}>FARMER AUTHORISATION</Text><Pressable disabled={!!intakeId} onPress={()=>setFarmerAuthorized(v=>!v)} style={styles.consent}><Text style={styles.consentText}>{farmerAuthorized?'☑':'□'} I confirm the farmer expressly requested or authorised this assisted registration, understands the data being collected, and agrees that the application will be linked only after they create their own GAIA account and verify this phone number.</Text></Pressable></View>
      {!intakeId?<View style={styles.notice}><Text style={styles.noticeTitle}>RESUME AN EXISTING AGENT INTAKE</Text><TextInput value={resumeRef} onChangeText={setResumeRef} placeholder="Intake reference UUID" placeholderTextColor={palette.textDim} autoCapitalize="none" style={styles.input}/><Pressable disabled={busy} onPress={resumeIntake} style={styles.secondary}><Text style={styles.buttonText}>LOAD MY INTAKE</Text></Pressable></View>:null}
      <Text style={styles.section}>PERSONAL & RESIDENCE DETAILS</Text>{fields.filter(f=>!['nin','bvn'].includes(f.key)).map(renderField)}
      <Text style={styles.section}>NIGERIAN IDENTITY CREDENTIALS</Text>
      <View style={styles.field}><Text style={styles.label}>NIN · REQUIRED</Text><TextInput editable={!intakeId||intakeStatus==='draft'} value={nin} onChangeText={setNin} secureTextEntry keyboardType="number-pad" maxLength={11} style={styles.input} placeholder="11-digit NIN" placeholderTextColor={palette.textDim}/></View>
      {applicantAge()!==null&&applicantAge()!>=18?<View style={styles.field}><Text style={styles.label}>BVN · REQUIRED FOR ADULTS</Text><TextInput editable={!intakeId||intakeStatus==='draft'} value={bvn} onChangeText={setBvn} secureTextEntry keyboardType="number-pad" maxLength={11} style={styles.input} placeholder="11-digit BVN" placeholderTextColor={palette.textDim}/></View>:<Text style={styles.copy}>BVN is not collected for applicants under 18. NIN remains required.</Text>}
      <Text style={styles.copy}>Identifiers and phone are encrypted server-side. They are not stored in the general application payload. Entry is not government verification.</Text>
      <Text style={styles.section}>DOCUMENTS & EVIDENCE</Text>
      {documentRequirements.map(d=><View key={d.type} style={styles.doc}><View style={{flex:1}}><Text style={styles.label}>{d.label||d.type} · {d.required===false?'OPTIONAL':'REQUIRED'}</Text>{d.description?<Text style={styles.copy}>{d.description}</Text>:null}<Text style={styles.copy}>{docs[d.type]||'Not uploaded'}</Text></View><Pressable disabled={!intakeId||intakeStatus!=='draft'||busy} onPress={()=>uploadDocument(d)} style={[styles.upload,(!intakeId||intakeStatus!=='draft'||busy)&&{opacity:0.45}]}><Text style={styles.uploadText}>UPLOAD</Text></Pressable></View>)}
      {intakeId?<View style={styles.notice}><Text style={styles.noticeTitle}>ASSISTED INTAKE · {intakeStatus.toUpperCase()}</Text><Text style={styles.copy}>Reference: {intakeId}</Text><Text style={styles.copy}>{intakeStatus==='awaiting_farmer_claim'?'Give this reference to the farmer. They must sign up, verify this same phone number, then claim the application in Phase 1 Verification. The case is not visible to Admins until claimed.':'This pending intake is associated with the verified phone number entered above. The Agent cannot claim or approve it. Documents remain unapproved until the canonical scanner clears them after claim.'}</Text></View>:null}
      {!intakeId?<Pressable disabled={busy||!farmerAuthorized} onPress={async()=>{setBusy(true);try{const id=await createIntake();Alert.alert('Assisted draft created','Sensitive identifiers have been encrypted. Upload the mandatory NIN slip and any optional evidence.');}catch(e:any){Alert.alert('Could not create draft',e.message||'Try again.');}finally{setBusy(false);}}} style={[styles.primary,(!farmerAuthorized||busy)&&{opacity:0.45}]}>{busy?<ActivityIndicator color="#001b10"/>:<Text style={styles.primaryText}>CREATE ENCRYPTED ASSISTED DRAFT</Text>}</Pressable>:null}
      {intakeId&&intakeStatus==='draft'?<>
        <Pressable disabled={busy} onPress={async()=>{setBusy(true);try{await saveDraft();Alert.alert('Draft saved','Fields and encrypted identity credentials updated.');}catch(e:any){Alert.alert('Save failed',e.message);}finally{setBusy(false);}}} style={styles.secondary}><Text style={styles.buttonText}>SAVE DRAFT</Text></Pressable>
        <Pressable disabled={busy} onPress={refreshStatus} style={styles.secondary}><Text style={styles.buttonText}>REFRESH DOCUMENT SCAN STATUS</Text></Pressable>
        <Pressable disabled={busy} onPress={submit} style={styles.primary}>{busy?<ActivityIndicator color="#001b10"/>:<Text style={styles.primaryText}>SUBMIT · WAIT FOR FARMER CLAIM</Text>}</Pressable>
        <Pressable disabled={busy} onPress={cancelIntake} style={styles.secondary}><Text style={[styles.buttonText,{color:'#ff6677'}]}>CANCEL DRAFT</Text></Pressable>
      </>:intakeId?<Pressable disabled={busy} onPress={refreshStatus} style={styles.secondary}><Text style={styles.buttonText}>REFRESH INTAKE STATUS</Text></Pressable>:null}
    </>:null}
    {notice?<Text style={styles.copy}>{notice}</Text>:null}
  </ScrollView></KeyboardAvoidingView>;
}

const makeStyles=(p:any)=>StyleSheet.create({
 container:{flex:1,backgroundColor:p.obsidian},scroll:{padding:20,paddingTop:54,paddingBottom:60},center:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:p.obsidian},
 back:{color:p.textMuted,fontWeight:'900',fontSize:11,marginBottom:22},eyebrow:{color:p.neon,fontSize:9,fontWeight:'900',letterSpacing:2},title:{color:p.text,fontSize:26,fontWeight:'900',marginTop:8},copy:{color:p.textMuted,fontSize:11,lineHeight:17,marginTop:8,marginBottom:12},
 label:{color:p.text,fontSize:11,fontWeight:'800',marginBottom:7},input:{backgroundColor:p.surface,borderColor:p.border,borderWidth:1,borderRadius:10,color:p.text,padding:13,marginBottom:12,fontSize:13},
 section:{color:p.neon,fontSize:10,fontWeight:'900',letterSpacing:1.8,marginTop:22,marginBottom:12},notice:{padding:14,borderRadius:12,borderWidth:1,borderColor:p.border,backgroundColor:p.surface,marginVertical:12},noticeTitle:{color:p.neon,fontSize:10,fontWeight:'900',letterSpacing:1.2},consent:{paddingVertical:12},consentText:{color:p.text,fontSize:12,lineHeight:19},
 field:{marginBottom:10},options:{flexDirection:'row',flexWrap:'wrap',gap:7},option:{padding:9,borderWidth:1,borderColor:p.border,borderRadius:8},optionOn:{borderColor:p.neon,backgroundColor:'rgba(0,255,136,0.1)'},optionText:{color:p.textMuted,fontSize:11},optionTextOn:{color:p.neon,fontWeight:'900'},
 doc:{flexDirection:'row',alignItems:'center',padding:12,backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:10,marginBottom:8},upload:{padding:10,borderWidth:1,borderColor:p.neon,borderRadius:8},uploadText:{color:p.neon,fontWeight:'900',fontSize:10},
 secondary:{padding:15,borderWidth:1,borderColor:p.neon,borderRadius:10,alignItems:'center',marginTop:14},buttonText:{color:p.neon,fontWeight:'900',fontSize:11},primary:{padding:16,backgroundColor:p.neon,borderRadius:10,alignItems:'center',marginTop:9},primaryText:{color:'#001b10',fontWeight:'900',fontSize:11}
});
