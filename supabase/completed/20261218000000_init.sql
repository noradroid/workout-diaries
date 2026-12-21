-- workout diaries: schema, in its own `workout` schema (nothing in public).
-- A workout is a session (date, time of day, how it felt); what was done lives in workout.workout_activities,
-- one row per activity, all sharing the same columns whatever the category:
--   running     name 'Run',            distance_km + duration_sec
--   resistance  name 'Shoulder press', sets + reps (or duration_sec for holds) + weight_kg
--   pilates     name 'Pilates',        duration_sec + target_areas
-- So one workout can mix types. Each activity also records the muscles it trains (src/lib/muscles.ts).
-- Enum-like values (category, time_of_day, source) are plain text with check constraints; they mirror src/lib/types.ts.

create schema workout;
grant usage on schema workout to authenticated, service_role;

create table workout.workouts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date          date not null,                 -- local calendar date of the workout
  time_of_day   text not null default '' check (time_of_day in ('', 'morning', 'afternoon', 'evening')),
  duration_sec  integer check (duration_sec >= 0),
  difficulty    smallint check (difficulty between 1 and 10),
  title         text not null default '' check (char_length(title) <= 200),
  notes         text not null default '' check (char_length(notes) <= 10000),
  -- where the record came from
  source        text not null default 'manual' check (source in ('manual', 'gpx', 'tcx')),
  source_ref    text,                          -- e.g. gpx:<start time>, used to skip duplicate imports
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  unique (id, user_id)                         -- target of workout_activities' (workout_id, user_id) foreign key
);

create index workouts_user_id_idx on workout.workouts (user_id);
create index workouts_user_date_idx on workout.workouts (user_id, date desc) where deleted_at is null;
create unique index workouts_user_source_ref_idx on workout.workouts (user_id, source_ref)
  where source_ref is not null and deleted_at is null;

create table workout.workout_activities (
  id                uuid primary key default gen_random_uuid(),
  workout_id        uuid not null,
  user_id           uuid not null default auth.uid(),  -- copy of the workout's owner, so RLS needs no join
  sort_order        integer not null,                  -- 0-based order of the activity within its workout
  category          text not null check (category in ('running', 'resistance', 'pilates')),
  name              text not null check (char_length(btrim(name)) between 1 and 200),
  sets              integer check (sets >= 0),
  reps              integer check (reps >= 0),         -- per set
  weight_kg         numeric(6, 2) check (weight_kg >= 0),   -- total load, e.g. 2 x 3kg dumbbells = 6
  duration_sec      integer check (duration_sec >= 0),      -- run time, hold time per set, or session length
  distance_km       numeric(7, 3) check (distance_km >= 0),
  target_areas      text[] not null default '{}',
  -- Muscles trained. Primary counts 1 per set, secondary 0.5. Empty means "not set": the app guesses from the name.
  primary_muscles   text[] not null default '{}',
  secondary_muscles text[] not null default '{}',
  note              text not null default '' check (char_length(note) <= 1000),
  created_at        timestamptz not null default now(),
  -- An activity always has the same owner as its workout.
  foreign key (workout_id, user_id) references workout.workouts (id, user_id) on delete cascade
);

create index workout_activities_workout_idx on workout.workout_activities (workout_id, user_id, sort_order);

-- Grants: signed-out visitors get nothing; signed-in users get only what the app uses.
-- No delete on workouts: deletes are soft (deleted_at).
grant select, insert, update on table workout.workouts to authenticated;
grant select, insert, delete on table workout.workout_activities to authenticated;
grant all on table workout.workouts, workout.workout_activities to service_role;

-- Row level security: every row belongs to exactly one user. auth.uid() is evaluated once per statement.
alter table workout.workouts enable row level security;
alter table workout.workout_activities enable row level security;

create policy "own workouts: select" on workout.workouts for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own workouts: insert" on workout.workouts for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "own workouts: update" on workout.workouts for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own activities: select" on workout.workout_activities for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own activities: insert" on workout.workout_activities for insert to authenticated
  with check (user_id = (select auth.uid()));  -- the (workout_id, user_id) foreign key ties it to one of the user's workouts
create policy "own activities: delete" on workout.workout_activities for delete to authenticated
  using (user_id = (select auth.uid()));

-- Save a workout and replace its activities in one transaction.
-- p: { id?, date, time_of_day, duration_sec, difficulty, title, notes, source, source_ref,
--      activities: [{ category, name, sets, reps, weight_kg, duration_sec, distance_km, target_areas[],
--                     primary_muscles[], secondary_muscles[], note }] }
-- Integer fields are rounded; activities with blank names are skipped.
create function workout.save_workout(p jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  wid uuid := coalesce(nullif(p->>'id', '')::uuid, gen_random_uuid());
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  insert into workout.workouts (id, user_id, date, time_of_day, duration_sec, difficulty, title, notes, source, source_ref)
  values (
    wid, uid, (p->>'date')::date, coalesce(p->>'time_of_day', ''),
    round((p->>'duration_sec')::numeric)::integer, round((p->>'difficulty')::numeric)::smallint,
    coalesce(p->>'title', ''), coalesce(p->>'notes', ''),
    coalesce(p->>'source', 'manual'), nullif(p->>'source_ref', '')
  )
  on conflict (id) do update set
    date = excluded.date, time_of_day = excluded.time_of_day,
    duration_sec = excluded.duration_sec, difficulty = excluded.difficulty,
    title = excluded.title, notes = excluded.notes,
    source = excluded.source, source_ref = excluded.source_ref,
    updated_at = now()
  where workouts.user_id = uid and workouts.deleted_at is null;

  if not found then
    raise exception 'workout % not found', wid using errcode = 'P0002';
  end if;

  delete from workout.workout_activities where workout_id = wid;

  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, sets, reps, weight_kg,
                                          duration_sec, distance_km, target_areas, primary_muscles, secondary_muscles, note)
  select wid, uid, (row_number() over (order by a.ord) - 1)::integer,
         a.val->>'category', btrim(a.val->>'name'),
         round((a.val->>'sets')::numeric)::integer, round((a.val->>'reps')::numeric)::integer,
         (a.val->>'weight_kg')::numeric,
         round((a.val->>'duration_sec')::numeric)::integer, (a.val->>'distance_km')::numeric,
         coalesce(array(select jsonb_array_elements_text(coalesce(a.val->'target_areas', '[]'::jsonb))), '{}'),
         coalesce(array(select jsonb_array_elements_text(coalesce(a.val->'primary_muscles', '[]'::jsonb))), '{}'),
         coalesce(array(select jsonb_array_elements_text(coalesce(a.val->'secondary_muscles', '[]'::jsonb))), '{}'),
         coalesce(btrim(a.val->>'note'), '')
  from jsonb_array_elements(coalesce(p->'activities', '[]'::jsonb)) with ordinality as a(val, ord)
  where coalesce(btrim(a.val->>'name'), '') <> '';

  return wid;
end;
$$;

revoke all on function workout.save_workout(jsonb) from public, anon;
grant execute on function workout.save_workout(jsonb) to authenticated;
