-- HomeFit: начальная схема.
-- Данные хранятся как jsonb (структуры описаны в src/domain/types.ts) — проще развивать MVP.
-- Row Level Security: каждый пользователь видит только свои данные.

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.workout_logs (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists workout_logs_user_idx on public.workout_logs (user_id, created_at);

create table if not exists public.ai_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null,
  ok boolean not null default true,
  request jsonb,
  response jsonb,
  created_at timestamptz not null default now()
);
create index if not exists ai_logs_user_idx on public.ai_logs (user_id, created_at);

alter table public.profiles enable row level security;
alter table public.workout_logs enable row level security;
alter table public.ai_logs enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own logs" on public.workout_logs;
create policy "own logs" on public.workout_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ai_logs пишет только Edge Function (service role); пользователь может лишь читать свои.
drop policy if exists "read own ai logs" on public.ai_logs;
create policy "read own ai logs" on public.ai_logs
  for select using (auth.uid() = user_id);
