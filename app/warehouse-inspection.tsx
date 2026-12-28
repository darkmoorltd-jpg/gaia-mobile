import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, Alert, Image, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';

export default function WarehouseInspectionScreen() {
  const { companyId } = useLocalSearchParams<{companyId:string}>();
  const router = useRouter();
  const { palette } = useTheme();
  const user = useAuth((s:any)=>s.user);
  const styles = useMemo(()=>createStyles(palette),[palette]);
  const [allowed,setAllowed] = useState<boolean|null>(null);
  const [company,setCompany] = useState<any>(null);
  const [gps,setGps] = useState<any>(null);
  const [photos,setPhotos] = useState<string[]>([]);
  const [observations,setObservations] = useState('');
  const [capacity,setCapacity] = useState('');
  const [capacityMethod,setCapacityMethod] = useState('');
  const [addressConfirmed,setAddressConfirmed] = useState(false);
  const [signage,setSignage] = useState(false);
  const [operational,setOperational] = useState(false);
  const [recommendation,setRecommendation] = useState<'verify'|'follow_up'|'fail'>('follow_up');
  const [busy,setBusy] = useState(false);
  useEffect(()=>{
    let alive=true;
    (async()=>{
      if(!user?.id || !companyId){setAllowed(false);return;}
      const {data:roleData,error:roleError}=await supabase.rpc('has_warehouse_role',{p_roles:['warehouse_inspector','warehouse_admin','super_admin']});
      if(!alive)return;
      setAllowed(!roleError && roleData===true);
      if(roleData===true){
        const {data}=await supabase.from('warehouse_companies').select('id,owner_id,company_name,address,head_office_lat,head_office_lon,state').eq('id',companyId).maybeSingle();
        if(alive)setCompany(data);
      }
    })();
    return ()=>{alive=false;};
  },[user?.id,companyId]);
  const captureGps=async()=>{
    const p=await Location.requestForegroundPermissionsAsync();
    if(p.status!=='granted'){Alert.alert('Location permission required');return;}
    const pos=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High});
    setGps({lat:pos.coords.latitude,lon:pos.coords.longitude,accuracy:pos.coords.accuracy});
  };
  const capturePhoto=async()=>{
    if(photos.length>=20)return;
    const p=await ImagePicker.requestCameraPermissionsAsync();
    if(!p.granted){Alert.alert('Camera permission required');return;}
    const result=await ImagePicker.launchCameraAsync({mediaTypes:ImagePicker.MediaTypeOptions.Images,quality:0.82});
    if(!result.canceled && result.assets[0]?.uri)setPhotos(old=>[...old,result.assets[0].uri]);
  };
  const submit=async()=>{
    if(!company||!gps||gps.accuracy==null||gps.accuracy>50){Alert.alert('GPS required','Capture inspection location with accuracy of 50m or better.');return;}
    if(photos.length<5){Alert.alert('Evidence required','Capture at least five current inspection photographs.');return;}
    if(observations.trim().length<20){Alert.alert('Observations required','Record meaningful observations of the site.');return;}
    if(!capacity.trim()||Number(capacity)<=0||!capacityMethod.trim()){Alert.alert('Capacity measurement required','Enter measured capacity and explain how it was measured.');return;}
    setBusy(true);
    try{
      const evidence:any[]=[];
      for(let i=0;i<photos.length;i++){
        const uri=photos[i];const response=await fetch(uri);const blob=await response.blob();
        const path=`${user.id}/inspection-${company.id}-${Date.now()}-${i}.jpg`;
        const {error:uploadError}=await supabase.storage.from('warehouse-docs').upload(path,blob,{contentType:'image/jpeg',upsert:false});
        if(uploadError)throw uploadError;
        evidence.push({path,kind:'inspection_photo',captured_at:new Date().toISOString(),site_lat:gps.lat,site_lon:gps.lon});
      }
      const {data,error}=await supabase.rpc('warehouse_submit_inspection',{
        p_company_id:company.id,p_site_lat:gps.lat,p_site_lon:gps.lon,p_gps_accuracy_m:gps.accuracy,
        p_address_confirmed:addressConfirmed,p_signage_present:signage,p_facility_operational:operational,
        p_capacity_measured_tonnes:Number(capacity),p_capacity_method:capacityMethod.trim(),
        p_observations:observations.trim(),p_evidence:evidence,p_findings:[],
        p_recommendation:recommendation,p_visited_at:new Date().toISOString()
      });
      if(error)throw error;
      Alert.alert('Inspection submitted','Independent inspection evidence has been submitted for admin review.',[{text:'OK',onPress:()=>router.back()}]);
    }catch(e:any){Alert.alert('Submission failed',e.message||'Unable to submit inspection.');}
    finally{setBusy(false);}
  };
  if(allowed===null)return <View style={styles.center}><ActivityIndicator color={palette.neon}/></View>;
  if(!allowed)return <View style={styles.center}><Text style={styles.title}>Inspector access required</Text><Text style={styles.copy}>This workflow requires an active warehouse_inspector, warehouse_admin or super_admin role.</Text></View>;
  if(!company)return <View style={styles.center}><Text style={styles.copy}>Warehouse application not found.</Text></View>;
  if(company.owner_id===user?.id)return <View style={styles.center}><Text style={styles.title}>Independent inspection required</Text><Text style={styles.copy}>An owner cannot inspect their own warehouse.</Text></View>;
  const toggle=(label:string,value:boolean,set:(v:boolean)=>void)=><Pressable onPress={()=>set(!value)} style={styles.toggle}><Text style={styles.copy}>{label}</Text><Text style={{color:value?palette.neon:'#ffb300',fontWeight:'900'}}>{value?'CONFIRMED':'NOT CONFIRMED'}</Text></Pressable>;
  return <View style={styles.container}>
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>Independent Site Inspection</Text>
      <Text style={styles.company}>{company.company_name}</Text>
      <Text style={styles.copy}>Registered address: {company.address||'Not supplied'} · {company.state||''}</Text>
      <Pressable style={styles.button} onPress={captureGps}><Text style={styles.buttonText}>{gps?'REFRESH INSPECTION GPS':'CAPTURE INSPECTION GPS'}</Text></Pressable>
      <Text style={styles.copy}>{gps? `${gps.lat.toFixed(6)}, ${gps.lon.toFixed(6)} · ±${Math.round(gps.accuracy||0)}m`:'Inspection GPS not captured'}</Text>
      {toggle('Address matches actual premises',addressConfirmed,setAddressConfirmed)}
      {toggle('Company signage visible',signage,setSignage)}
      {toggle('Facility is operational',operational,setOperational)}
      <Text style={styles.label}>SITE EVIDENCE · MINIMUM 5 PHOTOS</Text>
      <Pressable style={styles.button} onPress={capturePhoto}><Text style={styles.buttonText}>CAPTURE INSPECTION PHOTO ({photos.length}/5)</Text></Pressable>
      <View style={styles.photoRow}>{photos.map((uri,i)=><Image key={i} source={{uri}} style={styles.photo}/>)}</View>
      <Text style={styles.label}>MEASURED CAPACITY (TONNES)</Text>
      <TextInput value={capacity} onChangeText={setCapacity} keyboardType="decimal-pad" placeholder="Measured tonnes" placeholderTextColor={palette.textMuted} style={styles.input}/>
      <TextInput value={capacityMethod} onChangeText={setCapacityMethod} placeholder="Measurement method (dimensions, calibrated scale, records…)" placeholderTextColor={palette.textMuted} style={styles.input}/>
      <Text style={styles.label}>INSPECTOR OBSERVATIONS</Text>
      <TextInput value={observations} onChangeText={setObservations} multiline placeholder="Describe facility condition, storage areas, access, equipment, safety and discrepancies…" placeholderTextColor={palette.textMuted} style={[styles.input,{minHeight:110,textAlignVertical:'top'}]}/>
      <Text style={styles.label}>RECOMMENDATION</Text>
      <View style={styles.choiceRow}>{(['verify','follow_up','fail'] as const).map(x=><Pressable key={x} onPress={()=>setRecommendation(x)} style={[styles.choice,recommendation===x&&styles.choiceActive]}><Text style={{color:recommendation===x?'#000':palette.text,fontWeight:'900'}}>{x.toUpperCase()}</Text></Pressable>)}</View>
      <Pressable disabled={busy} style={[styles.button,busy&&{opacity:0.5}]} onPress={submit}>{busy?<ActivityIndicator color="#000"/>:<Text style={styles.buttonText}>SUBMIT SIGNED INSPECTION RECORD</Text>}</Pressable>
      <Text style={styles.disclaimer}>The inspection report is evidence for a separate authorised admin decision. It does not itself approve the warehouse.</Text>
    </ScrollView>
  </View>;
}
const createStyles=(p:any)=>StyleSheet.create({
 container:{flex:1,backgroundColor:p.obsidian},content:{padding:20,paddingTop:55,paddingBottom:70,gap:10},center:{flex:1,backgroundColor:p.obsidian,alignItems:'center',justifyContent:'center',padding:24},
 title:{fontSize:24,fontWeight:'900',color:p.text},company:{fontSize:17,fontWeight:'800',color:p.neon},copy:{fontSize:12,color:p.textMuted,lineHeight:19},label:{fontSize:10,fontWeight:'900',color:p.neon,letterSpacing:1.2,marginTop:12},
 button:{backgroundColor:p.neon,padding:14,borderRadius:10,alignItems:'center',marginTop:8},buttonText:{color:'#000',fontWeight:'900',fontSize:11},
 input:{backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:9,padding:12,color:p.text,fontSize:13},
 toggle:{backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:9,padding:13,flexDirection:'row',justifyContent:'space-between',gap:8},
 photoRow:{flexDirection:'row',flexWrap:'wrap',gap:8},photo:{width:90,height:90,borderRadius:8},choiceRow:{flexDirection:'row',gap:8},choice:{flex:1,padding:12,borderRadius:8,borderWidth:1,borderColor:p.border,alignItems:'center'},choiceActive:{backgroundColor:p.neon,borderColor:p.neon},
 disclaimer:{color:p.textMuted,fontSize:10,lineHeight:16,marginTop:10}
});
