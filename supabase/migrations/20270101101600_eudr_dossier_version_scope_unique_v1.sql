create unique index if not exists eudr_dossiers_version_scope_uidx
on public.eudr_due_diligence_dossiers(
 farm_id,
 (coalesce(plot_id,'00000000-0000-0000-0000-000000000000'::uuid)),
 version
);