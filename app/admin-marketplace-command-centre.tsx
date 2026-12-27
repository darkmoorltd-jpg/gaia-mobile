import React,{useCallback,useEffect,useMemo,useState} from 'react';
import {ActivityIndicator,Pressable,RefreshControl,ScrollView,StyleSheet,Text,View} from 'react-native';
import {useFocusEffect,useRouter} from 'expo-router';
import {supabase} from 'src/api/supabase';
import {useAuth} from 'src/store/auth';
import {useTheme} from 'src/theme';
const ADMIN='darkmoorltd@gmail.com'; const money=(n:any)=>'₦'+Number(n||0).toLocaleString('en-NG',{maximumFractionDigits:0});
export default function AdminMarketplaceCommandCentre(){
 const router=useRouter(),user=useAuth((s:any)=>s.user),{palette:p}=useTheme();
 const styles=useMemo(()=>makeStyles(p),[p]); const [data,setData]=useState<any>(null),[busy,setBusy]=useState(true),[refreshing,setRefreshing]=useState(false),[error,setError]=useState('');
 const load=useCallback(async()=>{if(user?.email?.toLowerCase()!==ADMIN){setBusy(false);return;}setError('');const {data:d,error:e}=await supabase.rpc('marketplace_ministry_intelligence');if(e)setError(e.message);else setData(d);setBusy(false);},[user?.email]);
 useFocusEffect(useCallback(()=>{load();},[load]));
 useEffect(()=>{if(user?.email?.toLowerCase()!==ADMIN)return;const c=supabase.channel('ministry-marketplace-live')
 .on('postgres_changes',{event:'*',schema:'public',table:'marketplace_orders'},load)
 .on('postgres_changes',{event:'*',schema:'public',table:'marketplace_escrow'},load)
 .on('postgres_changes',{event:'*',schema:'public',table:'marketplace_disputes'},load)
 .on('postgres_changes',{event:'*',schema:'public',table:'marketplace_order_escalations'},load)
 .on('postgres_changes',{event:'*',schema:'public',table:'marketplace_listings'},load)
 .on('postgres_changes',{event:'*',schema:'public',table:'seller_verifications'},load).subscribe();return()=>{supabase.removeChannel(c);};},[user?.email,load]);
 const refresh=async()=>{setRefreshing(true);try{await load();}finally{setRefreshing(false);}};
 if(user?.email?.toLowerCase()!==ADMIN)return <View style={styles.center}><Text style={styles.danger}>ACCESS DENIED</Text></View>;
 if(busy&&!data)return <View style={styles.center}><ActivityIndicator color={p.neon}/></View>;
 const s=data?.summary||{};
 const metric=(label:string,value:any,tone:string)=><View key={label} style={[styles.metric,{borderTopColor:tone}]}><Text style={{color:tone,fontSize:9,fontWeight:'900'}}>{label}</Text><Text style={styles.metricValue}>{value}</Text></View>;
 const section=(title:string,items:any[],render:(x:any)=>any,empty:string)=><><Text style={styles.section}>{title}</Text>{items?.length?items.map(render):<Text style={styles.empty}>{empty}</Text>}</>;
 return <View style={styles.root}><ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={p.neon}/>}>
 <Pressable onPress={()=>router.back()}><Text style={styles.back}>‹ ADMIN CONTROL</Text></Pressable><Text style={styles.title}>Marketplace Command Centre</Text><Text style={styles.caption}>National commerce oversight · {data?.generated_at?new Date(data.generated_at).toLocaleTimeString():'—'}</Text>
 {error?<View style={styles.error}><Text style={styles.errorText}>{error}</Text><Pressable onPress={load}><Text style={styles.back}>RETRY</Text></Pressable></View>:null}
 <Text style={styles.section}>TRANSACTION INTELLIGENCE</Text><View style={styles.grid}>{metric('30D GMV',money(s.gmv_30d),p.neon)}{metric('30D ORDERS',s.orders_30d??0,'#60a5fa')}{metric('ALL ORDERS',s.orders_total??0,'#a78bfa')}{metric('SELLERS',s.seller_count??0,'#f59e0b')}</View>
 <Text style={styles.section}>ESCROW & REVENUE</Text><View style={styles.grid}>{metric('HELD',money(s.escrow_held),'#f59e0b')}{metric('RELEASED',money(s.escrow_released),'#22c55e')}{metric('REFUNDED',money(s.escrow_refunded),'#fb7185')}{metric('COMMISSION',money(s.platform_commission),p.neon)}</View>
 <Text style={styles.section}>OPERATIONS QUEUE</Text><View style={styles.grid}>{metric('OPEN DISPUTES',s.disputes_open??0,'#fb7185')}{metric('LATE ESCALATIONS',s.late_escalations_open??0,'#f97316')}{metric('SELLER REVIEW',s.seller_verification_pending??0,'#60a5fa')}{metric('LISTING REVIEW',s.listings_pending??0,'#a78bfa')}</View>
 {section('SELLER RELIABILITY',data?.top_sellers,(x:any)=><View key={x.seller_id} style={styles.card}><View style={{flex:1}}><Text style={styles.rowTitle}>{x.seller_name}</Text><Text style={styles.muted}>{x.delivered_orders} delivered · rating {x.average_rating}/5</Text></View><Text style={styles.value}>{Number(x.delivered_orders)?Math.round(100*Number(x.on_time_orders)/Number(x.delivered_orders))+'%':'—'} on time</Text></View>,'No completed seller deliveries yet.')}
 {section('REGIONAL SALES',data?.regional_sales,(x:any)=><View key={x.region} style={styles.card}><Text style={styles.rowTitle}>{x.region}</Text><Text style={styles.value}>{money(x.gross_sales)}</Text><Text style={styles.muted}>{x.orders} orders</Text></View>,'No regional sales yet.')}
 {section('COMMODITY DEMAND',data?.category_demand,(x:any)=><View key={x.category} style={styles.card}><Text style={styles.rowTitle}>{x.category}</Text><Text style={styles.value}>{x.units_ordered} units</Text><Text style={styles.muted}>{x.order_count} orders</Text></View>,'No category demand yet.')}
 {section('DISPUTE WATCHLIST',data?.dispute_queue,(x:any)=><View key={x.id} style={styles.card}><View style={{flex:1}}><Text style={styles.rowTitle}>{x.order_ref||'Order #'+x.id}</Text><Text style={styles.muted}>{x.reason||'Dispute'} · {x.status}</Text></View><Text style={styles.value}>{money(x.claimed_amount)}</Text></View>,'No open marketplace disputes.')}
 {section('LATE SHIPMENT ESCALATIONS',data?.late_queue,(x:any)=><View key={x.id} style={styles.card}><View style={{flex:1}}><Text style={styles.rowTitle}>{x.order_ref||'Order #'+x.order_id}</Text><Text style={styles.muted}>{x.order_status} · threshold {x.threshold_hours}h</Text></View><Text style={styles.warning}>{String(x.status).toUpperCase()}</Text></View>,'No unresolved late shipments.')}
 {section('SELLER RISK SIGNALS',data?.seller_risk,(x:any)=><View key={x.seller_id} style={styles.card}><View style={{flex:1}}><Text style={styles.rowTitle}>{x.seller_name}</Text><Text style={styles.muted}>{x.open_disputes} open disputes · {x.refunded_orders} refunds</Text></View><Text style={styles.danger}>REVIEW</Text></View>,'No sellers meet current risk thresholds.')}
 <Text style={styles.footnote}>Risk signals are review triggers, not fraud findings. Regional attribution uses seller profile state; missing locations are grouped as Unspecified. Live updates refresh the aggregate snapshot.</Text>
 </ScrollView></View>;
}
const makeStyles=(p:any)=>StyleSheet.create({root:{flex:1,backgroundColor:p.obsidian},content:{padding:18,paddingTop:58,paddingBottom:55},center:{flex:1,backgroundColor:p.obsidian,alignItems:'center',justifyContent:'center'},back:{color:p.neon,fontSize:11,fontWeight:'900'},title:{color:p.text,fontSize:25,fontWeight:'900',marginTop:18},caption:{color:p.textMuted,fontSize:11,marginTop:5},section:{color:p.neon,fontSize:11,fontWeight:'900',letterSpacing:1.5,marginTop:24,marginBottom:10},grid:{flexDirection:'row',flexWrap:'wrap',gap:9},metric:{minWidth:'47%',flex:1,backgroundColor:p.surface,borderColor:p.border,borderWidth:1,borderTopWidth:3,borderRadius:12,padding:13},metricValue:{color:p.text,fontSize:17,fontWeight:'900',marginTop:8},card:{backgroundColor:p.surface,borderColor:p.border,borderWidth:1,borderRadius:11,padding:13,marginBottom:7,flexDirection:'row',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap'},rowTitle:{color:p.text,fontWeight:'800',fontSize:12},muted:{color:p.textMuted,fontSize:10,marginTop:4},value:{color:p.text,fontWeight:'900',fontSize:12},warning:{color:'#fb923c',fontWeight:'900',fontSize:10},danger:{color:'#fb7185',fontWeight:'900'},empty:{color:p.textMuted,fontSize:11,fontStyle:'italic',padding:13},error:{backgroundColor:'#3a171c',padding:12,borderRadius:9,marginTop:12},errorText:{color:'#fecaca',fontSize:11},footnote:{color:p.textDim,fontSize:10,lineHeight:15,marginTop:20}});
