import {createClient} from "https://esm.sh/@supabase/supabase-js@2.121.0";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(s:number,b:unknown)=>new Response(JSON.stringify(b),{status:s,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return reply(405,{error:"Method not allowed"});
 const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,auth=req.headers.get("Authorization");
 if(!auth)return reply(401,{error:"Authentication required"});
 const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error:ue}=await userClient.auth.getUser();if(ue||!user)return reply(401,{error:"Invalid session"});
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:isAdmin}=await userClient.rpc("is_admin");const adminUser=isAdmin===true;
 const event=async(actionId:string,dossierId:string,type:string,details:unknown)=>admin.from("eudr_mitigation_action_events").insert({action_id:actionId,dossier_id:dossierId,actor_id:user.id,event_type:type,details});
 try{
  const b=await req.json(),action=String(b.action||"list");
  const dossierId=String(b.dossier_id||"");
  if(action==="list"){
   if(!dossierId)return reply(400,{error:"dossier_id required"});
   const {data:d,error}=await admin.from("eudr_due_diligence_dossiers").select("id,owner_id").eq("id",dossierId).maybeSingle();
   if(!d)return reply(404,{error:"Dossier not found"});
   const {data:allRows,error}=await admin.from("eudr_mitigation_actions").select("*").eq("dossier_id",dossierId).order("created_at",{ascending:false});
   if(error)return reply(500,{error:"Could not load mitigation actions"});
   const rows=adminUser||d.owner_id===user.id?(allRows||[]):(allRows||[]).filter((x:any)=>x.assigned_to===user.id||x.reviewer_id===user.id);
   if(!adminUser&&d.owner_id!==user.id&&!rows.length)return reply(404,{error:"Dossier not found"});
   const ids=rows.map((x:any)=>x.id);let events:any[]=[];
   if(ids.length){const r=await admin.from("eudr_mitigation_action_events").select("*").in("action_id",ids).order("created_at",{ascending:true});if(r.error)return reply(500,{error:"Could not load action history"});events=r.data||[];}
   return reply(200,{ok:true,actions:rows||[],events});
  }
  if(action==="create_from_assessment"){
   const assessmentId=String(b.risk_assessment_id||"");if(!assessmentId)return reply(400,{error:"risk_assessment_id required"});
   const {data:risk}=await admin.from("eudr_risk_assessments").select("*").eq("id",assessmentId).maybeSingle();
   if(!risk||(!adminUser&&risk.owner_id!==user.id))return reply(404,{error:"Assessment not found"});
   const recommendations=Array.isArray(risk.mitigation_actions)?risk.mitigation_actions:[];
   const made=[];
   for(const rec of recommendations){
    const key=String(rec.id||"").slice(0,100);if(!key)continue;
    const row={owner_id:risk.owner_id,farm_id:risk.farm_id,plot_id:risk.plot_id,dossier_id:risk.dossier_id,risk_assessment_id:risk.id,recommendation_key:key,title:String(rec.id||"Mitigation action").slice(0,160),description:String(rec.action||"").slice(0,2000),priority:["critical","high","medium","low"].includes(rec.priority)?rec.priority:"medium",created_by:user.id};
    const {data:created,error}=await admin.from("eudr_mitigation_actions").upsert(row,{onConflict:"risk_assessment_id,recommendation_key",ignoreDuplicates:true}).select("*").maybeSingle();
    if(error)return reply(500,{error:"Could not create mitigation actions"});
    if(created){made.push(created);const e=await event(created.id,created.dossier_id,"created",{risk_assessment_id:risk.id,recommendation_key:key});if(e.error)return reply(500,{error:"Action created but event recording failed"});}
   }
   const {data:all,error}=await admin.from("eudr_mitigation_actions").select("*").eq("risk_assessment_id",assessmentId).order("created_at");
   if(error)return reply(500,{error:"Could not retrieve created actions"});return reply(200,{ok:true,created:made.length,actions:all||[]});
  }
  const actionId=String(b.action_id||"");if(!actionId)return reply(400,{error:"action_id required"});
  const {data:row,error:loadError}=await admin.from("eudr_mitigation_actions").select("*").eq("id",actionId).maybeSingle();
  if(loadError||!row)return reply(404,{error:"Action not found"});
  if(!adminUser&&row.owner_id!==user.id&&row.assigned_to!==user.id)return reply(404,{error:"Action not found"});
  const update:any={updated_at:new Date().toISOString()},type=String(b.action||"");
  if(type==="assign"){
   if(!adminUser&&row.owner_id!==user.id)return reply(403,{error:"Only the dossier owner or administrator can assign actions"});
   const assignee=String(b.assigned_to||"");if(!assignee)return reply(400,{error:"assigned_to required"});
   const {data:target}=await admin.auth.admin.getUserById(assignee);if(!target?.user)return reply(400,{error:"Assignee account not found"});
   if(assignee===row.created_by)return reply(400,{error:"Action creator cannot be its assignee"});
   update.assigned_to=assignee;update.status="assigned";
  }else if(type==="assign_reviewer"){
   if(!adminUser&&row.owner_id!==user.id)return reply(403,{error:"Only dossier owner or administrator can assign a reviewer"});
   const reviewer=String(b.reviewer_id||"");if(!reviewer)return reply(400,{error:"reviewer_id required"});
   const {data:target}=await admin.auth.admin.getUserById(reviewer);if(!target?.user)return reply(400,{error:"Reviewer account not found"});
   if(reviewer===row.owner_id||reviewer===row.created_by||reviewer===row.assigned_to||reviewer===row.submitted_by)return reply(400,{error:"Reviewer must be independent of owner, creator and executor"});
   update.reviewer_id=reviewer;
  }else if(type==="start"){
   if(row.assigned_to!==user.id&&!adminUser)return reply(403,{error:"Only the assigned user can start this action"});
   if(!["assigned","rejected"].includes(row.status))return reply(409,{error:"Action cannot be started from its current state"});
   update.status="in_progress";
  }else if(type==="submit"){
   if(row.assigned_to!==user.id&&!adminUser)return reply(403,{error:"Only the assigned user can submit this action"});
   if(!["in_progress","rejected"].includes(row.status))return reply(409,{error:"Action cannot be submitted from its current state"});
   const note=String(b.resolution_note||"").trim(),evidenceId=String(b.resolution_evidence_id||"");
   if(note.length<20||note.length>3000||!evidenceId)return reply(400,{error:"Provide a resolution note (20–3000 characters) and registered evidence ID"});
   const {data:evidence}=await admin.from("eudr_evidence_records").select("id,farm_id,plot_id").eq("id",evidenceId).eq("farm_id",row.farm_id).maybeSingle();
   if(!evidence)return reply(400,{error:"Evidence must be registered against the same farm"});
   const {data:review}=await admin.from("eudr_evidence_events").select("event_type").eq("evidence_id",evidenceId).order("event_at",{ascending:false}).limit(1).maybeSingle();
   if(review?.event_type==="rejected")return reply(400,{error:"Rejected evidence cannot support mitigation resolution"});
   update.status="submitted_for_review";update.resolution_note=note;update.resolution_evidence_id=evidenceId;update.submitted_by=user.id;update.submitted_at=new Date().toISOString();
  }else if(type==="review"){
   if(row.owner_id===user.id||row.submitted_by===user.id||row.assigned_to===user.id)return reply(403,{error:"Reviewer must be different from the owner, executor and submitter"});
   if(!adminUser&&row.reviewer_id!==user.id)return reply(403,{error:"Only the separately assigned independent reviewer or administrator can review"});
   if(row.status!=="submitted_for_review")return reply(409,{error:"Action is not awaiting review"});
   const decision=String(b.decision||""),note=String(b.review_note||"").trim();
   if(!["accepted","rejected"].includes(decision)||note.length<20||note.length>3000)return reply(400,{error:"Provide accepted/rejected decision and review note (20–3000 characters)"});
   if(decision==="accepted"){
    const {data:ev}=await admin.from("eudr_evidence_events").select("event_type").eq("evidence_id",row.resolution_evidence_id).order("event_at",{ascending:false}).limit(1).maybeSingle();
    if(!ev||ev.event_type!=="verified")return reply(409,{error:"Mitigation evidence must have a latest independent verified review before acceptance"});
   }
   update.status=decision;update.reviewed_by=user.id;update.reviewed_at=new Date().toISOString();update.review_note=note;
  }else if(type==="cancel"){
   if(!adminUser&&row.owner_id!==user.id)return reply(403,{error:"Only owner or administrator can cancel"});
   if(["accepted","cancelled"].includes(row.status))return reply(409,{error:"Final action cannot be cancelled"});
   update.status="cancelled";
  }else if(type==="set_due_date"){
   if(!adminUser&&row.owner_id!==user.id)return reply(403,{error:"Only owner or administrator can set due date"});
   const d=b.due_at?new Date(b.due_at):null;if(d&&Number.isNaN(d.getTime()))return reply(400,{error:"Invalid due_at"});
   update.due_at=d?.toISOString()||null;
  }else return reply(400,{error:"Unsupported action"});
  const {data:saved,error:saveError}=await admin.from("eudr_mitigation_actions").update(update).eq("id",actionId).select("*").single();
  if(saveError||!saved)return reply(500,{error:"Action update failed"});
  const typeMap:any={assign:"assigned",assign_reviewer:"assigned",start:"started",submit:"submitted",review:update.status==="accepted"?"accepted":"rejected",cancel:"cancelled",set_due_date:"due_date_changed"};
  const audit=await event(actionId,row.dossier_id,typeMap[type],{from_status:row.status,to_status:saved.status,assigned_to:saved.assigned_to,resolution_evidence_id:saved.resolution_evidence_id,review_note:saved.review_note||null,due_at:saved.due_at});
  if(audit.error)return reply(500,{error:"Action updated but history recording failed; administrator review required"});
  return reply(200,{ok:true,action:saved});
 }catch(e){console.error("eudr-mitigation failure",e);return reply(500,{error:"Mitigation workflow failed"});}
});