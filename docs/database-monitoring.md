# Database space (Supabase Free)

Limits of the free plan: 500 MB of database and 5 GB of egress per month.
Run these in the Supabase **SQL Editor**.

```sql
-- Whole database
select pg_size_pretty(pg_database_size(current_database()));

-- Per table, largest first (indexes and TOAST included)
select relname, pg_size_pretty(pg_total_relation_size(relid))
from pg_catalog.pg_statio_user_tables
order by pg_total_relation_size(relid) desc;

-- Average activity space per user, in KB
select count(*) as users,
       pg_total_relation_size('public.activities') / greatest(count(*),1) / 1024 as kb_per_user
from public.profiles;

-- Rows still carrying streams (should stay 0)
select count(*) from public.activities where raw_data ? 'velopulse_streams';
```

Egress is not visible from SQL: see **Dashboard -> Reports / Usage**.

Activity streams live in the R2 bucket `veloberg-streams` (Cloudflare dashboard
-> R2), one gzipped object per activity under `streams/{userId}/{provider}/`.
If the last query is not 0, an app version older than the R2 change is still
writing streams: run `scripts/migrate-streams-to-r2.ts` again.
