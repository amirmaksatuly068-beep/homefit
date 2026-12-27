-- HomeFit, Stage 7 (scaling). Safe to run again: every statement is idempotent.
-- See docs/scaling.md for why each piece exists.

-- ───────────── Indexes for the queries the app really runs ─────────────
-- The AI journal is read by user + action + time (data export, the owner's error view, limits before Stage 7).
-- This index also covers the old (user_id, created_at) one, which is dropped to keep inserts cheap.
create index if not exists ai_logs_user_action_idx on public.ai_logs (user_id, action, created_at);
drop index if exists public.ai_logs_user_idx;
-- The nightly cleanup deletes by age.
create index if not exists ai_logs_created_idx on public.ai_logs (created_at);
-- video_cache(key) is the primary key already; this one serves the cleanup.
create index if not exists video_cache_updated_idx on public.video_cache (updated_at);

-- ───────────── Daily counters instead of count(*) over the journal ─────────────
-- One row per (UTC day, user, bucket). The row with the all-zero user id is the whole project's total.
-- No foreign key to auth.users on purpose: the project row has no user. Rows are deleted after 2 days.
create table if not exists public.ai_usage (
  day date not null,
  user_id uuid not null,
  bucket text not null,
  count integer not null default 0,
  primary key (day, user_id, bucket)
);
alter table public.ai_usage enable row level security;

/*
 * Takes one request from the user's and the project's daily allowance, atomically.
 * Returns 'ok', 'user_limit' or 'project_limit'. A refused request is not counted (the inner block rolls back).
 * Concurrent calls queue on the row lock of the same counter, so the limit cannot be overshot.
 */
create or replace function public.ai_take(p_user uuid, p_bucket text, p_user_limit integer, p_project_limit integer)
returns text
language plpgsql
set search_path = public
as $$
declare
  d date := (now() at time zone 'utc')::date;
  n integer;
begin
  begin
    insert into public.ai_usage as u (day, user_id, bucket, count) values (d, p_user, p_bucket, 1)
      on conflict (day, user_id, bucket) do update set count = u.count + 1
      returning u.count into n;
    if n > p_user_limit then
      raise exception using errcode = 'P0001', message = 'user_limit';
    end if;
    insert into public.ai_usage as u (day, user_id, bucket, count)
      values (d, '00000000-0000-0000-0000-000000000000', p_bucket, 1)
      on conflict (day, user_id, bucket) do update set count = u.count + 1
      returning u.count into n;
    if n > p_project_limit then
      raise exception using errcode = 'P0001', message = 'project_limit';
    end if;
  exception when sqlstate 'P0001' then
    return sqlerrm;
  end;
  return 'ok';
end;
$$;

-- ───────────── Cache of «Подстроить под меня» answers ─────────────
-- key = sha-256 of what the answer depends on (exercise, reasons, equipment, level, health areas, language).
-- Requests with a personal free-text note are never cached (see techniqueCacheMaterial in logic.ts).
create table if not exists public.ai_cache (
  key text primary key,
  answer jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_cache_created_idx on public.ai_cache (created_at);
alter table public.ai_cache enable row level security;

-- Only the AI server (service role) uses these. No policies: users get nothing.
revoke all on public.ai_usage, public.ai_cache from anon, authenticated;
grant select, insert, update, delete on public.ai_usage, public.ai_cache to service_role;
revoke all on function public.ai_take(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.ai_take(uuid, text, integer, integer) to service_role;

-- ───────────── Nightly cleanup ─────────────
create or replace function public.homefit_cleanup()
returns void
language sql
set search_path = public
as $$
  delete from public.ai_logs where created_at < now() - interval '30 days';
  delete from public.ai_usage where day < (now() at time zone 'utc')::date - 2;
  delete from public.ai_cache where created_at < now() - interval '30 days';
  delete from public.video_cache where updated_at < now() - interval '60 days';
$$;
revoke all on function public.homefit_cleanup() from public, anon, authenticated;

create extension if not exists pg_cron;
-- Every night at 03:17 UTC. Scheduling under the same name replaces the old job.
select cron.schedule('homefit-cleanup', '17 3 * * *', 'select public.homefit_cleanup()');
