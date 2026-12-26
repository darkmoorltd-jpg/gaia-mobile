import React, { useMemo, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';

type Domain = 'animal' | 'aquaculture';
type Props = { domain: Domain };

const C = { bg: '#020604', panel: '#08130F', panel2: '#0B2419', neon: '#00FF88', text: '#F1FFF7', muted: '#91A69A', border: '#123D2B', blue: '#48D7E8' };

export default function DomainIDScreen({ domain }: Props) {
  const router = useRouter();
  const aqua = domain === 'aquaculture';
  const title = aqua ? 'AquacultureID' : 'AnimalID';
  const subtitle = aqua ? 'Aquatic Intelligence' : 'Veterinary Intelligence';
  const accent = aqua ? C.blue : C.neon;
  const [page, setPage] = useState<'dashboard'|'identify'|'diagnose'|'water'|'history'>('dashboard');
  const [photo, setPhoto] = useState<string | null>(null);
  const [species, setSpecies] = useState('');
  const [age, setAge] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [duration, setDuration] = useState('');
  const [stock, setStock] = useState('');
  const [dead, setDead] = useState('');
  const [water, setWater] = useState({ temperature:'', ph:'', oxygen:'', ammonia:'', nitrite:'' });

  const pickPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert('Permission required', 'Allow photo-library access to attach an image.'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, allowsEditing: true });
    if (!result.canceled && result.assets?.[0]?.uri) setPhoto(result.assets[0].uri);
  };

  const submitNotice = () => Alert.alert('Diagnostic service not connected', 'The mobile workflow is ready for integration. No diagnosis or report has been generated or saved yet.');
  const field = (label: string, value: string, onChangeText: (v:string)=>void, placeholder='Enter value') => (
    <View style={styles.fieldWrap}><Text style={styles.fieldLabel}>{label}</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={C.muted} style={styles.input} /></View>
  );
  const action = (label:string, onPress:()=>void, primary=false) => <Pressable onPress={onPress} style={[styles.action,{borderColor:accent,backgroundColor:primary?accent:'transparent'}]}><Text style={[styles.actionText,{color:primary?C.bg:accent}]}>{label}</Text></Pressable>;
  const card = (emoji:string,label:string,detail:string,onPress:()=>void) => <Pressable key={label} onPress={onPress} style={styles.module}><Text style={styles.moduleIcon}>{emoji}</Text><View style={{flex:1}}><Text style={styles.moduleTitle}>{label}</Text><Text style={styles.muted}>{detail}</Text></View><Text style={{color:accent,fontSize:22}}>›</Text></Pressable>;

  return <View style={styles.root}>
    <View style={styles.top}><Pressable onPress={()=>page==='dashboard'?router.back():setPage('dashboard')}><Text style={{color:accent,fontSize:16,fontWeight:'800'}}>‹ BACK</Text></Pressable><Text style={styles.brand}>GAIA</Text></View>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={[styles.hero,{borderColor:accent+'66'}]}><Text style={{fontSize:34}}>{aqua?'🐟':'🐾'}</Text><Text style={[styles.title,{color:accent}]}>{title}</Text><Text style={styles.subtitle}>{subtitle}</Text><Text style={styles.muted}>{aqua?'Species • Fish health • Water quality • Pond management':'Species • Clinical signs • Disease assessment • Animal health'}</Text></View>
      {page==='dashboard' && <>
        <Text style={styles.section}>DIAGNOSTIC WORKSPACE</Text>
        {card('📷',aqua?'Identify aquatic species':'Identify an animal','Photo-based or manual identification',()=>setPage('identify'))}
        {card('🧬',aqua?'Fish health diagnosis':'Veterinary diagnosis','Record clinical signs and assess a case',()=>setPage('diagnose'))}
        {aqua && card('💧','Water quality analysis','Assess pond readings against species and life-stage references',()=>setPage('water'))}
        {card('📁','Report history','Review previously saved diagnostic cases',()=>setPage('history'))}
        <View style={styles.note}><Text style={styles.noteTitle}>SPECIALIST KNOWLEDGE SYSTEM</Text><Text style={styles.muted}>{aqua?'Aquaculture Brain: species, pathogens, clinical signs, water parameters and pond management.':'Veterinary Brain: species, breeds, diseases, clinical signs, diagnostic tests and clinical guidance.'}</Text></View>
      </>}
      {page==='identify' && <>
        <Text style={styles.section}>IDENTIFICATION</Text>
        <Pressable onPress={pickPhoto} style={[styles.upload,{borderColor:accent}]}><Text style={{fontSize:28}}>📷</Text><Text style={styles.moduleTitle}>{photo?'Replace photograph':'Add photograph'}</Text><Text style={styles.muted}>Use a clear, well-lit image showing the subject</Text></Pressable>
        {photo ? <Image source={{uri:photo}} style={styles.preview}/> : null}
        {field(aqua?'Species (optional)':'Animal species (optional)',species,setSpecies,aqua?'e.g. Nile tilapia':'e.g. cattle, goat, poultry')}
        {field(aqua?'Life stage':'Age / life stage',age,setAge,'e.g. juvenile, adult')}
        {aqua && field('Production environment','',()=>{},'Freshwater / brackish / marine')}
        {action('RUN IDENTIFICATION',submitNotice,true)}
      </>}
      {page==='diagnose' && <>
        <Text style={styles.section}>CASE INTAKE</Text>
        {field('Species',species,setSpecies,aqua?'e.g. catfish or tilapia':'e.g. cattle, sheep, goat, poultry')}
        {field(aqua?'Observed signs':'Clinical signs',symptoms,setSymptoms,'Describe signs, onset and severity')}
        {field('Duration',duration,setDuration,'e.g. 2 days')}
        {aqua ? <>{field('Total stock',stock,setStock,'Number of animals in pond')}{field('Dead / affected',dead,setDead,'Number and period')}<Text style={styles.section}>WATER CONTEXT</Text>{field('Temperature (°C)',water.temperature,v=>setWater(p=>({...p,temperature:v})))}{field('pH',water.ph,v=>setWater(p=>({...p,ph:v})))}{field('Dissolved oxygen (mg/L)',water.oxygen,v=>setWater(p=>({...p,oxygen:v})))}{field('Ammonia (mg/L)',water.ammonia,v=>setWater(p=>({...p,ammonia:v})))}{field('Nitrite (mg/L)',water.nitrite,v=>setWater(p=>({...p,nitrite:v})))}</> : null}
        <Pressable onPress={pickPhoto} style={styles.secondary}><Text style={{color:accent,fontWeight:'800'}}>{photo?'PHOTO ATTACHED · CHANGE':'＋ ATTACH PHOTO'}</Text></Pressable>
        {action('ANALYSE CASE',submitNotice,true)}
        <Text style={styles.disclaimer}>A symptom list or photograph alone cannot establish a definitive diagnosis. Confirmatory examination and testing may be required.</Text>
      </>}
      {page==='water' && <>
        <Text style={styles.section}>POND WATER SCREEN</Text>
        {field('Species',species,setSpecies,'e.g. Nile tilapia')}
        {field('Life stage',age,setAge,'e.g. fry, fingerling, grow-out')}
        {field('Temperature (°C)',water.temperature,v=>setWater(p=>({...p,temperature:v})))}
        {field('pH',water.ph,v=>setWater(p=>({...p,ph:v})))}
        {field('Dissolved oxygen (mg/L)',water.oxygen,v=>setWater(p=>({...p,oxygen:v})))}
        {field('Total ammonia nitrogen (mg/L)',water.ammonia,v=>setWater(p=>({...p,ammonia:v})))}
        {field('Nitrite (mg/L)',water.nitrite,v=>setWater(p=>({...p,nitrite:v})))}
        {action('ASSESS WATER',submitNotice,true)}
        <Text style={styles.disclaimer}>Enter measured values with units. Thresholds must be matched to species, life stage, salinity and measurement method.</Text>
      </>}
      {page==='history' && <>
        <Text style={styles.section}>SAVED REPORTS</Text>
        <View style={styles.empty}><Text style={{fontSize:30}}>📂</Text><Text style={styles.moduleTitle}>No connected report history</Text><Text style={styles.muted}>Saved cases will appear here after the authenticated {title} API and Supabase history endpoint are connected. This screen does not display sample or fabricated records.</Text></View>
      </>}
    </ScrollView>
    <View style={styles.footer}>{(['dashboard','identify','diagnose','history'] as const).map((p)=><Pressable key={p} onPress={()=>setPage(p)} style={styles.footerItem}><Text style={{color:page===p?accent:C.muted,fontSize:10,fontWeight:'800'}}>{p.toUpperCase()}</Text></Pressable>)}{aqua?<Pressable onPress={()=>setPage('water')} style={styles.footerItem}><Text style={{color:page==='water'?accent:C.muted,fontSize:10,fontWeight:'800'}}>WATER</Text></Pressable>:null}</View>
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
 disclaimer:{color:C.muted,fontSize:11,lineHeight:17,marginTop:6},empty:{backgroundColor:C.panel,borderWidth:1,borderColor:C.border,borderRadius:18,padding:22,alignItems:'center',gap:10,marginTop:10,textAlign:'center'},
 footer:{minHeight:58,borderTopWidth:1,borderColor:C.border,backgroundColor:C.panel,flexDirection:'row',alignItems:'center',justifyContent:'space-around',paddingHorizontal:4},footerItem:{padding:10}
});
