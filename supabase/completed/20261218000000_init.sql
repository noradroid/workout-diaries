-- workout diaries: initial schema, in its own `workout` schema (nothing in public).
-- Enum-like values (type, time_of_day, source) are plain text with check constraints; they mirror src/lib/types.ts.

create schema workout;
grant usage on schema workout to authenticated, service_role;

create table workout.workouts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type          text not null check (type in ('running', 'resistance', 'pilates')),
  date          date not null,                 -- local calendar date of the workout
  time_of_day   text not null default '' check (time_of_day in ('', 'morning', 'afternoon', 'evening')),
  duration_min  integer check (duration_min >= 0),
  difficulty    smallint check (difficulty between 1 and 10),
  title         text not null default '' check (char_length(title) <= 200),
  notes         text not null default '' check (char_length(notes) <= 10000),
  -- running
  distance_km   numeric(7, 3) check (distance_km >= 0),
  time_sec      integer check (time_sec >= 0),
  -- pilates
  pilates_areas text[] not null default '{}',
  -- where the record came from
  source        text not null default 'manual' check (source in ('manual', 'gpx', 'tcx')),
  source_ref    text,                          -- e.g. gpx:<start time>, used to skip duplicate imports
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  unique (id, user_id)                         -- target of workout_exercises' (workout_id, user_id) foreign key
);

create index workouts_user_id_idx on workout.workouts (user_id);
create index workouts_user_date_idx on workout.workouts (user_id, date desc) where deleted_at is null;
create unique index workouts_user_source_ref_idx on workout.workouts (user_id, source_ref)
  where source_ref is not null and deleted_at is null;

create table workout.workout_exercises (
  id           uuid primary key default gen_random_uuid(),
  workout_id   uuid not null,
  user_id      uuid not null default auth.uid(),  -- copy of the workout's owner, so RLS needs no join
  sort_order   integer not null,                  -- 0-based order of the exercise within its workout
  name         text not null check (char_length(btrim(name)) between 1 and 200),
  sets         integer check (sets >= 0),
  reps         integer check (reps >= 0),
  duration_sec integer check (duration_sec >= 0),
  weight_kg    numeric(6, 2) check (weight_kg >= 0),   -- total load, e.g. 2 x 3kg dumbbells = 6
  note         text not null default '' check (char_length(note) <= 1000),
  created_at   timestamptz not null default now(),
  -- An exercise always has the same owner as its workout.
  foreign key (workout_id, user_id) references workout.workouts (id, user_id) on delete cascade
);

create index workout_exercises_workout_idx on workout.workout_exercises (workout_id, user_id, sort_order);

-- Grants: signed-out visitors get nothing; signed-in users get only what the app uses.
-- No delete on workouts: deletes are soft (deleted_at).
grant select, insert, update on table workout.workouts to authenticated;
grant select, insert, delete on table workout.workout_exercises to authenticated;
grant all on table workout.workouts, workout.workout_exercises to service_role;

-- Row level security: every row belongs to exactly one user. auth.uid() is evaluated once per statement.
alter table workout.workouts enable row level security;
alter table workout.workout_exercises enable row level security;

create policy "own workouts: select" on workout.workouts for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own workouts: insert" on workout.workouts for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "own workouts: update" on workout.workouts for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own exercises: select" on workout.workout_exercises for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own exercises: insert" on workout.workout_exercises for insert to authenticated
  with check (user_id = (select auth.uid()));  -- the (workout_id, user_id) foreign key ties it to one of the user's workouts
create policy "own exercises: delete" on workout.workout_exercises for delete to authenticated
  using (user_id = (select auth.uid()));

-- Save a workout and its exercises in one transaction.
-- p: { id?, type, date, time_of_day, duration_min, difficulty, title, notes,
--      distance_km, time_sec, pilates_areas[], source, source_ref, exercises: [{name, sets, reps, duration_sec, weight_kg, note}] }
-- Integer fields are rounded; exercises with blank names are skipped.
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

  insert into workout.workouts (id, user_id, type, date, time_of_day, duration_min, difficulty, title, notes,
                                distance_km, time_sec, pilates_areas, source, source_ref)
  values (
    wid, uid, p->>'type', (p->>'date')::date, coalesce(p->>'time_of_day', ''),
    round((p->>'duration_min')::numeric)::integer, round((p->>'difficulty')::numeric)::smallint,
    coalesce(p->>'title', ''), coalesce(p->>'notes', ''),
    (p->>'distance_km')::numeric, round((p->>'time_sec')::numeric)::integer,
    coalesce(array(select jsonb_array_elements_text(coalesce(p->'pilates_areas', '[]'::jsonb))), '{}'),
    coalesce(p->>'source', 'manual'), nullif(p->>'source_ref', '')
  )
  on conflict (id) do update set
    type = excluded.type, date = excluded.date, time_of_day = excluded.time_of_day,
    duration_min = excluded.duration_min, difficulty = excluded.difficulty,
    title = excluded.title, notes = excluded.notes,
    distance_km = excluded.distance_km, time_sec = excluded.time_sec,
    pilates_areas = excluded.pilates_areas, source = excluded.source, source_ref = excluded.source_ref,
    updated_at = now()
  where workouts.user_id = uid and workouts.deleted_at is null;

  if not found then
    raise exception 'workout % not found', wid using errcode = 'P0002';
  end if;

  delete from workout.workout_exercises where workout_id = wid;

  insert into workout.workout_exercises (workout_id, user_id, sort_order, name, sets, reps, duration_sec, weight_kg, note)
  select wid, uid, (row_number() over (order by e.ord) - 1)::integer,
         btrim(e.val->>'name'),
         round((e.val->>'sets')::numeric)::integer, round((e.val->>'reps')::numeric)::integer,
         round((e.val->>'duration_sec')::numeric)::integer, (e.val->>'weight_kg')::numeric,
         coalesce(btrim(e.val->>'note'), '')
  from jsonb_array_elements(coalesce(p->'exercises', '[]'::jsonb)) with ordinality as e(val, ord)
  where coalesce(btrim(e.val->>'name'), '') <> '';

  return wid;
end;
$$;

revoke all on function workout.save_workout(jsonb) from public, anon;
grant execute on function workout.save_workout(jsonb) to authenticated;
