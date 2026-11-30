-- =============================================================================
-- 0007 - Profile values only from the connected services
--
-- FTP, weight and heart rates had made-up defaults (250 W, 75 kg, 190 and 55
-- bpm) that the app showed as if they were the athlete's. They are now empty
-- until Intervals.icu or Strava provides them.
--
-- Strava shares weight and FTP with the profile:read_all scope. They are kept
-- on the Strava connection row, written only by the Worker, so they are
-- deleted with the connection when the athlete disconnects or revokes access
-- (Strava API Policy).
-- =============================================================================

alter table public.profiles
  alter column ftp drop default,
  alter column weight_kg drop default,
  alter column max_hr drop default,
  alter column resting_hr drop default;

-- Without an Intervals.icu connection these values can only be the old
-- defaults: nothing else writes them.
update public.profiles p
set ftp = null, weight_kg = null, max_hr = null, resting_hr = null
where not exists (
  select 1 from public.provider_connections c
  where c.user_id = p.id and c.provider = 'intervals'
);

alter table public.provider_connections add column if not exists athlete_profile jsonb;

-- Readable by the owner (RLS still applies), never writable from the browser.
grant select (athlete_profile) on public.provider_connections to authenticated;
