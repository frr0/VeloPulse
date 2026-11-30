-- =============================================================================
-- 0013 - Persist computed passes on saved_sections
--
-- Stores the compact map `{ [activityId]: [{ startSec, durationSecs }, ...] }`
-- right on each saved section so past rides are scanned once and every device
-- (web, Android, iOS) only ever checks brand-new activities.
-- =============================================================================

alter table public.saved_sections
  add column if not exists efforts jsonb not null default '{}'::jsonb;
