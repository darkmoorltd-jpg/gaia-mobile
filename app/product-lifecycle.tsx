import React,{useCallback,useEffect,useMemo,useState} from 'react';
import {View,Text,StyleSheet,ScrollView,Pressable,TextInput,Alert,ActivityIndicator} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import {useRouter} from 'expo-router';
import {useTheme} from 'src/theme';
import {supabase} from 'src/api/supabase';
type Unit={product_unit_id:string;batch_id:string;batch_code:string;product_name:string;unit_code:string;status:string;net_weight_kg?:number|null;retailer_name?:string|null};
const makeKey=()=> 'gaia-life-'+Date.now()+'-'+Math.random().toString(36).slice(2,14);
const intentStorageKey=(id:string,action:string)=> 'gaia_lifecycle_intent_v1:'+id+':'+action;
export default function ProductLifecycle(){
 const router=useRouter();const {palette}=useTheme();const styles=useMemo(()=>makeStyles(palette),[palette]);
 const [units,setUnits]=useState<Unit[]>([]);const [partnerType,setPartnerType]=useState('');const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [recallReason,setRecallReason]=useState('');
 const load=useCallback(async()=>{setLoading(true);try{const {data,error}=await supabase.rpc('gaia_list_product_lifecycle_units');if(error)throw error;if(!data?.ok)throw new Error('Server did not confirm lifecycle queue');setPartnerType(data.partner_type||'');setUnits(Array.isArray(data.units)?data.units:[]);}catch(e:any){Alert.alert('Lifecycle queue unavailable',e?.message||'A verified partner or Ministry admin account is required.');setUnits([]);}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 const captureEvidence=async(entityId:string):Promise<string|null>=>{
  try{
   const permission=await ImagePicker.requestCameraPermissionsAsync();if(!permission.granted){Alert.alert('Camera permission required','Allow camera access to capture lifecycle evidence.');return null;}
   const shot=await ImagePicker.launchCameraAsync({mediaTypes:['images'],quality:0.78});
   if(shot.canceled||!shot.assets?.[0])return null;
   const asset=shot.assets[0];const {data:userData,error:userError}=await supabase.auth.getUser();if(userError)throw userError;
   if(!userData.user?.id)throw new Error('Authenticated user session required');
   const mime=asset.mimeType||'image/jpeg';const ext=mime.includes('png')?'png':'jpg';
   const path=userData.user.id+'/'+entityId+'/'+Date.now()+'.'+ext;
   const bytes=await fetch(asset.uri).then(response=>response.arrayBuffer());
   const {error}=await supabase.storage.from('gaia-product-lifecycle-evidence').upload(path,bytes,{contentType:mime,upsert:false});
   if(error)throw error;return path;
  }catch(e:any){Alert.alert('Evidence upload failed',e?.message||'The evidence image was not uploaded. No lifecycle operation was submitted.');return null;}
 };
 const getIntent=async(entityId:string,action:string)=>{
  const key=intentStorageKey(entityId,action);const raw=await AsyncStorage.getItem(key);
  if(raw){try{const parsed=JSON.parse(raw);if(parsed?.key&&parsed?.evidence)return {key:parsed.key,evidence:parsed.evidence,storageKey:key};}catch{}}
  const evidence=await captureEvidence(entityId);if(!evidence)return null;
  const intent={key:makeKey(),evidence,storageKey:key};await AsyncStorage.setItem(key,JSON.stringify(intent));return intent;
 };
 const run=async(unit:Unit,action:'release'|'receive'|'sale'|'recall')=>{
  if(action==='recall'&&recallReason.trim().length<20)return Alert.alert('Recall reason required','Document the safety, quality or regulatory basis (20+ characters).');
  setBusy(true);
  try{
   const entityId=action==='recall'?unit.batch_id:unit.product_unit_id;const intent=await getIntent(entityId,action);if(!intent)return;
   let result:any;
   if(action==='recall'){
    const r=await supabase.rpc('gaia_admin_recall_batch',{p_batch_id:unit.batch_id,p_reason:recallReason.trim(),p_evidence_reference:intent.evidence,p_idempotency_key:intent.key});
    if(r.error)throw r.error;result=r.data;if(!result?.ok)throw new Error('Recall was not confirmed');
    await AsyncStorage.removeItem(intent.storageKey);Alert.alert('Batch recall enforced',String(result.affected_units)+' product units moved to recalled. Recall code: '+result.recall_code);
   }else{
    const rpc=action==='release'?'gaia_processor_release_product_unit':action==='receive'?'gaia_retailer_receive_product_unit':'gaia_retailer_record_product_sale';
    const r=await supabase.rpc(rpc,{p_product_unit_id:unit.product_unit_id,p_evidence_reference:intent.evidence,p_idempotency_key:intent.key});
    if(r.error)throw r.error;result=r.data;if(!result?.ok)throw new Error('Lifecycle operation was not confirmed');
    await AsyncStorage.removeItem(intent.storageKey);Alert.alert('Lifecycle updated','Server confirmed status: '+result.status);
   }
   setRecallReason('');await load();
  }catch(e:any){Alert.alert('Operation rejected',e?.message||'No lifecycle change was confirmed. The captured evidence and idempotency key are retained for a safe retry.');}
  finally{setBusy(false);}
 };
 return <View style={styles.container}><ScrollView contentContainerStyle={styles.content}>
  <Pressable onPress={()=>router.back()}><Text style={styles.back}>BACK</Text></Pressable>
  <Text style={styles.title}>Product Lifecycle Operations</Text>
  <Text style={styles.sub}>Authenticated product lifecycle and Ministry actions. Physical distribution custody is handled through independent shipment acceptance, dispatch and retailer receipt.</Text>
  <View style={styles.rolePill}><Text style={styles.roleText}>{partnerType.toUpperCase()||'CHECKING ACCESS'}</Text></View>
  {partnerType==='admin'?<><Text style={styles.label}>RECALL REASON</Text><TextInput value={recallReason} onChangeText={setRecallReason} multiline placeholder="Document the safety, quality or regulatory basis for recall (20+ characters)" placeholderTextColor={palette.textDim} style={[styles.input,{minHeight:84}]}/></>:null}
  {partnerType==='processor'||partnerType==='transporter'||partnerType==='retailer'?<Pressable onPress={()=>router.push('/distribution-shipments' as any)} style={[styles.action,{marginTop:18,alignSelf:'stretch'}]}><Text style={styles.actionText}>OPEN DISTRIBUTION & CUSTODY OPERATIONS →</Text></Pressable>:null}
  <Text style={styles.section}>AUTHORIZED PRODUCT UNITS</Text>
  {loading?<ActivityIndicator color={palette.neon}/>:units.length===0?<Text style={styles.empty}>No product units are currently available to this account. The live database currently has no serialized units.</Text>:units.map(u=><View key={u.product_unit_id} style={styles.card}>
   <Text style={styles.code}>{u.unit_code}</Text><Text style={styles.name}>{u.product_name}</Text>
   <Text style={styles.meta}>{u.batch_code+' · '+u.status.replace(/_/g,' ').toUpperCase()+(u.net_weight_kg!=null?' · '+u.net_weight_kg+' kg':'')}</Text>
   {u.retailer_name?<Text style={styles.meta}>Retailer: {u.retailer_name}</Text>:null}
   <View style={styles.actions}>
    {partnerType==='processor'&&u.status==='packed'?<Pressable disabled={busy} onPress={()=>void run(u,'release')} style={styles.action}><Text style={styles.actionText}>CAPTURE EVIDENCE + RELEASE</Text></Pressable>:null}
    {partnerType==='retailer'&&u.status==='retailer_received'?<Pressable disabled={busy} onPress={()=>void run(u,'sale')} style={styles.action}><Text style={styles.actionText}>CAPTURE EVIDENCE + RECORD SALE</Text></Pressable>:null}
    {partnerType==='admin'&&!['recalled','expired','destroyed'].includes(u.status)?<Pressable disabled={busy} onPress={()=>void run(u,'recall')} style={styles.recall}><Text style={styles.actionText}>CAPTURE EVIDENCE + RECALL BATCH</Text></Pressable>:null}
   </View>
  </View>)}
  <Text style={styles.note}>Evidence images are uploaded to a private bucket under the authenticated user's folder. The database verifies object ownership before accepting a lifecycle transition. Recall applies to all recall-eligible units in the selected source batch, including units already sold.</Text>
  <Pressable onPress={()=>void load()} disabled={loading||busy} style={styles.refresh}><Text style={styles.refreshText}>REFRESH QUEUE</Text></Pressable>
 </ScrollView></View>;
}
const makeStyles=(p:any)=>StyleSheet.create({
 container:{flex:1,backgroundColor:p.obsidian},content:{padding:20,paddingTop:56,paddingBottom:48},back:{color:p.textMuted,fontSize:11,fontWeight:'900',marginBottom:14},
 title:{color:p.text,fontSize:24,fontWeight:'900'},sub:{color:p.textMuted,fontSize:13,lineHeight:19,marginTop:7},
 rolePill:{alignSelf:'flex-start',backgroundColor:p.surface,borderColor:p.neon,borderWidth:1,borderRadius:20,paddingHorizontal:13,paddingVertical:7,marginTop:14},
 roleText:{color:p.neon,fontWeight:'900',fontSize:10,letterSpacing:1},label:{color:p.text,fontWeight:'800',fontSize:11,marginTop:18,marginBottom:7},
 input:{backgroundColor:p.surface,borderColor:p.border,borderWidth:1,borderRadius:10,padding:13,color:p.text},section:{color:p.neon,fontSize:10,fontWeight:'900',letterSpacing:1.5,marginTop:22,marginBottom:10},
 card:{backgroundColor:p.surface,borderColor:p.border,borderWidth:1,borderRadius:13,padding:14,marginBottom:10},code:{color:p.neon,fontWeight:'900',fontSize:14},name:{color:p.text,fontWeight:'800',fontSize:15,marginTop:5},meta:{color:p.textMuted,fontSize:11,marginTop:6},
 actions:{flexDirection:'row',flexWrap:'wrap',gap:8,marginTop:12},action:{backgroundColor:p.neon,padding:12,borderRadius:9},recall:{backgroundColor:'#8b2635',padding:12,borderRadius:9},actionText:{color:'#07110c',fontSize:10,fontWeight:'900'},
 empty:{color:p.textMuted,backgroundColor:p.surface,padding:14,borderRadius:10,lineHeight:18},note:{color:p.textDim,fontSize:11,lineHeight:17,marginTop:18},refresh:{borderWidth:1,borderColor:p.border,padding:13,borderRadius:10,alignItems:'center',marginTop:16},refreshText:{color:p.text,fontSize:11,fontWeight:'900'}
});
