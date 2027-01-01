import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";
const corsHeaders={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});
const EVIDENCE_TYPES=new Set(["land_tenure","plot_geolocation","production_record","harvest_record","supply_chain_transaction","transport_record","customs_record","government_document","satellite_observation","independent_audit","other"]);
const SOURCE_TYPES=new Set(["farmer_submitted","operator_submitted"]);
const validUuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const hex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
 if(req.method!=="POST")return json(405,{error:"Method not allowed"});
 const authorization=req.headers.get("Authorization"),url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!authorization?.startsWith("Bearer ")||!url||!anon||!service)return json(401,{error:"Authenticated session required"});
 const user=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:auth,error:authErr}=await user.auth.getUser(authorization.slice(7));
 if(authErr||!auth.user)return json(401,{error:"Invalid user session"});
 let input:Record<string,unknown>;try{input=await req.json();}catch{return json(400,{error:"Invalid JSON body"});}
 const farmId=input.farm_id,plotId=input.plot_id??null,batchId=input.batch_id??null,path=input.storage_path,filename=input.original_filename;
 const evidenceType=input.evidence_type,sourceType=input.source_type??"farmer_submitted";
 if(!validUuid(farmId)||(plotId!==null&&!validUuid(plotId))||(batchId!==null&&!validUuid(batchId)))return json(400,{error:"Invalid farm, plot, or batch identifier"});
 if(typeof path!=="string"||!path.startsWith(farmId+"/")||!/^[0-9a-f-]+\.pdf$/i.test(path.slice(farmId.length+1)))return json(400,{error:"Storage path must be a farm-scoped PDF object"});
 if(typeof filename!=="string"||filename.length<1||filename.length>255||/[\\/\u0000-\u001f]/.test(filename))return json(400,{error:"Invalid original filename"});
 if(typeof evidenceType!=="string"||!EVIDENCE_TYPES.has(evidenceType))return json(400,{error:"Unsupported evidence classification"});
 if(typeof sourceType!=="string"||!SOURCE_TYPES.has(sourceType))return json(403,{error:"Unsupported evidence provenance"});
 const collected=typeof input.collected_at==="string"?new Date(input.collected_at):new Date();
 if(!Number.isFinite(collected.getTime()))return json(400,{error:"Invalid collection timestamp"});
 const {data:farm}=await user.from("farms").select("id,user_id").eq("id",farmId).maybeSingle();
 if(!farm||farm.user_id!==auth.user.id)return json(404,{error:"Farm not found or not owned by authenticated user"});
 if(plotId){const {data:plot}=await user.from("farm_plots").select("id").eq("id",plotId).eq("farm_id",farmId).maybeSingle();if(!plot)return json(400,{error:"Plot does not belong to selected farm"});}
 if(batchId){const {data:batch}=await user.from("batches").select("id,source_farm_id").eq("id",batchId).maybeSingle();if(!batch||batch.source_farm_id!==farmId)return json(400,{error:"Batch is not linked to selected farm"});}
 const {data:object,error:downloadErr}=await user.storage.from("eudr-docs").download(path);
 if(downloadErr||!object)return json(404,{error:"Uploaded evidence object not found or inaccessible"});
 if(object.size<=0||object.size>10485760){await admin.storage.from("eudr-docs").remove([path]);return json(413,{error:"Evidence file must be between 1 byte and 10 MB"});}
 const bytes=await object.arrayBuffer(),prefix=new Uint8Array(bytes.slice(0,5));
 if(prefix.length!==5||String.fromCharCode(...prefix)!=="%PDF-"){await admin.storage.from("eudr-docs").remove([path]);return json(415,{error:"File content is not a valid PDF"});}
 const digest=hex(await crypto.subtle.digest("SHA-256",bytes));
 const {data:duplicate}=await user.from("eudr_evidence_records").select("id").eq("farm_id",farmId).eq("sha256_hex",digest).maybeSingle();
 if(duplicate){await admin.storage.from("eudr-docs").remove([path]);return json(409,{error:"Duplicate evidence already exists for this farm",duplicate_evidence_id:duplicate.id});}
 const {data:registered,error:registerErr}=await admin.rpc("register_eudr_evidence",{
  p_recorded_by:auth.user.id,p_farm_id:farmId,p_plot_id:plotId,p_batch_id:batchId,p_storage_path:path,p_original_filename:filename,
  p_byte_size:object.size,p_sha256_hex:digest,p_evidence_type:evidenceType,p_source_type:sourceType,
  p_source_name:typeof input.source_name==="string"?input.source_name.slice(0,200):null,
  p_source_reference:typeof input.source_reference==="string"?input.source_reference.slice(0,200):null,
  p_collected_at:collected.toISOString(),
  p_metadata:{ingestion_version:"1.0",detected_mime_type:"application/pdf",submitted_by:auth.user.id,client_metadata:input.metadata&&typeof input.metadata==="object"&&!Array.isArray(input.metadata)?input.metadata:{}}
 });
 if(registerErr||!registered){await admin.storage.from("eudr-docs").remove([path]);const conflict=registerErr?.code==="23505";return json(conflict?409:400,{error:conflict?"Duplicate evidence already exists for this farm":"Evidence registration failed"});}
 return json(201,{success:true,evidence:registered,verification_status:"pending_review"});
});