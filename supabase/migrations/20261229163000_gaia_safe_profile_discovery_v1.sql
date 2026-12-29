-- Safe, relationship-scoped profile discovery. Never return email, phone, KYC,
-- financial, identity-document, address, or farm-location fields.
create or replace function public.gaia_safe_profiles(p_user_ids uuid[])
returns table (
  user_id uuid,
  first_name text,
  last_name text,
  avatar_url text
)
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select p.user_id, p.first_name, p.last_name, p.avatar_url
  from public.user_profiles p
  where auth.uid() is not null
    and p.user_id = any(coalesce(p_user_ids, '{}'::uuid[]))
    and p.user_id <> auth.uid()
    and (
      exists (
        select 1 from public.friendships f
        where f.status = 'accepted'
          and ((f.sender_id = auth.uid() and f.receiver_id = p.user_id)
            or (f.receiver_id = auth.uid() and f.sender_id = p.user_id))
      )
      or exists (
        select 1 from public.friendships f
        where f.status = 'pending'
          and f.receiver_id = auth.uid()
          and f.sender_id = p.user_id
      )
      or exists (
        select 1 from public.user_blocks b
        where b.blocker_id = auth.uid() and b.blocked_id = p.user_id
      )
      or exists (
        select 1
        from public.chat_members mine
        join public.chat_members theirs on theirs.room_id = mine.room_id
        where mine.user_id = auth.uid()
          and theirs.user_id = p.user_id
      )
    );
$$;

create or replace function public.gaia_lookup_profile(
  p_email text default null,
  p_phone_e164 text default null
)
returns table (
  user_id uuid,
  first_name text,
  last_name text,
  avatar_url text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := nullif(lower(trim(p_email)), '');
  v_phone text := nullif(trim(p_phone_e164), '');
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if (v_email is null) = (v_phone is null) then
    raise exception 'provide exactly one lookup identifier' using errcode = '22023';
  end if;

  if v_email is not null then
    return query
      select p.user_id, p.first_name, p.last_name, p.avatar_url
      from public.user_profiles p
      where lower(p.email) = v_email
        and p.user_id <> v_uid
      limit 1;
  else
    return query
      select p.user_id, p.first_name, p.last_name, p.avatar_url
      from public.user_phone_numbers ph
      join public.user_profiles p on p.user_id = ph.user_id
      where ph.phone_e164 = v_phone
        and ph.verified_at is not null
        and p.user_id <> v_uid
      limit 1;
  end if;
end;
$$;

revoke all on function public.gaia_safe_profiles(uuid[]) from public, anon;
revoke all on function public.gaia_lookup_profile(text,text) from public, anon;
grant execute on function public.gaia_safe_profiles(uuid[]) to authenticated;
grant execute on function public.gaia_lookup_profile(text,text) to authenticated;
