// The app only uses Supabase Auth and the Data API, so it builds its client from those two packages instead of
// supabase-js's createClient, which also bundles Realtime, Storage and Functions (about 90 kB the app never runs).
// The wiring copies createClient's: same auth storage key (existing sessions carry over), the anon key on every
// request, and the signed-in user's access token as the bearer for database requests.
import { AuthClient } from "@supabase/auth-js";
import { PostgrestClient } from "@supabase/postgrest-js";
import { BACKEND } from "./backend";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (BACKEND === "supabase" && (!url || !key)) {
  throw new Error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Copy .env.example to .env.local.");
}

/** Postgres schema holding the app's tables and functions. It must be in the project's exposed API schemas. */
export const DB_SCHEMA = "workout";

function create(url: string, key: string) {
  const base = new URL(url.endsWith("/") ? url : `${url}/`);
  const auth = new AuthClient({
    url: new URL("auth/v1", base).href,
    headers: { Authorization: `Bearer ${key}`, apikey: key },
    storageKey: `sb-${base.hostname.split(".")[0]}-auth-token`,
    flowType: "pkce",
    detectSessionInUrl: true,
    persistSession: true,
    autoRefreshToken: true,
  });
  const authedFetch: typeof fetch = async (input, init) => {
    const { data } = await auth.getSession();
    const headers = new Headers(init?.headers);
    if (!headers.has("apikey")) headers.set("apikey", key);
    if (!headers.has("Authorization")) headers.set("Authorization", `Bearer ${data.session?.access_token ?? key}`);
    return fetch(input, { ...init, headers });
  };
  const db = new PostgrestClient(new URL("rest/v1", base).href, { schema: DB_SCHEMA, fetch: authedFetch });
  return {
    auth,
    from: (table: string) => db.from(table),
    rpc: (fn: string, args?: Record<string, unknown>) => db.rpc(fn, args),
  };
}

// The artifact build stores data elsewhere (src/lib/artifactStore.ts) and never touches this client.
export const supabase = BACKEND === "artifact" ? (null as unknown as ReturnType<typeof create>) : create(url!, key!);
