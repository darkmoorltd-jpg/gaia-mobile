import React,{useCallback,useEffect,useMemo,useState} from 'react';
import {View,Text,StyleSheet,ScrollView,Pressable,TextInput,Alert,ActivityIndicator} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useRouter} from 'expo-router';
import {useTheme} from 'src/theme';
import {supabase} from 'src/api/supabase';

type Unit={product_unit_id:string;batch_id:string;batch_code:string;product_name:string;unit_code:string;status:string;net_weight_kg?:number|null;retailer_name?:string|null};
const makeKey=()=>`gaia-lifecycle:${Date.now()}:${Math.random().toString(36).slice(2,14)}`;
const intentStorageKey=(id:string,action:string)=>`gaia_lifecycle_intent_v1:${id}:${action}`;

export default function ProductLifecycle(){
 const router=useRouter();const {palette}=useTheme();const styles=useMemo(()=>makeStyles(palette),[palette]);
 const [units,setUnits]=useState<Unit[]>([]);const [partnerType,setPartnerType]=useState('');const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);
 const [evidence,setEvidence]=useState('');const [recallReason,setRecallReason]=useState('');
 const load=useCallback(async()=>{setLoading(true);try{const {data,error}=await supabase.rpc('gaia_list_product_lifecycle_units');if(error)throw error;if(!data?.ok)throw new Error('Server did not confirm lifecycle queue');setPartnerType(data.partner_type||'');setUnits(Array.isArray(data.units)?data.units:[]);}catch(e:any){Alert.alert('Lifecycle queue unavailable',e?.message||'A verified partner or Ministry admin account is required.');setUnits([]);}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 const run=async(unit:Unit,action:'release'|'receive'|'sale'|'recall')=>{
  if(action!=='recall'&&evidence.trim().length<8)return Alert.alert('Evidence reference required','Enter the durable evidence reference for this operation.');
  if(action==='recall'&&(recallReason.trim().length<20||evidence.trim().length<8))return Alert.alert('Recall documentation required','Provide a recall reason of at least 20 characters and an evidence reference.');
  setBusy(true);
  try{
   let result:any;
   if(action==='recall'){
    const k=await AsyncStorage.getItem(intentStorageKey(unit.batch_id,'recall'))||makeKey();
    await AsyncStorage.setItem(intentStorageKey(unit.batch_id,'recall'),k);
    const r=await supabase.rpc('gaia_admin_recall_batch',{p_batch_id:unit.batch_id,p_reason:recallReason.trim(),p_evidence_reference:evidence.trim(),p_idempotency_key:k});
    if(r.error)throw r.error;result=r.data;
    if(!result?.ok)throw new Error('Recall was not confirmed');
    await AsyncStorage.removeItem(intentStorageKey(unit.batch_id,'recall'));
    Alert.alert('Batch recall enforced',`${result.affected_units} product units moved to recalled. Recall code: ${result.recall_code}`);
   }else{
    const rpc=action==='release'?'gaia_processor_release_product_unit':action==='receive'?'gaia_retailer_receive_product_unit':'gaia_retailer_record_product_sale';
    const k=await AsyncStorage.getItem(intentStorageKey(unit.product_unit_id,action))||makeKey();
    await AsyncStorage.setItem(intentStorageKey(unit.product_unit_id,action),k);
    const r=await supabase.rpc(rpc,{p_product_unit_id:unit.product_unit_id,p_evidence_reference:evidence.trim(),p_idempotency_key:k});
    if(r.error)throw r.error;result=r.data;
    if(!result?.ok)throw new Error('Lifecycle operation was not confirmed');
    await AsyncStorage.removeItem(intentStorageKey(unit.product_unit_id,action));
    Alert.alert('Lifecycle updated',`Server confirmed status: ${result.status}`);
   }
   setEvidence('');setRecallReason('');await load();
  }catch(e:any){Alert.alert('Operation rejected',e?.message||'No lifecycle change was confirmed. Keep the same evidence reference and retry if the result was uncertain.');}
  finally{setBusy(false);}
 };
 return <View style={styles.container}><ScrollView contentContainerStyle={styles.content}>
  <Pressable onPress={()=>router.back()}><Text style={styles.back}>BACK</Text></Pressable>
  <Text style={styles.title}>Product Lifecycle Operations</Text>
  <Text style={styles.sub}>Authenticated processor, retailer and Ministry actions. Every accepted transition is recorded against the immutable serialized unit.</Text>
  <View style={styles.rolePill}><Text style={styles.roleText}>{partnerType.toUpperCase()||'CHECKING ACCESS'}</Text></View>
  <Text style={styles.label}>EVIDENCE REFERENCE</Text>
  <TextInput value={evidence} onChangeText={setEvidence} placeholder="Private evidence object path or durable evidence reference" placeholderTextColor={palette.textDim} style={styles.input}/>
  {partnerType==='admin'?<><Text style={styles.label}>RECALL REASON</Text><TextInput value={recallReason} onChangeText={setRecallReason} multiline placeholder="Document the safety, quality or regulatory basis for recall (20+ characters)" placeholderTextColor={palette.textDim} style={[styles.input,{minHeight:84}]}/></>:null}
  <Text style={styles.section}>AUTHORIZED PRODUCT UNITS</Text>
  {loading?<ActivityIndicator color={palette.neon}/>:units.length===0?<Text style={styles.empty}>No product units are currently available to this account. The live database currently has no serialized units.</Text>:units.map(u=><View key={u.product_unit_id} style={styles.card}>
   <Text style={styles.code}>{u.unit_code}</Text><Text style={styles.name}>{u.product_name}</Text>
   <Text style={styles.meta}>{u.batch_code} · {u.status.replace(/_/g,' ').toUpperCase()}{u.net_weight_kg!=null?` · ${u.net_weight_kg} kg`:''}</Text>
   {u.retailer_name?<Text style={styles.meta}>Retailer: {u.retailer_name}</Text>:null}
   <View style={styles.actions}>
    {partnerType==='processor'&&u.status==='packed'?<Pressable disabled={busy} onPress={()=>void run(u,'release')} style={styles.action}><Text style={styles.actionText}>RELEASE TO MARKET</Text></Pressable>:null}
    {partnerType==='retailer'&&u.status==='in_market'?<Pressable disabled={busy} onPress={()=>void run(u,'receive')} style={styles.action}><Text style={styles.actionText}>RECORD RETAILER RECEIPT</Text></Pressable>:null}
    {partnerType==='retailer'&&u.status==='retailer_received'?<Pressable disabled={busy} onPress={()=>void run(u,'sale')} style={styles.action}><Text style={styles.actionText}>RECORD SALE</Text></Pressable>:null}
    {partnerType==='admin'&&!['recalled','expired','destroyed'].includes(u.status)?<Pressable disabled={busy} onPress={()=>void run(u,'recall')} style={styles.recall}><Text style={styles.actionText}>RECALL ENTIRE SOURCE BATCH</Text></Pressable>:null}
   </View>
  </View>)}
  <Text style={styles.note}>Evidence references are recorded as supplied; this screen does not yet upload or independently validate evidence files. Do not enter a claim that has no supporting record. Recall applies to every recall-eligible unit in the selected source batch, including units already sold.</Text>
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
