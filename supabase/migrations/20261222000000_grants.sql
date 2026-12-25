-- Новые проекты Supabase не выдают права на таблицы автоматически.
-- Без этого сайт получает «permission denied for table profiles» (403).
-- Строки по-прежнему защищены Row Level Security: каждый видит только свои данные.

grant usage on schema public to authenticated, service_role;

-- Пользователь сайта (вход анонимный или по почте)
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.workout_logs to authenticated;
grant select on public.ai_logs to authenticated;

-- Сервер ИИ-тренера (Edge Function работает как service_role): журнал, лимиты, кэш видео
grant select, insert, update, delete on public.profiles, public.workout_logs, public.ai_logs, public.video_cache to service_role;
grant usage, select on all sequences in schema public to service_role;
