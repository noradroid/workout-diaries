import { execSync } from "node:child_process";

// Points the app's Supabase client at the local stack started by `npm run db:start`.
export function setup() {
  let out: string;
  try {
    out = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    throw new Error("Local Supabase is not running. Start it with `npm run db:start`.");
  }
  const env = Object.fromEntries(
    out.split(/\r?\n/).map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter((m) => m).map((m) => [m![1], m![2]]),
  );
  process.env.VITE_SUPABASE_URL = env.API_URL;
  process.env.VITE_SUPABASE_ANON_KEY = env.ANON_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = env.SERVICE_ROLE_KEY;
}
