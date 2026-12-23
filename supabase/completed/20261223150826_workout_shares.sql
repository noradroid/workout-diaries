-- Share links. A row makes one workout readable by anyone who has its id (the secret in the link), through
-- shared_workout() only: signed-out visitors still can't read any table. Deleting the row turns the link off.
create table workout.workout_shares (
  id           uuid primary key default gen_random_uuid(),  -- the link's secret; never the workout's own id
  workout_id   uuid not null unique,                        -- one link per workout
  user_id      uuid not null default auth.uid(),
  -- What the owner agreed to show. Null name: shared anonymously.
  display_name text check (char_length(btrim(display_name)) between 1 and 80),
  -- Google profile photos only, so a link can't make visitors' browsers call an arbitrary server.
  photo_url    text check (photo_url ~ '^https://lh[3-6]\.googleusercontent\.com/' and char_length(photo_url) <= 1000),
  show_notes   boolean not null default false,
  created_at   timestamptz not null default now(),
  check (photo_url is null or display_name is not null),
  foreign key (workout_id, user_id) references workout.workouts (id, user_id) on delete cascade
);

create index workout_shares_user_idx on workout.workout_shares (user_id);

-- Column grants: the id always comes from the default, so a client can't pick a guessable link.
grant select, delete on table workout.workout_shares to authenticated;
grant insert (workout_id, display_name, photo_url, show_notes) on table workout.workout_shares to authenticated;
grant update (display_name, photo_url, show_notes) on table workout.workout_shares to authenticated;
grant all on table workout.workout_shares to service_role;

alter table workout.workout_shares enable row level security;
create policy "own shares: select" on workout.workout_shares for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own shares: insert" on workout.workout_shares for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "own shares: update" on workout.workout_shares for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own shares: delete" on workout.workout_shares for delete to authenticated
  using (user_id = (select auth.uid()));

-- What a visitor with the link sees, or null if the link is off or the workout was deleted.
-- Security definer: it reads past RLS, so it lists every field it returns. Left out on purpose: user and workout ids,
-- created_at, and source / source_ref (which holds a run's exact start time). Hidden notes come back empty.
create function workout.shared_workout(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'display_name', s.display_name,
    'photo_url', s.photo_url,
    'workout', jsonb_build_object(
      'date', w.date, 'time_of_day', w.time_of_day, 'duration_sec', w.duration_sec, 'difficulty', w.difficulty,
      'title', w.title, 'notes', case when s.show_notes then w.notes else '' end,
      'workout_activities', coalesce((
        select jsonb_agg(jsonb_build_object(
          'sort_order', a.sort_order, 'category', a.category, 'name', a.name, 'sets', a.sets, 'reps', a.reps,
          'weight_kg', a.weight_kg, 'duration_sec', a.duration_sec, 'distance_km', a.distance_km,
          'target_areas', a.target_areas, 'primary_muscles', a.primary_muscles, 'secondary_muscles', a.secondary_muscles,
          'note', case when s.show_notes then a.note else '' end
        ) order by a.sort_order)
        from workout.workout_activities a where a.workout_id = w.id
      ), '[]'::jsonb)
    )
  )
  from workout.workout_shares s
  join workout.workouts w on w.id = s.workout_id
  where s.id = p_id and w.deleted_at is null;
$$;

revoke all on function workout.shared_workout(uuid) from public;
grant usage on schema workout to anon;
grant execute on function workout.shared_workout(uuid) to anon, authenticated;
