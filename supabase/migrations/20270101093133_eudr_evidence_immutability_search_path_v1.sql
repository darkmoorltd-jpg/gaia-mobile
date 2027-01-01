create or replace function public.prevent_eudr_evidence_mutation()
returns trigger
language plpgsql
set search_path=pg_catalog
as $$
begin
 raise exception 'EUDR evidence records and events are append-only';
end;
$$;
