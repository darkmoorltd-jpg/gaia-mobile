-- Read-only contract checks for EUDR-1.13.1.
do $$
begin
 if not exists(select 1 from pg_class where oid='public.eudr_dds_reviewer_assignments'::regclass and relrowsecurity) then raise exception 'reviewer assignment RLS missing'; end if;
 if not exists(select 1 from pg_class where oid='public.eudr_dds_risk_reviews'::regclass and relrowsecurity) then raise exception 'risk review RLS missing'; end if;
 if has_table_privilege('authenticated','public.eudr_dds_risk_reviews','INSERT') then raise exception 'authenticated must not insert reviews directly'; end if;
 if has_table_privilege('authenticated','public.eudr_dds_reviewer_assignments','INSERT') then raise exception 'authenticated must not assign reviewers directly'; end if;
 if not exists(select 1 from pg_trigger where tgrelid='public.eudr_regulatory_dds'::regclass and tgname='eudr_dds_independent_risk_approval_gate' and not tgisinternal) then raise exception 'DDS readiness approval trigger missing'; end if;
 if not exists(select 1 from pg_trigger where tgrelid='public.eudr_dds_risk_reviews'::regclass and tgname='eudr_dds_risk_reviews_immutable' and not tgisinternal) then raise exception 'review immutability trigger missing'; end if;
 if not exists(select 1 from pg_trigger where tgrelid='public.eudr_dds_risk_reviews'::regclass and tgname='eudr_dds_risk_review_insert_guard' and not tgisinternal) then raise exception 'review evidence binding trigger missing'; end if;
end $$;
select 'EUDR-1.13.1 contract checks passed' as result;
