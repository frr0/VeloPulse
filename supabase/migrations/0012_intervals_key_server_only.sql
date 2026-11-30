-- =============================================================================
-- 0012 - The Intervals.icu API key is readable and writable by the Worker only
--
-- Since the Worker proxy (worker/intervals.ts), the app sends the key once to
-- /api/intervals/connect, which stores it encrypted, and never reads it again.
-- This takes the column away from the browser, like the Strava tokens (0002):
-- an XSS or a stolen session can no longer read the key.
--
-- APPLY ONLY AFTER the web app with the proxy is deployed AND the phone apps in
-- use have been updated: older builds read `api_key` and would lose
-- Intervals.icu (their requests fail on this column).
-- =============================================================================

revoke select (api_key), insert (api_key), update (api_key) on public.provider_connections from authenticated;
revoke select (api_key), insert (api_key), update (api_key) on public.provider_connections from anon;
