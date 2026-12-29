-- Restrict client-supplied INSERT columns so initial message/call rows cannot
-- forge read receipts, edits, deletions, or call answer/end timestamps.
revoke insert on public.chat_messages from authenticated;
grant insert(room_id, sender_id, body, attachment_url, attachment_type, reply_to_id, forwarded, duration_ms, waveform)
on public.chat_messages to authenticated;

revoke insert on public.chat_call_signals from authenticated;
grant insert(room_id, caller_id, callee_id, mode, status, jitsi_room)
on public.chat_call_signals to authenticated;

drop policy if exists "gaia_calls_member_insert" on public.chat_call_signals;
create policy "gaia_calls_member_insert"
on public.chat_call_signals for insert to authenticated
with check (
  caller_id = (select auth.uid())
  and callee_id <> caller_id
  and mode in ('voice','video')
  and status = 'ringing'
  and answered_at is null
  and ended_at is null
  and public.gaia_is_chat_member(room_id)
  and exists (
    select 1 from public.chat_members cm
    where cm.room_id = chat_call_signals.room_id
      and cm.user_id = chat_call_signals.callee_id
  )
);
