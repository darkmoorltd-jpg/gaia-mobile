import React,{useCallback,useEffect,useMemo,useState} from 'react';
import {ActivityIndicator,Pressable,RefreshControl,ScrollView,StyleSheet,Text,View} from 'react-native';
import MapView,{Marker,Region} from 'react-native-maps';
import {useFocusEffect,useRouter} from 'expo-router';
import {supabase} from 'src/api/supabase';
import {useAuth} from 'src/store/auth';
import {useTheme} from 'src/theme';

const ADMIN='darkmoorltd@gmail.com';
const NIGERIA:Region={latitude:9.082,longitude:8.6753,latitudeDelta:8.5,longitudeDelta:8.5};
export default function AdminMarketplaceNationalMap(){
 const router=useRouter(),user=useAuth((s:any)=>s.user),{palette:p}=useTheme();
 const styles=useMemo(()=>makeStyles(p),[p]);
 const [payload,setPayload]=useState<any>(null),[busy,setBusy]=useState(true),[refreshing,setRefreshing]=useState(false),[error,setError]=useState('');
 const load=useCallback(async()=>{
  if(user?.email?.toLowerCase()!==ADMIN){setBusy(false);return;}
  setError('');
  const {data,error:e}=await supabase.rpc('marketplace_national_geo_intelligence');
  if(e)setError(e.message);else setPayload(data);
  setBusy(false);
 },[user?.email]);
 useFocusEffect(useCallback(()=>{load();},[load]));
 useEffect(()=>{
  if(user?.email?.toLowerCase()!==ADMIN)return;
  const channel=supabase.channel('national-marketplace-geospatial')
   .on('postgres_changes',{event:'*',schema:'public',table:'farmer_registry'},load)
   .on('postgres_changes',{event:'*',schema:'public',table:'farmer_farms'},load)
   .on('postgres_changes',{event:'*',schema:'public',table:'seller_verifications'},load)
   .on('postgres_changes',{event:'*',schema:'public',table:'marketplace_orders'},load)
   .on('postgres_changes',{event:'*',schema:'public',table:'marketplace_listings'},load)
   .subscribe();
  return()=>{supabase.removeChannel(channel);};
 },[user?.email,load]);
 const refresh=async()=>{setRefreshing(true);try{await load();}finally{setRefreshing(false);}};
 if(user?.email?.toLowerCase()!==ADMIN)return <View style={styles.center}><Text style={styles.danger}>ACCESS DENIED</Text></View>;
 if(busy&&!payload)return <View style={styles.center}><ActivityIndicator size="large" color={p.neon}/></View>;
 const coverage=payload?.coverage||{},markers=payload?.markers||[],regions=payload?.regional_supply||[],commodities=payload?.commodity_supply||[],demand=payload?.marketplace_demand||[];
 return <View style={styles.root}>
  <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={p.neon}/>}>
   <Pressable onPress={()=>router.back()}><Text style={styles.back}>‹ MARKETPLACE COMMAND CENTRE</Text></Pressable>
   <Text style={styles.title}>National Supply & Demand Map</Text>
   <Text style={styles.caption}>Verified farm and seller coordinates only · Nigeria</Text>
   {error?<View style={styles.error}><Text style={styles.errorText}>{error}</Text><Pressable onPress={load}><Text style={styles.back}>RETRY</Text></Pressable></View>:null}
   <View style={styles.coverageRow}>
    <Coverage label="VERIFIED FARM" value={coverage.verified_farm_markers??0} color="#22c55e" styles={styles}/>
    <Coverage label="VERIFIED SELLER" value={coverage.verified_seller_markers??0} color="#60a5fa" styles={styles}/>
   </View>
   <View style={styles.mapWrap}>
    <MapView style={StyleSheet.absoluteFillObject} initialRegion={NIGERIA} mapType="hybrid" toolbarEnabled={false}>
     {markers.map((m:any)=><Marker key={m.id} coordinate={{latitude:Number(m.latitude),longitude:Number(m.longitude)}} pinColor={m.kind==='seller'?'#3b82f6':'#16a34a'} title={m.kind==='seller'?'Verified marketplace seller':'Verified farm'} description={[m.commodity,m.lga,m.region].filter(Boolean).join(' · ')}/>)}
    </MapView>
    <View style={styles.mapLegend}><Text style={styles.legendText}>🟢 Verified farm</Text><Text style={styles.legendText}>🔵 Verified seller</Text><Text style={styles.markerCount}>{markers.length} mapped</Text></View>
   </View>
   {markers.length===0?<View style={styles.notice}><Text style={styles.noticeTitle}>No verified coordinates available yet</Text><Text style={styles.noticeBody}>The map is intentionally showing no pins. Current farmer GPS and seller GPS records have not passed the required verification checks. Unverified coordinates are excluded rather than displayed as confirmed locations.</Text></View>:null}
   <Text style={styles.section}>GEOSPATIAL DATA QUALITY</Text>
   <View style={styles.dataRow}><Text style={styles.dataLabel}>Farmer GPS excluded pending verification</Text><Text style={styles.dataValue}>{coverage.unverified_farmer_gps_excluded??0}</Text></View>
   <View style={styles.dataRow}><Text style={styles.dataLabel}>Seller GPS excluded pending verification</Text><Text style={styles.dataValue}>{coverage.unverified_seller_gps_excluded??0}</Text></View>
   <Text style={styles.section}>REGIONAL FARM SUPPLY</Text>
   {regions.length?regions.map((r:any,i:number)=><View key={r.state+'-'+r.lga+'-'+i} style={styles.card}>
    <View style={{flex:1}}><Text style={styles.cardTitle}>{r.lga}, {r.state}</Text><Text style={styles.muted}>{r.farmer_records} farmer records · {r.commodity_types} commodity types</Text></View>
    <View style={styles.right}><Text style={styles.metric}>{r.verified_geospatial_records}</Text><Text style={styles.muted}>verified</Text></View>
   </View>):<Text style={styles.empty}>No regional registration data yet.</Text>}
   <Text style={styles.section}>COMMODITY SUPPLY SIGNALS</Text>
   {commodities.length?commodities.map((c:any)=><View key={c.commodity} style={styles.card}>
    <View style={{flex:1}}><Text style={styles.cardTitle}>{c.commodity}</Text><Text style={styles.muted}>{c.farmer_records} farmer records</Text></View>
    <View style={styles.right}><Text style={styles.metric}>{c.verified_records}</Text><Text style={styles.muted}>verified</Text></View>
   </View>):<Text style={styles.empty}>No commodity records.</Text>}
   <Text style={styles.section}>MARKETPLACE DEMAND SIGNALS</Text>
   {demand.length?demand.map((d:any)=><View key={d.category} style={styles.card}>
    <View style={{flex:1}}><Text style={styles.cardTitle}>{d.category}</Text><Text style={styles.muted}>{d.paid_or_fulfilled_orders} qualifying orders</Text></View>
    <View style={styles.right}><Text style={styles.metric}>{d.units_ordered}</Text><Text style={styles.muted}>units</Text></View>
   </View>):<Text style={styles.empty}>No qualifying marketplace orders yet.</Text>}
   <Text style={styles.footnote}>This is an operational supply-and-demand overview, not a complete national census. Farmer registration counts are not proof of available stock. Demand uses qualifying marketplace orders. Individual identities and contact details are not returned by this endpoint.</Text>
   <View style={{height:50}}/>
  </ScrollView>
 </View>;
}
function Coverage({label,value,color,styles}:any){return <View style={styles.coverage}><Text style={[styles.coverageLabel,{color}]}>{label}</Text><Text style={styles.coverageValue}>{value}</Text></View>;}
const makeStyles=(p:any)=>StyleSheet.create({
 root:{flex:1,backgroundColor:p.obsidian},content:{padding:16,paddingTop:56,paddingBottom:50},center:{flex:1,backgroundColor:p.obsidian,alignItems:'center',justifyContent:'center'},
 back:{color:p.neon,fontWeight:'900',fontSize:10,letterSpacing:1},title:{color:p.text,fontSize:25,fontWeight:'900',marginTop:17},caption:{color:p.textMuted,fontSize:11,marginTop:5},
 coverageRow:{flexDirection:'row',gap:9,marginTop:18},coverage:{flex:1,backgroundColor:p.surface,borderColor:p.border,borderWidth:1,borderRadius:12,padding:13},coverageLabel:{fontSize:9,fontWeight:'900',letterSpacing:1},coverageValue:{color:p.text,fontSize:24,fontWeight:'900',marginTop:5},
 mapWrap:{height:330,borderRadius:15,overflow:'hidden',marginTop:12,borderWidth:1,borderColor:p.border,backgroundColor:'#101820'},mapLegend:{position:'absolute',bottom:10,left:10,right:10,backgroundColor:'rgba(5,10,12,0.88)',borderRadius:9,padding:9,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},legendText:{color:'#fff',fontSize:9,fontWeight:'800'},markerCount:{color:p.neon,fontSize:10,fontWeight:'900'},
 notice:{backgroundColor:'#2b2616',borderColor:'#76601f',borderWidth:1,borderRadius:12,padding:14,marginTop:12},noticeTitle:{color:'#fbbf24',fontWeight:'900',fontSize:12},noticeBody:{color:'#fef3c7',fontSize:11,lineHeight:17,marginTop:6},
 section:{color:p.neon,fontWeight:'900',fontSize:11,letterSpacing:1.4,marginTop:24,marginBottom:9},dataRow:{backgroundColor:p.surface,borderWidth:1,borderColor:p.border,borderRadius:9,padding:12,marginBottom:6,flexDirection:'row',justifyContent:'space-between'},dataLabel:{color:p.textMuted,fontSize:11,flex:1},dataValue:{color:p.text,fontWeight:'900',fontSize:13},
 card:{backgroundColor:p.surface,borderColor:p.border,borderWidth:1,borderRadius:11,padding:13,marginBottom:7,flexDirection:'row',alignItems:'center'},cardTitle:{color:p.text,fontWeight:'800',fontSize:12},muted:{color:p.textMuted,fontSize:10,marginTop:4},right:{alignItems:'flex-end',minWidth:48},metric:{color:p.text,fontSize:17,fontWeight:'900'},empty:{color:p.textMuted,fontSize:11,fontStyle:'italic',padding:13},
 danger:{color:'#fb7185',fontWeight:'900'},error:{backgroundColor:'#3a171c',padding:12,borderRadius:10,marginTop:12},errorText:{color:'#fecaca',fontSize:11},footnote:{color:p.textDim,fontSize:10,lineHeight:16,marginTop:20}
});
