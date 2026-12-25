-- HomeFit: кэш видео с техникой (YouTube), чтобы не тратить бесплатный лимит YouTube API.
-- Пишет и читает только Edge Function ai-coach (service role). Пользователям доступа нет.

create table if not exists public.video_cache (
  key text primary key,
  videos jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.video_cache enable row level security;
