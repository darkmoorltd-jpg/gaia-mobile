create or replace function public.gaia_researcher_is_verified()
returns boolean language sql stable security definer
set search_path=pg_catalog,gaia_intelligence,auth
as $$ select exists(select 1 from gaia_intelligence.researcher_memberships m where m.auth_user_id=auth.uid() and m.active=true and m.credential_status='verified') $$;
revoke all on function public.gaia_researcher_is_verified() from public,anon;
grant execute on function public.gaia_researcher_is_verified() to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('gaia-research-evidence','gaia-research-evidence',false,26214400,array['application/pdf','image/jpeg','image/png','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists gaia_research_evidence_upload_verified on storage.objects;
create policy gaia_research_evidence_upload_verified on storage.objects for insert to authenticated
with check(bucket_id='gaia-research-evidence' and (storage.foldername(name))[1]=(select auth.uid()::text) and (select public.gaia_researcher_is_verified()));
drop policy if exists gaia_research_evidence_read_verified on storage.objects;
create policy gaia_research_evidence_read_verified on storage.objects for select to authenticated
using(bucket_id='gaia-research-evidence' and (select public.gaia_researcher_is_verified()));
drop policy if exists gaia_research_evidence_delete_owner on storage.objects;
create policy gaia_research_evidence_delete_owner on storage.objects for delete to authenticated
using(bucket_id='gaia-research-evidence' and (storage.foldername(name))[1]=(select auth.uid()::text) and (select public.gaia_researcher_is_verified()));
create table if not exists gaia_intelligence.research_evidence_assets(
 id uuid primary key default gen_random_uuid(),
 source_id uuid not null references gaia_intelligence.research_sources(id) on delete cascade,
 bucket_id text not null default 'gaia-research-evidence',
 object_path text not null unique,
 original_file_name text not null,
 mime_type text not null,
 byte_size bigint not null check(byte_size>0 and byte_size<=26214400),
 description text,
 asset_status text not null default 'pending_review' check(asset_status in('pending_review','available','rejected','withdrawn')),
 uploaded_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(bucket_id='gaia-research-evidence'),
 check(mime_type in('application/pdf','image/jpeg','image/png','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document'))
);
create index if not exists research_evidence_assets_source_idx on gaia_intelligence.research_evidence_assets(source_id);
create index if not exists research_evidence_assets_uploader_idx on gaia_intelligence.research_evidence_assets(uploaded_by,created_at desc);
revoke all on gaia_intelligence.research_evidence_assets from public,anon,authenticated;
alter table gaia_intelligence.research_evidence_assets enable row level security;
create or replace function public.gaia_researcher_register_evidence(
 p_title text,p_publisher text,p_source_kind text,p_canonical_url text,p_doi text,p_publication_date date,p_license_id text,
 p_object_path text,p_original_file_name text,p_mime_type text,p_byte_size bigint,p_description text
) returns uuid language plpgsql security definer
set search_path=pg_catalog,public,gaia_intelligence,storage,auth
as $$
declare v_uid uuid:=auth.uid(); v_source_id uuid;
begin
 if v_uid is null then raise exception 'authentication required'; end if;
 if not public.gaia_researcher_is_verified() then raise exception 'verified researcher membership required'; end if;
 if nullif(trim(p_title),'') is null or length(trim(p_title))>500 then raise exception 'valid source title required'; end if;
 if p_source_kind not in('peer_reviewed_paper','government_standard','intergovernmental_guidance','textbook','field_protocol','laboratory_report','dataset','other') then raise exception 'unsupported source kind'; end if;
 if p_mime_type not in('application/pdf','image/jpeg','image/png','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document') then raise exception 'unsupported evidence file type'; end if;
 if p_byte_size is null or p_byte_size<1 or p_byte_size>26214400 then raise exception 'file size must be between 1 byte and 25 MB'; end if;
 if p_object_path is null or (storage.foldername(p_object_path))[1]<>v_uid::text then raise exception 'evidence object must be in your own storage folder'; end if;
 if not exists(select 1 from storage.objects o where o.bucket_id='gaia-research-evidence' and o.name=p_object_path and o.owner_id=v_uid::text) then raise exception 'uploaded evidence object not found or not owned by researcher'; end if;
 insert into gaia_intelligence.research_sources(source_key,title,publisher,source_kind,canonical_url,doi,publication_date,accessed_at,license_id,verification_status,verification_evidence,created_by)
 values('vault:'||gen_random_uuid()::text,trim(p_title),nullif(trim(p_publisher),''),p_source_kind,nullif(trim(p_canonical_url),''),nullif(trim(p_doi),''),p_publication_date,now(),nullif(trim(p_license_id),''),'pending','{}'::jsonb,v_uid)
 returning id into v_source_id;
 insert into gaia_intelligence.research_evidence_assets(source_id,object_path,original_file_name,mime_type,byte_size,description,uploaded_by)
 values(v_source_id,p_object_path,left(trim(p_original_file_name),255),p_mime_type,p_byte_size,nullif(trim(p_description),''),v_uid);
 return v_source_id;
end; $$;
revoke all on function public.gaia_researcher_register_evidence(text,text,text,text,text,date,text,text,text,text,bigint,text) from public,anon;
grant execute on function public.gaia_researcher_register_evidence(text,text,text,text,text,date,text,text,text,text,bigint,text) to authenticated;
create or replace function public.gaia_researcher_list_evidence(p_limit integer default 50)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,gaia_intelligence,auth
as $$
declare v_uid uuid:=auth.uid(); v_result jsonb;
begin
 if v_uid is null then raise exception 'authentication required'; end if;
 if not public.gaia_researcher_is_verified() then raise exception 'verified researcher membership required'; end if;
 select coalesce(jsonb_agg(item order by created_at desc),'[]'::jsonb) into v_result from(
  select jsonb_build_object('source_id',s.id,'title',s.title,'publisher',s.publisher,'source_kind',s.source_kind,'canonical_url',s.canonical_url,'doi',s.doi,'publication_date',s.publication_date,'license_id',s.license_id,'verification_status',s.verification_status,'created_by',s.created_by,'created_at',s.created_at,'asset_id',a.id,'file_name',a.original_file_name,'mime_type',a.mime_type,'byte_size',a.byte_size,'description',a.description,'asset_status',a.asset_status,'object_path',a.object_path,'uploaded_by',a.uploaded_by) item,s.created_at
  from gaia_intelligence.research_sources s join gaia_intelligence.research_evidence_assets a on a.source_id=s.id
  where a.asset_status in('pending_review','available') order by s.created_at desc limit greatest(1,least(coalesce(p_limit,50),100))
 ) q;
 return v_result;
end; $$;
revoke all on function public.gaia_researcher_list_evidence(integer) from public,anon;
grant execute on function public.gaia_researcher_list_evidence(integer) to authenticated;
create or replace function public.gaia_research_admin_review_evidence(p_source_id uuid,p_approve boolean,p_reason text)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,gaia_intelligence,auth
as $$
declare v_uid uuid:=auth.uid(); v_member gaia_intelligence.researcher_memberships%rowtype;
begin
 if v_uid is null then raise exception 'authentication required'; end if;
 select * into v_member from gaia_intelligence.researcher_memberships where auth_user_id=v_uid and active=true and credential_status='verified' and professional_role='research_admin';
 if not found then raise exception 'verified research administrator required'; end if;
 if p_source_id is null or length(trim(coalesce(p_reason,'')))<10 then raise exception 'source and review rationale required'; end if;
 update gaia_intelligence.research_sources set verification_status=case when p_approve then 'verified' else 'rejected' end,
 verification_evidence=jsonb_build_object('review_reason',trim(p_reason),'reviewed_at',now()),verified_by=v_uid,
 verified_at=case when p_approve then now() else null end,updated_at=now()
 where id=p_source_id and verification_status='pending';
 if not found then raise exception 'pending research source not found'; end if;
 update gaia_intelligence.research_evidence_assets set asset_status=case when p_approve then 'available' else 'rejected' end,updated_at=now() where source_id=p_source_id;
 insert into gaia_intelligence.researcher_workspace_audit(actor_id,action,target_type,target_id,details)
 values(v_uid,case when p_approve then 'evidence_source_verified' else 'evidence_source_rejected' end,'research_source',p_source_id,jsonb_build_object('reason',trim(p_reason)));
 return true;
end; $$;
revoke all on function public.gaia_research_admin_review_evidence(uuid,boolean,text) from public,anon;
grant execute on function public.gaia_research_admin_review_evidence(uuid,boolean,text) to authenticated;