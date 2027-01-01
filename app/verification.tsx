import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../src/theme';
import { useAuth } from '../src/store/auth';
import { supabase } from '../src/api/supabase';
import PhaseOneRegistrationFields from '../src/components/identity/PhaseOneRegistrationFields';
import { normalizeNigeriaPhone } from '../src/utils/nigeriaPhone';

type Field = { key: string; label: string; type?: string; required?: boolean; options?: string[]; placeholder?: string; locked?: boolean; };
type DocRequirement = { type: string; label?: string; required?: boolean; description?: string; };

function sha256(ascii: string) {
  const K: number[] = [];
  const primes: number[] = [];
  for (let n = 2; primes.length < 64; n++) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
    if (prime) primes.push(n);
  }
  for (const prime of primes) K.push((Math.pow(prime, 1 / 3) % 1 * 0x100000000) | 0);
  const msg = unescape(encodeURIComponent(ascii));
  const bitLen = msg.length * 8;
  const padLen = (56 - (msg.length + 1) % 64 + 64) % 64;
  const data = msg + '\x80' + String.fromCharCode(...new Array(padLen).fill(0)) +
    String.fromCharCode((bitLen >>> 24) & 255, (bitLen >>> 16) & 255, (bitLen >>> 8) & 255, bitLen & 255);
  const H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const rr = (x:number,n:number) => (x >>> n) | (x << (32-n));
  for (let i=0;i<data.length;i+=64) {
    const w = new Array(64).fill(0);
    for (let j=0;j<16;j++) w[j]=((data.charCodeAt(i+j*4)&255)<<24)|((data.charCodeAt(i+j*4+1)&255)<<16)|((data.charCodeAt(i+j*4+2)&255)<<8)|(data.charCodeAt(i+j*4+3)&255);
    for (let j=16;j<64;j++) { const a=w[j-15],b=w[j-2]; w[j]=(w[j-16]+(rr(a,7)^rr(a,18)^(a>>>3))+w[j-7]+(rr(b,17)^rr(b,19)^(b>>>10)))|0; }
    let [a,b,c,d,e,f,g,h]=H;
    for (let j=0;j<64;j++) { const t1=(h+(rr(e,6)^rr(e,11)^rr(e,25))+((e&f)^(~e&g))+K[j]+w[j])|0; const t2=((rr(a,2)^rr(a,13)^rr(a,22))+((a&b)^(a&c)^(b&c)))|0; h=g;g=f;f=e;e=(d+t1)|0;d=c;c=b;b=a;a=(t1+t2)|0; }
    [a,b,c,d,e,f,g,h].forEach((v,j)=>H[j]=(H[j]+v)|0);
  }
  return H.map(x=>(x>>>0).toString(16).padStart(8,'0')).join('');
}

export default function Verification() {
  const router=useRouter(); const {palette}=useTheme(); const user=useAuth((s:any)=>s.user);
  const styles=useMemo(()=>makeStyles(palette),[palette]);
  const [countries,setCountries]=useState<any[]>([]); const [country,setCountry]=useState('NG'); const [residence,setResidence]=useState('NG');
  const [config,setConfig]=useState<any>(null); const [jurisdictionStatus,setJurisdictionStatus]=useState<any>(null); const [globalBaseline,setGlobalBaseline]=useState<any>(null); const [caseId,setCaseId]=useState<string|null>(null);
  const [payload,setPayload]=useState<Record<string,any>>({}); const [docs,setDocs]=useState<Record<string,string>>({}); const [privateNin,setPrivateNin]=useState(''); const [privateBvn,setPrivateBvn]=useState(''); const [privateNinPresent,setPrivateNinPresent]=useState(false); const [privateBvnPresent,setPrivateBvnPresent]=useState(false);
  const [loading,setLoading]=useState(true); const [busy,setBusy]=useState(false); const [claimBusy,setClaimBusy]=useState(false); const [status,setStatus]=useState(''); const [caseStatus,setCaseStatus]=useState(''); const [correctionRequest,setCorrectionRequest]=useState<any>(null); const [phase2Gate,setPhase2Gate]=useState<any>(null); const [lockedPhone,setLockedPhone]=useState(''); const [lockedEmail,setLockedEmail]=useState(String(user?.email||''));
  const configuredFields:Field[]=config?.configuration?.registration_form?.fields||[];
  const globalFields:Field[]=(country.toUpperCase()==='NG'?[]:(globalBaseline?.template?.fields||[])).map((f:Field)=>({...f,locked:['contact_email','contact_phone'].includes(f.key)})).concat(country.toUpperCase()==='NG'?[]:[{key:'state',label:'State / Province / Region',type:'text',required:false,placeholder:'Select or enter your state, province or region'},{key:'district',label:'District / County / Municipality',type:'text',required:false,placeholder:'Select or enter your district, county or municipality'}]);
  const fields:Field[]=country.toUpperCase()==='NG'?configuredFields:[...globalFields,...configuredFields.filter(f=>!globalFields.some(g=>g.key===f.key))];
  const configuredDocs:DocRequirement[]=config?.configuration?.registration_form?.required_documents||[];
  const globalDocs:DocRequirement[]=country.toUpperCase()==='NG'?[]:(globalBaseline?.template?.documents||[]);
  const baselineDocTypes=new Set(globalDocs.map(d=>d.type));
  const allDocs:DocRequirement[]=[...globalDocs,...configuredDocs.filter(d=>!baselineDocTypes.has(d.type)),...(correctionRequest?.requested_document_types||[]).filter((type:string)=>!globalDocs.some(d=>d.type===type)&&!configuredDocs.some(d=>d.type===type)).map((type:string)=>({type,label:type,required:false}))];
  const requiredDocs:DocRequirement[]=allDocs.filter((d:DocRequirement)=>d.required!==false);
  const globalPreviewPayload={...payload,contact_phone:String(user?.phone||''),contact_email:String(user?.email||''),country_of_residence:residence};
  const loadCountries=useCallback(async()=>{const {data,error}=await supabase.from('countries').select('code,name').order('name');if(error)throw error;setCountries(data||[]);},[]);
  const loadConfig=useCallback(async(code:string)=>{setLoading(true);setConfig(null);setJurisdictionStatus(null);setGlobalBaseline(null);setCaseId(null);setDocs({});setPayload({});setPrivateNin('');setPrivateBvn('');setPrivateNinPresent(false);setPrivateBvnPresent(false);setCaseStatus('');setCorrectionRequest(null);try{const {data,error}=await supabase.rpc('identity_farmer_registration_config',{p_country_code:code});if(error)throw error;const {data:serviceStatus,error:serviceStatusError}=await supabase.rpc('identity_jurisdiction_service_status',{p_country_code:code});if(serviceStatusError)throw serviceStatusError;setJurisdictionStatus(serviceStatus);let baselineData:any=null;if(code.toUpperCase()!=='NG'){const {data,error:baselineError}=await supabase.rpc('identity_global_phase1_baseline',{p_country_code:code.toUpperCase()});if(baselineError)throw baselineError;baselineData=data;setGlobalBaseline(baselineData);}else{setGlobalBaseline(null);}const registrationEnabled=code.toUpperCase()==='NG'?serviceStatus?.registration_enabled===true:baselineData?.baseline_available===true&&baselineData?.registration_enabled===true;setConfig({...data,...serviceStatus,configuration:data?.configuration,registration_enabled:registrationEnabled});setStatus('');if(registrationEnabled){const {data:resume,error:resumeError}=await supabase.rpc('identity_farmer_registration_resume',{p_country_code:code});if(resumeError)throw resumeError;if(resume?.found){setCaseId(resume.case_id);setPayload(resume.payload||{});setDocs(resume.documents||{});setCaseStatus(String(resume.status||''));setCorrectionRequest(resume.correction_request||null);setPrivateNinPresent(resume.nin_present===true);setPrivateBvnPresent(resume.bvn_present===true);setStatus('Existing application status: '+resume.status);}}}catch(e:any){setStatus(e.message||'Could not load jurisdiction configuration.');}finally{setLoading(false);}},[]);
  useEffect(()=>{loadCountries().catch((e:any)=>setStatus(e.message));},[loadCountries]);
  useEffect(()=>{let live=true;(async()=>{if(!user?.id)return;setLockedEmail(String(user.email||''));try{const {data,error}=await supabase.from('user_phone_numbers').select('phone_e164').eq('user_id',user.id).eq('country_code','NG').not('verified_at','is',null).order('verified_at',{ascending:false}).limit(1).maybeSingle();if(error)throw error;if(live)setLockedPhone(String(data?.phone_e164||''));}catch(e:any){if(live)setStatus('Could not load your verified account phone: '+(e.message||'try again'));}})();return()=>{live=false;};},[user?.id,user?.email]);
  useFocusEffect(useCallback(()=>{let live=true;(async()=>{try{const {data,error}=await supabase.rpc('farmer_phase2_gate_status');if(error)throw error;if(live)setPhase2Gate(data);}catch{if(live)setPhase2Gate(null);}})();return()=>{live=false;};},[]));
  useEffect(()=>{if(country.length===2)loadConfig(country.toUpperCase());},[country,loadConfig]);

  const startCase=async()=>{
    if(!user?.id)throw new Error('Sign in to begin registration.');
    const {data,error}=await supabase.rpc('identity_farmer_registration_create_draft',{p_nationality_country_code:country.toUpperCase(),p_residence_country_code:residence.toUpperCase(),p_idempotency_key:'FARMER-'+user.id+'-'+country.toUpperCase()});
    if(error)throw error;setCaseId(data.case_id);return data.case_id as string;
  };
  const setField=(key:string,value:any)=>{if(key==='country_of_residence'){setResidence(String(value||'').toUpperCase().slice(0,2));return;}setPayload(p=>({...p,[key]:value}));};
  const normalizedPayload=()=>country.toUpperCase()==='NG'?(()=>{if(!lockedPhone)throw new Error('Verify a Nigerian mobile number on your GAIA account before starting Phase 1.');return {...payload,phone:normalizeNigeriaPhone(lockedPhone),email:lockedEmail||''};})():({...payload,contact_phone:String(user?.phone||''),contact_email:String(user?.email||''),country_of_residence:residence});
  const claimAgentAssistedApplication=async()=>{
    setClaimBusy(true);
    try{
      const {data,error}=await supabase.rpc('identity_farmer_claim_agent_assisted_intake');
      if(error)throw error;
      if(data?.claimed!==true){Alert.alert('No pending application','No submitted Agent-assisted Nigeria Phase 1 application was found for your verified Nigerian phone number. Confirm that you have verified the same number the Agent entered.');return;}
      Alert.alert('Application claimed','The Agent-assisted application is now linked to your GAIA account as a draft. Review your details, wait for document security scanning to clear, then submit it for authorised Admin review.');
      setCountry('NG');setResidence('NG');await loadConfig('NG');
    }catch(e:any){Alert.alert('Could not claim application',e.message||'Verify your Nigerian phone number and try again.');}
    finally{setClaimBusy(false);}
  };
  const refreshRegistrationStatus=async()=>{
    if(!caseId)return;
    setBusy(true);
    try{
      const {data,error}=await supabase.rpc('identity_farmer_registration_resume',{p_country_code:country.toUpperCase()});
      if(error)throw error;
      if(!data?.found)throw new Error('No registration case was found for this jurisdiction.');
      setPayload(data.payload||{});setDocs(data.documents||{});setCaseStatus(String(data.status||''));
      setCorrectionRequest(data.correction_request||null);setPrivateNinPresent(data.nin_present===true);setPrivateBvnPresent(data.bvn_present===true);
      Alert.alert('Status refreshed','Latest document scan and application status loaded.');
    }catch(e:any){Alert.alert('Refresh failed',e.message||'Could not refresh registration status.');}
    finally{setBusy(false);}
  };
  const isCorrection=caseStatus==='correction_required';
  const registrationEditable=!caseStatus||caseStatus==='draft'||caseStatus==='rejected'||isCorrection;
  const requestedFields:string[]=Array.isArray(correctionRequest?.requested_field_keys)?correctionRequest.requested_field_keys:[];
  const requestedDocs:string[]=Array.isArray(correctionRequest?.requested_document_types)?correctionRequest.requested_document_types:[];
  const fieldEditable=(key:string)=>registrationEditable&&(!isCorrection||requestedFields.includes(key));
  const docEditable=(type:string)=>registrationEditable&&(!isCorrection||requestedDocs.includes(type));
  const uploadDoc=async(req:DocRequirement)=>{
    if(!docEditable(req.type))return Alert.alert('Document locked','The Admin did not request a replacement for this document.');
    try{
      let id=caseId;if(!id)id=await startCase();
      let file:any;
      if(req.type==='SELFIE_PHOTOGRAPH'){
        const permission=await ImagePicker.requestCameraPermissionsAsync();
        if(!permission.granted)throw new Error('Camera permission is required to take your required selfie. You can enable it in device settings.');
        const captured=await ImagePicker.launchCameraAsync({mediaTypes:['images'],cameraType:ImagePicker.CameraType.front,allowsEditing:true,aspect:[1,1],quality:0.85});
        if(captured.canceled||!captured.assets?.[0])return;
        const asset=captured.assets[0];
        file={uri:asset.uri,name:asset.fileName||('selfie-'+Date.now()+'.jpg'),mimeType:asset.mimeType||'image/jpeg',size:asset.fileSize};
      }else{
        const picked=await DocumentPicker.getDocumentAsync({type:['application/pdf','image/jpeg','image/png','image/webp'],copyToCacheDirectory:true,multiple:false});
        if(picked.canceled||!picked.assets?.[0])return;
        file=picked.assets[0];
      }
      const response=await fetch(file.uri);const blob=await response.blob();
      const size=Number(file.size||blob.size||0);if(!size||size>10*1024*1024)throw new Error('File must be between 1 byte and 10 MB.');
      const mime=file.mimeType||blob.type||'application/octet-stream';if(!['application/pdf','image/jpeg','image/png','image/webp'].includes(mime))throw new Error('Unsupported file type.');
      if(req.type==='SELFIE_PHOTOGRAPH'&&!mime.startsWith('image/'))throw new Error('A selfie must be an image.');
      const bytes=await blob.arrayBuffer();
      const binary=Array.from(new Uint8Array(bytes)).map(b=>String.fromCharCode(b)).join('');
      const hash=sha256(binary);const ext=(file.name.split('.').pop()||'bin').replace(/[^a-zA-Z0-9]/g,'').toLowerCase();
      const path=user.id+'/'+id+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.'+ext;
      const {error:upErr}=await supabase.storage.from('identity-onboarding-documents').upload(path,blob,{contentType:mime,upsert:false});if(upErr)throw upErr;
      const {data,error}=await supabase.rpc('identity_farmer_document_register',{p_case_id:id,p_document_type:req.type,p_storage_path:path,p_filename:String(file.name||'evidence-upload').slice(0,180),p_mime_type:mime,p_byte_size:size,p_sha256_hex:hash});
      if(error){await supabase.storage.from('identity-onboarding-documents').remove([path]);throw error;}
      setDocs(d=>({...d,[req.type]:data.status}));Alert.alert('Evidence uploaded','The file is privately stored and awaiting security scanning. It cannot be used for final approval until cleared.');
    }catch(e:any){Alert.alert('Upload failed',e.message||'Unable to upload evidence.');}
  };
  const applicantAge=()=>{const dob=String(payload.date_of_birth||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(dob))return null;const d=new Date(dob+'T00:00:00');if(Number.isNaN(d.getTime()))return null;const now=new Date();let age=now.getFullYear()-d.getFullYear();if(now.getMonth()<d.getMonth()||(now.getMonth()===d.getMonth()&&now.getDate()<d.getDate()))age--;return age;};
  const save=async()=>{setBusy(true);try{const normalized=normalizedPayload();let id=caseId;if(!id)id=await startCase();const {error}=await supabase.rpc('identity_farmer_registration_save_payload',{p_case_id:id,p_payload:normalized});if(error)throw error;setPayload(normalized);if(country.toUpperCase()==='NG'&&privateNin.trim()){const {error:privateError}=await supabase.rpc('identity_farmer_private_identifier_submit',{p_case_id:id,p_nin:privateNin,p_bvn:privateBvn||null});if(privateError)throw privateError;setPrivateNinPresent(true);setPrivateBvnPresent(applicantAge()!==null&&applicantAge()!>=18);}Alert.alert('Draft saved','Profile details saved. NIN/BVN are stored separately in the encrypted identity vault.');}catch(e:any){Alert.alert('Save failed',e.message);}finally{setBusy(false);}};
  const submit=async()=>{if(country.toUpperCase()==='NG'){const age=applicantAge();if(!privateNinPresent&&!/^\d{11}$/.test(privateNin.replace(/[\s-]/g,'')))return Alert.alert('NIN required','Enter your valid 11-digit NIN.');if(age===null)return Alert.alert('Date of birth required','Enter a valid date of birth before submitting identity details.');if(age>=18&&!privateBvnPresent&&!/^\d{11}$/.test(privateBvn.replace(/[\s-]/g,'')))return Alert.alert('BVN required','Applicants aged 18 and above must enter an 11-digit BVN.');if(age<18&&privateBvn.trim())return Alert.alert('BVN not applicable','Applicants under 18 must not enter a BVN.');}if(country.toUpperCase()==='NG'&&!lockedPhone)return Alert.alert('Phone verification required','Verify a Nigerian mobile number on your GAIA account before starting Phase 1.');const formPayload: Record<string, any> = country.toUpperCase()==='NG' ? payload : globalPreviewPayload;for(const f of fields){if(country.toUpperCase()==='NG'&&['phone','email'].includes(f.key))continue;if(f.required&&String(formPayload[f.key]??'').trim()==='')return Alert.alert('Missing information',f.label+' is required.');}for(const d of requiredDocs){if(!docs[d.type])return Alert.alert('Missing document',d.label||d.type+' is required.');if(docs[d.type]==='scan_pending')return Alert.alert('Security scan pending','Wait until all required documents have passed the security scan.');}
    setBusy(true);try{let id=caseId;if(!id)id=await startCase();const normalized=normalizedPayload();let saved=await supabase.rpc('identity_farmer_registration_save_payload',{p_case_id:id,p_payload:normalized});if(saved.error)throw saved.error;setPayload(normalized);if(country.toUpperCase()==='NG'&&privateNin.trim()){const {error:privateError}=await supabase.rpc('identity_farmer_private_identifier_submit',{p_case_id:id,p_nin:privateNin,p_bvn:privateBvn||null});if(privateError)throw privateError;setPrivateNinPresent(true);setPrivateBvnPresent(applicantAge()!==null&&applicantAge()!>=18);}const {data,error}=await supabase.rpc('identity_farmer_registration_submit',{p_case_id:id});if(error)throw error;Alert.alert('Registration submitted','Your application is now awaiting Darkmoor Admin manual review.',[{text:'OK',onPress:()=>router.replace('/(tabs)' as any)}]);}catch(e:any){Alert.alert('Submission blocked',e.message||'Could not submit.');}finally{setBusy(false);}};

  if(!user)return <View style={styles.center}><Text style={styles.title}>Sign in required</Text></View>;
  return <KeyboardAvoidingView style={styles.container} behavior={Platform.OS==='ios'?'padding':undefined}><ScrollView contentContainerStyle={styles.scroll}>
    <Pressable onPress={()=>router.back()}><Text style={styles.back}>← BACK</Text></Pressable>
    <Text style={styles.eyebrow}>GAIA GLOBAL IDENTITY · PHASE 01</Text><Text style={styles.title}>Farmer Registration</Text>
    <Text style={styles.copy}>Nigeria Phase 1 self-registration uses the same personal and residence details as the Agent intake: name, date of birth, sex, phone, email, state, LGA, ward, community and residential address. Farm GPS, farm size, crops and banking are handled separately during Phase 2. Nigeria uses its configured Phase 1 and Agent-assisted workflow. Other supported countries use GAIA's shared Global Phase 1 intake and Darkmoor internal manual review. Identity evidence does not imply government verification.</Text>
    {country.toUpperCase()==='NG'?<View style={styles.notice}><Text style={styles.noticeTitle}>AGENT-ASSISTED APPLICATION?</Text><Text style={styles.copy}>If an Agent prepared a Nigeria Phase 1 application for you, first sign in to your own GAIA account and complete Nigerian phone verification for the same number used on that application. Then claim it here. The Agent cannot claim it for you.</Text><Pressable disabled={claimBusy} onPress={claimAgentAssistedApplication} style={styles.secondary}>{claimBusy?<ActivityIndicator color={palette.neon}/>:<Text style={styles.buttonText}>FIND & CLAIM MY AGENT-ASSISTED APPLICATION</Text>}</Pressable></View>:null}
    {phase2Gate?.phase2_unlocked?<View style={styles.notice}><Text style={styles.noticeTitle}>PHASE 1 APPROVED · PHASE 2 UNLOCKED</Text><Text style={styles.copy}>Your registration has been approved by an authorised Admin. You can now complete farm and agricultural verification.</Text><Pressable onPress={()=>router.push(('/agent/verify?farmerId='+user.id+'&selfService=1') as any)} style={styles.primary}><Text style={styles.primaryText}>CONTINUE TO FARM VERIFICATION →</Text></Pressable></View>:null}
    {phase2Gate&&!phase2Gate.phase2_unlocked?<Text style={styles.copy}>Phase 2 status: {phase2Gate.phase1_status||'not started'}. Farm verification unlocks only after Phase 1 Admin approval.</Text>:null}
    <Text style={styles.label}>NATIONALITY / REGISTRATION JURISDICTION</Text>
    <TextInput editable={!isCorrection} value={country} onChangeText={v=>setCountry(v.toUpperCase().slice(0,2))} placeholder="ISO alpha-2 code, e.g. NG" placeholderTextColor={palette.textDim} autoCapitalize="characters" style={styles.input}/>
    {countries.length>0?<ScrollView horizontal showsHorizontalScrollIndicator={false} style={{maxHeight:44}}>{countries.filter(c=>c.code.includes(country)||c.name.toLowerCase().includes(country.toLowerCase())).slice(0,8).map(c=><Pressable disabled={isCorrection} key={c.code} onPress={()=>setCountry(c.code)} style={[styles.countryChip,isCorrection&&{opacity:0.45}] }><Text style={styles.optionText}>{c.name} ({c.code})</Text></Pressable>)}</ScrollView>:null}
    <Text style={styles.label}>COUNTRY OF RESIDENCE</Text><TextInput editable={!isCorrection} value={residence} onChangeText={v=>setResidence(v.toUpperCase().slice(0,2))} autoCapitalize="characters" style={styles.input}/>
    {loading?<ActivityIndicator color={palette.neon} style={{margin:24}}/>:null}
    {!loading&&config?.registration_enabled!==true&&globalBaseline?.baseline_available===true?<><View style={styles.notice}><Text style={styles.noticeTitle}>GLOBAL PHASE 1 REGISTRATION FORM · V{globalBaseline?.template_version||1}</Text><Text style={styles.copy}>This is GAIA's shared Global Phase 1 form for non-Nigeria jurisdictions. Nigeria continues to use its existing Nigeria-specific self-registration and Agent-assisted workflows. Signup phone and email are displayed from your authenticated GAIA account and cannot be edited here. Registration is open through GAIA's shared baseline. Applications enter manual review by authorised Darkmoor Admins. This does not certify local legal compliance or enable government-provider verification.</Text><Text style={styles.copy}>Platform status: {jurisdictionStatus?.platform_status||'unknown'} · Baseline Available: YES · Registration Enabled: YES · Government Verification Enabled: NO</Text></View><Text style={styles.section}>PHASE 1 · COMMON REGISTRATION FIELDS</Text><PhaseOneRegistrationFields fields={(globalBaseline?.template?.fields||[]) as Field[]} payload={globalPreviewPayload} setField={setField} palette={palette} editableForField={()=>true} countryCode={residence} /><Text style={styles.copy}>Date of birth, country of residence and residential address are required in this common form. Phone and email are account-bound fields, not editable registration inputs. A front-camera selfie and at least one government-issued identity document are required for non-Nigeria Phase 1. The government document is uploaded as evidence; GAIA does not claim government-provider verification. You can submit for Darkmoor internal manual review once the required information and scanned documents are complete.</Text>{(globalBaseline?.template?.documents||[]).map((d:DocRequirement)=><View key={d.type} style={styles.doc}><View style={{flex:1}}><Text style={styles.label}>{d.label||d.type} · REQUIRED</Text><Text style={styles.copy}>{d.description||'Required identity evidence for this Phase 1 baseline.'}</Text></View><Text style={styles.uploadText}>REQUIRED</Text></View>)}</>:null}
    {isCorrection?<View style={styles.notice}><Text style={styles.noticeTitle}>ADMIN REQUESTED CORRECTIONS</Text><Text style={styles.copy}>{correctionRequest?.message||'Please correct only the fields and documents marked for correction below.'}</Text><Text style={styles.copy}>🔒 Unselected fields and documents are locked. Information marked OK cannot be changed.</Text></View>:null}
    {config?.registration_enabled===true?<><Text style={styles.section}>PERSONAL & IDENTITY DETAILS</Text>{country.toUpperCase()==='NG'?<View style={styles.notice}><Text style={styles.noticeTitle}>GAIA ACCOUNT CONTACTS · LOCKED</Text><Text style={styles.copy}>Mobile: {lockedPhone||'No verified Nigerian phone. Verify your phone before continuing.'}</Text><Text style={styles.copy}>Email: {lockedEmail||'Not provided on this GAIA account'}</Text><Text style={styles.copy}>These contacts come from your authenticated GAIA account and cannot be replaced in Phase 1.</Text></View>:null}{<PhaseOneRegistrationFields fields={fields.filter(f=>!(country.toUpperCase()==='NG'&&['nin','bvn','phone','email'].includes(f.key)))} payload={country.toUpperCase()==='NG'?payload:globalPreviewPayload} setField={setField} palette={palette} editableForField={fieldEditable} fieldMeta={(key)=>({suffix:isCorrection?(fieldEditable(key)?'CORRECTION REQUESTED':'VERIFIED / LOCKED'):'',instruction:correctionRequest?.field_instructions?.[key] ? 'Admin: '+correctionRequest.field_instructions[key] : ''})} />}
      {country.toUpperCase()==='NG'?<><Text style={styles.section}>NIGERIAN IDENTITY CREDENTIALS</Text>{privateNinPresent&&(applicantAge()===null||applicantAge()!<18||privateBvnPresent)?<Text style={styles.copy}>NIN{privateBvnPresent?' and BVN':''} are already on file in encrypted form. You do not need to re-enter these identifiers to submit the claimed application.</Text>:<><View style={styles.field}><Text style={styles.label}>NATIONAL IDENTIFICATION NUMBER (NIN) *</Text><TextInput value={privateNin} onChangeText={setPrivateNin} keyboardType="number-pad" maxLength={11} secureTextEntry style={styles.input} placeholder="Enter 11-digit NIN" placeholderTextColor={palette.textDim}/></View>{applicantAge()!==null&&applicantAge()!>=18?<View style={styles.field}><Text style={styles.label}>BANK VERIFICATION NUMBER (BVN) *</Text><TextInput value={privateBvn} onChangeText={setPrivateBvn} keyboardType="number-pad" maxLength={11} secureTextEntry style={styles.input} placeholder="Enter 11-digit BVN" placeholderTextColor={palette.textDim}/></View>:<Text style={styles.copy}>BVN is not requested for applicants under 18. NIN remains required.</Text>}</>}<Text style={styles.copy}>NIN and BVN are stored only in the encrypted identity vault. Entry does not mean government verification.</Text></>:null}
      <Text style={styles.section}>DOCUMENTS & EVIDENCE</Text>{allDocs.map(d=>{const editable=docEditable(d.type);const requested=requestedDocs.includes(d.type);return <View key={d.type} style={[styles.doc,!editable&&{opacity:0.65}]}><View style={{flex:1}}><Text style={styles.label}>{d.label||d.type} {d.required===false?'· OPTIONAL':'· REQUIRED'} {isCorrection?(requested?'· REPLACEMENT REQUESTED':'· 🔒 LOCKED'):''}</Text>{d.description?<Text style={styles.copy}>{d.description}</Text>:null}<Text style={styles.copy}>{docs[d.type]||'Not uploaded'}</Text></View><Pressable disabled={!editable||busy} onPress={()=>uploadDoc(d)} style={[styles.upload,!editable&&{opacity:0.45}]}><Text style={styles.uploadText}>{isCorrection&&!requested?'LOCKED':d.type==='SELFIE_PHOTOGRAPH'?'TAKE SELFIE':'UPLOAD'}</Text></Pressable></View>;})}
      <View style={styles.notice}><Text style={styles.noticeTitle}>PRIVATE DOCUMENT HANDLING</Text><Text style={styles.copy}>Documents are stored in a private bucket, with owner- and jurisdiction-scoped access. Uploads remain pending until a security scanner clears them.</Text></View>
      <Pressable disabled={busy||!caseId} onPress={refreshRegistrationStatus} style={[styles.secondary,!caseId&&{opacity:0.45}]}><Text style={styles.buttonText}>REFRESH APPLICATION & DOCUMENT SCAN STATUS</Text></Pressable>
      <Pressable disabled={busy||!registrationEditable} onPress={save} style={[styles.secondary,!registrationEditable&&{opacity:0.45}]}>{busy?<ActivityIndicator color={palette.neon}/>:<Text style={styles.buttonText}>{isCorrection?'SAVE REQUESTED CORRECTIONS':'SAVE DRAFT'}</Text>}</Pressable>
      <Pressable disabled={busy||!registrationEditable} onPress={submit} style={[styles.primary,!registrationEditable&&{opacity:0.45}]}>{busy?<ActivityIndicator color="#001b10"/>:<Text style={styles.primaryText}>{isCorrection?'RESUBMIT CORRECTIONS FOR REVIEW':'SUBMIT FOR REVIEW'}</Text>}</Pressable>
    </>:null}
    {status?<Text style={styles.error}>{status}</Text>:null}
  </ScrollView></KeyboardAvoidingView>;
}
const makeStyles=(p:any)=>StyleSheet.create({
 container:{flex:1,backgroundColor:p.obsidian},scroll:{padding:20,paddingTop:56,paddingBottom:60},center:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:p.obsidian},
 back:{color:p.textMuted,fontWeight:'900',fontSize:11,marginBottom:22},eyebrow:{color:p.neon,fontSize:9,fontWeight:'900',letterSpacing:2},title:{color:p.text,fontSize:28,fontWeight:'900',marginTop:8},copy:{color:p.textMuted,fontSize:11,lineHeight:17,marginTop:8,marginBottom:12},
 label:{color:p.text,fontSize:11,fontWeight:'800',marginBottom:7},input:{backgroundColor:p.surface,borderColor:p.border,borderWidth:1,borderRadius:10,color:p.text,padding:13,marginBottom:14,fontSize:13},
 section:{color:p.neon,fontSize:10,fontWeight:'900',letterSpacing:1.8,marginTop:24,marginBottom:12},notice:{padding:14,borderRadius:12,borderWidth:1,borderColor:p.border,backgroundColor:p.surface,marginVertical:12},noticeTitle:{color:p.neon,fontSize:10,fontWeight:'900',letterSpacing:1.2},
 field:{marginBottom:10},options:{flexDirection:'row',flexWrap:'wrap',gap:7},option:{padding:9,borderWidth:1,borderColor:p.border,borderRadius:8},optionOn:{borderColor:p.neon,backgroundColor:'rgba(0,255,136,0.1)'},optionText:{color:p.textMuted,fontSize:11},optionTextOn:{color:p.neon,fontWeight:'900'},
 countryChip:{padding:9,backgroundColor:p.surface,borderRadius:8,marginRight:6},doc:{flexDirection:'row',alignItems:'center',padding:12,backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:10,marginBottom:8},upload:{padding:10,borderWidth:1,borderColor:p.neon,borderRadius:8},uploadText:{color:p.neon,fontWeight:'900',fontSize:10},secondary:{padding:15,borderWidth:1,borderColor:p.neon,borderRadius:10,alignItems:'center',marginTop:14},buttonText:{color:p.neon,fontWeight:'900',fontSize:11},primary:{padding:16,backgroundColor:p.neon,borderRadius:10,alignItems:'center',marginTop:9},primaryText:{color:'#001b10',fontWeight:'900',fontSize:11},error:{color:'#ff526b',marginTop:12}
});