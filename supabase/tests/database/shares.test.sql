-- Share links: who can make them, and exactly what a visitor gets
begin;
select plan(30);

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
-- Reads the link's secret whatever the current role is.
create function tests.link() returns uuid language sql security definer as
  $f$ select id from workout.workout_shares where workout_id = '10000000-0000-0000-0000-000000000001' $f$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');

-- privileges
select ok((select relrowsecurity from pg_class where oid = 'workout.workout_shares'::regclass), 'RLS on workout_shares');
select table_privs_are('workout', 'workout_shares', 'anon', array[]::text[], 'anon has no table privileges on workout_shares');
select table_privs_are('workout', 'workouts', 'anon', array[]::text[], 'anon still has none on workouts');
select table_privs_are('workout', 'workout_activities', 'anon', array[]::text[], 'anon still has none on workout_activities');
select table_privs_are('workout', 'planned_activities', 'anon', array[]::text[], 'anon still has none on planned_activities');
select function_privs_are('workout', 'shared_workout', array['uuid'], 'anon', array['EXECUTE'], 'anon can open links');
select is(
  (select array_agg(p.proname::text) from pg_proc p where p.pronamespace = 'workout'::regnamespace and has_function_privilege('anon', p.oid, 'EXECUTE')),
  array['shared_workout'], 'opening links is the only thing anon can call');

-- owner shares anonymously
select tests.act_as('00000000-0000-0000-0000-00000000000a');
select workout.save_workout('{"id": "10000000-0000-0000-0000-000000000001", "date": "2026-12-14", "time_of_day": "evening",
  "duration_sec": 1800, "difficulty": 6, "title": "Leg day", "notes": "private thoughts", "source": "gpx", "source_ref": "gpx:secret-start",
  "activities": [{"category": "resistance", "name": "Squat", "sets": 3, "reps": 12, "weight_kg": 6.5, "note": "sore knee", "primary_muscles": ["Quads"]},
                 {"category": "running", "name": "Run", "distance_km": 2.5, "duration_sec": 900}]}'::jsonb);
select lives_ok($$insert into workout.workout_shares (workout_id) values ('10000000-0000-0000-0000-000000000001')$$, 'owner shares a workout');
select isnt(tests.link(), '10000000-0000-0000-0000-000000000001'::uuid, 'the link is not the workout id');
select throws_ok($$insert into workout.workout_shares (workout_id) values ('10000000-0000-0000-0000-000000000001')$$, '23505', null, 'one link per workout');
select throws_ok($$insert into workout.workout_shares (id, workout_id) values (gen_random_uuid(), '10000000-0000-0000-0000-000000000001')$$,
  '42501', null, 'clients cannot choose the link');
select throws_ok($$update workout.workout_shares set display_name = '  '$$, '23514', null, 'blank name rejected');
select throws_ok($$update workout.workout_shares set display_name = 'Ann', photo_url = 'https://evil.example/pixel.png'$$, '23514', null, 'photos from elsewhere rejected');
select throws_ok($$update workout.workout_shares set photo_url = 'https://lh3.googleusercontent.com/a/x'$$, '23514', null, 'no photo on an anonymous link');

-- visitor: exactly these fields, nothing hidden
select tests.reset();
select tests.as_anon();
select is(workout.shared_workout(tests.link()), '{
  "display_name": null, "photo_url": null,
  "workout": {"date": "2026-12-14", "time_of_day": "evening", "duration_sec": 1800, "difficulty": 6, "title": "Leg day", "notes": "",
    "workout_activities": [
      {"sort_order": 0, "category": "resistance", "name": "Squat", "sets": 3, "reps": 12, "weight_kg": 6.5, "duration_sec": null, "distance_km": null,
       "target_areas": [], "primary_muscles": ["Quads"], "secondary_muscles": [], "note": ""},
      {"sort_order": 1, "category": "running", "name": "Run", "sets": null, "reps": null, "weight_kg": null, "duration_sec": 900, "distance_km": 2.5,
       "target_areas": [], "primary_muscles": [], "secondary_muscles": [], "note": ""}]}}'::jsonb,
  'an anonymous link shows the workout and nothing else');
select is(workout.shared_workout('10000000-0000-0000-0000-000000000001'), null, 'the workout id does not open it');
select is(workout.shared_workout(gen_random_uuid()), null, 'an unknown link shows nothing');
select throws_ok($$select * from workout.workout_shares$$, '42501', null, 'anon cannot list links');
select throws_ok($$select * from workout.workouts$$, '42501', null, 'anon cannot read workouts');

-- owner agrees to more
select tests.reset();
select tests.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$update workout.workout_shares set display_name = 'Ann', photo_url = 'https://lh3.googleusercontent.com/a/x', show_notes = true$$,
  'owner shows name, photo and notes');
select tests.reset();
select tests.as_anon();
select is(workout.shared_workout(tests.link())->>'display_name', 'Ann', 'visitor sees the name');
select is(workout.shared_workout(tests.link())->>'photo_url', 'https://lh3.googleusercontent.com/a/x', 'visitor sees the photo');
select is(workout.shared_workout(tests.link())#>>'{workout,notes}', 'private thoughts', 'visitor sees the notes');
select is(workout.shared_workout(tests.link())#>>'{workout,workout_activities,0,note}', 'sore knee', 'visitor sees exercise notes');

-- another user
select tests.reset();
select tests.act_as('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from workout.workout_shares), 0, 'user B sees no links of user A');
select throws_ok($$insert into workout.workout_shares (workout_id) values ('10000000-0000-0000-0000-000000000001')$$, null, null, 'user B cannot share A''s workout');
delete from workout.workout_shares;
select isnt(workout.shared_workout(tests.link()), null, 'user B can open the link but not turn it off');

-- deleting the workout, then turning the link off
select tests.reset();
select tests.act_as('00000000-0000-0000-0000-00000000000a');
update workout.workouts set deleted_at = now();
select is(workout.shared_workout(tests.link()), null, 'deleting the workout stops the link');
select tests.reset();
update workout.workouts set deleted_at = null;
create temp table old_link as select tests.link() as id;
grant select on old_link to anon;
select tests.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$delete from workout.workout_shares$$, 'owner turns the link off');
select tests.reset();
select tests.as_anon();
select is(workout.shared_workout((select id from old_link)), null, 'a link that is off shows nothing');

select * from finish();
rollback;
