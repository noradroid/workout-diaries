# workout diaries

Log running, resistance and pilates workouts, see them on a month calendar, and track trends (reps, weight, volume, hold time, pace, distance).

Vite + React + TypeScript on Vercel. Supabase for Google sign-in and Postgres. There is no server code: the browser talks to Supabase directly, and row level security keeps each user's rows private.

## Layout

```
supabase/
  migrations/20261218000000_init.sql               `workout` schema: tables, checks, grants, RLS, save_workout() RPC
  tests/database/                                  pgTAP tests (`supabase test db`)
  config.toml                                      Supabase CLI config (local stack, Google auth)
src/
  lib/        api (Supabase calls), types, formatting, paste parser, GPX/TCX parser, trend maths
  components/ Feed, Calendar, Trends, Composer, WorkoutCard, Charts (hand-rolled SVG)
  *.test.ts(x) unit tests (lib) and interaction tests (App.test.tsx)
tests/integration/  the app's API layer against a local Supabase (real Auth, PostgREST, RLS)
.github/workflows/ci.yml  tests on every push/PR; pushes to master apply migrations to production
```

## Data model

Everything lives in its own Postgres schema, `workout` (nothing in `public`). The client is created with `db: { schema: "workout" }` (`src/lib/supabase.ts`), and `workout` must be in the project's exposed API schemas.

- `workouts`: one row per session. `type`, `time_of_day` and `source` are plain text; allowed values live in `src/lib/types.ts`. Running uses `distance_km` and `time_sec`, pilates uses `pilates_areas`. Deletes are soft (`deleted_at`).
- `workout_exercises`: resistance exercises, ordered by `sort_order` (0, 1, 2… as listed). `weight_kg` is total load, so 2 × 3kg dumbbells is 6. A `(workout_id, user_id)` foreign key to `workouts (id, user_id)` guarantees an exercise always has the same owner as its workout; `user_id` is kept on the row so RLS needs no join.
- `save_workout(p jsonb)`: inserts or updates a workout and replaces its exercises in one transaction. Integer fields are rounded, blank exercise names skipped.
- Check constraints enforce the allowed `type` / `time_of_day` / `source` values, difficulty 1–5 and non-negative numbers. `anon` has no access; `authenticated` gets only the privileges the app uses.
- `source_ref` + a partial unique index stop the same GPX/TCX run being imported twice.

## Setup

1. **Supabase project** (the CLI is a dev dependency, so run `npm install` first)
   ```sh
   npx supabase link --project-ref <your-ref>
   npx supabase db push
   ```
2. **Google sign-in**: follow [Sign-in](#sign-in) below.
3. **Local dev**
   ```sh
   cp .env.example .env.local   # fill in URL + anon key (Supabase → Project Settings → API)
   npm install
   npm run dev
   ```
4. **Vercel**: import the repo (framework preset Vite) and add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables (Production and Preview), plus `VITE_GOOGLE_CLIENT_ID` (Production only). The build fails if either Supabase variable is missing, so a misconfigured deploy never ships a blank page. `vercel.json` rewrites all paths to the SPA, caches hashed assets for a year and sets basic security headers.
5. **Expose the `workout` schema**: Supabase → Project Settings → Data API → Exposed schemas, add `workout` (you can remove `public`). Without it every request fails with "The schema must be one of the following". `npx supabase config push` applies the `[api]` section of `config.toml` instead.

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

## Tests

| Suite | Command | Needs |
|---|---|---|
| Type-check | `npm run typecheck` | |
| Unit + interaction (Vitest, Testing Library, jsdom) | `npm test` | |
| Database (pgTAP: schema, RLS, grants, constraints, `save_workout`) | `npm run test:db` | local Supabase |
| Database lint | `npm run db:lint` | local Supabase |
| Integration (`src/lib/api.ts` against real Auth + PostgREST + RLS) | `npm run test:integration` | local Supabase |
| Everything | `npm run test:all` | local Supabase |

Local Supabase needs Docker. `config.toml` reads the Google client from the environment, so set dummies when you don't need Google sign-in locally:

```sh
SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=local SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=local npm run db:start
npm run test:all
npm run db:stop
```

The integration tests create throwaway email/password users through the local admin API and delete them afterwards. Email sign-in is enabled in the local config for these tests; the app itself only offers Google sign-in.

## CI and deploys

`.github/workflows/ci.yml` runs every suite on pushes and pull requests. On pushes to `master` it then runs `supabase db push` against production; add `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` and `SUPABASE_PROJECT_REF` as secrets of a `production` environment. Apply migrations before a frontend that depends on them goes live.

## Strava

The Strava API now needs a paid Strava subscription, so the app imports **GPX or TCX files** instead:

- One run: activity page → ⋯ → Export GPX (website only, not the app).
- Everything: Settings → My Account → Request download. Unzip it and pick the `.gpx` / `.tcx` files in `activities/`. Files ending in `.gz` need unzipping first, and `.fit` files aren't supported (use the per-activity GPX export for those). Pick several at once to add them in one go. Runs already imported are skipped.

Treadmill runs have no GPS track, so log those by hand.
