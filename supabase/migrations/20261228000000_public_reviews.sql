-- Public reviews: feedback whose author ticked "show my review to everyone" appears on the reviews page.
-- Safe to run again (the panel re-applies all migrations).
--
-- What is public: stars, text, language, date. Never the user id, platform or version.
-- Only rows with can_quote = true, a non-empty text, and hidden = false (the owner can hide a row).

alter table public.app_feedback add column if not exists hidden boolean not null default false;

create or replace view public.public_reviews
  with (security_barrier = true) as
  select id, rating, message, lang, created_at
  from public.app_feedback
  where can_quote and not hidden and char_length(btrim(message)) >= 3
  order by created_at desc
  limit 100;

revoke all on public.public_reviews from public;
grant select on public.public_reviews to anon, authenticated;

comment on view public.public_reviews is 'Reviews that users agreed to show publicly. No user id. The owner hides one with app_feedback.hidden = true.';
