import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
export function canonicalJson(v:unknown):string {
 if(v===null||typeof v!=="object") return JSON.stringify(v);
 if(Array.isArray(v)) return "["+v.map(canonicalJson).join(",")+"]";
 const o=v as Record<string,unknown>;
 return "{"+Object.keys(o).sort().map(k=>JSON.stringify(k)+":"+canonicalJson(o[k])).join(",")+"}";
}
export async function sha256Hex(v:unknown):Promise<string>{
 const bytes=new TextEncoder().encode(canonicalJson(v));
 const digest=await crypto.subtle.digest("SHA-256",bytes);
 return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
}
export function validateStatement(p:Record<string,unknown>){
 const errors:string[]=[];
 const required=["operator_name","operator_address","commodity","product_description","quantity_kg","country_of_production","production_period_start","production_period_end","geolocation","risk_conclusion"];
 for(const k of required) if(p[k]===undefined||p[k]===null||p[k]==="") errors.push("missing_"+k);
 if(typeof p.quantity_kg!=="number"||!Number.isFinite(p.quantity_kg)||p.quantity_kg<=0) errors.push("invalid_quantity_kg");
 if(typeof p.country_of_production!=="string"||!/^[A-Z]{2}$/.test(p.country_of_production)) errors.push("invalid_country_of_production");
 const start=Date.parse(String(p.production_period_start||"")),end=Date.parse(String(p.production_period_end||""));
 if(!Number.isFinite(start)||!Number.isFinite(end)||start>end) errors.push("invalid_production_period");
 if(!Array.isArray(p.geolocation)||p.geolocation.length===0) errors.push("geolocation_required");
 else if(p.geolocation.some((g:any)=>!g||typeof g!=="object"||!Array.isArray(g.coordinates)||g.coordinates.length<1)) errors.push("invalid_geolocation_geometry");
 if(!["negligible","non_negligible","not_assessed"].includes(String(p.risk_conclusion))) errors.push("invalid_risk_conclusion");
 return {valid:errors.length===0,errors};
}
export async function handler(req:Request){
 if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
 if(req.method!=="POST") return json({error:"method_not_allowed"},405);
 const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const auth=req.headers.get("Authorization"); if(!auth)return json({error:"unauthorized"},401);
 const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}}});
 const {data:{user},error:authError}=await userClient.auth.getUser();
 if(authError||!user)return json({error:"unauthorized"},401);
 const db=createClient(url,key);
 try{
  const b=await req.json(),action=String(b.action||"");
  if(action==="create_draft"){
   const shipmentId=String(b.shipment_id||""),reference=String(b.dds_reference||"").trim(),payload=b.statement_payload;
   if(!shipmentId||reference.length<3||reference.length>100||!payload||typeof payload!=="object"||Array.isArray(payload))return json({error:"invalid_dds_draft"},400);
   const {data:shipment,error:se}=await db.from("eudr_shipments").select("id,owner_id").eq("id",shipmentId).eq("owner_id",user.id).maybeSingle();
   if(se)throw se;if(!shipment)return json({error:"shipment_not_found_or_forbidden"},404);
   const {data:lineage,error:le}=await db.rpc("eudr_get_shipment_lineage_service",{p_actor_id:user.id,p_shipment_id:shipmentId});
   if(le)throw le;
   let archiveId:string|null=null;
   if(b.source_archive_id){
    const {data:archive,error:ae}=await db.from("eudr_shipment_dossier_archives").select("id").eq("id",b.source_archive_id).eq("shipment_id",shipmentId).eq("owner_id",user.id).maybeSingle();
    if(ae)throw ae;if(!archive)return json({error:"source_archive_not_found_or_forbidden"},404);archiveId=archive.id;
   }
   const stable={...lineage};delete stable.generated_at;
   const snapshotHash=await sha256Hex(payload),lineageHash=await sha256Hex(stable);
   const {data,error}=await db.from("eudr_regulatory_dds").insert({shipment_id:shipmentId,owner_id:user.id,dds_reference:reference,statement_payload:payload,validation_result:{valid:false,errors:["not_validated"]},snapshot_sha256_hex:snapshotHash,source_lineage_sha256_hex:lineageHash,source_archive_id:archiveId,created_by:user.id,updated_by:user.id}).select("id,shipment_id,dds_reference,status,version,snapshot_sha256_hex,created_at").single();
   if(error)throw error;return json({dds:data},201);
  }
  if(action==="validate"){
   const id=String(b.dds_id||"");
   const {data:dds,error:de}=await db.from("eudr_regulatory_dds").select("*").eq("id",id).eq("owner_id",user.id).maybeSingle();
   if(de)throw de;if(!dds)return json({error:"dds_not_found_or_forbidden"},404);
   if(!["draft","validated"].includes(dds.status))return json({error:"dds_state_not_validatable"},409);
   const validation=validateStatement(dds.statement_payload as Record<string,unknown>);
   const nextStatus=validation.valid?"validated":"draft";
   const {data,error}=await db.from("eudr_regulatory_dds").update({status:nextStatus,validation_result:{...validation,validated_at:new Date().toISOString()},updated_by:user.id}).eq("id",id).eq("owner_id",user.id).select("id,status,validation_result,snapshot_sha256_hex").single();
   if(error)throw error;return json({dds:data,legal_effect:"structural_validation_only"});
  }
  if(action==="mark_ready"){
   const id=String(b.dds_id||"");
   const {data:current,error:readError}=await db.from("eudr_regulatory_dds").select("id,status,source_archive_id,statement_payload,validation_result").eq("id",id).eq("owner_id",user.id).maybeSingle();
   if(readError)throw readError;if(!current)return json({error:"dds_not_found_or_forbidden"},404);
   if(current.status!=="validated" || current.validation_result?.valid!==true)return json({error:"validated_dds_required"},409);
   if(!current.source_archive_id)return json({error:"archived_evidence_dossier_required"},409);
   if(current.statement_payload?.risk_conclusion!=="negligible")return json({error:"negligible_risk_conclusion_required_before_submission"},409);
   const {data,error}=await db.from("eudr_regulatory_dds").update({status:"ready_to_submit",updated_by:user.id}).eq("id",id).eq("owner_id",user.id).eq("status","validated").select("id,status,dds_reference").maybeSingle();
   if(error)throw error;if(!data)return json({error:"dds_state_changed_retry"},409);return json({dds:data,notice:"Readiness is a workflow gate, not an independent legal determination."});
  }
  if(action==="record_submission"){
   const id=String(b.dds_id||""),authority=String(b.authority_name||"").trim(),reference=String(b.external_submission_reference||"").trim(),submittedAt=String(b.submitted_at||"");
   if(authority.length<2||authority.length>200||reference.length<2||reference.length>200||!Number.isFinite(Date.parse(submittedAt)))return json({error:"verified_external_submission_metadata_required"},400);
   const {data,error}=await db.from("eudr_regulatory_dds").update({status:"submitted",authority_name:authority,external_submission_reference:reference,submitted_at:submittedAt,updated_by:user.id}).eq("id",id).eq("owner_id",user.id).eq("status","ready_to_submit").select("id,status,authority_name,external_submission_reference,submitted_at").maybeSingle();
   if(error)throw error;if(!data)return json({error:"ready_dds_required"},409);
   return json({dds:data,notice:"Submission metadata recorded. GAIA has not transmitted the statement to or received confirmation from an EU authority."});
  }
  if(action==="record_authority_response"){
   const id=String(b.dds_id||""),outcome=String(b.outcome||""),response=b.response;
   if(!["acknowledged","rejected"].includes(outcome)||!response||typeof response!=="object"||Array.isArray(response))return json({error:"invalid_authority_response"},400);
   const {data,error}=await db.from("eudr_regulatory_dds").update({status:outcome,authority_response:response,updated_by:user.id}).eq("id",id).eq("owner_id",user.id).eq("status","submitted").select("id,status,authority_response").maybeSingle();
   if(error)throw error;if(!data)return json({error:"submitted_dds_required"},409);return json({dds:data});
  }
  if(action==="list"){
   const {data,error}=await db.from("eudr_regulatory_dds").select("id,shipment_id,dds_reference,status,version,snapshot_sha256_hex,authority_name,external_submission_reference,submitted_at,created_at,updated_at").eq("owner_id",user.id).order("updated_at",{ascending:false});
   if(error)throw error;return json({statements:data||[]});
  }
  if(action==="get"){
   const id=String(b.dds_id||"");
   const {data,error}=await db.from("eudr_regulatory_dds").select("*").eq("id",id).eq("owner_id",user.id).maybeSingle();
   if(error)throw error;if(!data)return json({error:"dds_not_found_or_forbidden"},404);
   const {data:events,error:ee}=await db.from("eudr_regulatory_dds_events").select("*").eq("dds_id",id).eq("owner_id",user.id).order("created_at");
   if(ee)throw ee;return json({dds:data,events:events||[]});
  }
  return json({error:"unknown_action"},400);
 }catch(e){console.error("eudr-regulatory-dds failure",e);return json({error:"internal_error"},500);}
}
if(import.meta.main)Deno.serve(handler);
