-- =============================================================================
-- 0014 - Security & performance hardening
--
-- 1. Bounds the remaining user-writable JSONB/text columns (notably
--    saved_sections.efforts added in 0013) so one account cannot bypass 0011.
-- 2. Serializes enforce_rows_per_user() per (table, user_id) with a transaction
--    advisory lock to close the concurrent INSERT TOCTOU race.
-- 3. Truncates OAuth metadata in handle_new_user() to match 0011 length limits,
--    and revokes unused DELETE privilege on profiles.
-- 4. Drops redundant indexes (covered by UNIQUE constraints) and adds `id desc`
--    to idx_activities_user_date so activity pagination uses a pure index scan.
-- =============================================================================

-- --- 1. Remaining column bounds ----------------------------------------------

-- saved_sections_name_length (0011, <= 200) is dropped as redundant: the
-- column's own saved_sections_name_check already bounds name to 1..120.
alter table public.saved_sections
  drop constraint if exists saved_sections_name_length,
  add constraint saved_sections_efforts_size check (octet_length(efforts::text) <= 1048576),
  add constraint saved_sections_sport_valid check (sport in ('ride', 'run', 'other')),
  add constraint saved_sections_source_activity_id_length check (
    source_activity_id is null or char_length(source_activity_id) <= 200
  );

alter table public.activities
  add constraint activities_external_id_length check (char_length(external_id) <= 200),
  add constraint activities_type_length check (type is null or char_length(type) <= 100),
  add constraint activities_start_latlng_size check (start_latlng is null or octet_length(start_latlng::text) <= 256),
  add constraint activities_end_latlng_size check (end_latlng is null or octet_length(end_latlng::text) <= 256);

alter table public.calendar_events
  add constraint calendar_events_external_id_length check (external_id is null or char_length(external_id) <= 200),
  add constraint calendar_events_type_length check (type is null or char_length(type) <= 100),
  add constraint calendar_events_category_length check (category is null or char_length(category) <= 100);

alter table public.profiles
  add constraint profiles_email_length check (email is null or char_length(email) <= 320);

alter table public.provider_connections
  add constraint provider_connections_external_athlete_id_length check (
    external_athlete_id is null or char_length(external_athlete_id) <= 200
  );

-- --- 2. Serialize row-count trigger against concurrent INSERTs ---------------

create or replace function public.enforce_rows_per_user()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  max_rows bigint := tg_argv[0]::bigint;
  uid uuid;
  over_user uuid;
begin
  -- Lock per (table, user_id) in deterministic order so concurrent INSERTs
  -- from the same account cannot both read the old count and bypass the cap.
  for uid in
    select distinct n.user_id from new_rows n order by n.user_id
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext(tg_table_name || ':' || uid::text)
    );
  end loop;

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

-- --- 3. Signup trigger truncation & profiles privilege tightening ------------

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
    pg_catalog.left(new.email, 320),
    pg_catalog.left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'), 200),
    pg_catalog.left(new.raw_user_meta_data ->> 'avatar_url', 2000)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke delete on table public.profiles from authenticated;

-- --- 4. Index cleanup & activity pagination index ----------------------------

-- Redundant with UNIQUE (user_id, provider)
drop index if exists public.idx_provider_connections_user;

-- Redundant with UNIQUE (user_id, date) (Postgres scans B-tree backward)
drop index if exists public.idx_wellness_user_date;

-- Covered by partial unique index uq_provider_connections_strava_athlete
drop index if exists public.idx_provider_connections_athlete;

-- Match ORDER BY start_date_local DESC, id DESC for pure index scan
drop index if exists public.idx_activities_user_date;
create index idx_activities_user_date
  on public.activities (user_id, start_date_local desc, id desc);
