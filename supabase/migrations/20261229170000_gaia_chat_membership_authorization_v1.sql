-- Chat membership authorization hardening.
-- Membership rows are readable only by authenticated members of that room.
-- Direct membership creation/deletion is RPC-only; clients may update only their read cursor.

drop policy if exists "members read members" on public.chat_members;
drop policy if exists "insert membership" on public.chat_members;
drop policy if exists "update own membership" on public.chat_members;
drop policy if exists "chat members can read own room membership" on public.chat_members;
drop policy if exists "users can update own chat read cursor" on public.chat_members;

create or replace function public.gaia_is_chat_member(p_room_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public, auth
as $$
  select auth.uid() is not null and exists(
    select 1 from public.chat_members cm
    where cm.room_id=p_room_id and cm.user_id=auth.uid()
  );
$$;
revoke all on function public.gaia_is_chat_member(uuid) from public,anon;
grant execute on function public.gaia_is_chat_member(uuid) to authenticated;

create policy "chat members can read own room membership"
on public.chat_members for select to authenticated
using (public.gaia_is_chat_member(room_id));

create policy "users can update own chat read cursor"
on public.chat_members for update to authenticated
using (user_id=(select auth.uid()))
with check (user_id=(select auth.uid()));

revoke all privileges on table public.chat_members from anon,authenticated;
grant select on table public.chat_members to authenticated;
grant update(last_read_at) on table public.chat_members to authenticated;

revoke all on function public.add_group_member(uuid,uuid) from public,anon;
revoke all on function public.chat_list_for_me() from public,anon;
revoke all on function public.chat_room_summary(uuid) from public,anon;
revoke all on function public.create_group(text,uuid[]) from public,anon;
revoke all on function public.create_group(text,uuid[],text,text) from public,anon;
revoke all on function public.get_or_create_dm(uuid) from public,anon;
revoke all on function public.list_group_members(uuid) from public,anon;
revoke all on function public.remove_group_member(uuid,uuid) from public,anon;
revoke all on function public.rename_group(uuid,text) from public,anon;
revoke all on function public.update_group(uuid,text,text,text) from public,anon;

grant execute on function public.add_group_member(uuid,uuid) to authenticated;
grant execute on function public.chat_list_for_me() to authenticated;
grant execute on function public.chat_room_summary(uuid) to authenticated;
grant execute on function public.create_group(text,uuid[]) to authenticated;
grant execute on function public.create_group(text,uuid[],text,text) to authenticated;
grant execute on function public.get_or_create_dm(uuid) to authenticated;
grant execute on function public.list_group_members(uuid) to authenticated;
grant execute on function public.remove_group_member(uuid,uuid) to authenticated;
grant execute on function public.rename_group(uuid,text) to authenticated;
grant execute on function public.update_group(uuid,text,text,text) to authenticated;

create or replace function public.add_group_member(p_room_id uuid,p_user_id uuid)
returns void language plpgsql security definer
set search_path = pg_catalog,public,auth
as $$
declare v_uid uuid:=auth.uid(); v_is_group boolean; v_role text;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode='42501'; end if;
  if p_user_id is null or p_user_id=v_uid then raise exception 'invalid member' using errcode='22023'; end if;
  select r.is_group,m.role into v_is_group,v_role
  from public.chat_rooms r join public.chat_members m on m.room_id=r.id
  where r.id=p_room_id and m.user_id=v_uid;
  if not found or not v_is_group or v_role<>'admin' then
    raise exception 'group admin required' using errcode='42501';
  end if;
  if not exists(select 1 from public.friendships f where f.status='accepted'
    and ((f.sender_id=v_uid and f.receiver_id=p_user_id) or (f.receiver_id=v_uid and f.sender_id=p_user_id))) then
    raise exception 'new member must be an accepted friend' using errcode='42501';
  end if;
  if (select count(*) from public.chat_members where room_id=p_room_id)>=200 then
    raise exception 'group member limit reached' using errcode='22023';
  end if;
  insert into public.chat_members(room_id,user_id,role) values(p_room_id,p_user_id,'member')
  on conflict(room_id,user_id) do nothing;
end;
$$;

create or replace function public.get_or_create_dm(other_user_id uuid)
returns uuid language plpgsql security definer
set search_path = pg_catalog,public,auth
as $$
declare me uuid:=auth.uid(); existing_room uuid;
begin
  if me is null then raise exception 'not authenticated' using errcode='42501'; end if;
  if other_user_id is null or other_user_id=me then raise exception 'invalid chat participant' using errcode='22023'; end if;
  select r.id into existing_room from public.chat_rooms r
  where r.is_group=false
    and exists(select 1 from public.chat_members m where m.room_id=r.id and m.user_id=me)
    and exists(select 1 from public.chat_members m where m.room_id=r.id and m.user_id=other_user_id)
  limit 1;
  if existing_room is not null then return existing_room; end if;
  if not exists(select 1 from public.friendships f where f.status='accepted'
    and ((f.sender_id=me and f.receiver_id=other_user_id) or (f.receiver_id=me and f.sender_id=other_user_id))) then
    raise exception 'direct messages require an accepted friendship' using errcode='42501';
  end if;
  insert into public.chat_rooms(is_group,created_by,kind) values(false,me,'dm') returning id into existing_room;
  insert into public.chat_members(room_id,user_id) values(existing_room,me),(existing_room,other_user_id);
  return existing_room;
end;
$$;

create or replace function public.chat_room_summary(p_room_id uuid)
returns json language plpgsql stable security definer
set search_path = pg_catalog,public,auth
as $$
declare v json;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode='42501'; end if;
  if not exists(select 1 from public.chat_members where room_id=p_room_id and user_id=auth.uid()) then
    raise exception 'not a room member' using errcode='42501';
  end if;
  select json_build_object(
    'room_id',cr.id,'name',cr.name,'kind',cr.kind,'avatar_url',cr.avatar_url,
    'member_count',(select count(*) from public.chat_members where room_id=cr.id),
    'last_message_text',cr.last_message_text,'last_message_at',cr.last_message_at,
    'last_message_sender',cr.last_message_sender,
    'unread_count',(select count(*) from public.chat_messages where room_id=cr.id
      and sender_id<>auth.uid() and created_at>coalesce(
        (select last_read_at from public.chat_members where room_id=cr.id and user_id=auth.uid()),
        '1970-01-01'::timestamptz))
  ) into v from public.chat_rooms cr where cr.id=p_room_id;
  return v;
end;
$$;

create or replace function public.create_group(p_name text,p_member_ids uuid[])
returns json language plpgsql security definer
set search_path = pg_catalog,public,auth
as $$
declare v_uid uuid:=auth.uid(); v_room_id uuid; v_members uuid[];
begin
  if v_uid is null then raise exception 'not authenticated' using errcode='42501'; end if;
  if p_name is null or length(trim(p_name))=0 or length(trim(p_name))>80 then
    raise exception 'group name must be 1-80 characters' using errcode='22023';
  end if;
  v_members:=coalesce(p_member_ids,'{}'::uuid[]);
  if cardinality(v_members)>199 or array_position(v_members,null) is not null then
    raise exception 'invalid group member list' using errcode='22023';
  end if;
  if exists(select 1 from unnest(v_members) x where x<>v_uid and not exists(
    select 1 from public.friendships f where f.status='accepted'
    and ((f.sender_id=v_uid and f.receiver_id=x) or (f.receiver_id=v_uid and f.sender_id=x)))) then
    raise exception 'all invited members must be accepted friends' using errcode='42501';
  end if;
  insert into public.chat_rooms(is_group,name,created_by,kind)
  values(true,trim(p_name),v_uid,'group') returning id into v_room_id;
  insert into public.chat_members(room_id,user_id,role) values(v_room_id,v_uid,'admin');
  insert into public.chat_members(room_id,user_id,role)
  select v_room_id,x,'member' from (select distinct unnest(v_members) x) s where x<>v_uid
  on conflict(room_id,user_id) do nothing;
  return json_build_object('ok',true,'room_id',v_room_id::text);
end;
$$;

create or replace function public.create_group(
  p_name text,p_member_ids uuid[],p_avatar_url text default null,p_description text default null
)
returns uuid language plpgsql security definer
set search_path = pg_catalog,public,auth
as $$
declare v_uid uuid:=auth.uid(); v_room_id uuid; v_members uuid[];
begin
  if v_uid is null then raise exception 'not authenticated' using errcode='42501'; end if;
  if p_name is null or length(trim(p_name))=0 or length(trim(p_name))>80 then
    raise exception 'group name must be 1-80 characters' using errcode='22023';
  end if;
  v_members:=coalesce(p_member_ids,'{}'::uuid[]);
  if cardinality(v_members)>199 or array_position(v_members,null) is not null then
    raise exception 'invalid group member list' using errcode='22023';
  end if;
  if exists(select 1 from unnest(v_members) x where x<>v_uid and not exists(
    select 1 from public.friendships f where f.status='accepted'
    and ((f.sender_id=v_uid and f.receiver_id=x) or (f.receiver_id=v_uid and f.sender_id=x)))) then
    raise exception 'all invited members must be accepted friends' using errcode='42501';
  end if;
  insert into public.chat_rooms(is_group,name,avatar_url,description,created_by,kind)
  values(true,trim(p_name),p_avatar_url,p_description,v_uid,'group') returning id into v_room_id;
  insert into public.chat_members(room_id,user_id,role) values(v_room_id,v_uid,'admin');
  insert into public.chat_members(room_id,user_id,role)
  select v_room_id,x,'member' from (select distinct unnest(v_members) x) s where x<>v_uid
  on conflict(room_id,user_id) do nothing;
  return v_room_id;
end;
$$;

revoke all on function public.add_group_member(uuid,uuid) from public,anon;
revoke all on function public.get_or_create_dm(uuid) from public,anon;
revoke all on function public.chat_room_summary(uuid) from public,anon;
revoke all on function public.create_group(text,uuid[]) from public,anon;
revoke all on function public.create_group(text,uuid[],text,text) from public,anon;
grant execute on function public.add_group_member(uuid,uuid) to authenticated;
grant execute on function public.get_or_create_dm(uuid) to authenticated;
grant execute on function public.chat_room_summary(uuid) to authenticated;
grant execute on function public.create_group(text,uuid[]) to authenticated;
grant execute on function public.create_group(text,uuid[],text,text) to authenticated;
