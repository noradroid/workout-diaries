// What the Android app (android/, built with `npm run build:android`) does differently from the website.
// Only imported when NATIVE is true, so the web build contains none of it.
import { SystemBars, SystemBarsStyle, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Preferences } from "@capacitor/preferences";
import { LOCAL_KEY } from "./localStore";
import { nativeCopy } from "./nativeCopy";
import { SESSION_KEY } from "./session";
import { supabase } from "./supabase";

/** Where Supabase sends the browser after sign-in. The scheme is registered in AndroidManifest.xml. */
export const NATIVE_REDIRECT = "com.noradroid.workoutdiaries://auth";
// Set while a sign-in is open in the browser. In localStorage because Android may close the app meanwhile,
// and because the app can later be relaunched with the same, already used, link.
const KEY = "wd-native-sign-in";

async function finish(url: string): Promise<string | null> {
  if (!url.startsWith(NATIVE_REDIRECT) || !localStorage.getItem(KEY)) return null;
  localStorage.removeItem(KEY);
  const q = new URL(url).searchParams;
  const err = q.get("error");
  if (err) return err === "access_denied" ? null : `Sign-in failed: ${q.get("error_description") ?? err}`;
  const code = q.get("code");
  if (!code) return "Sign-in failed: please try again.";
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  return error ? `Sign-in failed: ${error.message}` : null;
}

let link: PluginListenerHandle | undefined;

/** Google refuses to sign in inside a WebView, so this opens a browser tab, which returns through NATIVE_REDIRECT. */
export async function signInNative(): Promise<string | null> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: NATIVE_REDIRECT, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } },
  });
  if (error) return error.message;
  await link?.remove(); // left over from a sign-in that was closed without finishing
  let done!: (err: string | null) => void;
  const result = new Promise<string | null>((r) => { done = r; });
  link = await App.addListener("appUrlOpen", ({ url }) => {
    if (!url.startsWith(NATIVE_REDIRECT)) return;
    void link?.remove();
    finish(url).then(done, (e: Error) => done(`Sign-in failed: ${e.message}`));
  });
  localStorage.setItem(KEY, "1");
  await Browser.open({ url: data.url! });
  return result;
}

/** Finishes a sign-in if Android closed the app while the browser was open, so the link started it again. */
export async function completeNativeSignIn(): Promise<string | null> {
  const launch = await App.getLaunchUrl();
  return launch ? finish(launch.url) : null;
}

/**
 * The WebView writes localStorage to disk a few seconds late, so closing the app right after saving would lose
 * the workout. Every change also goes to Android's own storage, which is therefore never older; it wins at launch.
 */
async function keepDiary() {
  nativeCopy.save = (key, json) => void Preferences.set({ key, value: json ?? "" }); // "": cleared
  for (const key of [LOCAL_KEY, SESSION_KEY]) {
    const { value } = await Preferences.get({ key });
    if (value) localStorage.setItem(key, value);
    else if (value === "") localStorage.removeItem(key);
  }
}

interface Picture { name: string; data: string } // data: base64
/** android/app/src/main/java/com/noradroid/workoutdiaries/WorkoutImagePlugin.java */
const WorkoutImage = registerPlugin<{ save(p: Picture): Promise<void>; share(p: Picture): Promise<void> }>("WorkoutImage");

const picture = (f: File) => new Promise<Picture>((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok({ name: f.name, data: (r.result as string).split(",")[1] });
  r.onerror = () => fail(r.error);
  r.readAsDataURL(f);
});
/** The WebView can't download or share files, so the app does it. */
export const saveImage = async (f: File) => WorkoutImage.save(await picture(f));
export const shareImage = async (f: File) => WorkoutImage.share(await picture(f));

/** Call before the first render. */
export async function initNative() {
  // Back closes the open composer, then walks back through the views, then leaves the app.
  void App.addListener("backButton", ({ canGoBack }) => {
    if (document.querySelector("[aria-modal=true].sheet")) document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    else if (canGoBack) history.back();
    else void App.minimizeApp();
  });
  // Capacitor picks the status bar icon colour at launch only; keep it right when the phone switches theme.
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => void SystemBars.setStyle({ style: SystemBarsStyle.Default }));
  await keepDiary();
}
