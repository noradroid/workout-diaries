-- One-off import of the November and December 2026 workouts.
-- Run in the Supabase SQL editor AFTER signing in to the app once. Replace the user id below.
do $$
declare
  uid uuid;
  wid uuid;
begin
  uid := '30f79c71-9cdc-463f-8e05-5189d59da3d1';

  insert into workout.workouts (user_id, date, time_of_day, title, duration_sec, difficulty, notes, source, source_ref) values (uid, '2026-11-02', 'evening', '', null, null, '', 'manual', 'seed-2026-11-02-run') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, distance_km, duration_sec, note) values
    (wid, uid, 0, 'running', 'Run', 8.4, 4080, '');

  insert into workout.workouts (user_id, date, time_of_day, title, duration_sec, difficulty, notes, source, source_ref) values (uid, '2026-11-10', 'evening', '', null, null, '', 'manual', 'seed-2026-11-10-run') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, distance_km, duration_sec, note) values
    (wid, uid, 0, 'running', 'Run', 6, 2855, '');

  insert into workout.workouts (user_id, date, time_of_day, title, duration_sec, difficulty, notes, source, source_ref) values (uid, '2026-11-12', 'evening', '', null, null, '', 'manual', 'seed-2026-11-12-run') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, distance_km, duration_sec, note) values
    (wid, uid, 0, 'running', 'Run', 9, 4470, '');

  insert into workout.workouts (user_id, date, time_of_day, title, duration_sec, difficulty, notes, source, source_ref) values (uid, '2026-11-17', 'evening', '', null, null, '', 'manual', 'seed-2026-11-17-run') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, distance_km, duration_sec, note) values
    (wid, uid, 0, 'running', 'Run', 5, 2545, '');

  insert into workout.workouts (user_id, date, time_of_day, title, duration_sec, difficulty, notes, source, source_ref) values (uid, '2026-11-22', 'evening', '', null, null, '', 'manual', 'seed-2026-11-22-run') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, distance_km, duration_sec, note) values
    (wid, uid, 0, 'running', 'Run', 10, 4720, '');

  insert into workout.workouts (user_id, date, time_of_day, title, duration_sec, difficulty, notes, source, source_ref) values (uid, '2026-11-25', 'evening', '', null, null, '', 'manual', 'seed-2026-11-25-run') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, distance_km, duration_sec, note) values
    (wid, uid, 0, 'running', 'Run', 6, 2735, '');

  insert into workout.workouts (user_id, date, time_of_day, title, duration_sec, difficulty, notes, source, source_ref) values (uid, '2026-11-29', 'evening', '', null, null, '', 'manual', 'seed-2026-11-29-run') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, distance_km, duration_sec, note) values
    (wid, uid, 0, 'running', 'Run', 7.2, 3555, '');

  insert into workout.workouts (user_id, date, time_of_day, title, duration_sec, difficulty, notes, source, source_ref) values (uid, '2026-12-03', 'evening', '', null, null, '', 'manual', 'seed-2026-12-03-run') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, distance_km, duration_sec, note) values
    (wid, uid, 0, 'running', 'Run', 3.6, 1665, '');

  insert into workout.workouts (user_id, date, time_of_day, source, source_ref) values (uid, '2026-12-05', 'morning', 'manual', 'seed-2026-12-05') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, sets, reps, duration_sec, weight_kg, note) values
    (wid, uid, 0, 'resistance', 'Bicep curl', 3, 12, null, null, ''),
    (wid, uid, 1, 'resistance', 'Shoulder press', 3, 12, null, 3, ''),
    (wid, uid, 2, 'resistance', 'Squat', 2, 12, null, 2, ''),
    (wid, uid, 3, 'resistance', 'Bridge', 1, null, null, null, ''),
    (wid, uid, 4, 'resistance', 'Plank', null, null, null, null, 'bodyweight'),
    (wid, uid, 5, 'resistance', 'Knee pushup', null, null, null, null, 'bodyweight'),
    (wid, uid, 6, 'resistance', 'Wall pushup', null, null, null, null, 'bodyweight');

  insert into workout.workouts (user_id, date, time_of_day, title, duration_sec, difficulty, notes, source, source_ref) values (uid, '2026-12-06', 'evening', '', null, null, '', 'manual', 'seed-2026-12-06-run') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, distance_km, duration_sec, note) values
    (wid, uid, 0, 'running', 'Run', 10.8, 4970, '');

  insert into workout.workouts (user_id, date, time_of_day, source, source_ref) values (uid, '2026-12-07', 'evening', 'manual', 'seed-2026-12-07') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, sets, reps, duration_sec, weight_kg, note) values
    (wid, uid, 0, 'resistance', 'Backward lunge', 1, 15, null, 2, ''),
    (wid, uid, 1, 'resistance', 'Dumbbell punch', 3, 15, null, 3, ''),
    (wid, uid, 2, 'resistance', 'Dumbbell V up', 1, 10, null, 3, ''),
    (wid, uid, 3, 'resistance', 'Dumbbell shrug', 1, 15, null, null, ''),
    (wid, uid, 4, 'resistance', 'Arnold press', 3, 15, null, 3, ''),
    (wid, uid, 5, 'resistance', 'Tricep extension', 3, 15, null, 2, ''),
    (wid, uid, 6, 'resistance', 'Dumbbell concentration curl', 3, 15, null, 3, ''),
    (wid, uid, 7, 'resistance', 'Superman', 3, 20, null, null, ''),
    (wid, uid, 8, 'resistance', 'Bird dog', 1, 10, null, null, '');

  insert into workout.workouts (user_id, date, time_of_day, source, source_ref) values (uid, '2026-12-10', 'evening', 'manual', 'seed-2026-12-10') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, sets, reps, duration_sec, weight_kg, note) values
    (wid, uid, 0, 'resistance', 'Wide squat', 1, 10, null, 3, ''),
    (wid, uid, 1, 'resistance', 'Deadlift', 3, 10, null, 3, ''),
    (wid, uid, 2, 'resistance', 'Bicep curl', 3, 12, null, 3, ''),
    (wid, uid, 3, 'resistance', 'Lateral raise', 3, 10, null, 3, '');

  insert into workout.workouts (user_id, date, time_of_day, title, duration_sec, difficulty, notes, source, source_ref) values (uid, '2026-12-10', 'evening', '', null, null, '', 'manual', 'seed-2026-12-10-run') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, distance_km, duration_sec, note) values
    (wid, uid, 0, 'running', 'Run', 7.2, 3645, '');

  insert into workout.workouts (user_id, date, time_of_day, duration_sec, difficulty, source, source_ref) values (uid, '2026-12-12', 'morning', 3600, 8, 'manual', 'seed-2026-12-12') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, sets, reps, duration_sec, weight_kg, note) values
    (wid, uid, 0, 'resistance', 'Shoulder press', 4, 18, null, 3, ''),
    (wid, uid, 1, 'resistance', 'Forward lunge', 3, 12, null, 2, ''),
    (wid, uid, 2, 'resistance', 'Superman', 3, 20, null, null, ''),
    (wid, uid, 3, 'resistance', 'Y hold', 1, null, 20, null, ''),
    (wid, uid, 4, 'resistance', 'Situp', 3, 10, null, 3, ''),
    (wid, uid, 5, 'resistance', 'Deadbug', 1, null, 60, 3, ''),
    (wid, uid, 6, 'resistance', 'Bicep curl', 3, 15, null, 3, ''),
    (wid, uid, 7, 'resistance', 'Plank', 2, null, 60, null, ''),
    (wid, uid, 8, 'resistance', 'Knee pushup', 1, 10, null, null, ''),
    (wid, uid, 9, 'resistance', 'Calf raise', 2, 10, null, 3, '');

  insert into workout.workouts (user_id, date, time_of_day, title, duration_sec, difficulty, notes, source, source_ref) values (uid, '2026-12-13', 'morning', '', null, 8, '', 'manual', 'seed-2026-12-13-run') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, distance_km, duration_sec, note) values
    (wid, uid, 0, 'running', 'Run', 10.2, 4960, '');

  insert into workout.workouts (user_id, date, time_of_day, source, source_ref) values (uid, '2026-12-14', 'evening', 'manual', 'seed-2026-12-14') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, sets, reps, duration_sec, weight_kg, note) values
    (wid, uid, 0, 'resistance', 'Dumbbell swing', 3, 10, null, 3, ''),
    (wid, uid, 1, 'resistance', 'Calf raise', 3, 12, null, 3, ''),
    (wid, uid, 2, 'resistance', 'Bicep curl', 3, 16, null, 3, ''),
    (wid, uid, 3, 'resistance', 'Single leg RDL', 1, 10, null, 3, ''),
    (wid, uid, 4, 'resistance', 'Plank', 2, null, 70, null, ''),
    (wid, uid, 5, 'resistance', 'Knee pushup', 1, 10, null, null, ''),
    (wid, uid, 6, 'resistance', 'Situp', 3, 10, null, 3, ''),
    (wid, uid, 7, 'resistance', 'Bridge', 2, 10, null, 3, ''),
    (wid, uid, 8, 'resistance', 'Lateral raise', 3, 10, null, 3, ''),
    (wid, uid, 9, 'resistance', 'Shoulder press', 3, 18, null, 3, '');

  insert into workout.workouts (user_id, date, time_of_day, title, duration_sec, difficulty, notes, source, source_ref) values (uid, '2026-12-16', 'evening', '', null, 6, '', 'manual', 'seed-2026-12-16-run') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, distance_km, duration_sec, note) values
    (wid, uid, 0, 'running', 'Run', 8.4, 3900, '');

  insert into workout.workouts (user_id, date, time_of_day, source, source_ref) values (uid, '2026-12-17', 'evening', 'manual', 'seed-2026-12-17') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, sets, reps, duration_sec, weight_kg, note) values
    (wid, uid, 0, 'resistance', 'Forward lunge', 3, 15, null, 3, ''),
    (wid, uid, 1, 'resistance', 'Shoulder press', 3, 20, null, 3, ''),
    (wid, uid, 2, 'resistance', 'Bicep curl', 3, 15, null, 3, ''),
    (wid, uid, 3, 'resistance', 'Glute squat', 3, 15, null, 3, '');

  insert into workout.workouts (user_id, date, time_of_day, duration_sec, difficulty, source, source_ref) values (uid, '2026-12-19', 'morning', 2700, 4, 'manual', 'seed-2026-12-19') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, sets, reps, duration_sec, weight_kg, note) values
    (wid, uid, 0, 'resistance', 'Backward lunge', 3, 15, null, 3, ''),
    (wid, uid, 1, 'resistance', 'Lateral raise', 3, 10, null, 3, ''),
    (wid, uid, 2, 'resistance', 'Bicep curl', 3, 14, null, 3, ''),
    (wid, uid, 3, 'resistance', 'Plank', 2, null, 60, null, ''),
    (wid, uid, 4, 'resistance', 'Deadbug tap', 2, 15, null, 3, ''),
    (wid, uid, 5, 'resistance', 'Knee pushup', 1, 10, null, null, '');

  insert into workout.workouts (user_id, date, time_of_day, duration_sec, difficulty, source, source_ref) values (uid, '2026-12-20', 'evening', 3600, 6, 'manual', 'seed-2026-12-20') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, sets, reps, duration_sec, weight_kg, note) values
    (wid, uid, 0, 'resistance', 'Shoulder press', 3, 22, null, 3, ''),
    (wid, uid, 1, 'resistance', 'Bird dog', 3, 15, null, null, ''),
    (wid, uid, 2, 'resistance', 'Goblet squat', 3, 15, null, 3, ''),
    (wid, uid, 3, 'resistance', 'Wall pushup', 2, 50, null, null, ''),
    (wid, uid, 4, 'resistance', 'Plank', 2, null, 70, null, ''),
    (wid, uid, 5, 'resistance', 'Deadbug tap', 2, 15, null, 3, ''),
    (wid, uid, 6, 'resistance', 'Glute bridge', 1, 10, null, 3, ''),
    (wid, uid, 7, 'resistance', 'Chest press', 3, 12, null, 3, ''),
    (wid, uid, 8, 'resistance', 'Bicep curl', 1, 15, null, 3, ''),
    (wid, uid, 9, 'resistance', 'Tricep dips', 3, 20, null, null, ''),
    (wid, uid, 10, 'resistance', 'Superman', 1, 30, null, null, '');

  insert into workout.workouts (user_id, date, time_of_day, title, duration_sec, difficulty, notes, source, source_ref) values (uid, '2026-12-21', 'evening', '', null, null, '', 'manual', 'seed-2026-12-21-run') returning id into wid;
  insert into workout.workout_activities (workout_id, user_id, sort_order, category, name, distance_km, duration_sec, note) values
    (wid, uid, 0, 'running', 'Run', 8.4, 4025, '');

end $$;
