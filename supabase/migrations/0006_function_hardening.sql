-- =============================================================================
-- 0006 - Database linter warnings on the trigger functions
--
-- handle_updated_at: fixed, empty search_path (now() lives in pg_catalog, which
-- is always searched).
-- handle_new_user: SECURITY DEFINER trigger on auth.users. Nobody calls it
-- directly, so it is no longer callable through /rest/v1/rpc. Triggers fire
-- without checking EXECUTE, so new sign-ups still get their profile.
-- =============================================================================

alter function public.handle_updated_at() set search_path = '';

revoke execute on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.handle_new_user() to supabase_auth_admin;
