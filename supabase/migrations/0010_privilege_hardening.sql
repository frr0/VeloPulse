-- =============================================================================
-- 0010 - Least privilege for the API roles
--
-- Supabase grants every privilege on new tables to `anon` and `authenticated`.
-- Row level security limits SELECT/INSERT/UPDATE/DELETE, but not:
--   TRUNCATE    empties a whole table, every user's rows, ignoring RLS;
--   TRIGGER     creates triggers on the table;
--   REFERENCES  creates foreign keys pointing at it;
--   MAINTAIN    VACUUM, ANALYZE, REINDEX, REFRESH (PostgreSQL 17).
-- The REST API cannot issue any of these today, but nothing in the app needs
-- them, so a future function or exposed SQL path must not find them granted.
--
-- The same goes for the default privileges of tables created later by
-- `postgres` (the role migrations run as).
--
-- handle_new_user runs as SECURITY DEFINER: with an empty search_path every
-- name it uses must be schema-qualified, so no object placed in another
-- schema can be picked up instead.
-- =============================================================================

revoke truncate, trigger, references, maintain on all tables in schema public from anon, authenticated;

-- `anon` never reads or writes these tables (every policy needs a signed-in user).
revoke select, insert, update, delete on all tables in schema public from anon;

alter default privileges for role postgres in schema public
  revoke truncate, trigger, references, maintain on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke select, insert, update, delete on tables from anon;
-- New functions are not callable through /rest/v1/rpc until granted on purpose.
alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', pg_catalog.split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- create or replace keeps the grants of 0006; restated so this file stands alone.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.handle_new_user() to supabase_auth_admin;

-- handle_updated_at is an invoker trigger function: not an RPC endpoint either.
revoke execute on function public.handle_updated_at() from public, anon, authenticated;
