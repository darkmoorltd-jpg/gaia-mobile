import { supabase } from '../api/supabase';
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
