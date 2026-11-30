-- =============================================================================
-- 0011 - Limits against storage abuse
--
-- Signed-in users write their own rows directly through the REST API. Row
-- level security keeps the rows private but did not bound their size or
-- number, so one account could fill the database. The limits below are far
-- above real use (measured on 30 Nov 2026: largest activity raw_data 7 kB,
-- largest profile settings 15 kB, at most 340 activities per user).
-- =============================================================================

-- --- Size of single values ---------------------------------------------------

alter table public.activities
  add constraint activities_raw_data_size check (raw_data is null or octet_length(raw_data::text) <= 4194304),
  add constraint activities_name_length check (name is null or char_length(name) <= 500),
  add constraint activities_description_length check (description is null or char_length(description) <= 20000),
  add constraint activities_polyline_length check (summary_polyline is null or char_length(summary_polyline) <= 200000);

alter table public.wellness
  add constraint wellness_raw_data_size check (raw_data is null or octet_length(raw_data::text) <= 65536),
  add constraint wellness_comments_length check (comments is null or char_length(comments) <= 5000);

alter table public.calendar_events
  add constraint calendar_events_raw_data_size check (raw_data is null or octet_length(raw_data::text) <= 65536),
  add constraint calendar_events_name_length check (name is null or char_length(name) <= 500),
  add constraint calendar_events_description_length check (description is null or char_length(description) <= 20000);

alter table public.saved_sections
  add constraint saved_sections_points_size check (points is null or octet_length(points::text) <= 1048576),
  add constraint saved_sections_name_length check (name is null or char_length(name) <= 200);

alter table public.power_curves
  add constraint power_curves_recent_size check (recent is null or octet_length(recent::text) <= 1048576),
  add constraint power_curves_season_size check (season is null or octet_length(season::text) <= 1048576);

alter table public.profiles
  add constraint profiles_rider_settings_size check (rider_settings is null or octet_length(rider_settings::text) <= 262144),
  add constraint profiles_sport_settings_size check (sport_settings is null or octet_length(sport_settings::text) <= 262144),
  add constraint profiles_full_name_length check (full_name is null or char_length(full_name) <= 200),
  add constraint profiles_avatar_url_length check (avatar_url is null or char_length(avatar_url) <= 2000),
  add constraint profiles_city_length check (city is null or char_length(city) <= 200),
  add constraint profiles_country_length check (country is null or char_length(country) <= 200);

alter table public.provider_connections
  add constraint provider_connections_api_key_length check (api_key is null or char_length(api_key) <= 1024),
  add constraint provider_connections_last_error_length check (last_error is null or char_length(last_error) <= 2000),
  add constraint provider_connections_profile_size check (athlete_profile is null or octet_length(athlete_profile::text) <= 16384);

-- --- Number of rows per user ---------------------------------------------------

-- Runs once per INSERT statement and counts only the users that statement
-- wrote, so a bulk upsert of 300 rows costs one count per user, not 300.
create or replace function public.enforce_rows_per_user()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  max_rows bigint := tg_argv[0]::bigint;
  over_user uuid;
begin
  execute pg_catalog.format(
    'select t.user_id from %I.%I t where t.user_id in (select distinct n.user_id from new_rows n)
     group by t.user_id having count(*) > $1 limit 1',
    tg_table_schema, tg_table_name
  ) into over_user using max_rows;
  if over_user is not null then
    raise exception 'Too many rows in %: the limit is % per account.', tg_table_name, max_rows
      using errcode = '54000';
  end if;
  return null;
end;
$$;

revoke execute on function public.enforce_rows_per_user() from public, anon, authenticated;

create trigger activities_rows_per_user
  after insert on public.activities
  referencing new table as new_rows
  for each statement execute function public.enforce_rows_per_user('50000');

create trigger wellness_rows_per_user
  after insert on public.wellness
  referencing new table as new_rows
  for each statement execute function public.enforce_rows_per_user('20000');

create trigger calendar_events_rows_per_user
  after insert on public.calendar_events
  referencing new table as new_rows
  for each statement execute function public.enforce_rows_per_user('20000');

create trigger saved_sections_rows_per_user
  after insert on public.saved_sections
  referencing new table as new_rows
  for each statement execute function public.enforce_rows_per_user('1000');
