import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, RefreshControl } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from 'src/theme';
import { useAuth } from 'src/store/auth';
import { supabase } from 'src/api/supabase';

export default function WarehouseInspectionQueue(){
 const router=useRouter();const {palette}=useTheme();const user=useAuth((s:any)=>s.user);
 const styles=useMemo(()=>createStyles(palette),[palette]);
 const [allowed,setAllowed]=useState<boolean|null>(null);const [rows,setRows]=useState<any[]>([]);const [busy,setBusy]=useState(true);const [refreshing,setRefreshing]=useState(false);
 const load=async()=>{if(!user?.id)return;setBusy(true);const {data,error}=await supabase.from('warehouse_inspection_assignments').select('id,company_id,scheduled_for,status,created_at').eq('inspector_id',user.id).eq('status','assigned').order('scheduled_for',{ascending:true});if(!error&&data){const enriched=await Promise.all(data.map(async a=>{const {data:co}=await supabase.rpc('warehouse_inspector_get_assigned_company',{p_company_id:a.company_id});return {...a,company:co||null};}));setRows(enriched);}setBusy(false);};
 useEffect(()=>{let alive=true;(async()=>{const {data,error}=await supabase.rpc('has_warehouse_role',{p_roles:['warehouse_inspector','warehouse_admin','super_admin']});if(alive){setAllowed(!error&&data===true);if(!error&&data===true)await load();}})();return()=>{alive=false;};},[user?.id]);
 const refresh=async()=>{setRefreshing(true);await load();setRefreshing(false);};
 if(allowed===null)return <View style={styles.center}><ActivityIndicator color={palette.neon}/></View>;
 if(!allowed)return <View style={styles.center}><Text style={styles.title}>Inspector role required</Text></View>;
 return <View style={styles.container}><View style={styles.header}><Text style={styles.title}>Assigned Warehouse Inspections</Text><Text style={styles.sub}>Independent field verification tasks</Text></View>
 <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon}/>}>
 {busy?<ActivityIndicator color={palette.neon}/>:null}
 {!busy&&rows.length===0?<Text style={styles.sub}>No active inspections assigned to this account.</Text>:null}
 {rows.map(a=><Pressable key={a.id} style={styles.card} onPress={()=>router.push({pathname:'/warehouse-inspection',params:{companyId:a.company_id}} as any)}>
 <Text style={styles.company}>{a.company?.company_name||'Warehouse application'}</Text><Text style={styles.sub}>{a.company?.address||'Address not supplied'} · {a.company?.state||''}</Text>
 <Text style={styles.sub}>Scheduled: {a.scheduled_for?new Date(a.scheduled_for).toLocaleString():'Not scheduled'}</Text><Text style={styles.action}>START INDEPENDENT INSPECTION →</Text>
 </Pressable>)}
 </ScrollView></View>;
}
const createStyles=(p:any)=>StyleSheet.create({container:{flex:1,backgroundColor:p.obsidian},center:{flex:1,backgroundColor:p.obsidian,alignItems:'center',justifyContent:'center'},header:{padding:20,paddingTop:60},title:{fontSize:23,fontWeight:'900',color:p.text},sub:{fontSize:12,color:p.textMuted,marginTop:5},content:{padding:20,gap:12},card:{backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:12,padding:16},company:{fontSize:16,fontWeight:'900',color:p.text},action:{fontSize:11,fontWeight:'900',color:p.neon,marginTop:12}});
