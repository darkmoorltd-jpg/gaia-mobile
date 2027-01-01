import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply(405,{error:"Method not allowed"});
 const url=Deno.env.get("SUPABASE_URL")!, anon=Deno.env.get("SUPABASE_ANON_KEY")!, service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const auth=req.headers.get("Authorization");
 if(!auth)return reply(401,{error:"Authentication required"});
 const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error:userError}=await userClient.auth.getUser();
 if(userError||!user)return reply(401,{error:"Invalid session"});
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 try{
  const body=await req.json();const action=body.action||"generate";
  if(action==="latest"){
   const farmId=String(body.farm_id||"");if(!farmId)return reply(400,{error:"farm_id required"});
   const {data:farm}=await admin.from("farms").select("id,user_id").eq("id",farmId).maybeSingle();
   const {data:isAdmin}=await userClient.rpc("is_admin");
   if(!farm|| (farm.user_id!==user.id&&isAdmin!==true))return reply(404,{error:"Farm not found"});
   const {data:dossier,error}=await admin.from("eudr_due_diligence_dossiers").select("*").eq("farm_id",farmId).order("version",{ascending:false}).limit(1).maybeSingle();
   if(error)return reply(400,{error:"Could not load dossier"});
   if(dossier)await admin.from("eudr_dossier_events").insert({dossier_id:dossier.id,actor_id:user.id,event_type:"retrieved",details:{access:"latest_dossier"}});
   return reply(200,{ok:true,dossier:dossier||null});
  }
  if(action!=="generate")return reply(400,{error:"Unsupported action"});
  const farmId=String(body.farm_id||""),plotId=body.plot_id?String(body.plot_id):null;
  if(!farmId)return reply(400,{error:"farm_id required"});
  const {data:isAdmin}=await userClient.rpc("is_admin");
  const {data:farm,error:farmError}=await admin.from("farms").select("id,user_id,name,crop,boundary,area_m2,area_acres,area_hectares,boundary_length_m,centroid_lat,centroid_lng,state,lga,community,ward,accuracy_avg_m,completed,gps_traced,last_verified_at,country_code,source_farmer_farm_id,created_at,updated_at").eq("id",farmId).maybeSingle();
  if(farmError||!farm||(farm.user_id!==user.id&&isAdmin!==true))return reply(404,{error:"Farm not found or access denied"});
  let plot:any=null;
  if(plotId){
   const {data,error}=await admin.from("farm_plots").select("id,farm_id,plot_name,polygon,area_hectares,perimeter_m,centroid_lat,centroid_lon,crop,status,created_at,updated_at,vertices_count,notes").eq("id",plotId).eq("farm_id",farmId).maybeSingle();
   if(error||!data)return reply(404,{error:"Plot not found within this farm"});plot=data;
  }
  const {data:farmerFarm}=await admin.from("farmer_farms").select("id,farmer_user_id,name,polygon_geojson,polygon_area_hectares,centroid_lat,centroid_lon,boundary_status,boundary_verified_at,boundary_verified_by,country_code,state,lga,community,ward,enterprise_category,enterprise_subcategory").eq("satellite_farm_id",farmId).limit(1).maybeSingle();
  let batches:any[]=[];
  if(farmerFarm?.id){const q=admin.from("batches").select("id,batch_code,crop_name,quantity_kg,quality_grade,harvest_date,status,created_at,source_farm_id,gps_lat,gps_lon,location,farm_area_hectares,verified_weight_kg,verified_moisture_pct,verified_grade,quality_verified_at").eq("source_farm_id",farmerFarm.id).is("archived_at",null).order("created_at",{ascending:false}).limit(250);const {data}=await q;batches=data||[];}
  let evidenceQuery=admin.from("eudr_evidence_records").select("id,farm_id,plot_id,batch_id,original_filename,mime_type,byte_size,sha256_hex,evidence_type,source_type,source_name,source_reference,collected_at,recorded_by,recorded_at,metadata").eq("farm_id",farmId).order("recorded_at",{ascending:false}).limit(500);
  if(plotId)evidenceQuery=evidenceQuery.or("plot_id.is.null,plot_id.eq."+plotId);
  const {data:evidence,error:evidenceError}=await evidenceQuery;if(evidenceError)return reply(400,{error:"Could not assemble evidence registry"});
  const evidenceIds=(evidence||[]).map((x:any)=>x.id);
  let evidenceEvents:any[]=[];let assignments:any[]=[];
  if(evidenceIds.length){
   const [ev,as]=await Promise.all([
    admin.from("eudr_evidence_events").select("id,evidence_id,event_type,actor_id,event_at,reason,details").in("evidence_id",evidenceIds).order("event_at",{ascending:false}).limit(2000),
    admin.from("eudr_evidence_reviewer_assignments").select("id,evidence_id,reviewer_id,assigned_by,assigned_at,revoked_at,revoke_reason").in("evidence_id",evidenceIds).order("assigned_at",{ascending:false}).limit(1000)
   ]);
   if(ev.error||as.error)return reply(400,{error:"Could not assemble evidence review history"});
   evidenceEvents=ev.data||[];assignments=as.data||[];
  }
  let satelliteQ=admin.from("farm_satellite_snapshots").select("id,farm_id,plot_id,captured_date,index_type,mean_value,min_value,max_value,p10,p50,p90,std_dev,pixel_count,cloud_pct,source,created_at").eq("farm_id",farmId).order("captured_date",{ascending:false}).limit(250);
  if(plotId)satelliteQ=satelliteQ.eq("plot_id",plotId);
  const {data:satellite,error:satError}=await satelliteQ;if(satError)return reply(400,{error:"Could not assemble satellite observations"});
  let forestQ=admin.from("forest_observation_snapshots").select("id,job_id,owner_id,farm_id,plot_id,geometry_sha256,dataset,dataset_version,query_start_date,query_end_date,observed_at,is_complete,truncated_at_limit,alert_count,high_count,nominal_count,low_count,unknown_count,returned_area_ha,compared_to_snapshot_id,comparison_status,created_at").eq("farm_id",farmId).order("observed_at",{ascending:false}).limit(100);
  if(plotId)forestQ=forestQ.eq("plot_id",plotId);
  const {data:forest,error:forestError}=await forestQ;if(forestError)return reply(400,{error:"Could not assemble forest observations"});
  const forestIds=(forest||[]).map((x:any)=>x.id);let forestAlerts:any[]=[];
  if(forestIds.length){const {data,error}=await admin.from("forest_alert_observations").select("id,snapshot_id,alert_fingerprint,alert_date,latitude,longitude,area_ha,confidence,intensity,observation_status,first_seen_snapshot_id,last_seen_snapshot_id,created_at").in("snapshot_id",forestIds).order("alert_date",{ascending:false}).limit(3000);if(error)return reply(400,{error:"Could not assemble forest alert history"});forestAlerts=data||[];}
  const {data:earthJobs,error:jobsError}=await admin.from("earth_intelligence_jobs").select("id,farm_id,plot_id,engine,status,request_payload,attempts,started_at,completed_at,error_code,error_message,created_at,updated_at").eq("farm_id",farmId).order("created_at",{ascending:false}).limit(200);
  if(jobsError)return reply(400,{error:"Could not assemble Earth Intelligence jobs"});
  const jobIds=(earthJobs||[]).map((x:any)=>x.id);let earthResults:any[]=[],earthEvidence:any[]=[];
  if(jobIds.length){
   const [rr,ee]=await Promise.all([
    admin.from("earth_intelligence_results").select("id,job_id,engine,schema_version,result_payload,confidence,quality_status,created_at").in("job_id",jobIds).order("created_at",{ascending:false}).limit(500),
    admin.from("earth_intelligence_evidence").select("id,job_id,evidence_type,source_name,source_record_id,acquisition_at,processed_at,spatial_resolution_m,valid_pixel_percentage,source_version,content_sha256,storage_path,metadata,created_at").in("job_id",jobIds).order("created_at",{ascending:false}).limit(1000)
   ]);
   if(rr.error||ee.error)return reply(400,{error:"Could not assemble Earth Intelligence outputs"});
   earthResults=rr.data||[];earthEvidence=ee.data||[];
  }
  const decisions=new Map<string,any>();for(const ev of evidenceEvents){if(["verified","rejected","superseded"].includes(ev.event_type)&&!decisions.has(ev.evidence_id))decisions.set(ev.evidence_id,ev);}
  const evidenceWithReview=(evidence||[]).map((e:any)=>({...e,review_status:decisions.get(e.id)?.event_type||"pending_review",latest_review_event:decisions.get(e.id)||null,assignments:assignments.filter((a:any)=>a.evidence_id===e.id)}));
  const missing:string[]=[];
  if(!(farm.boundary||farmerFarm?.polygon_geojson))missing.push("Farm boundary geometry is missing");
  if(!plot)missing.push("No plot selected; plot-level coordinates are not included");
  if(!(farmerFarm?.enterprise_category||farmerFarm?.enterprise_subcategory||farm.crop||plot?.crop))missing.push("Commodity identification is missing");
  if(!batches.length)missing.push("No production batches linked to this farm");
  if(!satellite?.length)missing.push("No stored satellite observations available");
  if(!forest?.length)missing.push("No stored forest-screening snapshot available");
  if(!evidence?.length)missing.push("No supporting documents registered");
  const unresolved=(evidenceWithReview||[]).filter((e:any)=>e.review_status==="pending_review"||e.review_status==="rejected"||e.review_status==="superseded").length;
  if(unresolved)missing.push(unresolved+" evidence item(s) are not currently verified");
  const hasPotential= (forestAlerts||[]).length>0 || (forest||[]).some((x:any)=>Number(x.alert_count)>0);
  const completeForest=(forest||[]).some((x:any)=>x.is_complete&&!x.truncated_at_limit);
  const riskStatus=hasPotential?"review_required":(forest||[]).length&&completeForest?"no_alerts_returned_not_proof":"insufficient_data";
  const snapshot={
   dossier_schema:"gaia.eudr.due_diligence_dossier.v1",farm,plot,producer_farm_link:farmerFarm||null,commodity_and_production:{commodity:farmerFarm?.enterprise_category||farmerFarm?.enterprise_subcategory||plot?.crop||farm.crop||null,batches},
   geolocation:{farm_boundary:farm.boundary||farmerFarm?.polygon_geojson||null,boundary_source:farm.boundary?"farms.boundary":farmerFarm?.polygon_geojson?"farmer_farms.polygon_geojson":null,plot_boundary:plot?.polygon||null,farm_centroid:{latitude:farm.centroid_lat??farmerFarm?.centroid_lat,longitude:farm.centroid_lng??farmerFarm?.centroid_lon},plot_centroid:plot?{latitude:plot.centroid_lat,longitude:plot.centroid_lon}:null,area_hectares:plot?.area_hectares??farm.area_hectares??farmerFarm?.polygon_area_hectares??null,boundary_status:farmerFarm?.boundary_status||null,boundary_verified_at:farmerFarm?.boundary_verified_at||null,boundary_verified_by:farmerFarm?.boundary_verified_by||null},
   satellite:{observations:satellite||[],earth_jobs:(earthJobs||[]).filter((x:any)=>["satellite","agricultural_monitoring","land_use"].includes(x.engine)),results:earthResults.filter((x:any)=>["satellite","agricultural_monitoring","land_use"].includes(x.engine)),source_evidence:earthEvidence.filter((x:any)=>["satellite","land_use"].includes(x.evidence_type))},
   forest_screening:{snapshots:forest||[],alerts:forestAlerts||[],earth_jobs:(earthJobs||[]).filter((x:any)=>x.engine==="forest"),results:earthResults.filter((x:any)=>x.engine==="forest"),source_evidence:earthEvidence.filter((x:any)=>x.evidence_type==="forest")},
   supporting_evidence:evidenceWithReview,evidence_audit_events:evidenceEvents,
   assessment:{risk_status:riskStatus,legal_compliance_status:"not_assessed",potential_disturbance_detected:hasPotential,forest_query_complete:completeForest,outstanding_information:missing,methodology:"This dossier compiles persisted GAIA records only. Satellite vegetation indices are not proof of forest status or deforestation. Forest alerts indicate potential disturbance and require corroboration. Missing observations are not treated as absence of risk. No legal compliance determination is made."},
   provenance:{generated_by:user.id,generated_at:new Date().toISOString(),sources:["farms","farm_plots","farmer_farms","batches","farm_satellite_snapshots","forest_observation_snapshots","forest_alert_observations","earth_intelligence_jobs","earth_intelligence_results","earth_intelligence_evidence","eudr_evidence_records","eudr_evidence_events","eudr_evidence_reviewer_assignments"],record_counts:{batches:batches.length,satellite_observations:(satellite||[]).length,forest_snapshots:(forest||[]).length,forest_alerts:(forestAlerts||[]).length,earth_jobs:(earthJobs||[]).length,earth_results:earthResults.length,earth_evidence:earthEvidence.length,supporting_documents:(evidence||[]).length,evidence_events:evidenceEvents.length}}
  };
  const {data:previous}=await admin.from("eudr_due_diligence_dossiers").select("version").eq("farm_id",farmId).order("version",{ascending:false}).limit(1).maybeSingle();
  const version=(previous?.version||0)+1;
  const {data:dossier,error:insertError}=await admin.from("eudr_due_diligence_dossiers").insert({owner_id:farm.user_id,farm_id:farmId,plot_id:plotId,version,legal_compliance_status:"not_assessed",risk_status:riskStatus,snapshot,completeness:{missing,has_potential_disturbance:hasPotential,forest_query_complete:completeForest},risk_summary:snapshot.assessment}).select("*").single();
  if(insertError)return reply(500,{error:"Dossier snapshot could not be persisted"});
  const {error:eventError}=await admin.from("eudr_dossier_events").insert({dossier_id:dossier.id,actor_id:user.id,event_type:"generated",details:{version,risk_status:riskStatus,source_counts:snapshot.provenance.record_counts}});
  if(eventError)return reply(500,{error:"Dossier saved but audit event could not be written"});
  return reply(200,{ok:true,dossier});
 }catch(e){console.error("eudr-dossier failure",e);return reply(500,{error:"Dossier generation failed"});}
});
