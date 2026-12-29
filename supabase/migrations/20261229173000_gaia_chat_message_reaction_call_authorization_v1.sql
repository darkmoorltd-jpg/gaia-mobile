-- GAIA chat message, reaction, and call authorization hardening.
-- All three resources are scoped to authenticated room members.

-- Messages: membership is required for reads and inserts. Updates are further
-- constrained by a trigger so recipients can only set delivery/read receipts
-- and senders alone can edit or delete-for-everyone.
drop policy if exists "members read messages" on public.chat_messages;
drop policy if exists "members insert messages" on public.chat_messages;
drop policy if exists "mark read" on public.chat_messages;
drop policy if exists "gaia_chat_messages_member_select" on public.chat_messages;
drop policy if exists "gaia_chat_messages_member_insert" on public.chat_messages;
drop policy if exists "gaia_chat_messages_member_update" on public.chat_messages;

create policy "gaia_chat_messages_member_select"
on public.chat_messages for select to authenticated
using (public.gaia_is_chat_member(room_id));

create policy "gaia_chat_messages_member_insert"
on public.chat_messages for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and room_id is not null
  and public.gaia_is_chat_member(room_id)
);

create policy "gaia_chat_messages_member_update"
on public.chat_messages for update to authenticated
using (public.gaia_is_chat_member(room_id))
with check (public.gaia_is_chat_member(room_id));

create or replace function public.gaia_guard_chat_message_update()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_content_changed boolean;
  v_receipt_changed boolean;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode='42501';
  end if;
  if new.id is distinct from old.id
     or new.room_id is distinct from old.room_id
     or new.sender_id is distinct from old.sender_id
     or new.attachment_url is distinct from old.attachment_url
     or new.attachment_type is distinct from old.attachment_type
     or new.reply_to_id is distinct from old.reply_to_id
     or new.forwarded is distinct from old.forwarded
     or new.duration_ms is distinct from old.duration_ms
     or new.waveform is distinct from old.waveform
     or new.created_at is distinct from old.created_at then
    raise exception 'message identity and attachment metadata are immutable' using errcode='42501';
  end if;
  v_content_changed :=
    new.body is distinct from old.body
    or new.edited_at is distinct from old.edited_at
    or new.deleted_for_everyone is distinct from old.deleted_for_everyone
    or new.deleted_at is distinct from old.deleted_at;
  v_receipt_changed :=
    new.read_at is distinct from old.read_at
    or new.delivered_at is distinct from old.delivered_at;
  if v_content_changed and old.sender_id <> v_uid then
    raise exception 'only the sender can edit or delete a message' using errcode='42501';
  end if;
  if v_receipt_changed and old.sender_id = v_uid then
    raise exception 'senders cannot set recipient delivery/read receipts' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function public.gaia_guard_chat_message_update() from public, anon, authenticated;
drop trigger if exists trg_gaia_guard_chat_message_update on public.chat_messages;
create trigger trg_gaia_guard_chat_message_update
before update on public.chat_messages
for each row execute function public.gaia_guard_chat_message_update();

-- The existing unhide trigger updates chat_members.hidden_at. It must run with
-- a fixed, trusted owner context because clients no longer have that column grant.
create or replace function public.on_new_chat_message_unhide()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  update public.chat_members
     set hidden_at = null
   where room_id = new.room_id
     and user_id <> new.sender_id
     and hidden_at is not null;
  return new;
end;
$$;

-- Reactions are visible only inside the room, and must reference a message
-- belonging to that same room.
drop policy if exists "react_own_write" on public.message_reactions;
drop policy if exists "react_read_all" on public.message_reactions;
drop policy if exists "reactions_read" on public.message_reactions;
drop policy if exists "reactions_write" on public.message_reactions;
drop policy if exists "gaia_reactions_member_select" on public.message_reactions;
drop policy if exists "gaia_reactions_member_insert" on public.message_reactions;
drop policy if exists "gaia_reactions_member_delete" on public.message_reactions;

create policy "gaia_reactions_member_select"
on public.message_reactions for select to authenticated
using (
  public.gaia_is_chat_member(room_id)
  and exists (
    select 1 from public.chat_messages m
    where m.id::text = message_reactions.message_id
      and m.room_id = message_reactions.room_id
  )
);

create policy "gaia_reactions_member_insert"
on public.message_reactions for insert to authenticated
with check (
  user_id = (select auth.uid())
  and public.gaia_is_chat_member(room_id)
  and exists (
    select 1 from public.chat_messages m
    where m.id::text = message_reactions.message_id
      and m.room_id = message_reactions.room_id
  )
);

create policy "gaia_reactions_member_delete"
on public.message_reactions for delete to authenticated
using (
  user_id = (select auth.uid())
  and public.gaia_is_chat_member(room_id)
  and exists (
    select 1 from public.chat_messages m
    where m.id::text = message_reactions.message_id
      and m.room_id = message_reactions.room_id
  )
);

-- Call signaling requires both endpoints to be current members of the room.
-- Only the two endpoints may read or update a signal; room membership is
-- rechecked on every operation.
drop policy if exists "calls_insert" on public.chat_call_signals;
drop policy if exists "calls_read" on public.chat_call_signals;
drop policy if exists "calls_update" on public.chat_call_signals;
drop policy if exists "gaia_calls_member_select" on public.chat_call_signals;
drop policy if exists "gaia_calls_member_insert" on public.chat_call_signals;
drop policy if exists "gaia_calls_member_update" on public.chat_call_signals;

create policy "gaia_calls_member_select"
on public.chat_call_signals for select to authenticated
using (
  (caller_id = (select auth.uid()) or callee_id = (select auth.uid()))
  and public.gaia_is_chat_member(room_id)
);

create policy "gaia_calls_member_insert"
on public.chat_call_signals for insert to authenticated
with check (
  caller_id = (select auth.uid())
  and callee_id <> caller_id
  and mode in ('voice','video')
  and status = 'ringing'
  and public.gaia_is_chat_member(room_id)
  and exists (
    select 1 from public.chat_members cm
    where cm.room_id = chat_call_signals.room_id
      and cm.user_id = chat_call_signals.callee_id
  )
);

create policy "gaia_calls_member_update"
on public.chat_call_signals for update to authenticated
using (
  (caller_id = (select auth.uid()) or callee_id = (select auth.uid()))
  and public.gaia_is_chat_member(room_id)
)
with check (
  (caller_id = (select auth.uid()) or callee_id = (select auth.uid()))
  and public.gaia_is_chat_member(room_id)
);

create or replace function public.gaia_guard_chat_call_signal_update()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode='42501';
  end if;
  if new.id is distinct from old.id
     or new.room_id is distinct from old.room_id
     or new.caller_id is distinct from old.caller_id
     or new.callee_id is distinct from old.callee_id
     or new.mode is distinct from old.mode
     or new.jitsi_room is distinct from old.jitsi_room
     or new.created_at is distinct from old.created_at then
    raise exception 'call identity fields are immutable' using errcode='42501';
  end if;
  if v_uid not in (old.caller_id, old.callee_id) then
    raise exception 'not a call participant' using errcode='42501';
  end if;
  if new.status is distinct from old.status then
    if old.status = 'ringing' and new.status in ('accepted','rejected') and v_uid <> old.callee_id then
      raise exception 'only the callee can answer or reject a call' using errcode='42501';
    elsif new.status = 'ended' and v_uid not in (old.caller_id, old.callee_id) then
      raise exception 'only call participants can end a call' using errcode='42501';
    elsif not (
      (old.status = 'ringing' and new.status in ('accepted','rejected','ended'))
      or (old.status = 'accepted' and new.status = 'ended')
    ) then
      raise exception 'invalid call state transition' using errcode='22023';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.gaia_guard_chat_call_signal_update() from public, anon, authenticated;
drop trigger if exists trg_gaia_guard_chat_call_signal_update on public.chat_call_signals;
create trigger trg_gaia_guard_chat_call_signal_update
before update on public.chat_call_signals
for each row execute function public.gaia_guard_chat_call_signal_update();

-- Remove broad table grants (including inherited anon exposure) and restore
-- only the columns and operations used by the mobile chat client.
revoke all privileges on table public.chat_messages from anon, authenticated;
grant select, insert on table public.chat_messages to authenticated;
grant update(body, edited_at, deleted_for_everyone, deleted_at, read_at, delivered_at)
on table public.chat_messages to authenticated;

revoke all privileges on table public.message_reactions from anon, authenticated;
grant select, insert, delete on table public.message_reactions to authenticated;

revoke all privileges on table public.chat_call_signals from anon, authenticated;
grant select, insert on table public.chat_call_signals to authenticated;
grant update(status, answered_at, ended_at) on table public.chat_call_signals to authenticated;

-- Realtime subscriptions still use the authenticated table SELECT policies.
