import { supabase } from "./supabase";
import { NATIVE } from "./backend";

// Google sign-in straight to Google (no Supabase redirect), so Google's account picker names this site
// instead of <project>.supabase.co. Google returns an ID token in the URL fragment; Supabase verifies it
// with signInWithIdToken. Without VITE_GOOGLE_CLIENT_ID it falls back to Supabase's PKCE redirect.

const KEY = "wd-google";

export const googleClientId = () => (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? "";
export const redirectUri = () => `${location.origin}/`;

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const rand = () => hex(crypto.getRandomValues(new Uint8Array(16)));
export const sha256 = async (s: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));

// Dev sign-in: a fixed email/password user on the local stack, so local work needs no Google client.
// Only on the dev server (import.meta.env.DEV is false in production builds) and only against a local
// Supabase URL. The hosted project has email sign-in off, so these credentials work nowhere else.
export const DEV_USER = { email: "dev@workout-diaries.test", password: "local-dev-only" };

export const devSignInEnabled = () =>
  import.meta.env.DEV && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(import.meta.env.VITE_SUPABASE_URL ?? "");

/** Signs in as DEV_USER, creating it on first use. Returns an error message, or null. */
export async function signInAsDevUser(): Promise<string | null> {
  if (!devSignInEnabled()) return "Dev sign-in only works on the dev server against a local Supabase.";
  if (!(await supabase.auth.signInWithPassword(DEV_USER)).error) return null;
  const { error } = await supabase.auth.signUp(DEV_USER);
  return error ? `Dev sign-in failed: ${error.message}` : null;
}

export async function signInWithGoogle(): Promise<string | null> {
  if (NATIVE) return (await import("./native")).signInNative();
  const clientId = googleClientId();
  if (!clientId) {
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectUri() } });
    return error?.message ?? null;
  }
  const nonce = rand(), state = rand();
  sessionStorage.setItem(KEY, JSON.stringify({ nonce, state }));
  const q = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(),
    response_type: "id_token",
    scope: "openid email profile",
    nonce: await sha256(nonce), // Google puts the hash in the token; Supabase hashes the raw nonce to compare
    state,
    prompt: "select_account",
  });
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
  return null;
}

/** Finishes a direct Google sign-in if this page load is Google's redirect back. Returns an error message, or null. */
export async function completeGoogleSignIn(): Promise<string | null> {
  if (NATIVE) return (await import("./native")).completeNativeSignIn();
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.has("id_token") && !h.has("error")) return null;
  history.replaceState(null, "", location.pathname + location.search);

  let saved: { nonce?: string; state?: string } = {};
  try { saved = JSON.parse(sessionStorage.getItem(KEY) || "{}"); } catch { /* corrupt entry: treated as missing */ }
  sessionStorage.removeItem(KEY);

  const err = h.get("error");
  if (err) return err === "access_denied" ? null : `Sign-in failed: ${err}`;
  if (!saved.state || !saved.nonce || h.get("state") !== saved.state) {
    return "Sign-in failed: please try again from the same tab.";
  }
  const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: h.get("id_token")!, nonce: saved.nonce });
  return error ? `Sign-in failed: ${error.message}` : null;
}
