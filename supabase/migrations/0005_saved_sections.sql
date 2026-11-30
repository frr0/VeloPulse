-- =============================================================================
-- 0005 - Saved sections
--
-- A stretch of road the user picked on an activity's charts. The app looks it
-- up in the other activities and charts the time of every pass. Only the shape
-- is stored here; the passes are worked out in the app from the streams.
--
-- Run in the Supabase SQL Editor before deploying the app version that uses it.
-- =============================================================================

create table if not exists public.saved_sections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  -- 'ride', 'run' or 'other': passes are looked up in activities of the same kind.
  sport text not null default 'ride',
  -- [[lat, lng], ...], about one point every 25 m.
  points jsonb not null,
  distance_m numeric(10, 1) not null,
  source_activity_id text,
  created_at timestamptz not null default now()
);

alter table public.saved_sections enable row level security;

create policy "Users can view their own saved sections"
  on public.saved_sections for select
  using (auth.uid() = user_id);

create policy "Users can insert their own saved sections"
  on public.saved_sections for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own saved sections"
  on public.saved_sections for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own saved sections"
  on public.saved_sections for delete
  using (auth.uid() = user_id);

create index if not exists idx_saved_sections_user
  on public.saved_sections (user_id, created_at desc);

-- New tables are not exposed to the Data API automatically on this project:
-- without these grants every request is refused before RLS is even checked.
grant select, insert, update, delete on table public.saved_sections to authenticated;
grant select, insert, update, delete on table public.saved_sections to service_role;
