import React,{useCallback,useEffect,useState} from "react";
import {ActivityIndicator,Alert,Pressable,ScrollView,StyleSheet,Text,View} from "react-native";
import {useLocalSearchParams,useRouter} from "expo-router";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import {supabase} from "../src/api/supabase";
import {useTheme} from "../src/theme";

const esc=(v:any)=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
export default function EudrDossier(){
 const router=useRouter();const {farmId,plotId,farmName}=useLocalSearchParams<{farmId:string;plotId?:string;farmName?:string}>();
 const {palette}=useTheme();const [busy,setBusy]=useState(false);const [dossier,setDossier]=useState<any>(null);
 const load=useCallback(async()=>{
  if(!farmId)return;setBusy(true);
  try{const {data,error}=await supabase.functions.invoke("eudr-dossier",{body:{action:"latest",farm_id:farmId,plot_id:plotId||null}});
   if(error)throw error;if(!data?.ok)throw new Error(data?.error||"Could not load dossier");setDossier(data.dossier||null);
  }catch(e:any){Alert.alert("Dossier unavailable",e?.message||"Could not load dossier");}finally{setBusy(false);}
 },[farmId]);
 useEffect(()=>{load()},[load]);
 const generate=async()=>{if(!farmId)return;setBusy(true);
  try{const {data,error}=await supabase.functions.invoke("eudr-dossier",{body:{action:"generate",farm_id:farmId,plot_id:plotId||null}});
   if(error)throw error;if(!data?.ok||!data?.dossier)throw new Error(data?.error||"Generation failed");setDossier(data.dossier);
   Alert.alert("Dossier generated",`Version ${data.dossier.version} saved as an immutable evidence snapshot.`);
  }catch(e:any){Alert.alert("Generation failed",e?.message||"Could not generate dossier");}finally{setBusy(false);}
 };
 const exportPdf=async()=>{
  if(!dossier)return;setBusy(true);
  try{
   const s=dossier.snapshot||{},a=s.assessment||{},counts=s.provenance?.record_counts||{};
   const row=(label:string,value:any)=>`<tr><td>${esc(label)}</td><td>${esc(value)}</td></tr>`;
   const list=(items:any[])=>items?.length?items.map(x=>`<li>${esc(x)}</li>`).join(""):"<li>None recorded</li>";
   const html=`<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;color:#17202a;padding:28px;font-size:11px}h1{color:#087f46}h2{color:#087f46;border-bottom:1px solid #ddd;padding-bottom:6px;margin-top:24px}table{width:100%;border-collapse:collapse}td{padding:7px;border-bottom:1px solid #eee;vertical-align:top}td:first-child{width:32%;color:#566}li{margin:5px 0}.warning{background:#fff4d6;padding:12px;border:1px solid #edc35a}.muted{color:#667;font-size:9px}</style></head><body>
   <h1>GAIA · EUDR DUE DILIGENCE EVIDENCE DOSSIER</h1><p>Version ${esc(dossier.version)} · Generated ${esc(dossier.generated_at)}</p>
   <div class="warning"><b>LEGAL COMPLIANCE STATUS: NOT ASSESSED</b><br/>This dossier compiles recorded evidence and screening outputs. It is not a statutory Due Diligence Statement, legal opinion or certification.</div>
   <h2>Farm and plot geolocation</h2><table>${row("Farm",s.farm?.name)}${row("Farm ID",s.farm?.id)}${row("Plot",s.plot?.plot_name||"No specific plot selected")}${row("Country",s.farm?.country_code)}${row("State / LGA",(s.farm?.state||"—")+" / "+(s.farm?.lga||"—"))}${row("Farm area (ha)",s.farm?.area_hectares)}${row("Plot area (ha)",s.plot?.area_hectares)}${row("Boundary verified at",s.geolocation?.boundary_verified_at)}${row("Boundary geometry captured",!!s.geolocation?.farm_boundary)}</table>
   <h2>Commodity and production</h2><table>${row("Commodity",s.commodity_and_production?.commodity)}${row("Linked batches",counts.batches)}</table><ul>${list((s.commodity_and_production?.batches||[]).map((b:any)=>`${b.batch_code}: ${b.crop_name}, ${b.quantity_kg} kg, harvest ${b.harvest_date||"date unavailable"}`))}</ul>
   <h2>Satellite and forest screening</h2><table>${row("Satellite observations",counts.satellite_observations)}${row("Forest snapshots",counts.forest_snapshots)}${row("Forest alert records",counts.forest_alerts)}${row("Forest query complete",a.forest_query_complete)}${row("Potential disturbance",a.potential_disturbance_detected)}</table>
   <p class="muted">Satellite vegetation indices are not proof of forest status or deforestation. Disturbance alerts are screening signals requiring corroboration. No alerts do not establish absence of deforestation.</p>
   <h2>Supporting evidence and provenance</h2><table>${row("Registered documents",counts.supporting_documents)}${row("Evidence audit events",counts.evidence_events)}${row("Earth Intelligence jobs",counts.earth_jobs)}${row("Earth Intelligence results",counts.earth_results)}</table><ul>${list((s.supporting_evidence||[]).map((e:any)=>`${e.original_filename} · ${e.evidence_type} · ${e.source_type} · review: ${e.review_status} · SHA-256: ${e.sha256_hex}`))}</ul>
   <h2>Risk assessment and outstanding information</h2><table>${row("Risk status",dossier.risk_status)}${row("Legal compliance",dossier.legal_compliance_status)}</table><ul>${list(a.outstanding_information||[])}</ul>
   <h2>Methodology and limitations</h2><p>${esc(a.methodology)}</p><p class="muted">Dossier ID: ${esc(dossier.id)} · SHA-256 values and source metadata are included in the structured snapshot retained by GAIA. This PDF is a human-readable rendering of that snapshot.</p>
   </body></html>`;
   const file=await Print.printToFileAsync({html});if(await Sharing.isAvailableAsync())await Sharing.shareAsync(file.uri,{mimeType:"application/pdf",dialogTitle:"Share GAIA EUDR dossier"});else Alert.alert("PDF created",file.uri);
  }catch(e:any){Alert.alert("Export failed",e?.message||"Could not create PDF");}finally{setBusy(false);}
 };
 const styles=StyleSheet.create({root:{flex:1,backgroundColor:palette.obsidian},body:{padding:20,paddingTop:58,paddingBottom:50},back:{color:palette.textMuted,fontSize:11,fontWeight:"900",marginBottom:14},title:{color:palette.text,fontSize:22,fontWeight:"900"},sub:{color:palette.textMuted,fontSize:12,lineHeight:18,marginTop:6,marginBottom:16},card:{backgroundColor:palette.surface,borderWidth:1,borderColor:palette.border,borderRadius:14,padding:15,marginBottom:12},label:{color:palette.neon,fontSize:10,fontWeight:"900",letterSpacing:1,marginBottom:8},value:{color:palette.text,fontSize:16,fontWeight:"900"},text:{color:palette.textMuted,fontSize:11,lineHeight:18,marginTop:5},button:{backgroundColor:palette.neon,padding:14,borderRadius:10,alignItems:"center",marginBottom:10},buttonText:{color:"#000",fontSize:11,fontWeight:"900"},secondary:{borderWidth:1,borderColor:palette.neon,padding:13,borderRadius:10,alignItems:"center",marginBottom:10},secondaryText:{color:palette.neon,fontSize:11,fontWeight:"900"},warning:{borderColor:"#d6a83a"}});
 const snap=dossier?.snapshot||{},counts=snap.provenance?.record_counts||{},assessment=snap.assessment||{};
 return <View style={styles.root}><ScrollView contentContainerStyle={styles.body}><Pressable onPress={()=>router.back()}><Text style={styles.back}>BACK</Text></Pressable>
 <Text style={styles.title}>EUDR DUE DILIGENCE DOSSIER</Text><Text style={styles.sub}>{farmName||snap.farm?.name||"Farm evidence dossier"} · Evidence compilation, provenance and outstanding information.</Text>
 <View style={[styles.card,styles.warning]}><Text style={styles.label}>LEGAL STATUS · NOT ASSESSED</Text><Text style={styles.value}>NO AUTOMATIC COMPLIANCE DECLARATION</Text><Text style={styles.text}>GAIA compiles recorded information. It does not infer missing evidence, certify compliance or replace the operator’s legal assessment.</Text></View>
 <Pressable style={styles.button} disabled={busy||!farmId} onPress={generate}>{busy?<ActivityIndicator color="#000"/>:<Text style={styles.buttonText}>GENERATE NEW IMMUTABLE DOSSIER SNAPSHOT</Text>}</Pressable>
 <Pressable style={styles.secondary} disabled={busy||!dossier} onPress={exportPdf}><Text style={styles.secondaryText}>EXPORT DOSSIER PDF</Text></Pressable>
 <Pressable style={styles.secondary} disabled={busy||!dossier} onPress={()=>router.push({pathname:"/eudr-risk-assessment",params:{farmId,plotId:plotId||"",dossierId:dossier.id,farmName:farmName||""}})}><Text style={styles.secondaryText}>RISK ASSESSMENT & MITIGATION</Text></Pressable>\n <Pressable style={styles.secondary} onPress={()=>router.push("/eudr-supply-chain" as any)}><Text style={styles.secondaryText}>SUPPLIER & SUPPLY CHAIN TRACEABILITY</Text></Pressable>
 <Pressable style={styles.secondary} disabled={busy} onPress={load}><Text style={styles.secondaryText}>REFRESH LATEST DOSSIER</Text></Pressable>
 {busy?<ActivityIndicator color={palette.neon} style={{margin:12}}/>:null}
 {!dossier&&!busy?<View style={styles.card}><Text style={styles.value}>No saved dossier snapshot yet</Text><Text style={styles.text}>Generate a snapshot to assemble the farm’s currently persisted geolocation, commodity, satellite, forest, evidence and audit records.</Text></View>:null}
 {dossier?<><View style={styles.card}><Text style={styles.label}>DOSSIER VERSION {dossier.version}</Text><Text style={styles.value}>{String(dossier.risk_status||"insufficient_data").replaceAll("_"," ").toUpperCase()}</Text><Text style={styles.text}>Generated: {new Date(dossier.generated_at).toLocaleString()}</Text><Text style={styles.text}>Dossier ID: {dossier.id}</Text></View>
 <View style={styles.card}><Text style={styles.label}>FARM & PLOT GEOLOCATION</Text><Text style={styles.value}>{snap.farm?.name||"Unnamed farm"}</Text><Text style={styles.text}>Farm area: {snap.geolocation?.area_hectares??snap.farm?.area_hectares??"Not recorded"} ha · Plot: {snap.plot?.plot_name||"Not selected"}</Text><Text style={styles.text}>Boundary: {snap.geolocation?.farm_boundary?"Stored":"Missing"} · Boundary verification: {snap.geolocation?.boundary_verified_at||"Not recorded"}</Text><Text style={styles.text}>Centroid: {snap.geolocation?.farm_centroid?.latitude??"—"}, {snap.geolocation?.farm_centroid?.longitude??"—"}</Text></View>
 <View style={styles.card}><Text style={styles.label}>COMMODITY & PRODUCTION</Text><Text style={styles.value}>{snap.commodity_and_production?.commodity||"Not identified"}</Text><Text style={styles.text}>{counts.batches||0} linked production batches</Text>{(snap.commodity_and_production?.batches||[]).slice(0,10).map((b:any)=><Text key={b.id} style={styles.text}>{b.batch_code} · {b.crop_name} · {b.quantity_kg} kg · {b.harvest_date||"No harvest date"}</Text>)}</View>
 <View style={styles.card}><Text style={styles.label}>SATELLITE & FOREST SCREENING</Text><Text style={styles.text}>Satellite observations: {counts.satellite_observations||0}</Text><Text style={styles.text}>Forest snapshots: {counts.forest_snapshots||0} · Alert records: {counts.forest_alerts||0}</Text><Text style={styles.text}>Forest query complete: {assessment.forest_query_complete?"Yes":"No / unknown"}</Text><Text style={styles.text}>Potential disturbance: {assessment.potential_disturbance_detected?"Detected — corroboration required":"Not reported in stored observations"}</Text></View>
 <View style={styles.card}><Text style={styles.label}>DOCUMENTS & PROVENANCE</Text><Text style={styles.text}>Documents: {counts.supporting_documents||0} · Audit events: {counts.evidence_events||0}</Text>{(snap.supporting_evidence||[]).map((e:any)=><View key={e.id} style={{borderTopWidth:1,borderTopColor:palette.border,paddingTop:8,marginTop:8}}><Text style={styles.value}>{e.original_filename}</Text><Text style={styles.text}>{e.evidence_type} · {e.source_type} · {e.review_status}</Text><Text style={styles.text}>SHA-256: {e.sha256_hex}</Text></View>)}</View>
 <View style={styles.card}><Text style={styles.label}>RISK ASSESSMENT & OUTSTANDING INFORMATION</Text><Text style={styles.value}>{String(dossier.risk_status).replaceAll("_"," ").toUpperCase()}</Text><Text style={styles.text}>Legal compliance: NOT ASSESSED</Text>{(assessment.outstanding_information||[]).map((x:string,i:number)=><Text key={i} style={styles.text}>• {x}</Text>)}</View>
 <View style={styles.card}><Text style={styles.label}>PROVENANCE & METHODOLOGY</Text><Text style={styles.text}>{assessment.methodology}</Text><Text style={styles.text}>Persisted sources: {Object.keys(counts).join(", ")}</Text></View></>:null}
 </ScrollView></View>;
}
