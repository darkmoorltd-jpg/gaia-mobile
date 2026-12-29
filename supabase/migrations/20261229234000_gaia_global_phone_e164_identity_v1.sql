-- Canonical global phone identity fields. Existing phone columns remain compatible.
alter table public.user_profiles add column if not exists phone_e164 text, add column if not exists phone_country_code text;
alter table public.farmer_registry add column if not exists phone_e164 text, add column if not exists phone_country_code text;
alter table public.agent_applications add column if not exists phone_e164 text, add column if not exists phone_country_code text;

alter table public.user_profiles drop constraint if exists user_profiles_phone_e164_format_check;
alter table public.user_profiles add constraint user_profiles_phone_e164_format_check check (phone_e164 is null or phone_e164 ~ '^\\+[1-9][0-9]{7,14}$');
alter table public.farmer_registry drop constraint if exists farmer_registry_phone_e164_format_check;
alter table public.farmer_registry add constraint farmer_registry_phone_e164_format_check check (phone_e164 is null or phone_e164 ~ '^\\+[1-9][0-9]{7,14}$');
alter table public.agent_applications drop constraint if exists agent_applications_phone_e164_format_check;
alter table public.agent_applications add constraint agent_applications_phone_e164_format_check check (phone_e164 is null or phone_e164 ~ '^\\+[1-9][0-9]{7,14}$');

alter table public.user_profiles drop constraint if exists user_profiles_phone_country_code_check;
alter table public.user_profiles add constraint user_profiles_phone_country_code_check check (phone_country_code is null or phone_country_code ~ '^[A-Z]{2}$');
alter table public.farmer_registry drop constraint if exists farmer_registry_phone_country_code_check;
alter table public.farmer_registry add constraint farmer_registry_phone_country_code_check check (phone_country_code is null or phone_country_code ~ '^[A-Z]{2}$');
alter table public.agent_applications drop constraint if exists agent_applications_phone_country_code_check;
alter table public.agent_applications add constraint agent_applications_phone_country_code_check check (phone_country_code is null or phone_country_code ~ '^[A-Z]{2}$');

-- Only backfill formats produced by the previous Nigeria-only normaliser.
update public.user_profiles set phone_e164 = case
 when regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') ~ '^234[0-9]{10}$' then '+' || regexp_replace(phone, '[^0-9]', '', 'g')
 when regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') ~ '^0[0-9]{10}$' then '+234' || substr(regexp_replace(phone, '[^0-9]', '', 'g'),2)
 when regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') ~ '^[0-9]{10}$' then '+234' || regexp_replace(phone, '[^0-9]', '', 'g')
 else phone_e164 end
where phone_e164 is null and nullif(trim(coalesce(phone,'')), '') is not null;

update public.farmer_registry set phone_e164 = case
 when regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') ~ '^234[0-9]{10}$' then '+' || regexp_replace(phone, '[^0-9]', '', 'g')
 when regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') ~ '^0[0-9]{10}$' then '+234' || substr(regexp_replace(phone, '[^0-9]', '', 'g'),2)
 when regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') ~ '^[0-9]{10}$' then '+234' || regexp_replace(phone, '[^0-9]', '', 'g')
 else phone_e164 end
where phone_e164 is null and nullif(trim(coalesce(phone,'')), '') is not null;

create unique index if not exists user_profiles_phone_e164_unique_idx on public.user_profiles(phone_e164) where phone_e164 is not null;
create unique index if not exists farmer_registry_phone_e164_unique_idx on public.farmer_registry(phone_e164) where phone_e164 is not null;

create or replace function public.enforce_farmer_identity_cross_table_uniqueness()
returns trigger language plpgsql security definer set search_path = public
as $function$
declare v_phone text; v_nin text; v_bvn text; v_email text;
begin
 v_phone := nullif(trim(coalesce(to_jsonb(new)->>'phone_e164','')), '');
 if v_phone is null then
  v_phone := regexp_replace(coalesce(to_jsonb(new)->>'phone',''), '[^0-9]', '', 'g');
  if length(v_phone)=11 and left(v_phone,1)='0' then v_phone := '+234'||substr(v_phone,2);
  elsif length(v_phone)=13 and left(v_phone,3)='234' then v_phone := '+'||v_phone;
  elsif length(v_phone)=10 then v_phone := '+234'||v_phone;
  elsif v_phone<>'' then v_phone := '+'||v_phone;
  end if;
 end if;
 v_nin := regexp_replace(coalesce(to_jsonb(new)->>'nin',''), '[^0-9]', '', 'g');
 v_bvn := regexp_replace(coalesce(to_jsonb(new)->>'bvn',''), '[^0-9]', '', 'g');
 v_email := lower(trim(coalesce(to_jsonb(new)->>'email','')));

 if v_phone is not null and v_phone<>'' then
  perform pg_advisory_xact_lock(hashtextextended('farmer-phone-e164:'||v_phone,0));
  if exists(select 1 from public.user_profiles p where p.user_id is distinct from new.user_id
    and coalesce(nullif(p.phone_e164,''), case
      when regexp_replace(coalesce(p.phone,''),'[^0-9]','','g') ~ '^234[0-9]{10}$' then '+'||regexp_replace(p.phone,'[^0-9]','','g')
      when regexp_replace(coalesce(p.phone,''),'[^0-9]','','g') ~ '^0[0-9]{10}$' then '+234'||substr(regexp_replace(p.phone,'[^0-9]','','g'),2)
      when regexp_replace(coalesce(p.phone,''),'[^0-9]','','g') ~ '^[0-9]{10}$' then '+234'||regexp_replace(p.phone,'[^0-9]','','g')
      else null end)=v_phone)
   or exists(select 1 from public.farmer_registry f where f.user_id is distinct from new.user_id
    and coalesce(nullif(f.phone_e164,''), case
      when regexp_replace(coalesce(f.phone,''),'[^0-9]','','g') ~ '^234[0-9]{10}$' then '+'||regexp_replace(f.phone,'[^0-9]','','g')
      when regexp_replace(coalesce(f.phone,''),'[^0-9]','','g') ~ '^0[0-9]{10}$' then '+234'||substr(regexp_replace(f.phone,'[^0-9]','','g'),2)
      when regexp_replace(coalesce(f.phone,''),'[^0-9]','','g') ~ '^[0-9]{10}$' then '+234'||regexp_replace(f.phone,'[^0-9]','','g')
      else null end)=v_phone) then
   raise exception 'Phone number is already linked to another account';
  end if;
 end if;

 if v_nin<>'' then
  perform pg_advisory_xact_lock(hashtextextended('farmer-nin:'||v_nin,0));
  if exists(select 1 from public.user_profiles p where p.user_id is distinct from new.user_id and regexp_replace(coalesce(p.nin,''),'[^0-9]','','g')=v_nin)
   or exists(select 1 from public.farmer_registry f where f.user_id is distinct from new.user_id and regexp_replace(coalesce(f.nin,''),'[^0-9]','','g')=v_nin) then
   raise exception 'NIN is already linked to another farmer account';
  end if;
 end if;
 if v_bvn<>'' then
  perform pg_advisory_xact_lock(hashtextextended('farmer-bvn:'||v_bvn,0));
  if exists(select 1 from public.user_profiles p where p.user_id is distinct from new.user_id and regexp_replace(coalesce(p.bvn,''),'[^0-9]','','g')=v_bvn)
   or exists(select 1 from public.farmer_registry f where f.user_id is distinct from new.user_id and regexp_replace(coalesce(f.bvn,''),'[^0-9]','','g')=v_bvn) then
   raise exception 'BVN is already linked to another farmer account';
  end if;
 end if;
 if v_email<>'' then
  perform pg_advisory_xact_lock(hashtextextended('farmer-email:'||v_email,0));
  if exists(select 1 from public.user_profiles p where p.user_id is distinct from new.user_id and lower(trim(coalesce(p.email,'')))=v_email)
   or exists(select 1 from public.farmer_registry f where f.user_id is distinct from new.user_id and lower(trim(coalesce(to_jsonb(f)->>'email','')))=v_email) then
   raise exception 'Email is already linked to another account';
  end if;
 end if;
 return new;
end;
$function$;
