-- Row level security: auth.uid() evaluated once per query instead of once per row.
--
-- Written as `(select auth.uid())`, Postgres runs the call once as an init plan
-- and compares every row with the result; the bare call runs again for each row
-- it checks. The rules themselves do not change: same names, same commands, same
-- conditions (Supabase advisor lint 0003_auth_rls_initplan).

-- profiles
alter policy "Users can view their own profile" on public.profiles
  using ((select auth.uid()) = id);
alter policy "Users can insert their own profile" on public.profiles
  with check ((select auth.uid()) = id);
alter policy "Users can update their own profile" on public.profiles
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- activities
alter policy "Users can view their own activities" on public.activities
  using ((select auth.uid()) = user_id);
alter policy "Users can insert their own activities" on public.activities
  with check ((select auth.uid()) = user_id);
alter policy "Users can update their own activities" on public.activities
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
alter policy "Users can delete their own activities" on public.activities
  using ((select auth.uid()) = user_id);

-- calendar_events
alter policy "Users can view their own calendar events" on public.calendar_events
  using ((select auth.uid()) = user_id);
alter policy "Users can insert their own calendar events" on public.calendar_events
  with check ((select auth.uid()) = user_id);
alter policy "Users can update their own calendar events" on public.calendar_events
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
alter policy "Users can delete their own calendar events" on public.calendar_events
  using ((select auth.uid()) = user_id);

-- power_curves
alter policy "Users can view their own power curves" on public.power_curves
  using ((select auth.uid()) = user_id);
alter policy "Users can insert their own power curves" on public.power_curves
  with check ((select auth.uid()) = user_id);
alter policy "Users can update their own power curves" on public.power_curves
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
alter policy "Users can delete their own power curves" on public.power_curves
  using ((select auth.uid()) = user_id);

-- wellness
alter policy "Users can view their own wellness" on public.wellness
  using ((select auth.uid()) = user_id);
alter policy "Users can insert their own wellness" on public.wellness
  with check ((select auth.uid()) = user_id);
alter policy "Users can update their own wellness" on public.wellness
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
alter policy "Users can delete their own wellness" on public.wellness
  using ((select auth.uid()) = user_id);

-- saved_sections
alter policy "Users can view their own saved sections" on public.saved_sections
  using ((select auth.uid()) = user_id);
alter policy "Users can insert their own saved sections" on public.saved_sections
  with check ((select auth.uid()) = user_id);
alter policy "Users can update their own saved sections" on public.saved_sections
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
alter policy "Users can delete their own saved sections" on public.saved_sections
  using ((select auth.uid()) = user_id);

-- provider_connections (Strava rows stay writable only by the Worker)
alter policy "Users can view their own provider connections" on public.provider_connections
  using ((select auth.uid()) = user_id);
alter policy "Users can insert their own non-OAuth provider connections" on public.provider_connections
  with check ((select auth.uid()) = user_id and provider <> 'strava');
alter policy "Users can update their own non-OAuth provider connections" on public.provider_connections
  using ((select auth.uid()) = user_id and provider <> 'strava')
  with check ((select auth.uid()) = user_id and provider <> 'strava');
alter policy "Users can delete their own non-OAuth provider connections" on public.provider_connections
  using ((select auth.uid()) = user_id and provider <> 'strava');
