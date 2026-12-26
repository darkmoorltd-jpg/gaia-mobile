import React, { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { supabase } from '../api/supabase';

type Domain = 'animal' | 'aquaculture';
type Props = { domain: Domain };
const API_BASE = 'https://gaia-api-xuly.onrender.com';
const C = { bg: '#020604', panel: '#08130F', panel2: '#0B2419', neon: '#00FF88', text: '#F1FFF7', muted: '#91A69A', border: '#123D2B', blue: '#48D7E8' };

export default function DomainIDScreen({ domain }: Props) {
  const router = useRouter();
  const aqua = domain === 'aquaculture';
  const title = aqua ? 'AquacultureID' : 'AnimalID';
  const subtitle = aqua ? 'Aquatic Intelligence' : 'Veterinary Intelligence';
  const accent = aqua ? C.blue : C.neon;
  const [page, setPage] = useState<'dashboard'|'identify'|'diagnose'|'water'|'history'|'report'>('dashboard');
  const [photo, setPhoto] = useState<string | null>(null);
  const [visionResult, setVisionResult] = useState<any>(null);
  const [visionMessage, setVisionMessage] = useState('');
  const [species, setSpecies] = useState('');
  const [age, setAge] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [duration, setDuration] = useState('');
  const [stock, setStock] = useState('');
  const [dead, setDead] = useState('');
  const [water, setWater] = useState({ temperature:'', ph:'', oxygen:'', ammonia:'', nitrite:'' });
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);

  const setSelectedPhoto = (uri: string) => { setPhoto(uri); setVisionResult(null); setVisionMessage(''); };
  const pickPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert('Permission required', 'Allow photo-library access to attach an image.'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, allowsEditing: true });
    if (!result.canceled && result.assets?.[0]?.uri) setSelectedPhoto(result.assets[0].uri);
  };
  const takePhoto = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) { Alert.alert('Permission required', 'Allow camera access to photograph the subject.'); return; }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9, allowsEditing: true });
    if (!result.canceled && result.assets?.[0]?.uri) setSelectedPhoto(result.assets[0].uri);
  };
  const identifyPhoto = async () => {
    if (!photo) { Alert.alert('Photograph required', 'Take or select a photograph first.'); return; }
    setBusy(true);
    setVisionMessage('Checking image quality, then identifying the subject with DeepSeek…');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user?.id) throw new Error('Sign in again before uploading an image.');
      const response = await fetch(photo);
      const bytes = new Uint8Array(await response.arrayBuffer());
      const objectPath = session.user.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.jpg';
      const upload = await supabase.storage.from('gaia-domain-images').upload(objectPath, bytes, {
        contentType: 'image/jpeg', upsert: false,
      });
      if (upload.error) throw new Error(upload.error.message || 'Secure image upload failed.');
      const result = await request('/domain-vision/identify', 'POST', { domain, object_path: objectPath });
      setVisionResult(result);
      setVisionMessage(result.message || result.identification?.user_message || '');
      if (result.decision === 'accepted') {
        const identified = result.identification;
        const label = identified?.common_name || identified?.scientific_name;
        if (label) setSpecies(label);
        Alert.alert('Subject identified', (label || 'Subject accepted') + '. You can continue with the case intake.');
      } else {
        Alert.alert('Photograph needs attention', result.message || result.identification?.user_message || 'Please take another photograph.');
      }
    } catch (e: any) {
      setVisionMessage(e?.message || 'Visual identification failed. Please try again.');
      Alert.alert('Image identification failed', e?.message || 'Please try again.');
    } finally { setBusy(false); }
  };

  const request = async (path: string, method='GET', body?: any) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('Your GAIA session has expired. Sign in again.');
    const response = await fetch(API_BASE + path, {
      method,
      headers: { Authorization: 'Bearer ' + session.access_token, ...(body ? { 'Content-Type':'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload = await response.json().catch(()=>({detail:'Unexpected server response'}));
    if (!response.ok) throw new Error(payload.detail || 'GAIA could not complete this request.');
    return payload;
  };

  const submitCase = async (waterOnly=false) => {
    if (!species.trim()) { Alert.alert('Species required','Enter the animal or aquatic species.'); return; }
    if (!waterOnly && !symptoms.trim()) { Alert.alert('Symptoms required','Describe at least one observed sign.'); return; }
    setBusy(true);
    try {
      const symptomList = symptoms.split(/[,;\n]/).map(s=>s.trim()).filter(Boolean);
      const measurements: any = {};
      if (water.temperature.trim()) measurements.temp_c = {value:Number(water.temperature),unit:'°C'};
      if (water.ph.trim()) measurements.ph_value = {value:Number(water.ph),unit:'pH units'};
      if (water.oxygen.trim()) measurements.dissolved_oxygen_mg_l = {value:Number(water.oxygen),unit:'mg/L'};
      if (water.ammonia.trim()) measurements.tan = {value:Number(water.ammonia),unit:'mg/L as N'};
      if (water.nitrite.trim()) measurements.no2 = {value:Number(water.nitrite),unit:'mg/L'};
      if (Object.values(measurements).some((v:any)=>!Number.isFinite(v.value))) throw new Error('Water readings must be valid numbers.');
      const body: any = {
        species: species.trim(), age: age.trim(), life_stage: age.trim(), duration: duration.trim(),
        symptoms: waterOnly ? [] : symptomList,
        presenting_complaint: waterOnly ? 'Water quality screening' : symptoms.trim(),
        dead_count: dead.trim() ? Number(dead) : null,
        estimated_population: stock.trim() ? Number(stock) : null,
        affected_count: dead.trim() ? Number(dead) : null,
        rapid_mortality: Number(dead||0) > 0,
        water_measurements: measurements,
      };
      const path = aqua ? '/aquacultureid/cases' : '/animalid/cases';
      const saved = await request(path,'POST',body);
      setReport(saved);
      setPage('report');
      // The image identification is a separate triage step; disease analysis still uses the verified knowledge engine.
    } catch (e:any) { Alert.alert('Unable to submit case',e?.message || 'Please try again.'); }
    finally { setBusy(false); }
  };

  const loadHistory = async () => {
    setBusy(true);
    try {
      const rows = await request(aqua?'/aquacultureid/history':'/animalid/history');
      setHistory(Array.isArray(rows)?rows:[]);
      setPage('history');
    } catch(e:any) { Alert.alert('History unavailable',e?.message || 'Please try again.'); }
    finally { setBusy(false); }
  };

  const field = (label: string, value: string, onChangeText: (v:string)=>void, placeholder='Enter value') => (
    <View style={styles.fieldWrap}><Text style={styles.fieldLabel}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={C.muted} style={styles.input} /></View>
  );
  const action = (label:string, onPress:()=>void, primary=false) => <Pressable disabled={busy} onPress={onPress} style={[styles.action,{borderColor:accent,backgroundColor:primary?accent:'transparent'},busy&&{opacity:0.55}]}>{busy?<ActivityIndicator color={primary?C.bg:accent}/>:<Text style={[styles.actionText,{color:primary?C.bg:accent}]}>{label}</Text>}</Pressable>;
  const card = (emoji:string,label:string,detail:string,onPress:()=>void) => <Pressable key={label} onPress={onPress} style={styles.module}><Text style={styles.moduleIcon}>{emoji}</Text><View style={{flex:1}}><Text style={styles.moduleTitle}>{label}</Text><Text style={styles.muted}>{detail}</Text></View><Text style={{color:accent,fontSize:22}}>›</Text></Pressable>;

  const result = report?.result || {};
  const candidates = Array.isArray(result.candidates)?result.candidates:[];
  const alerts = Array.isArray(result.alerts)?result.alerts:[];
  return <View style={styles.root}>
    <View style={styles.top}><Pressable onPress={()=>page==='dashboard'?router.back():setPage('dashboard')}><Text style={{color:accent,fontSize:16,fontWeight:'800'}}>‹ BACK</Text></Pressable><Text style={styles.brand}>GAIA</Text></View>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={[styles.hero,{borderColor:accent+'66'}]}><Text style={{fontSize:34}}>{aqua?'🐟':'🐾'}</Text><Text style={[styles.title,{color:accent}]}>{title}</Text><Text style={styles.subtitle}>{subtitle}</Text><Text style={styles.muted}>{aqua?'Species • Fish health • Water quality • Pond management':'Species • Clinical signs • Disease assessment • Animal health'}</Text></View>
      {page==='dashboard' && <>
        <Text style={styles.section}>DIAGNOSTIC WORKSPACE</Text>
        {card('📷',aqua?'Identify aquatic species':'Identify an animal','DeepSeek visual identification with image quality checks',()=>setPage('identify'))}
        {card('🧬',aqua?'Fish health diagnosis':'Veterinary diagnosis','Submit structured signs to the specialist knowledge engine',()=>setPage('diagnose'))}
        {aqua && card('💧','Water quality analysis','Save pond readings and screen against approved references',()=>setPage('water'))}
        {card('📁','Report history','Load your authenticated saved cases',loadHistory)}
        <View style={styles.note}><Text style={styles.noteTitle}>SPECIALIST KNOWLEDGE SYSTEM</Text><Text style={styles.muted}>{aqua?'Aquaculture Brain: species, pathogens, clinical signs and water parameters.':'Veterinary Brain: species, diseases, symptoms and diagnostic tests.'}</Text></View>
      </>}
      {page==='identify' && <>
        <Text style={styles.section}>SPECIES INTAKE</Text>
        <Pressable onPress={pickPhoto} style={[styles.upload,{borderColor:accent}]}><Text style={{fontSize:28}}>📷</Text><Text style={styles.moduleTitle}>{photo?'Replace photograph':'Add photograph'}</Text><Text style={styles.muted}>Private upload · blur and lighting checks · DeepSeek subject routing.</Text></Pressable>
        {photo ? <Image source={{uri:photo}} style={styles.preview}/> : null}
        <View style={{flexDirection:'row',gap:8}}>
          {action('TAKE PHOTO',takePhoto,false)}
          {action('CHOOSE PHOTO',pickPhoto,false)}
        </View>
        {photo ? action('CHECK IMAGE & IDENTIFY WITH DEEPSEEK',identifyPhoto,true) : null}
        {visionMessage ? <View style={styles.note}><Text style={styles.muted}>{visionMessage}</Text></View> : null}
        {visionResult?.identification ? <View style={styles.note}>
          <Text style={styles.noteTitle}>VISUAL IDENTIFICATION</Text>
          <Text style={styles.moduleTitle}>{visionResult.identification.common_name || 'Subject detected'}</Text>
          <Text style={styles.muted}>{visionResult.identification.scientific_name || 'Scientific name uncertain'} · {visionResult.identification.organism_type || 'organism'}</Text>
          <Text style={styles.muted}>Model estimate: {Math.round((visionResult.identification.identification_confidence || 0)*100)}% · Not a calibrated probability</Text>
        </View> : null}
        {field(aqua?'Species name':'Animal species',species,setSpecies,aqua?'e.g. Nile tilapia':'e.g. cattle, goat, poultry')}
        {field(aqua?'Life stage':'Age / life stage',age,setAge,'e.g. juvenile, adult')}
        {action('CONTINUE TO CASE',()=>setPage('diagnose'),true)}
      </>}
      {page==='diagnose' && <>
        <Text style={styles.section}>CASE INTAKE</Text>
        {field('Species',species,setSpecies,aqua?'e.g. catfish or tilapia':'e.g. cattle, sheep, goat, poultry')}
        {field(aqua?'Observed signs':'Clinical signs',symptoms,setSymptoms,'Separate signs with commas')}
        {field('Duration',duration,setDuration,'e.g. 2 days')}
        {aqua ? <>{field('Total stock',stock,setStock,'Number of animals in pond')}{field('Dead / affected',dead,setDead,'Number dead or affected')}<Text style={styles.section}>WATER CONTEXT</Text>{field('Temperature (°C)',water.temperature,v=>setWater(p=>({...p,temperature:v})))}{field('pH',water.ph,v=>setWater(p=>({...p,ph:v})))}{field('Dissolved oxygen (mg/L)',water.oxygen,v=>setWater(p=>({...p,oxygen:v})))}{field('Total ammonia nitrogen (mg/L as N)',water.ammonia,v=>setWater(p=>({...p,ammonia:v})))}{field('Nitrite (mg/L)',water.nitrite,v=>setWater(p=>({...p,nitrite:v})))}}</> : null}
        <Pressable onPress={pickPhoto} style={styles.secondary}><Text style={{color:accent,fontWeight:'800'}}>{photo?'PHOTO ATTACHED · CHANGE':'＋ ATTACH PHOTO'}</Text></Pressable>
        {action('SUBMIT & ANALYSE CASE',()=>submitCase(false),true)}
        <Text style={styles.disclaimer}>The engine returns a differential assessment, not a confirmed diagnosis. A veterinarian or aquatic animal-health professional may need to examine and test the animal or stock.</Text>
      </>}
      {page==='water' && <>
        <Text style={styles.section}>POND WATER SCREEN</Text>
        {field('Species',species,setSpecies,'e.g. Nile tilapia')}
        {field('Life stage',age,setAge,'e.g. fry, fingerling, grow-out')}
        {field('Temperature (°C)',water.temperature,v=>setWater(p=>({...p,temperature:v})))}
        {field('pH',water.ph,v=>setWater(p=>({...p,ph:v})))}
        {field('Dissolved oxygen (mg/L)',water.oxygen,v=>setWater(p=>({...p,oxygen:v})))}
        {field('Total ammonia nitrogen (mg/L as N)',water.ammonia,v=>setWater(p=>({...p,ammonia:v})))}
        {field('Nitrite (mg/L)',water.nitrite,v=>setWater(p=>({...p,nitrite:v})))}
        {action('SAVE & ASSESS WATER',()=>submitCase(true),true)}
        <Text style={styles.disclaimer}>Thresholds are only applied when approved, compatible references exist for the species and life stage. Unverified thresholds are not treated as safe limits.</Text>
      </>}
      {page==='report' && <>
        <Text style={styles.section}>SAVED DIAGNOSTIC REPORT</Text>
        <View style={styles.note}><Text style={styles.noteTitle}>{report?.case_reference || 'CASE SAVED'}</Text><Text style={styles.muted}>Case ID: {report?.case_id}</Text><Text style={[styles.moduleTitle,{marginTop:10}]}>{String(report?.diagnostic_status || 'saved').replace(/_/g,' ').toUpperCase()}</Text><Text style={styles.muted}>Engine: {result.engine_version || 'GAIA diagnostic engine'}</Text></View>
        {alerts.map((a:any,i:number)=><View key={'a'+i} style={styles.alert}><Text style={styles.alertTitle}>⚠ {a.urgency || 'ALERT'}</Text><Text style={styles.muted}>{a.message || a.type}</Text></View>)}
        {candidates.length===0?<View style={styles.empty}><Text style={{fontSize:28}}>🧪</Text><Text style={styles.moduleTitle}>No defensible differential available</Text><Text style={styles.muted}>This is not a negative diagnosis. The current knowledge base has no approved species and disease records for these modules. The case is safely stored for follow-up; no disease has been invented.</Text></View>:candidates.map((c:any,i:number)=><View key={String(c.disease_id||i)} style={styles.module}><View style={{flex:1}}><Text style={styles.moduleTitle}>{i+1}. {c.disease_name || c.name || c.candidate_name || 'Differential candidate'}</Text><Text style={styles.muted}>Evidence score: {c.score ?? 'not calibrated'} · {c.confidence_label || 'unassessed'}</Text><Text style={styles.muted}>Supporting: {JSON.stringify(c.supporting_evidence || [])}</Text><Text style={styles.muted}>Missing: {JSON.stringify(c.missing_evidence || [])}</Text></View></View>)}
        {action('VIEW REPORT HISTORY',loadHistory,false)}
      </>}
      {page==='history' && <>
        <Text style={styles.section}>SAVED REPORT HISTORY</Text>
        {history.length===0?<View style={styles.empty}><Text style={{fontSize:30}}>📂</Text><Text style={styles.moduleTitle}>No saved cases yet</Text><Text style={styles.muted}>Cases submitted under this signed-in account will appear here.</Text></View>:history.map((item:any)=><Pressable key={item.id} onPress={()=>{setReport({...item,case_id:item.id,result:item.diagnostic_result||{}});setPage('report');}} style={styles.module}><View style={{flex:1}}><Text style={styles.moduleTitle}>{item.case_reference || title}</Text><Text style={styles.muted}>{item.species_label || 'Species not recorded'} · {new Date(item.created_at).toLocaleString()}</Text><Text style={{color:accent,fontSize:10,fontWeight:'900',marginTop:5}}>{String(item.diagnostic_status||'saved').replace(/_/g,' ').toUpperCase()}</Text></View><Text style={{color:accent,fontSize:20}}>›</Text></Pressable>)}
      </>}
    </ScrollView>
    <View style={styles.footer}>{(['dashboard','identify','diagnose','history'] as const).map((p)=><Pressable key={p} onPress={()=>p==='history'?loadHistory():setPage(p)} style={styles.footerItem}><Text style={{color:page===p?accent:C.muted,fontSize:10,fontWeight:'800'}}>{p.toUpperCase()}</Text></Pressable>)}{aqua?<Pressable onPress={()=>setPage('water')} style={styles.footerItem}><Text style={{color:page==='water'?accent:C.muted,fontSize:10,fontWeight:'800'}}>WATER</Text></Pressable>:null}</View>
  </View>;
}

const styles=StyleSheet.create({
 root:{flex:1,backgroundColor:C.bg},top:{height:54,paddingHorizontal:18,flexDirection:'row',alignItems:'center',justifyContent:'space-between',borderBottomWidth:1,borderColor:C.border},brand:{color:C.text,fontWeight:'900',letterSpacing:3},
 content:{padding:18,paddingBottom:32},hero:{backgroundColor:C.panel,borderWidth:1,borderRadius:22,padding:20,marginBottom:22},title:{fontSize:27,fontWeight:'900',marginTop:8},subtitle:{color:C.text,fontSize:16,fontWeight:'700',marginTop:3,marginBottom:8},muted:{color:C.muted,fontSize:12,lineHeight:18},section:{color:C.neon,fontSize:11,fontWeight:'900',letterSpacing:1.5,marginTop:14,marginBottom:12},
 module:{flexDirection:'row',alignItems:'center',gap:14,backgroundColor:C.panel,borderWidth:1,borderColor:C.border,borderRadius:16,padding:16,marginBottom:10},moduleIcon:{fontSize:25,width:34},moduleTitle:{color:C.text,fontSize:14,fontWeight:'800',marginBottom:4},
 note:{backgroundColor:C.panel2,borderRadius:16,padding:16,marginTop:14,borderWidth:1,borderColor:C.border},noteTitle:{color:C.text,fontSize:10,fontWeight:'900',letterSpacing:1,marginBottom:7},
 upload:{height:128,borderWidth:1,borderStyle:'dashed',borderRadius:16,alignItems:'center',justifyContent:'center',backgroundColor:C.panel,marginBottom:12,gap:5},preview:{height:190,width:'100%',borderRadius:14,marginBottom:14,resizeMode:'cover'},
 fieldWrap:{marginBottom:13},fieldLabel:{color:C.muted,fontSize:11,fontWeight:'800',marginBottom:7},input:{backgroundColor:C.panel,borderWidth:1,borderColor:C.border,borderRadius:12,paddingHorizontal:14,paddingVertical:13,color:C.text,fontSize:14},
 action:{padding:16,borderRadius:14,borderWidth:1,alignItems:'center',marginTop:10,marginBottom:12},actionText:{fontSize:12,fontWeight:'900',letterSpacing:1},secondary:{padding:14,borderRadius:12,borderWidth:1,borderColor:C.border,alignItems:'center',marginTop:8},
 disclaimer:{color:C.muted,fontSize:11,lineHeight:17,marginTop:6},empty:{backgroundColor:C.panel,borderWidth:1,borderColor:C.border,borderRadius:18,padding:22,alignItems:'center',gap:10,marginTop:10},alert:{backgroundColor:'#261B09',borderWidth:1,borderColor:'#8A5A17',borderRadius:14,padding:14,marginTop:10},alertTitle:{color:'#FFC46B',fontWeight:'900',fontSize:11,marginBottom:5},
 footer:{minHeight:58,borderTopWidth:1,borderColor:C.border,backgroundColor:C.panel,flexDirection:'row',alignItems:'center',justifyContent:'space-around',paddingHorizontal:4},footerItem:{padding:10}
});
