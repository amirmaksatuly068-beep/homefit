-- Stage 4: custom workouts sync between devices.
-- Stored next to the profile as { "updatedAt": ISO time, "items": [...] } (see src/domain/sync.ts).
-- Same row, same Row Level Security policy "own profile": each user reads and writes only their own.
alter table public.profiles add column if not exists templates jsonb;

comment on column public.profiles.templates is 'Custom workouts built by the user: { updatedAt, items[] }. Last write wins.';
