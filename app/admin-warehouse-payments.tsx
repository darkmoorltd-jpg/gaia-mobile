import React,{useEffect,useMemo,useState} from 'react';
import {View,Text,StyleSheet,ScrollView,Pressable,TextInput,ActivityIndicator,RefreshControl} from 'react-native';
import {useRouter} from 'expo-router';
import {useTheme} from 'src/theme';
import {useAuth} from 'src/store/auth';
import {supabase} from 'src/api/supabase';
type Tab='all'|'success'|'failed'|'pending'|'exceptions';
export default function WarehousePayments(){
 const router=useRouter();const {palette}=useTheme();const user=useAuth((s:any)=>s.user);const styles=useMemo(()=>createStyles(palette),[palette]);
 const [admin,setAdmin]=useState<boolean|null>(null);const [rows,setRows]=useState<any[]>([]);const [companies,setCompanies]=useState<Record<string,any>>({});const [tab,setTab]=useState<Tab>('exceptions');const [search,setSearch]=useState('');const [busy,setBusy]=useState(true);const [refreshing,setRefreshing]=useState(false);
 useEffect(()=>{let alive=true;if(!user?.id){setAdmin(false);return;}supabase.rpc('is_admin').then(({data,error})=>{if(alive)setAdmin(!error&&data===true);});return()=>{alive=false;};},[user?.id]);
 const load=async()=>{if(admin!==true)return;setBusy(true);const {data,error}=await supabase.from('warehouse_registration_payments').select('*').order('created_at',{ascending:false}).limit(500);if(!error&&data){setRows(data);const ids=[...new Set(data.map(x=>x.company_id))];if(ids.length){const {data:cos}=await supabase.from('warehouse_companies').select('id,company_name,cac_registration,verification_status').in('id',ids);setCompanies(Object.fromEntries((cos||[]).map(x=>[x.id,x])));}}setBusy(false);};
 useEffect(()=>{if(admin===true)load();},[admin]);
 const refresh=async()=>{setRefreshing(true);await load();setRefreshing(false);};
 const exception=(p:any)=>p.status==='failed'||(p.status==='pending'&&Date.now()-new Date(p.created_at).getTime()>30*60*1000)||(p.status==='completed'&&(!p.paystack_transaction_id||Number(p.amount_kobo)!==2000000||p.currency!=='NGN'));
 const filtered=rows.filter(p=>{if(tab==='success'&&!(p.status==='completed'&&!!p.paystack_transaction_id&&Number(p.amount_kobo)===2000000&&p.currency==='NGN'))return false;if(tab==='failed'&&p.status!=='failed')return false;if(tab==='pending'&&p.status!=='pending')return false;if(tab==='exceptions'&&!exception(p))return false;const q=search.toLowerCase().trim();return !q||String(p.reference||'').toLowerCase().includes(q)||String(companies[p.company_id]?.company_name||'').toLowerCase().includes(q)||String(p.paystack_transaction_id||'').includes(q);});
 if(admin===null)return <View style={styles.center}><ActivityIndicator color={palette.neon}/></View>;
 if(!admin)return <View style={styles.center}><Text style={styles.title}>Access denied</Text></View>;
 return <View style={styles.container}><View style={styles.header}><Pressable onPress={()=>router.back()}><Text style={styles.back}>BACK</Text></Pressable><Text style={styles.title}>Payment Management</Text><Text style={styles.sub}>Provider-confirmed warehouse registration payments · read-only reconciliation</Text></View>
 <View style={styles.stats}>{(['completed','pending','failed'] as const).map(s=><View key={s} style={styles.stat}><Text style={styles.value}>{rows.filter(p=>p.status===s).length}</Text><Text style={styles.label}>{s.toUpperCase()}</Text></View>)}</View>
 <TextInput value={search} onChangeText={setSearch} placeholder="Search company, reference or transaction ID" placeholderTextColor={palette.textMuted} style={styles.search}/>
 <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs}>{(['exceptions','all','success','pending','failed'] as Tab[]).map(t=><Pressable key={t} onPress={()=>setTab(t)} style={[styles.tab,tab===t&&styles.active]}><Text style={{color:tab===t?'#000':palette.text,fontWeight:'900',fontSize:10}}>{t.toUpperCase()}</Text></Pressable>)}</ScrollView>
 <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.neon}/>}>
 {busy?<ActivityIndicator color={palette.neon}/>:null}
 {filtered.map(p=>{const co=companies[p.company_id];const verified=p.status==='completed'&&!!p.paystack_transaction_id&&Number(p.amount_kobo)===2000000&&p.currency==='NGN'&&!!p.reference;return <Pressable key={p.id} style={styles.card} onPress={()=>router.push({pathname:'/admin-warehouse-detail',params:{id:p.company_id}} as any)}>
 <View style={styles.row}><Text style={styles.company}>{co?.company_name||p.company_id}</Text><Text style={{color:verified?palette.neon:exception(p)?'#ff3b5c':'#ffb300',fontWeight:'900'}}>{verified?'VERIFIED':String(p.status).toUpperCase()}</Text></View>
 <Text style={styles.meta}>{p.reference}</Text><Text style={styles.meta}>Paystack transaction: {p.paystack_transaction_id||'Not recorded'}</Text>
 <Text style={styles.meta}>₦{(Number(p.amount_kobo||0)/100).toLocaleString()} · {p.currency} · {new Date(p.created_at).toLocaleString()}</Text>
 {exception(p)?<Text style={styles.warning}>RECONCILIATION EXCEPTION — investigate provider status and webhook record</Text>:null}
 <Text style={styles.meta}>Application: {co?.verification_status||'Unknown'} · Confirmed: {p.paid_at?new Date(p.paid_at).toLocaleString():'—'}</Text>
 </Pressable>;})}
 {!busy&&filtered.length===0?<Text style={styles.sub}>No transactions in this queue.</Text>:null}
 </ScrollView></View>;
}
const createStyles=(p:any)=>StyleSheet.create({container:{flex:1,backgroundColor:p.obsidian},center:{flex:1,backgroundColor:p.obsidian,alignItems:'center',justifyContent:'center'},header:{padding:20,paddingTop:58},back:{color:p.textMuted,fontWeight:'800',fontSize:11,marginBottom:10},title:{fontSize:24,fontWeight:'900',color:p.text},sub:{fontSize:11,color:p.textMuted,marginTop:4},stats:{flexDirection:'row',gap:8,paddingHorizontal:16},stat:{flex:1,backgroundColor:p.surface,borderRadius:9,padding:12,alignItems:'center'},value:{fontSize:18,color:p.neon,fontWeight:'900'},label:{fontSize:9,color:p.textMuted,fontWeight:'900'},search:{margin:16,padding:12,borderRadius:9,backgroundColor:p.surface,color:p.text,borderWidth:1,borderColor:p.border},tabs:{maxHeight:44,paddingHorizontal:16},tab:{paddingHorizontal:14,paddingVertical:10,marginRight:6,borderRadius:8,backgroundColor:p.surface,borderWidth:1,borderColor:p.border},active:{backgroundColor:p.neon,borderColor:p.neon},content:{padding:16,gap:10},card:{backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:12,padding:14},row:{flexDirection:'row',justifyContent:'space-between',gap:8},company:{fontSize:14,fontWeight:'900',color:p.text,flex:1},meta:{fontSize:10,color:p.textMuted,marginTop:5},warning:{fontSize:10,color:'#ff3b5c',fontWeight:'900',marginTop:8}});
