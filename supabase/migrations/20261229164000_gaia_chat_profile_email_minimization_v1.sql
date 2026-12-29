-- Remove email from chat directory RPC payloads and ensure profile access
-- is based on explicit friend/block relationships, not mutable chat membership.
do $$
declare
  v_def text;
begin
  v_def := pg_get_functiondef('public.chat_list_for_me()'::regprocedure);
  if position('      p.email,' in v_def) = 0 then
    raise exception 'chat_list_for_me email projection not found; refusing migration';
  end if;
  v_def := replace(v_def, '      p.email,', '      null::text as email,');
  execute v_def;
end $$;

create or replace function public.list_group_members(p_room_id uuid)
returns json
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v json;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.chat_members
    where room_id = p_room_id and user_id = auth.uid()
  ) then
    return '[]'::json;
  end if;

  select coalesce(json_agg(json_build_object(
    'user_id', m.user_id::text,
    'first_name', p.first_name,
    'last_name', p.last_name,
    'avatar_url', p.avatar_url,
    'role', m.role
  )), '[]'::json)
  into v
  from public.chat_members m
  left join public.user_profiles p on p.user_id = m.user_id
  where m.room_id = p_room_id;

  return v;
end;
$$;

revoke all on function public.list_group_members(uuid) from public, anon;
grant execute on function public.list_group_members(uuid) to authenticated;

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
    and cardinality(coalesce(p_user_ids, '{}'::uuid[])) <= 100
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
    );
$$;

revoke all on function public.gaia_safe_profiles(uuid[]) from public, anon;
grant execute on function public.gaia_safe_profiles(uuid[]) to authenticated;
