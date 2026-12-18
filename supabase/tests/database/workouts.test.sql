-- Workouts, exercises, RLS and save_workout()
begin;
select plan(51);

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.act_as(p_user uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $f$;
create function tests.as_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
end $f$;
create function tests.reset() returns void language plpgsql as $f$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $f$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');

-- schema
select has_table('workout', 'workouts', 'workouts table exists');
select has_table('workout', 'workout_exercises', 'workout_exercises table exists');
select ok((select relrowsecurity from pg_class where oid = 'workout.workouts'::regclass), 'RLS on workouts');
select ok((select relrowsecurity from pg_class where oid = 'workout.workout_exercises'::regclass), 'RLS on workout_exercises');
select function_privs_are('workout', 'save_workout', array['jsonb'], 'anon', array[]::text[], 'anon cannot execute save_workout');
select function_privs_are('workout', 'save_workout', array['jsonb'], 'authenticated', array['EXECUTE'], 'authenticated can execute save_workout');
select table_privs_are('workout', 'workouts', 'anon', array[]::text[], 'anon has no table privileges on workouts');
select table_privs_are('workout', 'workout_exercises', 'anon', array[]::text[], 'anon has no table privileges on workout_exercises');

select has_column('workout', 'workout_exercises', 'sort_order', 'exercises have sort_order');
select hasnt_column('workout', 'workout_exercises', 'position', 'old position column is gone');
select fk_ok('workout', 'workout_exercises', array['workout_id', 'user_id'], 'workout', 'workouts', array['id', 'user_id'],
  'exercise (workout_id, user_id) references workout (id, user_id)');

-- save_workout: create a resistance workout
select tests.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$select workout.save_workout('{
  "id": "10000000-0000-0000-0000-000000000001", "type": "resistance", "date": "2026-12-14", "time_of_day": "evening",
  "duration_min": 45.4, "difficulty": 3, "title": "  ", "notes": "good",
  "source": "manual",
  "exercises": [
    {"name": "Bicep curl", "sets": 3, "reps": 16, "weight_kg": 3, "note": ""},
    {"name": "   ", "sets": 1},
    {"name": " Plank ", "sets": 2, "duration_sec": 70.6, "note": " bodyweight "}
  ]}'::jsonb)$$, 'user A saves a resistance workout');
select is((select duration_min from workout.workouts where id = '10000000-0000-0000-0000-000000000001'), 45, 'decimal duration is rounded');
select is((select user_id from workout.workouts where id = '10000000-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-00000000000a'::uuid, 'owner comes from the session');
select is((select count(*)::int from workout.workout_exercises where workout_id = '10000000-0000-0000-0000-000000000001'), 2,
  'blank exercise names are skipped');
select results_eq($$select sort_order, name, duration_sec, note from workout.workout_exercises
  where workout_id = '10000000-0000-0000-0000-000000000001' order by sort_order$$,
  $$values (0, 'Bicep curl', null::int, ''), (1, 'Plank', 71, 'bodyweight')$$,
  'exercises keep order and are trimmed/rounded');

-- update replaces exercises
select lives_ok($$select workout.save_workout('{
  "id": "10000000-0000-0000-0000-000000000001", "type": "resistance", "date": "2026-12-15",
  "exercises": [{"name": "Squat", "sets": 3, "reps": 12}]}'::jsonb)$$, 'user A updates the workout');
select is((select count(*)::int from workout.workout_exercises where workout_id = '10000000-0000-0000-0000-000000000001'), 1,
  'update replaces exercises');
select is((select date from workout.workouts where id = '10000000-0000-0000-0000-000000000001'), '2026-12-15'::date, 'update changes the date');
select ok((select updated_at >= created_at from workout.workouts where id = '10000000-0000-0000-0000-000000000001'), 'updated_at set');

-- running + pilates
select lives_ok($$select workout.save_workout('{"type": "running", "date": "2026-12-16", "distance_km": 5.25, "time_sec": 1800,
  "source": "gpx", "source_ref": "gpx:2026-12-16T07:00:00.000Z"}'::jsonb)$$, 'user A saves a run');
select throws_ok($$select workout.save_workout('{"type": "running", "date": "2026-12-16", "distance_km": 5.25,
  "source": "gpx", "source_ref": "gpx:2026-12-16T07:00:00.000Z"}'::jsonb)$$, '23505', null, 'duplicate import is rejected');
select lives_ok($$select workout.save_workout('{"type": "pilates", "date": "2026-12-17", "pilates_areas": ["Core", "Glutes"]}'::jsonb)$$,
  'user A saves pilates');
select is((select pilates_areas from workout.workouts where type = 'pilates'), array['Core', 'Glutes'], 'pilates areas stored');

-- validation
select throws_ok($$select workout.save_workout('{"type": "yoga", "date": "2026-12-17"}'::jsonb)$$, '23514', null, 'unknown type rejected');
select throws_ok($$select workout.save_workout('{"type": "running", "date": "2026-12-17", "difficulty": 11}'::jsonb)$$, '23514', null, 'difficulty above 10 rejected');
select throws_ok($$select workout.save_workout('{"type": "running", "date": "2026-12-17", "difficulty": 0}'::jsonb)$$, '23514', null, 'difficulty below 1 rejected');
select lives_ok($$select workout.save_workout('{"type": "running", "date": "2026-12-17", "distance_km": 1, "difficulty": 10}'::jsonb)$$, 'difficulty 10 accepted');
select throws_ok($$select workout.save_workout('{"type": "running", "date": "2026-12-17", "distance_km": -1}'::jsonb)$$, '23514', null, 'negative distance rejected');
select throws_ok($$select workout.save_workout('{"type": "running", "date": "2026-12-17", "time_of_day": "night"}'::jsonb)$$, '23514', null, 'unknown time of day rejected');
select throws_ok($$select workout.save_workout('{"type": "resistance", "date": "2026-12-17", "exercises": [{"name": "x", "reps": -3}]}'::jsonb)$$,
  '23514', null, 'negative reps rejected');
select throws_ok($$select workout.save_workout('{"type": "running"}'::jsonb)$$, '23502', null, 'missing date rejected');

-- isolation: user B
select tests.reset();
select tests.act_as('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from workout.workouts), 0, 'user B sees no workouts of user A');
select is((select count(*)::int from workout.workout_exercises), 0, 'user B sees no exercises of user A');
select throws_ok($$select workout.save_workout('{"id": "10000000-0000-0000-0000-000000000001", "type": "running", "date": "2026-12-01"}'::jsonb)$$,
  null, null, 'user B cannot overwrite user A''s workout via save_workout');
select lives_ok($$update workout.workouts set deleted_at = now() where id = '10000000-0000-0000-0000-000000000001'$$, 'update by user B runs');
select throws_ok($$insert into workout.workouts (user_id, type, date) values ('00000000-0000-0000-0000-00000000000a', 'running', '2026-12-01')$$,
  '42501', null, 'user B cannot insert as user A');
select throws_ok($$insert into workout.workout_exercises (workout_id, user_id, sort_order, name)
  values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 0, 'sneaky')$$,
  '23503', null, 'user B cannot add exercises to user A''s workout');
select lives_ok($$delete from workout.workout_exercises$$, 'delete by user B runs');
select throws_ok($$delete from workout.workouts$$, '42501', null, 'no hard deletes on workouts');
select tests.reset();
select is((select deleted_at from workout.workouts where id = '10000000-0000-0000-0000-000000000001'), null, 'user B could not soft delete A''s workout');
select is((select count(*)::int from workout.workout_exercises where workout_id = '10000000-0000-0000-0000-000000000001'), 1,
  'user B could not delete A''s exercises');

-- even with RLS bypassed, an exercise cannot belong to someone other than its workout's owner
select throws_ok($$insert into workout.workout_exercises (workout_id, user_id, sort_order, name)
  values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 5, 'mismatch')$$,
  '23503', null, 'exercise owner must match workout owner (as superuser)');
select throws_ok($$update workout.workout_exercises set user_id = '00000000-0000-0000-0000-00000000000b'
  where workout_id = '10000000-0000-0000-0000-000000000001'$$,
  '23503', null, 'exercise owner cannot be changed away from the workout owner (as superuser)');

-- soft delete by owner, then re-import is allowed and editing a deleted workout is not
select tests.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$update workout.workouts set deleted_at = now() where source_ref = 'gpx:2026-12-16T07:00:00.000Z'$$, 'owner soft deletes the run');
select lives_ok($$select workout.save_workout('{"type": "running", "date": "2026-12-16", "distance_km": 5.25,
  "source": "gpx", "source_ref": "gpx:2026-12-16T07:00:00.000Z"}'::jsonb)$$, 'a deleted run can be imported again');
select lives_ok($$update workout.workouts set deleted_at = now() where id = '10000000-0000-0000-0000-000000000001'$$, 'owner soft deletes the resistance workout');
select throws_ok($$select workout.save_workout('{"id": "10000000-0000-0000-0000-000000000001", "type": "resistance", "date": "2026-12-01"}'::jsonb)$$,
  'P0002', null, 'deleted workout cannot be edited');
select tests.reset();

-- anon
select tests.as_anon();
select throws_ok($$select count(*) from workout.workouts$$, '42501', null, 'anon cannot read workouts');
select throws_ok($$select workout.save_workout('{"type": "running", "date": "2026-12-16"}'::jsonb)$$, '42501', null, 'anon cannot call save_workout');
select tests.reset();

-- account deletion cascades
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select is((select count(*)::int from workout.workouts), 0, 'deleting the user removes their workouts');

select * from finish();
rollback;
