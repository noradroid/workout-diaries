-- Workouts, activities, RLS and save_workout()
begin;
select plan(58);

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
select has_table('workout', 'workout_activities', 'workout_activities table exists');
select hasnt_table('workout', 'workout_exercises', 'old workout_exercises table is gone');
select hasnt_column('workout', 'workouts', 'type', 'workouts no longer have a type');
select hasnt_column('workout', 'workouts', 'duration_min', 'duration_min replaced by duration_sec');
select has_column('workout', 'workouts', 'duration_sec', 'workouts have duration_sec');
select columns_are('workout', 'workout_activities', array[
  'id', 'workout_id', 'user_id', 'sort_order', 'category', 'name', 'sets', 'reps', 'weight_kg', 'duration_sec',
  'distance_km', 'target_areas', 'primary_muscles', 'secondary_muscles', 'note', 'created_at'], 'activity columns');
select ok((select relrowsecurity from pg_class where oid = 'workout.workouts'::regclass), 'RLS on workouts');
select ok((select relrowsecurity from pg_class where oid = 'workout.workout_activities'::regclass), 'RLS on workout_activities');
select function_privs_are('workout', 'save_workout', array['jsonb'], 'anon', array[]::text[], 'anon cannot execute save_workout');
select function_privs_are('workout', 'save_workout', array['jsonb'], 'authenticated', array['EXECUTE'], 'authenticated can execute save_workout');
select table_privs_are('workout', 'workouts', 'anon', array[]::text[], 'anon has no table privileges on workouts');
select table_privs_are('workout', 'workout_activities', 'anon', array[]::text[], 'anon has no table privileges on workout_activities');
select table_privs_are('workout', 'workout_activities', 'authenticated', array['SELECT', 'INSERT', 'DELETE'], 'authenticated can read, add and remove activities');
select fk_ok('workout', 'workout_activities', array['workout_id', 'user_id'], 'workout', 'workouts', array['id', 'user_id'],
  'activity (workout_id, user_id) references workout (id, user_id)');

-- save_workout: create a mixed workout
select tests.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$select workout.save_workout('{
  "id": "10000000-0000-0000-0000-000000000001", "date": "2026-12-14", "time_of_day": "evening",
  "duration_sec": 2700.4, "difficulty": 3, "title": "  ", "notes": "good",
  "source": "manual",
  "activities": [
    {"category": "resistance", "name": "Bicep curl", "sets": 3, "reps": 16, "weight_kg": 3, "note": "",
     "primary_muscles": ["Biceps"], "secondary_muscles": ["Forearms"]},
    {"category": "resistance", "name": "   ", "sets": 1},
    {"category": "resistance", "name": " Plank ", "sets": 2, "duration_sec": 70.6, "note": " bodyweight "},
    {"category": "running", "name": "Run", "distance_km": 2.5, "duration_sec": 900},
    {"category": "pilates", "name": "Pilates", "duration_sec": 600, "target_areas": ["Core", "Glutes"]}
  ]}'::jsonb)$$, 'user A saves a mixed workout');
select is((select duration_sec from workout.workouts where id = '10000000-0000-0000-0000-000000000001'), 2700, 'decimal duration is rounded');
select is((select user_id from workout.workouts where id = '10000000-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-00000000000a'::uuid, 'owner comes from the session');
select is((select count(*)::int from workout.workout_activities where workout_id = '10000000-0000-0000-0000-000000000001'), 4,
  'blank activity names are skipped');
select results_eq($$select sort_order, category, name, duration_sec, note from workout.workout_activities
  where workout_id = '10000000-0000-0000-0000-000000000001' order by sort_order$$,
  $$values (0, 'resistance', 'Bicep curl', null::int, ''), (1, 'resistance', 'Plank', 71, 'bodyweight'),
           (2, 'running', 'Run', 900, ''), (3, 'pilates', 'Pilates', 600, '')$$,
  'activities keep order and are trimmed/rounded');
select results_eq($$select primary_muscles, secondary_muscles from workout.workout_activities
  where workout_id = '10000000-0000-0000-0000-000000000001' order by sort_order limit 2$$,
  $$values (array['Biceps'], array['Forearms']), ('{}'::text[], '{}'::text[])$$,
  'muscles stored, empty when not given');
select is((select target_areas from workout.workout_activities where category = 'pilates'), array['Core', 'Glutes'], 'pilates areas stored');
select is((select distance_km from workout.workout_activities where category = 'running'), 2.5::numeric, 'run distance stored');

-- update replaces activities
select lives_ok($$select workout.save_workout('{
  "id": "10000000-0000-0000-0000-000000000001", "date": "2026-12-15",
  "activities": [{"category": "resistance", "name": "Squat", "sets": 3, "reps": 12}]}'::jsonb)$$, 'user A updates the workout');
select is((select count(*)::int from workout.workout_activities where workout_id = '10000000-0000-0000-0000-000000000001'), 1,
  'update replaces activities');
select is((select date from workout.workouts where id = '10000000-0000-0000-0000-000000000001'), '2026-12-15'::date, 'update changes the date');
select ok((select updated_at >= created_at from workout.workouts where id = '10000000-0000-0000-0000-000000000001'), 'updated_at set');

-- imports
select lives_ok($$select workout.save_workout('{"date": "2026-12-16", "source": "gpx", "source_ref": "gpx:2026-12-16T07:00:00.000Z",
  "activities": [{"category": "running", "name": "Run", "distance_km": 5.25, "duration_sec": 1800}]}'::jsonb)$$, 'user A saves a run');
select throws_ok($$select workout.save_workout('{"date": "2026-12-16", "source": "gpx", "source_ref": "gpx:2026-12-16T07:00:00.000Z",
  "activities": [{"category": "running", "name": "Run", "distance_km": 5.25}]}'::jsonb)$$, '23505', null, 'duplicate import is rejected');

-- validation
select throws_ok($$select workout.save_workout('{"date": "2026-12-17", "activities": [{"category": "yoga", "name": "Flow"}]}'::jsonb)$$,
  '23514', null, 'unknown category rejected');
select throws_ok($$select workout.save_workout('{"date": "2026-12-17", "difficulty": 11}'::jsonb)$$, '23514', null, 'difficulty above 10 rejected');
select throws_ok($$select workout.save_workout('{"date": "2026-12-17", "difficulty": 0}'::jsonb)$$, '23514', null, 'difficulty below 1 rejected');
select lives_ok($$select workout.save_workout('{"date": "2026-12-17", "difficulty": 10}'::jsonb)$$, 'difficulty 10 accepted');
select throws_ok($$select workout.save_workout('{"date": "2026-12-17", "activities": [{"category": "running", "name": "Run", "distance_km": -1}]}'::jsonb)$$,
  '23514', null, 'negative distance rejected');
select throws_ok($$select workout.save_workout('{"date": "2026-12-17", "duration_sec": -5}'::jsonb)$$, '23514', null, 'negative session time rejected');
select throws_ok($$select workout.save_workout('{"date": "2026-12-17", "time_of_day": "night"}'::jsonb)$$, '23514', null, 'unknown time of day rejected');
select throws_ok($$select workout.save_workout('{"date": "2026-12-17", "activities": [{"category": "resistance", "name": "x", "reps": -3}]}'::jsonb)$$,
  '23514', null, 'negative reps rejected');
select throws_ok($$select workout.save_workout('{"activities": []}'::jsonb)$$, '23502', null, 'missing date rejected');

-- isolation: user B
select tests.reset();
select tests.act_as('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from workout.workouts), 0, 'user B sees no workouts of user A');
select is((select count(*)::int from workout.workout_activities), 0, 'user B sees no activities of user A');
select throws_ok($$select workout.save_workout('{"id": "10000000-0000-0000-0000-000000000001", "date": "2026-12-01"}'::jsonb)$$,
  null, null, 'user B cannot overwrite user A''s workout via save_workout');
select lives_ok($$update workout.workouts set deleted_at = now() where id = '10000000-0000-0000-0000-000000000001'$$, 'update by user B runs');
select throws_ok($$insert into workout.workouts (user_id, date) values ('00000000-0000-0000-0000-00000000000a', '2026-12-01')$$,
  '42501', null, 'user B cannot insert as user A');
select throws_ok($$insert into workout.workout_activities (workout_id, user_id, sort_order, category, name)
  values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 0, 'resistance', 'sneaky')$$,
  '23503', null, 'user B cannot add activities to user A''s workout');
select lives_ok($$delete from workout.workout_activities$$, 'delete by user B runs');
select throws_ok($$delete from workout.workouts$$, '42501', null, 'no hard deletes on workouts');
select tests.reset();
select is((select deleted_at from workout.workouts where id = '10000000-0000-0000-0000-000000000001'), null, 'user B could not soft delete A''s workout');
select is((select count(*)::int from workout.workout_activities where workout_id = '10000000-0000-0000-0000-000000000001'), 1,
  'user B could not delete A''s activities');

-- even with RLS bypassed, an activity cannot belong to someone other than its workout's owner
select throws_ok($$insert into workout.workout_activities (workout_id, user_id, sort_order, category, name)
  values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 5, 'resistance', 'mismatch')$$,
  '23503', null, 'activity owner must match workout owner (as superuser)');
select throws_ok($$update workout.workout_activities set user_id = '00000000-0000-0000-0000-00000000000b'
  where workout_id = '10000000-0000-0000-0000-000000000001'$$,
  '23503', null, 'activity owner cannot be changed away from the workout owner (as superuser)');

-- soft delete by owner, then re-import is allowed and editing a deleted workout is not
select tests.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$update workout.workouts set deleted_at = now() where source_ref = 'gpx:2026-12-16T07:00:00.000Z'$$, 'owner soft deletes the run');
select lives_ok($$select workout.save_workout('{"date": "2026-12-16", "source": "gpx", "source_ref": "gpx:2026-12-16T07:00:00.000Z",
  "activities": [{"category": "running", "name": "Run", "distance_km": 5.25}]}'::jsonb)$$, 'a deleted run can be imported again');
select lives_ok($$update workout.workouts set deleted_at = now() where id = '10000000-0000-0000-0000-000000000001'$$, 'owner soft deletes the workout');
select throws_ok($$select workout.save_workout('{"id": "10000000-0000-0000-0000-000000000001", "date": "2026-12-01"}'::jsonb)$$,
  'P0002', null, 'deleted workout cannot be edited');
select tests.reset();

-- anon
select tests.as_anon();
select throws_ok($$select count(*) from workout.workouts$$, '42501', null, 'anon cannot read workouts');
select throws_ok($$select workout.save_workout('{"date": "2026-12-16"}'::jsonb)$$, '42501', null, 'anon cannot call save_workout');
select tests.reset();

-- account deletion cascades
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select is((select count(*)::int from workout.workouts), 0, 'deleting the user removes their workouts');
select is((select count(*)::int from workout.workout_activities), 0, 'deleting the user removes their activities');

select * from finish();
rollback;
