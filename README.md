# workout diaries

Log running, resistance and pilates workouts, see them on a month calendar, and track trends (reps, weight, volume, hold time, pace, distance).

Works without an account (the diary stays in the browser); signing in saves it to one.

Vite + React + TypeScript on Vercel. Supabase for Google sign-in and Postgres. There is no server code: the browser talks to Supabase directly, and row level security keeps each user's rows private. The [Android app](#android-app) is the same code in a Capacitor shell.

## Layout

```
supabase/
  pending/                                         migrations not yet applied to the hosted project
  completed/                                       migrations already applied (moved here by scripts/migrate.mjs)
  {pending,completed}/20261218000000_init.sql      `workout` schema: workouts + workout_activities, checks, grants, RLS, save_workout() RPC
  seed_workouts.sql                                one-off import of the Nov–Dec 2026 workouts
  tests/database/                                  pgTAP tests (`supabase test db`)
  config.toml                                      Supabase CLI config (local stack, Google auth)
src/
  lib/        api (Supabase calls), types, formatting, paste parser, GPX/TCX parser, trend maths,
              muscles (per-exercise muscle guesses and load, resistance only), summary (headlines, week totals,
              last time, highlights), artifactStore (storage for the artifact build),
              localStore (the diary in this browser), session (the workout in progress), sync (sends it to the account on sign-in),
              share (share links), settings (preferences for this device), native (what the Android app does differently)
  components/ LiveWorkout (the workout in progress), SyncGate (what happens to the device's diary after sign-in), Feed, Calendar, Trends, Detail (one workout; WorkoutView is its read-only part), ShareSheet, shareImage (draws a workout as a picture), SettingsSheet, SharedWorkout (the public page), Composer (+ Stepper, TimeInput), WorkoutCard, Muscles + BodyMap,
              Charts (hand-rolled SVG)
  *.test.ts(x) unit tests (lib) and interaction tests (App.test.tsx)
tests/integration/  the app's API layer against a local Supabase (real Auth, PostgREST, RLS)
android/            the Android app's Gradle project (Capacitor)
scripts/migrate.mjs  applies migrations without `supabase db push` (see Migrations)
.github/workflows/ci.yml  tests on every push/PR; pushes to master apply migrations to production
```

## Data model

Everything lives in its own Postgres schema, `workout` (nothing in `public`). The client (`src/lib/supabase.ts`) is built from `@supabase/auth-js` and `@supabase/postgrest-js` with schema `workout`, rather than supabase-js's `createClient`, which would also bundle Realtime, Storage and Functions. `workout` must be in the project's exposed API schemas. supabase-js itself is only a dev dependency, for the integration tests' admin client.

- `workouts`: one row per session (date, time of day, `duration_sec`, difficulty, title, notes). `time_of_day` and `source` are plain text; allowed values live in `src/lib/types.ts`. Deletes are soft (`deleted_at`).
- `workout_activities`: what was done, ordered by `sort_order` (0, 1, 2… as listed). Every category shares the same columns:

  | category | name | uses |
  |---|---|---|
  | running | Run | `distance_km`, `duration_sec` |
  | resistance | Shoulder press | `sets`, `reps` (or `duration_sec` for holds), `weight_kg` |
  | pilates | Pilates | `duration_sec`, `target_areas` |

  So one workout can mix types (a run then some lifts). `weight_kg` is total load, so 2 × 3kg dumbbells is 6. `primary_muscles` / `secondary_muscles` record what an activity trains (a primary muscle counts 1 per set, a secondary one 0.5); empty means "not set", and the app guesses from the name (`src/lib/muscles.ts`). A `(workout_id, user_id)` foreign key to `workouts (id, user_id)` guarantees an activity always has the same owner as its workout; `user_id` is kept on the row so RLS needs no join.
- `save_workout(p jsonb)`: inserts or updates a workout and replaces its activities in one transaction. Integer fields are rounded, blank activity names skipped.
- Check constraints enforce the allowed `category` / `time_of_day` / `source` values, difficulty 1–10 and non-negative numbers. `anon` has no table access and can only call `shared_workout` ([Sharing](#sharing-a-workout)); `authenticated` gets only the privileges the app uses.
- `source_ref` + a partial unique index stop the same GPX/TCX run being imported twice.

## Setup

1. **Supabase project**: `npm install` (the CLI is a dev dependency), set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env` (Supabase → Project Settings → API), then run `npm run db:push`. That one command links the project, logs in first if needed and applies the migrations. Never run `npx supabase db push` here: see [Migrations](#migrations).
2. **Google sign-in**: follow [Sign-in](#sign-in) below.
3. **Local dev**, two options:
   ```sh
   npm run dev                          # against the project in .env, with Google sign-in
   npm run db:start && npm run dev:local  # against a local stack (Docker), with "Dev sign-in (local)"
   ```
4. **Vercel**: import the repo (framework preset Vite) and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables (Production and Preview), plus `VITE_GOOGLE_CLIENT_ID` (Production only). The build fails if either Supabase variable is missing, so a misconfigured deploy never ships a blank page. `vercel.json` rewrites all paths to the SPA, caches hashed assets for a year and sets basic security headers.
5. **Import the November and December workouts** (optional): sign in once, then open `supabase/seed_workouts.sql`, set the user id, and run it in the Supabase SQL editor.
6. **Expose the `workout` schema**: Supabase → Project Settings → Data API → Exposed schemas, add `workout` (you can remove `public`). Without it every request fails with "The schema must be one of the following". Use the dashboard, not `npx supabase config push`: that pushes all of `config.toml`, including the local-only email sign-in (`[auth.email]`), to the hosted project.

## Sign-in

Google SSO through Supabase Auth, in one of two ways (`src/lib/auth.ts`):

| Way | When | How | Google's page says "continue to" |
|---|---|---|---|
| **Direct to Google** | `VITE_GOOGLE_CLIENT_ID` is set | The app redirects to Google with `response_type=id_token`, a SHA-256-hashed nonce and a random state (both kept in `sessionStorage`). Google returns the ID token in the URL fragment; the app checks the state, then Supabase's `signInWithIdToken` verifies the token, its audience and the nonce. | this site |
| **Supabase redirect (PKCE)** | `VITE_GOOGLE_CLIENT_ID` unset | `signInWithOAuth` → Google → Supabase's callback → back to the app with a one-time `?code=`, which supabase-js exchanges using a verifier that never left the browser. | `<project-ref>.supabase.co` |

Either way the session persists in local storage, refreshes automatically, and every read and write is checked by row level security.

Setup:

1. In Google Cloud → Clients, create an OAuth **Web application** client.
2. In Supabase → Authentication → Providers → **Google**, turn it on and paste that client's ID and secret. It must be the same client ID as `VITE_GOOGLE_CLIENT_ID`, or Supabase rejects the ID tokens.
3. In the Google client's **Authorized redirect URIs**, add, exactly (trailing slash included):
   - `https://<project-ref>.supabase.co/auth/v1/callback` (the PKCE fallback)
   - `https://<your-app>.vercel.app/` and `http://localhost:5173/` (direct sign-in)
4. In Google Auth Platform → Branding → **Authorized domains**, add `<your-app>.vercel.app` (`vercel.app` itself isn't accepted).
5. In Supabase → Authentication → URL Configuration, set **Site URL** to `https://<your-app>.vercel.app` and add `http://localhost:5173/**` (and `https://*-<your-team>.vercel.app/**` for previews) to **Redirect URLs**.
6. Set `VITE_GOOGLE_CLIENT_ID` in `.env.local` and in Vercel for **Production only**. Preview URLs change per deploy and Google needs exact redirect URIs, so previews use the PKCE fallback.

| Problem | Fix |
|---|---|
| `redirect_uri_mismatch` | Click **error details** on Google's page to see the `redirect_uri` sent and add it exactly (step 3). Changes can take minutes to hours. |
| "Sign-in failed: please try again from the same tab." | The sign-in started in another tab or session, or the state didn't match. Start again. |
| Audience or nonce error from Supabase | The client ID in Supabase's Google provider doesn't match `VITE_GOOGLE_CLIENT_ID` (step 2). |
| Lands on another site with `?code=` | The app URL isn't in Supabase's Redirect URLs (step 5), so Supabase used the Site URL. |


**Local dev sign-in.** `npm run dev:local` runs the dev server against the local stack. The login screen then also shows **Dev sign-in (local)**, which signs in with email and password as `dev@workout-diaries.test` and creates that user on first use. The button only appears on the dev server (`import.meta.env.DEV`, so production builds leave it out) and only when `VITE_SUPABASE_URL` is `localhost` or `127.0.0.1`. It is a real Supabase user, so RLS works exactly as in production. `db:reset` deletes the user, and the next click creates it again.

## Without an account

**Use without signing in** keeps the diary in `localStorage` (`wd-local`, see `src/lib/localStore.ts`). While signed in, the same entry holds a copy of the account's diary, so signing out carries on from the latest state. The entry records which account it belongs to and what changed since the last sync. On sign-in (`src/lib/sync.ts`, `SyncGate`):

| Diary on this device | What happens |
|---|---|
| Never in an account | Added to the account, next to what is already there. Possible duplicates are asked about (below). Runs the account already imported and exercises already on its next-workout list are skipped |
| Belongs to the account signing in, nothing changed while signed out | Replaced by the account's diary, without asking |
| Belongs to the account signing in, with changes made while signed out | Changed workouts that differ from the account's are asked about (below). Then the changes are sent. Everything else takes the account's version, deletions included |
| Belongs to a different account | Asks first: sign out and keep it, add it to the signed-in account (possible duplicates are asked about), overwrite that account with it, or remove it and continue |
| Couldn't be saved | Stays on the device. Asks: try again, sign out and keep it, or remove it and continue |

**Workouts that differ** (`src/lib/clash.ts`, `ClashPages`) get one page each, showing what is different. Nothing changes until the last page is saved:

| On this device and in the account | What happens |
|---|---|
| Same workout (same id), same contents | Nothing to ask |
| Same workout, not changed on this device | The account's version is used, or it stays deleted there |
| Same workout, edited on this device | Asks: this device's version, the account's, or both |
| Same workout, deleted on this device | Asks: delete it or keep it |
| Same workout, edited on this device and deleted in the account | Asks: put it back or leave it deleted |
| Separate workouts with the same contents | One is kept |
| Separate workouts with the same date and time of day (or none set on one side) and at least one exercise in common | Asks: this device's version, the account's, or both |
| Anything else | Both are kept |

This only happens at sign-in, not each time the app opens. The next-workout list is never asked about: changes made while signed out win. A workout's id is a random UUID, made when it is first saved, on the device or by the database. A workout from a signed-out diary gets a new id in the account, derived from the user's id and its old one, so a retry never adds it twice.

The local diary is cleared only after everything is saved or the user chooses to remove it. Overwriting deletes the account's old entries only after every local one is saved. The diary stays readable in the browser after signing out, which matters on shared computers.

## Workout in progress

**Start** (on the next-workout list, an old workout, or empty) opens `LiveWorkout`, where each set is logged as it is done. An exercise stays open until **Complete** is tapped, so more sets than planned can be logged. It is saved on this device after every tap (`wd-session`, `src/lib/session.ts`), works offline, and opens again on a reload. It never reaches the account or the stats until it is finished, so it can't be continued on another device. There is one per account; one started signed out moves to the account that signs in.

Finishing opens the composer, then saves an ordinary workout with only what was logged. Equal sets share a line and each different set gets its own (`Squat 2 × 10`, `Squat 1 × 8`). The history, comparisons and bests treat those lines as one exercise (`src/lib/exercises.ts`). Total time runs from the start to the last set logged, and is left blank beyond 4 hours.

## Settings

**Settings** in the header turns the "Muscles to work on" suggestions in the diary on or off. It is kept on this device (`wd-settings`, `src/lib/settings.ts`) and never syncs.

## Sharing a workout

**Share** on a workout offers an image and a link.

**Image**: a PNG with the title, date, main figures, muscles worked and up to 12 activity lines. Notes are left out. It is drawn on the device (`src/components/shareImage.ts`), so it needs no account. **Share image** shows only where the browser can share files; **Save image** downloads it. The Android app does both its own way ([Android app](#android-app)).

**Link**: `/s/<id>`, which anyone can open without an account. The owner needs one: a diary kept only on the device can't be linked to.

| Detail | On the link |
|---|---|
| Name | Hidden ("Anonymous") unless turned on. Starts as the Google name and can be edited |
| Google photo | Only if turned on, and only with the name |
| Notes (workout and exercises) | Only if turned on |
| Title, date, time of day, duration, effort, exercises and numbers | Always |
| Email, account and workout ids, exact start time of imported runs | Never |

- The link shows the workout as it is now, so later edits appear. **Turn off link** or deleting the workout stops it; sharing again makes a new link.
- One row in `workout_shares` per shared workout. Its random id is the link's secret, always made by the database.
- Visitors call `shared_workout(id)`, the only thing `anon` can do. It leaves hidden details out of the response, so they never reach the visitor's browser. **A new workout column is not shared until it is added there.**
- Code: `src/lib/share.ts`, `ShareSheet`, `SharedWorkout` (the public page). `vercel.json` keeps `/s/` pages out of search engines. The artifact build offers only the image.

## Tests

| Suite | Command | Needs |
|---|---|---|
| Type-check | `npm run typecheck` | |
| Unit + interaction (Vitest, Testing Library, jsdom) | `npm test` | |
| Database (pgTAP: schema, RLS, grants, constraints, `save_workout`) | `npm run test:db` | local Supabase |
| Database lint | `npm run db:lint` | local Supabase |
| Integration (`src/lib/api.ts` against real Auth + PostgREST + RLS) | `npm run test:integration` | local Supabase |
| Everything | `npm run test:all` | local Supabase |

Local Supabase needs Docker. The Google client in `config.toml` comes from `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` / `_SECRET`; leave them unset unless you want real Google sign-in locally.

```sh
npm run db:start
npm run test:all
npm run db:stop
```

The integration tests create throwaway email/password users through the local admin API and delete them afterwards. Email sign-in is enabled in the local config for these tests; the app itself only offers Google sign-in.

## Migrations

This app shares its Supabase project with another app, which owns `supabase db push` and the `supabase_migrations` history table. If this repo used `db push`, each app would see the other's migrations as unknown and refuse to push. So this repo has no `supabase/migrations/` folder and keeps its SQL in two folders:

| Folder | Meaning |
|---|---|
| `supabase/pending/` | Not yet applied to the hosted project |
| `supabase/completed/` | Applied. `push` moves each file here after it runs. Never edit these: write a new migration instead |

`scripts/migrate.mjs` runs each file with `supabase db query --remote`. That runs the SQL without touching the history table.

| Task | Command |
|---|---|
| See what's pending and what's done | `npm run db:status` |
| New migration (creates `supabase/pending/<timestamp>_<name>.sql`) | `npm run db:new -- <name>` |
| Push: links and logs in if needed, shows what's pending, asks, then applies oldest first | `npm run db:push` (`-- --yes` skips the question, `-- --dry-run` only shows) |
| A pending file was already applied by hand (e.g. in the SQL editor) | `node scripts/migrate.mjs mark-done <file>` |
| Apply everything to the local stack | `node scripts/migrate.mjs local` (`db:start` and `db:reset` run it) |

**Adding a migration** (for people and agents):

1. `npm run db:new -- add_something`, then write the SQL in the new file. Qualify every name with the `workout` schema and never touch `public` or the other app's objects.
2. `npm run db:reset` then `npm run test:all` to check it on the local stack.
3. `npm run db:push`, or push to `master` and let CI do it. Commit the move to `supabase/completed/`.

**How a push works:**

- One command for the first push and every later one. The project ref is `SUPABASE_PROJECT_REF`, or else the `<ref>` in `VITE_SUPABASE_URL` (environment, `.env.local`, `.env`). If `supabase/` isn't linked yet, the script links it, running `supabase login` first in a terminal when needed (CI uses `SUPABASE_ACCESS_TOKEN`). If it's linked to a different project, the script stops.
- It asks before applying only in an interactive terminal. CI, and agents whose shell has no terminal, go straight through, so an agent should run `-- --dry-run` and show the user the plan first.
- **First push:** if any of this repo's files were applied earlier with `supabase db push`, the script finds them in `supabase_migrations.schema_migrations` by version and name. It moves them to `completed/` without running them again, then deletes only their rows from the history table so the other app's `db push` works again.
- Files run one at a time, oldest first. A file is moved to `completed/` only once it has run without errors. On the first failure the script stops: the failing file and every later file stay in `pending/`. The remote runs each file as one query, so a failing file leaves no partial changes, unless the file has its own `begin`/`commit`.
- If a pending file was already applied some other way, `push` will fail on it (e.g. "schema already exists"). Run `mark-done` on that file, then push again.
- Locally, each file runs with `psql` inside the database container (`supabase db query` can't run more than one statement against a local database). Applied versions are kept in the local history table, so `local` only runs new files.

## CI and deploys

`.github/workflows/ci.yml` runs every suite on pushes and pull requests. On pushes to `master` it then runs `node scripts/migrate.mjs push` against production. It then commits the files it moved to `supabase/completed/` back to `master` (with `[skip ci]`), so pull after a deploy. Add `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` and `SUPABASE_PROJECT_REF` as secrets of a `production` environment. Apply migrations before a frontend that depends on them goes live.

## Android app

The same React app, bundled into an APK with [Capacitor](https://capacitorjs.com) 8. Everything loads from the APK, so it opens offline. It uses the same Supabase project and account as the website.

| Task | Command |
|---|---|
| Build the web assets and copy them into `android/` | `npm run build:android` |
| Install without building | Open `apk/workout-diaries.apk` on the phone (a debug build; copy a new one there after rebuilding) |
| Build, install and open on a phone or emulator | `npm run android` |
| Build an APK to share | `npm run build:android`, then in `android/`: `./gradlew assembleDebug` → `android/app/build/outputs/apk/debug/app-debug.apk` |

Needs JDK 21 or newer and the Android SDK (`ANDROID_HOME`). Run `npm run build:android` after every change to `src/`: the APK holds a copy of it. `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` come from `.env`, as for the website. Also set `VITE_SITE_URL` there to the website's address, or the app can't make share links.

**Sign-in setup (once):** in Supabase → Authentication → URL Configuration → **Redirect URLs**, add `com.noradroid.workoutdiaries://auth`. Without it, sign-in ends on the website instead of in the app.

`src/lib/native.ts` holds everything that differs from the website (`NATIVE` in `src/lib/backend.ts`; the web build contains none of it):

- **Sign-in** always uses the Supabase redirect (PKCE) in a browser tab, because Google blocks sign-in inside WebViews. `VITE_GOOGLE_CLIENT_ID` is ignored.
- **Back** closes the composer, then goes back through the views, then leaves the app.
- **Images** of workouts are saved to the phone's photos (album "workout diaries") and shared through Android's share sheet by `WorkoutImagePlugin.java`, because a WebView can do neither. Only Android 9 and older ask for permission to save.
- **The diary** is also written to Android's own storage on every change. The WebView saves `localStorage` a few seconds late, so closing the app right after logging a workout would lose it.

App data is left out of Android backups because it holds the session. Without an account, uninstalling the app deletes the diary.

### Releasing a new version

The debug APK is for your own phones. Google Play needs an app bundle signed with your own key.

**Signing key (once).** Create it outside the repo. `keytool` asks for a password and your name:

```sh
keytool -genkeypair -v -keystore C:/Users/you/keys/workout-diaries.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
```

Then create `android/keystore.properties` (gitignored). Use forward slashes in the path, and write any `\` in the password as `\\`:

```properties
storeFile=C:/Users/you/keys/workout-diaries.jks
keyAlias=upload
password=the password you chose
```

Back up the key and its password.

**Each release:**

1. `npm run release:android -- 1.1` raises `versionCode`, sets the version name to 1.1 (leave out `-- 1.1` to keep the current name), and builds and signs the bundle. If anything fails, the version goes back to what it was.
2. Upload `android/app/build/outputs/bundle/release/app-release.aab` in Play Console. It goes live after Google's review.
3. Commit `android/app/build.gradle`, which holds the new version number.

People update when they like, so old versions stay in use: a migration must keep working with the versions already released. Phones with the debug APK must uninstall it before installing from Play, because the signatures differ. That erases a diary kept only on the phone, so sign in first.

### What needs a new version

`VITE_` variables are copied into the app when it is built. Changing `.env` does nothing to an installed app, and anyone with the APK can read them, so never put a secret in one.

| Change | Android app | Website |
|---|---|---|
| Google sign-in client | Nothing: the app signs in through Supabase, so change it in the Supabase dashboard (Authentication → Providers → Google) | Also set `VITE_GOOGLE_CLIENT_ID` in Vercel and redeploy |
| Supabase redirect URLs, policies, migrations | Nothing | Nothing |
| Supabase project (`VITE_SUPABASE_URL`) or anon key (`VITE_SUPABASE_ANON_KEY`) | New version. Installed ones stop syncing once the old project or key is turned off, so keep it working until people have updated | Set in Vercel and redeploy |
| The website's address (`VITE_SITE_URL`) | New version, or keep the old address redirecting: installed apps go on making links to it | – |
| Screens and features | New version | Redeploy |

Moving to another Supabase project also means moving the data and accounts, and everyone signs in again.

## Claude artifact build

`npm run build:artifact` builds the same app in `artifact` mode (`vite build --mode artifact`, see `src/lib/backend.ts`). It stores workouts in the Claude artifact's own database (`src/lib/artifactStore.ts`) instead of Supabase, needs no sign-in or env vars, and uses a relative base path. Output goes to `dist-artifact/`.

## Strava

The Strava API now needs a paid Strava subscription, so the app imports **GPX or TCX files** instead:

- One run: activity page → ⋯ → Export GPX (website only, not the app).
- Everything: Settings → My Account → Request download. Unzip it and pick the `.gpx` / `.tcx` files in `activities/`. Files ending in `.gz` need unzipping first, and `.fit` files aren't supported (use the per-activity GPX export for those). Pick several at once to add them in one go. Runs already imported are skipped.

Treadmill runs have no GPS track, so log those by hand.
