-- The "next workout" list: exercises queued from suggestions, pulled into the next workout you log,
-- and removed once it is saved. Each row holds one activity in the app's own shape, so no columns to keep in step.
create table workout.planned_activities (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  activity   jsonb not null check (jsonb_typeof(activity) = 'object'),  -- { category, name, sets, reps, weightKg, durationSec, ... }
  created_at timestamptz not null default now()
);

create index planned_activities_user_idx on workout.planned_activities (user_id, created_at);

-- Grants: signed-out visitors get nothing; signed-in users get only what the app uses.
grant select, insert, update, delete on table workout.planned_activities to authenticated;
grant all on table workout.planned_activities to service_role;

alter table workout.planned_activities enable row level security;
create policy "own plan: select" on workout.planned_activities for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own plan: insert" on workout.planned_activities for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "own plan: update" on workout.planned_activities for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own plan: delete" on workout.planned_activities for delete to authenticated
  using (user_id = (select auth.uid()));
