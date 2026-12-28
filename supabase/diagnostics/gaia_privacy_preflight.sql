-- GAIA privacy preflight: metadata only, no user data.
-- Run against staging after restoring schema baseline.

select count(*) filter (where column_name = 'user_id') as tables_with_user_id,
       count(distinct table_name) as tables_with_owner_or_actor_key
from information_schema.columns
where table_schema = 'public'
  and column_name in ('user_id','owner_id','created_by','sender_id','buyer_id','seller_id','agent_id','registered_by_agent','registered_by_agent_id');

select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name in ('gaia_data_consent','data_deletion_requests')
order by table_name, ordinal_position;

select tablename, rowsecurity from pg_tables
where schemaname = 'public' and tablename <> 'spatial_ref_sys' and rowsecurity = false
order by tablename;

select id, name, public from storage.buckets order by name;

select table_name from information_schema.tables
where table_schema = 'public' and table_name in ('gaia_privacy_consent_history','gaia_privacy_requests','gaia_privacy_request_events')
order by table_name;