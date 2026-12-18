import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ signInWithOAuth: vi.fn(), signInWithIdToken: vi.fn() }));
vi.mock("./supabase", () => ({ supabase: { auth: h } }));

import { completeGoogleSignIn, sha256, signInWithGoogle } from "./auth";

const assign = vi.fn();
beforeEach(() => {
  vi.stubGlobal("location", { ...window.location, origin: "https://app.example", pathname: "/", search: "", hash: "", assign });
  vi.spyOn(history, "replaceState").mockImplementation(() => {});
  sessionStorage.clear();
  h.signInWithOAuth.mockResolvedValue({ error: null });
  h.signInWithIdToken.mockResolvedValue({ error: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  assign.mockReset();
});

const startDirect = async () => {
  vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "client-123.apps.googleusercontent.com");
  await signInWithGoogle();
  const url = new URL(assign.mock.calls[0][0]);
  const saved = JSON.parse(sessionStorage.getItem("wd-google")!);
  return { url, saved };
};
const returnWith = (hash: string) => { (location as { hash: string }).hash = hash; };

describe("signInWithGoogle", () => {
  it("falls back to Supabase's redirect (PKCE) without a Google client ID", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");
    expect(await signInWithGoogle()).toBeNull();
    expect(h.signInWithOAuth).toHaveBeenCalledWith({ provider: "google", options: { redirectTo: "https://app.example/" } });
    expect(assign).not.toHaveBeenCalled();
  });

  it("returns the fallback's error", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "");
    h.signInWithOAuth.mockResolvedValue({ error: { message: "provider disabled" } });
    expect(await signInWithGoogle()).toBe("provider disabled");
  });

  it("redirects straight to Google with a hashed nonce and a state", async () => {
    const { url, saved } = await startDirect();
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "client-123.apps.googleusercontent.com",
      redirect_uri: "https://app.example/",
      response_type: "id_token",
      scope: "openid email profile",
      nonce: await sha256(saved.nonce),
      state: saved.state,
      prompt: "select_account",
    });
    expect(saved.nonce).toMatch(/^[0-9a-f]{32}$/);
    expect(saved.state).toMatch(/^[0-9a-f]{32}$/);
    expect(h.signInWithOAuth).not.toHaveBeenCalled();
  });

  it("uses a fresh nonce and state each time", async () => {
    const a = (await startDirect()).saved;
    assign.mockReset();
    const b = (await startDirect()).saved;
    expect(a.nonce).not.toBe(b.nonce);
    expect(a.state).not.toBe(b.state);
  });
});

describe("sha256", () => {
  it("is lowercase hex SHA-256", async () => {
    expect(await sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("completeGoogleSignIn", () => {
  it("does nothing on a normal page load", async () => {
    returnWith("#calendar");
    expect(await completeGoogleSignIn()).toBeNull();
    expect(history.replaceState).not.toHaveBeenCalled();
    expect(h.signInWithIdToken).not.toHaveBeenCalled();
  });

  it("hands the ID token and the raw nonce to Supabase and cleans the URL", async () => {
    const { saved } = await startDirect();
    returnWith(`#state=${saved.state}&id_token=header.payload.sig&authuser=0`);
    expect(await completeGoogleSignIn()).toBeNull();
    expect(h.signInWithIdToken).toHaveBeenCalledWith({ provider: "google", token: "header.payload.sig", nonce: saved.nonce });
    expect(history.replaceState).toHaveBeenCalledWith(null, "", "/");
    expect(sessionStorage.getItem("wd-google")).toBeNull();
  });

  it.each([
    ["a wrong state", (s: { state: string }) => `#state=x${s.state}&id_token=t`],
    ["no state", () => "#id_token=t"],
  ])("rejects %s without calling Supabase", async (_n, hash) => {
    const { saved } = await startDirect();
    returnWith(hash(saved));
    expect(await completeGoogleSignIn()).toMatch(/please try again/);
    expect(h.signInWithIdToken).not.toHaveBeenCalled();
  });

  it("rejects a token when the sign-in was started elsewhere (nothing saved)", async () => {
    returnWith("#state=abc&id_token=t");
    expect(await completeGoogleSignIn()).toMatch(/please try again/);
    expect(h.signInWithIdToken).not.toHaveBeenCalled();
  });

  it("tolerates a corrupt saved entry", async () => {
    sessionStorage.setItem("wd-google", "{not json");
    returnWith("#state=abc&id_token=t");
    expect(await completeGoogleSignIn()).toMatch(/please try again/);
  });

  it("is quiet when the user cancels, and reports other Google errors", async () => {
    await startDirect();
    returnWith("#error=access_denied&state=x");
    expect(await completeGoogleSignIn()).toBeNull();
    returnWith("#error=invalid_request");
    expect(await completeGoogleSignIn()).toBe("Sign-in failed: invalid_request");
  });

  it("reports Supabase rejecting the token", async () => {
    const { saved } = await startDirect();
    h.signInWithIdToken.mockResolvedValue({ error: { message: "Passed nonce and nonce in id_token should either both exist or not." } });
    returnWith(`#state=${saved.state}&id_token=t`);
    expect(await completeGoogleSignIn()).toMatch(/^Sign-in failed: Passed nonce/);
  });
});
