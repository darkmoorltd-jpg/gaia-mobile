import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply(405,{error:"Method not allowed"});
 const authorization=req.headers.get("Authorization"),url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!authorization?.startsWith("Bearer ")||!url||!anon||!service)return reply(401,{error:"Authenticated session required"});
 const user=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:auth,error:authError}=await user.auth.getUser(authorization.slice(7));
 if(authError||!auth.user)return reply(401,{error:"Invalid user session"});
 const actor=auth.user.id;let body:Record<string,unknown>;try{body=await req.json()}catch{return reply(400,{error:"Invalid JSON"});}
 const action=body.action;const {data:isAdminData}=await user.rpc("is_admin");const isAdmin=isAdminData===true;
 if(action==="assign"){
  if(!isAdmin)return reply(403,{error:"Administrator authorization required"});
  if(!uuid(body.evidence_id)||!uuid(body.reviewer_id))return reply(400,{error:"Valid evidence_id and reviewer_id required"});
  const {data:target}=await admin.from("eudr_evidence_records").select("id,recorded_by").eq("id",body.evidence_id).maybeSingle();
  if(!target)return reply(404,{error:"Evidence record not found"});
  if(target.recorded_by===body.reviewer_id)return reply(400,{error:"Reviewer must differ from evidence submitter"});
  const {data,error}=await admin.rpc("assign_eudr_evidence_reviewer_service",{p_evidence_id:body.evidence_id,p_reviewer_id:body.reviewer_id,p_assigned_by:actor});
  if(error)return reply(400,{error:error.message});return reply(200,{success:true,assignment_id:data});
 }
 if(action==="admin_queue"){
  if(!isAdmin)return reply(403,{error:"Administrator authorization required"});
  const {data:records,error}=await admin.from("eudr_evidence_records").select("id,farm_id,plot_id,batch_id,original_filename,mime_type,byte_size,sha256_hex,evidence_type,source_type,source_name,source_reference,collected_at,recorded_by,recorded_at").order("recorded_at",{ascending:false}).limit(250);
  if(error)return reply(400,{error:"Administrator evidence queue could not be loaded"});
  const ids=(records||[]).map((r:any)=>r.id);
  const {data:events,error:eventError}=ids.length?await admin.from("eudr_evidence_events").select("evidence_id,event_type,actor_id,event_at,reason,details").in("evidence_id",ids).order("event_at",{ascending:false}):{data:[],error:null};
  if(eventError)return reply(400,{error:"Evidence audit history could not be loaded"});
  const latest=new Map<string,any>(),decisions=new Map<string,any>();
  for(const e of events||[]){if(!latest.has(e.evidence_id))latest.set(e.evidence_id,e);if(["verified","rejected","superseded"].includes(e.event_type)&&!decisions.has(e.evidence_id))decisions.set(e.evidence_id,e);}
  return reply(200,{success:true,evidence:(records||[]).map((r:any)=>({...r,status:decisions.get(r.id)?.event_type||"pending_review",latest_event:latest.get(r.id)||null}))});
 }
 if(action==="list"||action==="reviewer_queue"){
  let records:any[]=[];
  if(action==="list"){
   if(!uuid(body.farm_id))return reply(400,{error:"Valid farm_id required"});
   const {data:farm}=await user.from("farms").select("id,user_id").eq("id",body.farm_id).maybeSingle();
   if(!farm||farm.user_id!==actor)return reply(404,{error:"Farm not found or not owned by caller"});
   const {data,error}=await user.from("eudr_evidence_records").select("id,farm_id,plot_id,batch_id,original_filename,mime_type,byte_size,sha256_hex,evidence_type,source_type,source_name,source_reference,collected_at,recorded_by,recorded_at").eq("farm_id",body.farm_id).order("recorded_at",{ascending:false});
   if(error)return reply(400,{error:"Evidence registry could not be loaded"});records=data||[];
  }else{
   const {data:assignments,error}=await user.from("eudr_evidence_reviewer_assignments").select("evidence_id").eq("reviewer_id",actor).is("revoked_at",null);
   if(error)return reply(400,{error:"Reviewer queue could not be loaded"});
   const ids=(assignments||[]).map((a:any)=>a.evidence_id);
   if(ids.length){const {data,error:recordsError}=await user.from("eudr_evidence_records").select("id,farm_id,plot_id,batch_id,original_filename,mime_type,byte_size,sha256_hex,evidence_type,source_type,source_name,source_reference,collected_at,recorded_by,recorded_at").in("id",ids).order("recorded_at",{ascending:false});if(recordsError)return reply(400,{error:"Assigned evidence could not be loaded"});records=data||[];}
  }
  const ids=records.map(r=>r.id);const {data:events}=ids.length?await user.from("eudr_evidence_events").select("evidence_id,event_type,actor_id,event_at,reason,details").in("evidence_id",ids).order("event_at",{ascending:false}):{data:[]};
  const latest=new Map<string,any>(),decisions=new Map<string,any>();for(const e of events||[]){if(!latest.has(e.evidence_id))latest.set(e.evidence_id,e);if(["verified","rejected","superseded"].includes(e.event_type)&&!decisions.has(e.evidence_id))decisions.set(e.evidence_id,e);}
  return reply(200,{success:true,evidence:records.map(r=>({...r,status:decisions.get(r.id)?.event_type||"pending_review",latest_event:latest.get(r.id)||null}))});
 }
 if(!uuid(body.evidence_id))return reply(400,{error:"Valid evidence_id required"});
 const evidenceId=body.evidence_id;const {data:record,error:recordError}=await admin.from("eudr_evidence_records").select("*").eq("id",evidenceId).maybeSingle();
 if(recordError||!record)return reply(404,{error:"Evidence record not found"});
 const {data:farm}=await admin.from("farms").select("id,user_id").eq("id",record.farm_id).maybeSingle();const owner=farm?.user_id===actor;
 const {data:assignment}=await admin.from("eudr_evidence_reviewer_assignments").select("id").eq("evidence_id",evidenceId).eq("reviewer_id",actor).is("revoked_at",null).maybeSingle();const reviewer=!!assignment;
 if(action==="signed_url"){
  if(!owner&&!reviewer&&!isAdmin)return reply(404,{error:"Evidence not found or access denied"});
  const {data:signed,error}=await admin.storage.from("eudr-docs").createSignedUrl(record.storage_path,180,{download:record.original_filename});
  if(error||!signed?.signedUrl)return reply(500,{error:"Secure download URL could not be generated"});
  const {error:logError}=await admin.from("eudr_evidence_events").insert({evidence_id:evidenceId,event_type:"accessed",actor_id:actor,reason:"Short-lived evidence retrieval URL issued",details:{expires_in_seconds:180,access_role:owner?"farm_owner":reviewer?"assigned_reviewer":"administrator"}});
  if(logError)return reply(500,{error:"Access audit could not be recorded; URL withheld"});
  return reply(200,{success:true,signed_url:signed.signedUrl,expires_in_seconds:180,expires_at:new Date(Date.now()+180000).toISOString()});
 }
 if(action==="review"){
  if(!reviewer||record.recorded_by===actor)return reply(403,{error:"Only the independently assigned reviewer may decide this evidence"});
  const decision=body.decision,reason=typeof body.reason==="string"?body.reason.trim():"";
  if(!["verified","rejected","superseded"].includes(String(decision))||reason.length<10||reason.length>2000)return reply(400,{error:"A valid decision and a reason of 10–2000 characters are required"});
  const replacementId=decision==="superseded"&&uuid(body.replacement_evidence_id)?body.replacement_evidence_id:null;
  if(decision==="superseded"&&!replacementId)return reply(400,{error:"A valid replacement_evidence_id is required"});
  if(decision!=="superseded"&&body.replacement_evidence_id)return reply(400,{error:"Replacement ID is only valid for superseded decisions"});
  const {data:eventId,error:reviewError}=await admin.rpc("record_eudr_evidence_review_service",{
   p_evidence_id:evidenceId,p_reviewer_id:actor,p_decision:decision,p_reason:reason,p_replacement_evidence_id:replacementId
  });
  if(reviewError){
   if(reviewError.code==="23505")return reply(409,{error:"Evidence already has a final review decision"});
   if(reviewError.code==="42501")return reply(403,{error:"Active independent reviewer assignment required"});
   if(reviewError.code==="P0002")return reply(404,{error:"Evidence record not found"});
   return reply(400,{error:reviewError.message});
  }
  return reply(200,{success:true,evidence_id:evidenceId,status:decision,immutable_record:true});
 }
 return reply(400,{error:"Unsupported action"});
});