-- =============================================================================
-- 0009 - Smaller wellness download at startup
--
-- The app reads about 400 days of wellness at every start. `raw_data` holds the
-- whole Intervals.icu day (around 1 kB), but most of it is either already in its
-- own column or never shown. `wellness_raw_lite` is a computed column the app
-- selects instead of `raw_data`:
--   * keys the app never reads are dropped;
--   * on Intervals.icu rows, the keys copied into columns are dropped too (the
--     columns are written from the same object, see connectAndSyncIntervals);
--     `manual` rows keep them, because only ctl/atl/tsb have columns there;
--   * null values are dropped (the app treats a missing and a null value alike).
-- On the current data this is about 55 kB instead of 400 kB per start.
--
-- It runs with the caller's rights, so row level security still decides which
-- rows are visible.
-- =============================================================================

create or replace function public.wellness_raw_lite(w public.wellness)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select pg_catalog.jsonb_strip_nulls(
    case
      when w.provider = 'intervals' then
        w.raw_data
          - array[
            -- In their own columns.
            'ctl', 'atl', 'tsb', 'rampRate', 'restingHR', 'hrv', 'sleepSecs', 'sleepScore',
            'sleepQuality', 'weight', 'readiness', 'vo2max', 'soreness', 'fatigue', 'stress',
            'mood', 'comments',
            -- Never read by the app.
            'id', 'updated', 'locked', 'abdomen', 'baevskySI', 'bloodGlucose', 'carbohydrates',
            'fatTotal', 'hydration', 'hydrationVolume', 'injury', 'lactate', 'menstrualPhase',
            'menstrualPhasePredicted', 'protein', 'tempRestingHR', 'tempWeight'
          ]
      else
        coalesce(w.raw_data, '{}'::jsonb)
          - array[
            'id', 'updated', 'locked', 'abdomen', 'baevskySI', 'bloodGlucose', 'carbohydrates',
            'fatTotal', 'hydration', 'hydrationVolume', 'injury', 'lactate', 'menstrualPhase',
            'menstrualPhasePredicted', 'protein', 'tempRestingHR', 'tempWeight'
          ]
    end
  );
$$;

revoke execute on function public.wellness_raw_lite(public.wellness) from public, anon;
grant execute on function public.wellness_raw_lite(public.wellness) to authenticated, service_role;
