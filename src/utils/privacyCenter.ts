import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from '../api/supabase';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

export type PrivacyRequestType = 'data_export' | 'data_deletion' | 'account_deletion';
export type PrivacyRequest = { id:string; request_type:PrivacyRequestType; scope:Record<string,unknown>; status:string; requested_at:string; updated_at:string; resolved_at:string|null; resolution_note:string|null };
export type ConsentHistoryEntry = { id:string; action:'created'|'updated'|'withdrawn'; previous_values:Record<string,unknown>|null; new_values:Record<string,unknown>; consent_version:string; recorded_at:string };

export async function listPrivacyRequests():Promise<PrivacyRequest[]> {
 const {data:{user}}=await supabase.auth.getUser(); if(!user) throw new Error('Sign in required.');
 const {data,error}=await supabase.from('gaia_privacy_requests').select('id,request_type,scope,status,requested_at,updated_at,resolved_at,resolution_note').eq('user_id',user.id).order('requested_at',{ascending:false}).limit(20);
 if(error) throw error; return (data||[]) as PrivacyRequest[];
}
export async function submitPrivacyRequest(input:{request_type:PrivacyRequestType;scope?:Record<string,unknown>;user_note?:string}):Promise<void> {
 const {data:{user}}=await supabase.auth.getUser(); if(!user) throw new Error('Sign in required.');
 const {error}=await supabase.from('gaia_privacy_requests').insert({user_id:user.id,request_type:input.request_type,scope:input.scope||{},user_note:input.user_note?.trim().slice(0,1000)||null,status:'pending'});
 if(error) throw error;
}
export async function listConsentHistory():Promise<ConsentHistoryEntry[]> {
 const {data:{user}}=await supabase.auth.getUser(); if(!user) throw new Error('Sign in required.');
 const {data,error}=await supabase.from('gaia_privacy_consent_history').select('id,action,previous_values,new_values,consent_version,recorded_at').eq('user_id',user.id).order('recorded_at',{ascending:false}).limit(20);
 if(error) throw error; return (data||[]) as ConsentHistoryEntry[];
}

export async function processPrivacyExport(requestId:string):Promise<void> {
 const {data:{user}}=await supabase.auth.getUser(); if(!user) throw new Error('Sign in required.');
 const {data,error}=await supabase.functions.invoke('gaia-privacy-export',{body:{action:'process',request_id:requestId}});
 if(error) {
  const context=(error as any)?.context;
  const message=typeof context?.json==='function' ? await context.json().catch(()=>null) : null;
  throw new Error(message?.error || error.message || 'Could not prepare your export.');
 }
 if(!data?.ok) throw new Error(data?.error || 'Export preparation did not complete.');
}

function toBase64(bytes:Uint8Array):string {
 let binary='';
 for(let i=0;i<bytes.length;i+=0x8000) binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 return btoa(binary);
}
export async function downloadPrivacyExport(requestId:string):Promise<void> {
 const {data:{session}}=await supabase.auth.getSession();
 if(!session?.access_token) throw new Error('Sign in required.');
 const response=await fetch(`${SUPABASE_URL}/functions/v1/gaia-privacy-export`,{
  method:'POST',
  headers:{Authorization:`Bearer ${session.access_token}`,apikey:SUPABASE_ANON_KEY,'Content-Type':'application/json'},
  body:JSON.stringify({action:'download',request_id:requestId}),
 });
 if(!response.ok) {
  const error=await response.json().catch(()=>null);
  throw new Error(error?.error || `Export download failed (${response.status}).`);
 }
 const bytes=new Uint8Array(await response.arrayBuffer());
 const base64=toBase64(bytes);
 const directory=FileSystem.cacheDirectory;
 if(!directory) throw new Error('Secure app document storage is unavailable.');
 const uri=`${directory}gaia-data-export-${requestId}.json`;
 await FileSystem.writeAsStringAsync(uri,base64,{encoding:FileSystem.EncodingType.Base64});
 try {
  if(await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri,{mimeType:'application/json',dialogTitle:'Your GAIA data export',UTI:'public.json'});
  else throw new Error('File sharing is not available on this device.');
 } finally { await FileSystem.deleteAsync(uri,{idempotent:true}).catch(()=>undefined); }
}
