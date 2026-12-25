import { beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (e: { url: string; canGoBack: boolean }) => void;
const h = vi.hoisted(() => ({
  auth: { signInWithOAuth: vi.fn(), exchangeCodeForSession: vi.fn() },
  on: {} as Record<string, unknown>,
  prefs: new Map<string, string>(),
  getLaunchUrl: vi.fn(), minimizeApp: vi.fn(), open: vi.fn(), setStyle: vi.fn(),
  image: { save: vi.fn(), share: vi.fn() },
}));
vi.mock("./backend", () => ({ BACKEND: "supabase", NATIVE: true }));
vi.mock("./supabase", () => ({ supabase: { auth: h.auth } }));
vi.mock("@capacitor/browser", () => ({ Browser: { open: h.open } }));
vi.mock("@capacitor/preferences", () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: h.prefs.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => { h.prefs.set(key, value); },
  },
}));
vi.mock("@capacitor/core", () => ({ SystemBars: { setStyle: h.setStyle }, SystemBarsStyle: { Default: "DEFAULT" }, registerPlugin: () => h.image }));
vi.mock("@capacitor/app", () => ({
  App: {
    addListener: async (name: string, fn: Handler) => { h.on[name] = fn; return { remove: async () => { if (h.on[name] === fn) delete h.on[name]; } }; },
    getLaunchUrl: h.getLaunchUrl, minimizeApp: h.minimizeApp,
  },
}));

import { completeGoogleSignIn, signInWithGoogle } from "./auth";
import { clearLocal, listWorkouts, LOCAL_KEY, readLocal, saveWorkout, startLocal } from "./localStore";
import { initNative, NATIVE_REDIRECT, saveImage, shareImage } from "./native";
import { loadSession, newSession, storeSession } from "./session";
import { workout } from "../test/fixtures";

const fire = (name: string, e: Partial<Parameters<Handler>[0]>) => (h.on[name] as Handler | undefined)?.(e as Parameters<Handler>[0]);
/** Wrapped in an object: signInWithGoogle stays pending until the browser returns, and `await` would wait for it. */
const started = async () => {
  const result = signInWithGoogle();
  await vi.waitFor(() => expect(h.open).toHaveBeenCalled());
  return { result };
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  h.prefs.clear();
  vi.stubGlobal("matchMedia", () => ({ addEventListener: () => {} }));
  for (const k of Object.keys(h.on)) delete h.on[k];
  h.auth.signInWithOAuth.mockResolvedValue({ data: { url: "https://auth.example/start" }, error: null });
  h.auth.exchangeCodeForSession.mockResolvedValue({ error: null });
});

describe("sign-in in the Android app", () => {
  it("opens the browser and exchanges the code it returns with", async () => {
    const { result } = await started();
    expect(h.auth.signInWithOAuth.mock.calls[0][0].options).toMatchObject({ redirectTo: NATIVE_REDIRECT, skipBrowserRedirect: true });
    expect(h.open).toHaveBeenCalledWith({ url: "https://auth.example/start" });
    fire("appUrlOpen", { url: `${NATIVE_REDIRECT}?code=abc` });
    expect(await result).toBeNull();
    expect(h.auth.exchangeCodeForSession).toHaveBeenCalledWith("abc");
  });

  it.each([
    ["a cancel quietly", "?error=access_denied", null],
    ["other errors", "?error=server_error&error_description=Boom", "Sign-in failed: Boom"],
    ["a missing code", "", "Sign-in failed: please try again."],
  ])("handles %s", async (_n, query, expected) => {
    const { result } = await started();
    fire("appUrlOpen", { url: NATIVE_REDIRECT + query });
    expect(await result).toBe(expected);
    expect(h.auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("reports a failure to start without opening the browser", async () => {
    h.auth.signInWithOAuth.mockResolvedValue({ data: { url: null }, error: { message: "provider disabled" } });
    expect(await signInWithGoogle()).toBe("provider disabled");
    expect(h.open).not.toHaveBeenCalled();
  });

  it("finishes from the launch link when Android closed the app, but never reuses that link", async () => {
    await started();
    h.getLaunchUrl.mockResolvedValue({ url: `${NATIVE_REDIRECT}?code=xyz` });
    expect(await completeGoogleSignIn()).toBeNull();
    expect(await completeGoogleSignIn()).toBeNull();
    expect(h.auth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  });

  it("ignores a link when no sign-in was started", async () => {
    h.getLaunchUrl.mockResolvedValue({ url: `${NATIVE_REDIRECT}?code=evil` });
    expect(await completeGoogleSignIn()).toBeNull();
    expect(h.auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });
});

describe("a workout's picture", () => {
  it.each([["save", saveImage], ["share", shareImage]] as const)("goes to the app as base64 to %s", async (method, send) => {
    await send(new File([new Uint8Array([137, 80, 78, 71])], "workout-2026-12-25.png", { type: "image/png" }));
    expect(h.image[method]).toHaveBeenCalledWith({ name: "workout-2026-12-25.png", data: "iVBORw==" });
  });
});

describe("back button", () => {
  it("closes the composer, else goes back, else leaves the app", async () => {
    const back = vi.spyOn(history, "back").mockImplementation(() => {});
    const keys: string[] = [];
    document.addEventListener("keydown", (e) => keys.push(e.key));
    await initNative();
    document.body.innerHTML = '<div class="sheet" aria-modal="true"></div>';
    fire("backButton", { canGoBack: true });
    expect(keys).toEqual(["Escape"]);
    expect(back).not.toHaveBeenCalled();
    document.body.innerHTML = "";
    fire("backButton", { canGoBack: true });
    expect(back).toHaveBeenCalledOnce();
    fire("backButton", { canGoBack: false });
    expect(h.minimizeApp).toHaveBeenCalledOnce();
  });
});

describe("the diary's second copy", () => {
  it("restores what the WebView hadn't written yet", async () => {
    await initNative();
    startLocal();
    const stale = localStorage.getItem(LOCAL_KEY)!;
    await saveWorkout(workout({ id: "w-new" }));
    localStorage.setItem(LOCAL_KEY, stale);
    await initNative();
    expect((await listWorkouts()).map((w) => w.id)).toEqual(["w-new"]);
  });

  it("restores the workout in progress too", async () => {
    await initNative();
    storeSession("", newSession("evening", []));
    localStorage.clear();
    await initNative();
    expect(loadSession("")).not.toBeNull();
    storeSession("", null);
    await initNative();
    expect(loadSession("")).toBeNull();
  });

  it("keeps a cleared diary cleared", async () => {
    await initNative();
    startLocal();
    const stale = localStorage.getItem(LOCAL_KEY)!;
    clearLocal();
    localStorage.setItem(LOCAL_KEY, stale);
    await initNative();
    expect(readLocal()).toBeNull();
  });

  it("leaves localStorage alone when there is no copy yet", async () => {
    startLocal();
    await initNative();
    expect(readLocal()).not.toBeNull();
  });
});
