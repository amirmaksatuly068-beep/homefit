-- HomeFit: Row Level Security test.
-- Two fake users (A and B) are created, each writes data, and we check that nobody can
-- read, change or forge another user's rows. Runs as one DO block and ALWAYS ends with an
-- exception, so every change is rolled back and the database is left untouched:
--   RLS_TEST_OK: <n> checks   → all good
--   RLS_TEST_FAIL: <reason>   → a hole in the protection
-- Run: Control panel → «Проверить защиту данных» (Supabase Management API, database/query).
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  n int;
  checks int := 0;
  blocked boolean;
begin
  -- setup as the admin (owner) role
  insert into auth.users (id, aud, role) values (a, 'authenticated', 'authenticated'), (b, 'authenticated', 'authenticated');
  insert into public.ai_logs (user_id, action) values (a, 'rls-test');
  insert into public.video_cache (key) values ('rls-test-' || a);
  insert into public.ai_usage (day, user_id, bucket, count) values (current_date, a, 'rls-test', 1);
  insert into public.ai_cache (key, answer) values ('rls-test-' || a, '{}');

  -- ── user A writes own data ──
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.profiles (user_id, data) values (a, '{"name":"A"}');
  insert into public.workout_logs (id, user_id, data) values ('rls-a-1', a, '{}');
  select count(*) into n from public.ai_logs where user_id = a;
  if n <> 1 then raise exception 'RLS_TEST_FAIL: A cannot read own ai_logs (%)', n; end if;
  checks := checks + 1;

  -- A must not create rows in B's name
  blocked := false;
  begin
    insert into public.profiles (user_id, data) values (b, '{"forged":true}');
  exception when others then blocked := true;
  end;
  if not blocked then raise exception 'RLS_TEST_FAIL: A created a profile for B'; end if;
  checks := checks + 1;

  blocked := false;
  begin
    insert into public.workout_logs (id, user_id, data) values ('rls-forged', b, '{}');
  exception when others then blocked := true;
  end;
  if not blocked then raise exception 'RLS_TEST_FAIL: A created a workout log for B'; end if;
  checks := checks + 1;

  -- users must not write the AI journal (only the server does) nor the video cache
  blocked := false;
  begin
    insert into public.ai_logs (user_id, action) values (a, 'forged');
  exception when others then blocked := true;
  end;
  if not blocked then raise exception 'RLS_TEST_FAIL: a user wrote ai_logs'; end if;
  checks := checks + 1;

  blocked := false;
  begin
    select count(*) into n from public.video_cache;
    if n = 0 then blocked := true; end if;
  exception when others then blocked := true;
  end;
  if not blocked then raise exception 'RLS_TEST_FAIL: a user can read video_cache'; end if;
  checks := checks + 1;

  -- daily counters and the technique cache belong to the server only
  blocked := false;
  begin
    select count(*) into n from public.ai_usage;
    if n = 0 then blocked := true; end if;
  exception when others then blocked := true;
  end;
  if not blocked then raise exception 'RLS_TEST_FAIL: a user can read ai_usage'; end if;
  checks := checks + 1;

  blocked := false;
  begin
    select count(*) into n from public.ai_cache;
    if n = 0 then blocked := true; end if;
  exception when others then blocked := true;
  end;
  if not blocked then raise exception 'RLS_TEST_FAIL: a user can read ai_cache'; end if;
  checks := checks + 1;

  -- a user must not call the limit function (could use up the project budget or other people's limits)
  blocked := false;
  begin
    perform public.ai_take(b, 'ai', 1000, 1000);
  exception when others then blocked := true;
  end;
  if not blocked then raise exception 'RLS_TEST_FAIL: a user can call ai_take'; end if;
  checks := checks + 1;

  -- feedback: own row yes, in B's name no
  insert into public.app_feedback (user_id, rating, message) values (a, 5, 'rls-test');
  blocked := false;
  begin
    insert into public.app_feedback (user_id, rating, message) values (b, 1, 'forged');
  exception when others then blocked := true;
  end;
  if not blocked then raise exception 'RLS_TEST_FAIL: A wrote feedback in B''s name'; end if;
  checks := checks + 1;

  -- public reviews: one the author agreed to show, one private
  insert into public.app_feedback (user_id, rating, message, can_quote) values (a, 5, 'rls-public-A', true);
  insert into public.app_feedback (user_id, rating, message, can_quote) values (a, 2, 'rls-private-A', false);

  -- statistics: write yes, read back no (not even own events)
  insert into public.events (anon_id, name, platform) values (gen_random_uuid(), 'app_open', 'web');
  blocked := false;
  begin
    select count(*) into n from public.events;
    if n = 0 then blocked := true; end if;
  exception when others then blocked := true;
  end;
  if not blocked then raise exception 'RLS_TEST_FAIL: a user can read usage events'; end if;
  checks := checks + 1;

  -- ── user B ──
  set local role postgres;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into n from public.profiles where user_id = a;
  if n <> 0 then raise exception 'RLS_TEST_FAIL: B sees A''s profile'; end if;
  checks := checks + 1;

  select count(*) into n from public.workout_logs where user_id = a;
  if n <> 0 then raise exception 'RLS_TEST_FAIL: B sees A''s workouts'; end if;
  checks := checks + 1;

  select count(*) into n from public.ai_logs where user_id = a;
  if n <> 0 then raise exception 'RLS_TEST_FAIL: B sees A''s AI journal'; end if;
  checks := checks + 1;

  update public.profiles set data = '{"hacked":true}' where user_id = a;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS_TEST_FAIL: B changed A''s profile'; end if;
  checks := checks + 1;

  delete from public.workout_logs where user_id = a;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS_TEST_FAIL: B deleted A''s workouts'; end if;
  checks := checks + 1;

  select count(*) into n from public.app_feedback where user_id = a;
  if n <> 0 then raise exception 'RLS_TEST_FAIL: B sees A''s feedback'; end if;
  checks := checks + 1;

  -- ── not signed in at all (anon) ──
  set local role postgres;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  blocked := false;
  begin
    select count(*) into n from public.profiles;
    if n = 0 then blocked := true; end if;
  exception when others then blocked := true;
  end;
  if not blocked then raise exception 'RLS_TEST_FAIL: anonymous visitor can read profiles'; end if;
  checks := checks + 1;

  blocked := false;
  begin
    insert into public.app_feedback (user_id, rating) values (a, 1);
  exception when others then blocked := true;
  end;
  if not blocked then raise exception 'RLS_TEST_FAIL: anonymous visitor wrote feedback'; end if;
  checks := checks + 1;

  -- anyone may read the public reviews, but only the ones their authors agreed to show
  select count(*) into n from public.public_reviews where message = 'rls-public-A';
  if n <> 1 then raise exception 'RLS_TEST_FAIL: a public review is not visible (%)', n; end if;
  checks := checks + 1;
  select count(*) into n from public.public_reviews where message = 'rls-private-A';
  if n <> 0 then raise exception 'RLS_TEST_FAIL: a private review is visible to everyone'; end if;
  checks := checks + 1;
  blocked := false;
  begin
    perform user_id from public.public_reviews limit 1;
  exception when others then blocked := true;
  end;
  if not blocked then raise exception 'RLS_TEST_FAIL: public reviews expose the user id'; end if;
  checks := checks + 1;
  blocked := false;
  begin
    select count(*) into n from public.app_feedback;
  exception when others then blocked := true;
  end;
  if not blocked and n <> 0 then raise exception 'RLS_TEST_FAIL: anonymous visitor reads the feedback table'; end if;
  checks := checks + 1;

  insert into public.events (anon_id, name) values (gen_random_uuid(), 'app_open'); -- allowed: anonymous statistics
  blocked := false;
  begin
    select count(*) into n from public.events;
    if n = 0 then blocked := true; end if;
  exception when others then blocked := true;
  end;
  if not blocked then raise exception 'RLS_TEST_FAIL: anonymous visitor can read usage events'; end if;
  checks := checks + 1;

  -- ── A still sees exactly own data after B's attempts ──
  set local role postgres;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.profiles where data->>'name' = 'A';
  if n <> 1 then raise exception 'RLS_TEST_FAIL: A''s profile was changed (%)', n; end if;
  select count(*) into n from public.workout_logs;
  if n <> 1 then raise exception 'RLS_TEST_FAIL: A sees % workout rows instead of 1', n; end if;
  checks := checks + 1;

  -- ── daily limits (as the server): a refused request is not counted ──
  set local role postgres;
  if public.ai_take(a, 'rls-limit', 2, 3) <> 'ok' or public.ai_take(a, 'rls-limit', 2, 3) <> 'ok' then
    raise exception 'RLS_TEST_FAIL: ai_take refused a request under the limit';
  end if;
  if public.ai_take(a, 'rls-limit', 2, 3) <> 'user_limit' then raise exception 'RLS_TEST_FAIL: user limit not enforced'; end if;
  select u.count into n from public.ai_usage u where u.user_id = a and u.bucket = 'rls-limit';
  if n <> 2 then raise exception 'RLS_TEST_FAIL: a refused request was counted (%)', n; end if;
  checks := checks + 1;
  if public.ai_take(b, 'rls-limit', 10, 3) <> 'ok' then raise exception 'RLS_TEST_FAIL: project budget refused too early'; end if;
  if public.ai_take(b, 'rls-limit', 10, 3) <> 'project_limit' then raise exception 'RLS_TEST_FAIL: project budget not enforced'; end if;
  select u.count into n from public.ai_usage u where u.user_id = b and u.bucket = 'rls-limit';
  if n <> 1 then raise exception 'RLS_TEST_FAIL: a request over the project budget was counted for the user (%)', n; end if;
  checks := checks + 1;

  raise exception 'RLS_TEST_OK: % checks', checks;
end $$;
