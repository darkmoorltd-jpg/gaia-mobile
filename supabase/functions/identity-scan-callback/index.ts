import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const encoder = new TextEncoder();
function hex(bytes: Uint8Array) { return [...bytes].map((b) => b.toString(16).padStart(2,"0")).join(""); }
async function hmac(secret: string, body: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC",key,encoder.encode(body))));
}
function safeEqual(a: string,b: string) { if(a.length!==b.length) return false; let x=0; for(let i=0;i<a.length;i++) x|=a.charCodeAt(i)^b.charCodeAt(i); return x===0; }

Deno.serve(async (req: Request) => {
  if(req.method!=="POST") return new Response("method not allowed",{status:405});
  const raw=await req.text();
  if(raw.length>8192) return new Response("payload too large",{status:413});
  const secret=Deno.env.get("IDENTITY_SCAN_CALLBACK_SECRET");
  const signature=req.headers.get("x-gaia-scan-signature")||"";
  if(!secret || !/^([a-f0-9]{64})$/.test(signature) || !safeEqual(signature,await hmac(secret,raw)))
    return new Response("unauthorized",{status:401});
  let payload:any; try { payload=JSON.parse(raw); } catch { return new Response("invalid json",{status:400}); }
  if(!payload || typeof payload.document_id!=="string" || !["clean","infected","error","timeout"].includes(payload.outcome)
    || typeof payload.engine!=="string" || typeof payload.signature_version!=="string")
    return new Response("invalid payload",{status:400});
  const url=Deno.env.get("SUPABASE_URL")!, key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await supabase.rpc("identity_document_scan_complete",{
    p_document_id:payload.document_id,p_outcome:payload.outcome,p_engine:payload.engine,
    p_signature_version:payload.signature_version,p_error_code:payload.error_code||null
  });
  if(error) return new Response(JSON.stringify({error:"scan_result_rejected"}),{status:409,headers:{"content-type":"application/json"}});
  return Response.json({accepted:true,result:data});
});
