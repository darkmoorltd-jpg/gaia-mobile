-- Any deterministic quality warning requires review, even when the numeric score remains high.
-- This prevents a missing model provenance field or incomplete prediction set from
-- silently entering the normal worker lane.

create or replace function public.gaia_mark_quality_flags_for_review()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $$
begin
  if jsonb_typeof(new.quality_reasons) = 'array'
     and jsonb_array_length(new.quality_reasons) > 0 then
    new.quality_status := 'needs_review';
  end if;
  return new;
end;
$$;

revoke all on function public.gaia_mark_quality_flags_for_review() from public, anon, authenticated;

drop trigger if exists zz_gaia_mark_quality_flags_for_review_before_insert
  on public.gaia_agricultural_data_events;

create trigger zz_gaia_mark_quality_flags_for_review_before_insert
before insert on public.gaia_agricultural_data_events
for each row execute function public.gaia_mark_quality_flags_for_review();
