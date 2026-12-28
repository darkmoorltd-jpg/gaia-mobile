-- GAIA Privacy v1.3 encrypted export bucket.
-- Review and run only after staging schema parity and Edge Function secrets are configured.
-- This bucket is private; clients receive no Storage policies or signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'gaia-privacy-exports',
  'gaia-privacy-exports',
  false,
  33554432,
  array['application/vnd.gaia.encrypted-export+json']
)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- No anon/authenticated object policies are intentionally created.
-- The Edge Function accesses this private bucket using its server-only service role.
