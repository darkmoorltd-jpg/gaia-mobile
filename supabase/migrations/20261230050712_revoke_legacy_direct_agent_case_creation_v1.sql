revoke all on function public.identity_agent_registration_create_draft(uuid,char,text,boolean,text) from public,anon,authenticated;
revoke all on function public.identity_agent_registration_save_payload(uuid,jsonb) from public,anon,authenticated;
revoke all on function public.identity_agent_private_identifier_submit(uuid,text,text) from public,anon,authenticated;
revoke all on function public.identity_agent_document_register(uuid,text,text,text,text,bigint,text) from public,anon,authenticated;
revoke all on function public.identity_agent_registration_submit(uuid) from public,anon,authenticated;
revoke all on function public.identity_agent_registration_resume(uuid) from public,anon,authenticated;
