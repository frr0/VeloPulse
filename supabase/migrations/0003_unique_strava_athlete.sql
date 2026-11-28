-- =============================================================================
-- 0003 - One Strava athlete, one account
--
-- Webhook events identify the user by Strava athlete id only. The Worker refuses
-- a second link; this index enforces the same rule in the database.
--
-- It fails if duplicates already exist. Find them with:
--   select external_athlete_id, array_agg(user_id)
--   from public.provider_connections
--   where provider = 'strava'
--   group by external_athlete_id having count(*) > 1;
-- =============================================================================

create unique index if not exists uq_provider_connections_strava_athlete
  on public.provider_connections (external_athlete_id)
  where provider = 'strava' and external_athlete_id is not null;
