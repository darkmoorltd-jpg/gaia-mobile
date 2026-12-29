-- Tighten call timestamp ownership and keep trigger-only helper functions non-callable.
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
  if new.answered_at is distinct from old.answered_at then
    if v_uid <> old.callee_id or new.status <> 'accepted' or old.status <> 'ringing' then
      raise exception 'only the callee can timestamp an accepted call' using errcode='42501';
    end if;
  end if;
  if new.ended_at is distinct from old.ended_at then
    if new.status not in ('ended','rejected') then
      raise exception 'ended_at requires a terminal call status' using errcode='22023';
    end if;
    if new.status = 'rejected' and v_uid <> old.callee_id then
      raise exception 'only the callee can reject a call' using errcode='42501';
    end if;
  end if;
  if new.status is distinct from old.status then
    if old.status = 'ringing' and new.status in ('accepted','rejected') and v_uid <> old.callee_id then
      raise exception 'only the callee can answer or reject a call' using errcode='42501';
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
revoke all on function public.gaia_guard_chat_message_update() from public, anon, authenticated;
revoke all on function public.on_new_chat_message_unhide() from public, anon, authenticated;
