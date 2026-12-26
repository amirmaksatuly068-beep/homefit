-- Stage 5: in-app feedback and anonymous usage statistics.
-- Safe to run again (the panel re-applies all migrations).

-- ── Feedback about the app ────────────────────────────────────────────────
-- Each user writes and reads only their own feedback (Row Level Security).
-- Only the project owner reads all of it (control panel, via the Management API).
-- Deleting the account deletes the feedback too (on delete cascade).
create table if not exists public.app_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  message text not null default '' check (char_length(message) <= 1000),
  can_quote boolean not null default false,
  lang text check (lang in ('ru', 'en')),
  platform text check (platform in ('web', 'android', 'ios')),
  app_version text check (char_length(app_version) <= 20),
  created_at timestamptz not null default now()
);
create index if not exists app_feedback_user_idx on public.app_feedback (user_id, created_at);
alter table public.app_feedback enable row level security;

drop policy if exists "insert own feedback" on public.app_feedback;
create policy "insert own feedback" on public.app_feedback
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "read own feedback" on public.app_feedback;
create policy "read own feedback" on public.app_feedback
  for select to authenticated using (user_id = auth.uid());

-- At most 5 feedback messages per user per day (spam protection)
create or replace function public.app_feedback_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.app_feedback
      where user_id = new.user_id and created_at > now() - interval '1 day') >= 5 then
    raise exception 'feedback_limit' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists app_feedback_limit on public.app_feedback;
create trigger app_feedback_limit before insert on public.app_feedback
  for each row execute function public.app_feedback_limit();

grant select, insert on public.app_feedback to authenticated;
grant select, insert, update, delete on public.app_feedback to service_role;

-- ── Anonymous usage statistics ────────────────────────────────────────────
-- No account id, name, email, questionnaire, health data or IP: only a random device number,
-- the event name and the platform. Write-only for the site: nobody can read it back through the API.
create table if not exists public.events (
  id bigint generated always as identity primary key,
  anon_id uuid not null,
  name text not null check (name in ('app_open', 'onboarding_done', 'workout_started', 'workout_finished', 'ai_applied', 'feedback_sent')),
  platform text check (platform in ('web', 'android', 'ios')),
  created_at timestamptz not null default now()
);
create index if not exists events_name_time_idx on public.events (name, created_at);
alter table public.events enable row level security;

drop policy if exists "anyone can add events" on public.events;
create policy "anyone can add events" on public.events
  for insert to anon, authenticated with check (created_at > now() - interval '1 minute' and created_at < now() + interval '1 minute');

grant usage on schema public to anon;
grant insert on public.events to anon, authenticated;
grant select, insert, delete on public.events to service_role;

comment on table public.app_feedback is 'Feedback from users about the app (stars, text, permission to quote anonymously).';
comment on table public.events is 'Anonymous usage events for the funnel (docs/metrics.md). No personal data.';
