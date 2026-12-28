import React,{useCallback,useEffect,useMemo,useState} from 'react';
import {View,Text,StyleSheet,ScrollView,Pressable,TextInput,Alert,ActivityIndicator} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import {useRouter} from 'expo-router';
import {useTheme} from 'src/theme';
import {supabase} from 'src/api/supabase';

type Batch={batch_id:string;batch_code:string;crop_name:string;available_kg:number};
type Partner={partner_id:string;legal_name:string};
type Unit={product_unit_id:string;unit_code:string;product_name:string;quantity:number;unit_of_measure:string;net_weight_kg:number};
type Shipment={shipment_id:string;shipment_code:string;status:string;batch_code:string;processor_name:string;transporter_name:string;retailer_name:string;unit_count:number;quantity_total:number;net_weight_kg_total:number;created_at:string;accepted_at?:string;dispatched_at?:string;received_at?:string;units:Unit[]};

const newKey=()=> 'gaia-distribution-'+Date.now()+'-'+Math.random().toString(36).slice(2,14);

export default function DistributionShipments(){
 const router=useRouter();const {palette}=useTheme();const s=useMemo(()=>styles(palette),[palette]);
 const [role,setRole]=useState('');const [batches,setBatches]=useState<Batch[]>([]);const [batchId,setBatchId]=useState('');
 const [units,setUnits]=useState<Unit[]>([]);const [selected,setSelected]=useState<string[]>([]);
 const [transporters,setTransporters]=useState<Partner[]>([]);const [retailers,setRetailers]=useState<Partner[]>([]);
 const [transporterId,setTransporterId]=useState('');const [retailerId,setRetailerId]=useState('');
 const [shipments,setShipments]=useState<Shipment[]>([]);const [cancelReason,setCancelReason]=useState('');
 const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);

 const load=useCallback(async()=>{
  setLoading(true);
  try{
   const [queue,own]=await Promise.all([supabase.rpc('gaia_list_distribution_shipments'),supabase.rpc('gaia_list_packaging_batches')]);
   if(queue.error)throw queue.error;if(!queue.data?.ok)throw new Error('Distribution queue was not confirmed');
   setRole(queue.data.partner_type||'');setShipments(Array.isArray(queue.data.shipments)?queue.data.shipments:[]);
   if(!own.error&&own.data?.ok)setBatches(Array.isArray(own.data.batches)?own.data.batches:[]);
  }catch(e:any){Alert.alert('Distribution unavailable',e?.message||'A verified processor, transporter or retailer account is required.');setShipments([]);}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{void load();},[load]);

 const loadCandidates=async(id:string)=>{
  setBatchId(id);setSelected([]);setUnits([]);setTransporters([]);setRetailers([]);setTransporterId('');setRetailerId('');
  if(!id)return;
  setBusy(true);
  try{const {data,error}=await supabase.rpc('gaia_list_distribution_candidates',{p_batch_id:id});if(error)throw error;if(!data?.ok)throw new Error('Candidate list not confirmed');
   setUnits(data.units||[]);setTransporters(data.transporters||[]);setRetailers(data.retailers||[]);
  }catch(e:any){Alert.alert('Manifest candidates unavailable',e?.message||'Batch authorization is missing.');}
  finally{setBusy(false);}
 };

 const evidence=async(id:string,action:string):Promise<{path:string;idem:string;storageKey:string}|null>=>{
  const storageKey='gaia_distribution_intent_v1:'+id+':'+action;
  const cached=await AsyncStorage.getItem(storageKey);
  if(cached){try{const parsed=JSON.parse(cached);if(parsed?.path&&parsed?.idem)return {...parsed,storageKey};}catch{}}
  try{
   const permission=await ImagePicker.requestCameraPermissionsAsync();if(!permission.granted)throw new Error('Camera permission is required.');
   const shot=await ImagePicker.launchCameraAsync({mediaTypes:['images'],quality:0.78});
   if(shot.canceled||!shot.assets?.[0])return null;
   const {data:user,error:userError}=await supabase.auth.getUser();if(userError)throw userError;
   if(!user.user?.id)throw new Error('Authenticated user session required');
   const asset=shot.assets[0],mime=asset.mimeType||'image/jpeg',ext=mime.includes('png')?'png':'jpg';
   const path=user.user.id+'/'+id+'/'+action+'-'+Date.now()+'.'+ext;
   const bytes=await fetch(asset.uri).then(r=>r.arrayBuffer());
   const {error}=await supabase.storage.from('gaia-product-lifecycle-evidence').upload(path,bytes,{contentType:mime,upsert:false});
   if(error)throw error;
   const intent={path,idem:newKey(),storageKey};await AsyncStorage.setItem(storageKey,JSON.stringify(intent));return intent;
  }catch(e:any){Alert.alert('Evidence capture failed',e?.message||'No operation was submitted.');return null;}
 };

 const create=async()=>{
  if(!batchId||!transporterId||!retailerId||selected.length===0)return Alert.alert('Manifest incomplete','Select a batch, at least one unit, a verified transporter and an authorized retailer.');
  setBusy(true);
  const createKey='gaia_distribution_create_v1:'+batchId+':'+transporterId+':'+retailerId+':'+[...selected].sort().join(',');
  try{let idem=await AsyncStorage.getItem(createKey);if(!idem){idem=newKey();await AsyncStorage.setItem(createKey,idem);}
   const {data,error}=await supabase.rpc('gaia_create_product_distribution_shipment',{p_batch_id:batchId,p_transporter_partner_id:transporterId,p_retailer_partner_id:retailerId,p_product_unit_ids:selected,p_idempotency_key:idem});
   if(error)throw error;if(!data?.ok)throw new Error('Server did not confirm manifest creation');await AsyncStorage.removeItem(createKey);
   Alert.alert('Manifest created',data.shipment_code+' · '+selected.length+' serialized units');await load();await loadCandidates(batchId);
  }catch(e:any){Alert.alert('Manifest rejected',e?.message||'No shipment was created.');}finally{setBusy(false);}
 };

 const act=async(sh:Shipment,action:'accept'|'dispatch'|'receive'|'cancel')=>{
  if(action==='cancel'&&cancelReason.trim().length<20)return Alert.alert('Cancellation reason required','Enter at least 20 characters describing why this manifest must be cancelled.');
  setBusy(true);
  try{const ev=await evidence(sh.shipment_id,action);if(!ev)return;
   const rpc=action==='accept'?'gaia_transporter_accept_distribution_shipment':action==='dispatch'?'gaia_processor_dispatch_distribution_shipment':action==='receive'?'gaia_retailer_receive_distribution_shipment':'gaia_cancel_product_distribution_shipment';
   const args=action==='cancel'?{p_shipment_id:sh.shipment_id,p_reason:cancelReason.trim(),p_evidence_reference:ev.path,p_idempotency_key:ev.idem}:{p_shipment_id:sh.shipment_id,p_evidence_reference:ev.path,p_idempotency_key:ev.idem};
   const {data,error}=await supabase.rpc(rpc,args);if(error)throw error;if(!data?.ok)throw new Error('Server did not confirm this custody action');await AsyncStorage.removeItem(ev.storageKey);
   setCancelReason('');Alert.alert('Custody state updated',sh.shipment_code+' · '+data.status);await load();
  }catch(e:any){Alert.alert('Custody action rejected',e?.message||'No status change was confirmed.');}finally{setBusy(false);}
 };

 const partnerPicker=(title:string,list:Partner[],value:string,set:(v:string)=>void)=><><Text style={s.label}>{title}</Text><View style={s.wrap}>{list.map(p=><Pressable key={p.partner_id} onPress={()=>set(p.partner_id)} style={[s.choice,value===p.partner_id&&s.active]}><Text style={[s.choiceText,value===p.partner_id&&s.activeText]}>{p.legal_name}</Text></Pressable>)}</View>{list.length===0?<Text style={s.muted}>No verified partner with active farmer authorization is available.</Text>:null}</>;

 return <View style={s.root}><ScrollView contentContainerStyle={s.content}>
  <Pressable onPress={()=>router.back()}><Text style={s.back}>BACK</Text></Pressable>
  <Text style={s.title}>Distribution & Custody</Text>
  <Text style={s.sub}>A shipment is not dispatched until the assigned transporter independently accepts the manifest. Retailer receipt is a separate evidence-backed action.</Text>
  <View style={s.pill}><Text style={s.pillText}>{role.toUpperCase()||'VERIFYING PARTNER'}</Text></View>
  {role==='processor'?<>
   <Text style={s.section}>CREATE DISTRIBUTION MANIFEST</Text>
   <Text style={s.label}>SOURCE BATCH</Text>
   <View style={s.wrap}>{batches.map(b=><Pressable key={b.batch_id} onPress={()=>void loadCandidates(b.batch_id)} style={[s.choice,batchId===b.batch_id&&s.active]}><Text style={[s.choiceText,batchId===b.batch_id&&s.activeText]}>{b.batch_code} · {b.crop_name}</Text></Pressable>)}</View>
   {batchId?<>
    <Text style={s.label}>ELIGIBLE SERIALIZED UNITS ({selected.length} selected)</Text>
    {units.map(u=><Pressable key={u.product_unit_id} onPress={()=>setSelected(old=>old.includes(u.product_unit_id)?old.filter(x=>x!==u.product_unit_id):[...old,u.product_unit_id])} style={[s.unit,s.wrapRow,selected.includes(u.product_unit_id)&&s.active]}><Text style={[s.choiceText,selected.includes(u.product_unit_id)&&s.activeText]}>{selected.includes(u.product_unit_id)?'✓  ':'○  '}{u.unit_code} · {u.product_name} · {u.net_weight_kg} kg</Text></Pressable>)}
    {units.length===0?<Text style={s.muted}>No unassigned in-market product units in this batch.</Text>:null}
    {partnerPicker('FARMER-AUTHORIZED TRANSPORTER',transporters,transporterId,setTransporterId)}
    {partnerPicker('FARMER-AUTHORIZED RETAILER',retailers,retailerId,setRetailerId)}
    <Pressable disabled={busy} onPress={()=>void create()} style={s.button}><Text style={s.buttonText}>{busy?'WORKING…':'CREATE IMMUTABLE MANIFEST'}</Text></Pressable>
   </>:null}
  </>:null}
  <Text style={s.section}>YOUR DISTRIBUTION SHIPMENTS</Text>
  {loading?<ActivityIndicator color={palette.neon}/>:shipments.length===0?<Text style={s.empty}>No distribution shipments are currently assigned to this verified partner account.</Text>:shipments.map(sh=><View key={sh.shipment_id} style={s.card}>
   <Text style={s.code}>{sh.shipment_code}</Text><Text style={s.status}>{sh.status.replace(/_/g,' ').toUpperCase()}</Text>
   <Text style={s.meta}>Batch {sh.batch_code} · {sh.unit_count} units · {Number(sh.net_weight_kg_total||0).toLocaleString()} kg</Text>
   <Text style={s.meta}>Processor: {sh.processor_name}</Text><Text style={s.meta}>Transporter: {sh.transporter_name}</Text><Text style={s.meta}>Retailer: {sh.retailer_name}</Text>
   {(sh.units||[]).map((u,i)=><Text key={i} style={s.meta}>• {u.unit_code} · {u.product_name} · {u.net_weight_kg} kg</Text>)}
   <Text style={s.meta}>Accepted: {sh.accepted_at?new Date(sh.accepted_at).toLocaleString():'—'} · Dispatched: {sh.dispatched_at?new Date(sh.dispatched_at).toLocaleString():'—'} · Received: {sh.received_at?new Date(sh.received_at).toLocaleString():'—'}</Text>
   {role==='transporter'&&sh.status==='draft'?<Pressable disabled={busy} onPress={()=>void act(sh,'accept')} style={s.button}><Text style={s.buttonText}>CAPTURE EVIDENCE · ACCEPT CUSTODY</Text></Pressable>:null}
   {role==='processor'&&sh.status==='accepted'?<Pressable disabled={busy} onPress={()=>void act(sh,'dispatch')} style={s.button}><Text style={s.buttonText}>CAPTURE EVIDENCE · DISPATCH</Text></Pressable>:null}
   {role==='retailer'&&sh.status==='dispatched'?<Pressable disabled={busy} onPress={()=>void act(sh,'receive')} style={s.button}><Text style={s.buttonText}>CAPTURE EVIDENCE · RECEIVE</Text></Pressable>:null}
   {role==='processor'&&['draft','accepted'].includes(sh.status)?<><TextInput value={cancelReason} onChangeText={setCancelReason} placeholder="Cancellation reason (20+ characters)" placeholderTextColor={palette.textDim} style={s.input}/><Pressable disabled={busy} onPress={()=>void act(sh,'cancel')} style={s.cancel}><Text style={s.buttonText}>CAPTURE EVIDENCE · CANCEL PRE-DISPATCH</Text></Pressable></>:null}
  </View>)}
  <Text style={s.note}>Evidence is uploaded to the private gaia-product-lifecycle-evidence bucket under the authenticated actor's folder. The API returns operational metadata only; private evidence paths are never exposed here or in consumer QR.</Text>
  <Pressable onPress={()=>void load()} disabled={loading||busy} style={s.refresh}><Text style={s.refreshText}>REFRESH DISTRIBUTION QUEUE</Text></Pressable>
 </ScrollView></View>;
}
const styles=(p:any)=>StyleSheet.create({
 root:{flex:1,backgroundColor:p.obsidian},content:{padding:20,paddingTop:55,paddingBottom:48},back:{color:p.textMuted,fontSize:11,fontWeight:'900',marginBottom:14},
 title:{color:p.text,fontSize:25,fontWeight:'900'},sub:{color:p.textMuted,fontSize:13,lineHeight:19,marginTop:7},
 pill:{alignSelf:'flex-start',borderColor:p.neon,borderWidth:1,borderRadius:20,paddingHorizontal:12,paddingVertical:7,marginTop:14},pillText:{color:p.neon,fontSize:10,fontWeight:'900'},
 section:{color:p.neon,fontSize:10,fontWeight:'900',letterSpacing:1.4,marginTop:24,marginBottom:11},label:{color:p.text,fontSize:10,fontWeight:'900',marginTop:13,marginBottom:8},
 wrap:{flexDirection:'row',flexWrap:'wrap',gap:8},wrapRow:{marginBottom:7},choice:{borderWidth:1,borderColor:p.border,backgroundColor:p.surface,padding:11,borderRadius:9,marginBottom:7},active:{borderColor:p.neon},choiceText:{color:p.textMuted,fontSize:11,fontWeight:'700'},activeText:{color:p.neon},
 unit:{backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:9,padding:11},muted:{color:p.textDim,fontSize:11,lineHeight:17,marginTop:6},
 card:{backgroundColor:p.surface,borderColor:p.border,borderWidth:1,borderRadius:13,padding:14,marginBottom:11},code:{color:p.neon,fontWeight:'900',fontSize:14},status:{color:p.text,fontSize:10,fontWeight:'900',marginTop:5},meta:{color:p.textMuted,fontSize:11,lineHeight:17,marginTop:5},
 button:{backgroundColor:p.neon,borderRadius:9,padding:13,alignItems:'center',marginTop:11},cancel:{backgroundColor:'#9b3542',borderRadius:9,padding:13,alignItems:'center',marginTop:7},buttonText:{color:'#06110b',fontSize:10,fontWeight:'900'},
 input:{backgroundColor:p.obsidian,borderColor:p.border,borderWidth:1,borderRadius:9,padding:11,color:p.text,marginTop:12},empty:{color:p.textMuted,backgroundColor:p.surface,padding:14,borderRadius:10,lineHeight:18},note:{color:p.textDim,fontSize:11,lineHeight:17,marginTop:18},
 refresh:{borderWidth:1,borderColor:p.border,padding:13,borderRadius:10,alignItems:'center',marginTop:15},refreshText:{color:p.text,fontSize:11,fontWeight:'900'}
});