import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/auth-js";
import { supabase } from "./lib/supabase";
import { completeGoogleSignIn, devSignInEnabled, signInAsDevUser, signInWithGoogle } from "./lib/auth";
import { BACKEND } from "./lib/backend";
import * as api from "./lib/api";
import * as local from "./lib/localStore";
import type { Activity, PlanItem, Workout, WorkoutInput } from "./lib/types";
import { nameKey, sortWorkouts, todayStr } from "./lib/format";
import { Feed } from "./components/Feed";
import { Calendar } from "./components/Calendar";
import { Trends } from "./components/Trends";
import { Composer, blankInput } from "./components/Composer";
import { Detail } from "./components/Detail";
import { LiveWorkout } from "./components/LiveWorkout";
import { SyncGate } from "./components/SyncGate";
import { ShareSheet } from "./components/ShareSheet";
import { SharedWorkout } from "./components/SharedWorkout";
import { SESSION_KEY, isLogged, loadSession, newSession, storeSession, toItems, toWorkout, type LiveSession, type Todo } from "./lib/session";
import { profileOf, shareIdFrom, type Profile } from "./lib/share";
import { readSettings, writeSettings, type Settings } from "./lib/settings";
import { SettingsSheet } from "./components/SettingsSheet";

type View = "diary" | "calendar" | "trends";
const VIEWS: [View, string, string][] = [
  ["diary", "Diary", "M5 6h14M5 12h14M5 18h9"],
  ["calendar", "Calendar", "M4 10h16M9 3v4M15 3v4M7 5h10a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z"],
  ["trends", "Trends", "M4 17l5-5 4 3 7-8"],
];
interface Route { view: View; open: string | null; live?: boolean }
/** #calendar, #trends, #w/<id> (a workout's detail), #workout (the one in progress), else the diary. */
const parseHash = (): Route => {
  const h = location.hash.slice(1);
  if (h.startsWith("w/")) return { view: (sessionStorage.getItem("wd-view") as View) || "diary", open: decodeURIComponent(h.slice(2)) };
  if (h === "workout") return { view: "diary", open: null, live: true };
  return { view: h === "calendar" || h === "trends" ? h : "diary", open: null };
};

export default function App() {
  if (BACKEND === "artifact") return <Diary store={api} />;
  const shareId = shareIdFrom(location.pathname);
  return shareId != null ? <SharedWorkout id={shareId} /> : <SupabaseApp />;
}

function SupabaseApp() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [authErr, setAuthErr] = useState("");
  const [login, setLogin] = useState(false);
  const [drafting, setDrafting] = useState(false); // a workout is being written in the signed-out diary
  const [, setSkips] = useState(0); // re-renders once the local diary exists

  useEffect(() => {
    let live = true, settled = false;
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      if (s) { setLogin(false); setAuthErr(""); }
      if (s || settled) setSession(s); // "no session" isn't final until a sign-in on this page load has finished
    });
    (async () => {
      const err = await completeGoogleSignIn();
      if (!live) return;
      if (err) setAuthErr(err);
      const { data: d } = await supabase.auth.getSession();
      settled = true;
      if (live) setSession(d.session);
    })();
    return () => { live = false; data.subscription.unsubscribe(); };
  }, []);

  if (session === undefined) return <div className="center muted">Loading</div>;
  if (session && !drafting) { // a sign-in from another tab waits for the draft, which then syncs too
    const user: local.Owner = { id: session.user.id, email: session.user.email ?? "" };
    return (
      <SyncGate key={user.id} user={user} onSignOut={signOut}>
        {(notice) => <Diary store={api} user={user} profile={profileOf(session.user.user_metadata)} notice={notice} />}
      </SyncGate>
    );
  }
  const saved = local.readLocal();
  if (!drafting && (!saved || login || authErr)) {
    return <Login initialError={authErr} hasDiary={!!saved} onSkip={() => { local.startLocal(); setAuthErr(""); setLogin(false); setSkips((n) => n + 1); }} />;
  }
  return <Diary store={local} guest={{ owner: saved?.owner ?? null, onSignIn: () => setLogin(true) }} onDrafting={setDrafting} />;
}

const signOut = async () => (await supabase.auth.signOut()).error?.message ?? null;

function Login({ initialError, hasDiary, onSkip }: { initialError: string; hasDiary: boolean; onSkip: () => void }) {
  const [err, setErr] = useState(initialError);
  return (
    <div className="center login">
      <h1>workout diaries</h1>
      <p className="muted">Log runs, strength and pilates. See your month at a glance and watch the numbers move.</p>
      <button className="btn primary" onClick={async () => {
        setErr("");
        try { const e = await signInWithGoogle(); if (e) setErr(e); } catch (e) { setErr((e as Error).message); }
      }}>Continue with Google</button>
      {devSignInEnabled() && (
        <button className="btn" onClick={async () => {
          setErr("");
          try { const e = await signInAsDevUser(); if (e) setErr(e); } catch (e) { setErr((e as Error).message); }
        }}>Dev sign-in (local)</button>
      )}
      <button className="btn ghost" onClick={() => {
        try { onSkip(); } catch (e) { setErr((e as Error).message); }
      }}>{hasDiary ? "Back to your diary" : "Use without signing in"}</button>
      {!hasDiary && <p className="hint">Without an account, your diary is saved on this device only. Sign in any time to save it to your account.</p>}
      {err && <div className="banner err">{err}</div>}
    </div>
  );
}

type Store = Pick<typeof api, "listWorkouts" | "saveWorkout" | "deleteWorkout" | "listPlan" | "savePlanItems" | "updatePlanItem" | "removeFromPlan">;
interface DiaryProps {
  store: Store;
  user?: local.Owner; // signed in: the diary is also copied to this device
  profile?: Profile; // signed in: the name and photo offered when sharing
  guest?: { owner: local.Owner | null; onSignIn: () => void }; // signed out: the diary on this device
  notice?: string;
  onDrafting?: (open: boolean) => void;
}

function Diary({ store, user, profile, guest, notice = "", onDrafting }: DiaryProps) {
  const { listWorkouts, saveWorkout, deleteWorkout, listPlan, savePlanItems, updatePlanItem, removeFromPlan } = store;
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false); // at least one load worked
  const [planLoaded, setPlanLoaded] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");
  const [route, setRoute] = useState(parseHash);
  const [calSel, setCalSel] = useState(todayStr());
  const [draft, setDraft] = useState<WorkoutInput | null>(null);
  const [toast, setToast] = useState(notice);
  const [plan, setPlan] = useState<PlanItem[]>([]);
  const [finishing, setFinishing] = useState(false); // the open draft is the workout in progress
  const [sharing, setSharing] = useState(false);
  const [settings, setSettings] = useState<Settings>(readSettings);
  const [showSettings, setShowSettings] = useState(false);
  const closeSettings = useCallback(() => setShowSettings(false), []);
  const changeSettings = (s: Settings) => { setSettings(s); writeSettings(s); };
  const closeShare = useCallback(() => setSharing(false), []);
  const { view, open } = route;
  useEffect(() => closeShare(), [open, closeShare]); // Back, or another workout

  // Changes to the next-workout list show at once and are saved in order, so removing an exercise can't overtake adding it.
  const planWrites = useRef<Promise<unknown>>(Promise.resolve());
  const writePlan = (fn: () => Promise<void>) => {
    const p = planWrites.current.then(fn);
    planWrites.current = p.catch(() => undefined);
    return p;
  };
  const freshPlan = useCallback(() => planWrites.current.then(listPlan).catch(() => null), [listPlan]);

  const reload = useCallback(async () => {
    try {
      const [ws, pl] = await Promise.all([listWorkouts(), freshPlan()]);
      setWorkouts(ws); setError("");
      if (pl) { setPlan(pl); setPlanLoaded(true); }
      setLoaded(true);
    }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [listWorkouts, freshPlan]);
  useEffect(() => { reload(); }, [reload]);

  // Signed in: keep this device's copy current, so a sign-out or expired session carries on from here.
  const userId = user?.id, email = user?.email ?? "";
  useEffect(() => { if (userId && loaded) local.mirrorLocal({ id: userId, email }, workouts, planLoaded ? plan : null); }, [userId, email, loaded, planLoaded, workouts, plan]);
  const leave = async (user: local.Owner) => {
    setLeaving(true);
    try {
      // Offline, requests keep retrying for a while; don't make signing out wait for that.
      const late = new Promise<null>((r) => setTimeout(() => r(null), 3000));
      const latest = await Promise.race([Promise.all([listWorkouts(), freshPlan()]), late]);
      if (latest) local.mirrorLocal(user, ...latest);
    } catch { /* keep the copy from the last load */ }
    const err = await signOut();
    setLeaving(false);
    if (err) setToast(`Couldn't sign out: ${err}`);
  };

  // The workout in progress. A reload opens it again; Back leads to the diary.
  const owner = user?.id ?? guest?.owner?.id ?? "";
  const [live, setLive] = useState<LiveSession | null>(() => loadSession(owner));
  const saveLive = (s: LiveSession | null) => {
    setLive(s);
    try { storeSession(owner, s); } catch (e) { setToast((e as Error).message); }
  };
  const openLive = useCallback(() => { location.hash = "workout"; setRoute({ view: "diary", open: null, live: true }); scrollTo(0, 0); }, []);
  useEffect(() => { if (loadSession(owner) && !parseHash().open) openLive(); }, [owner, openLive]);
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === SESSION_KEY) setLive(loadSession(owner)); }; // another tab
    addEventListener("storage", on);
    return () => removeEventListener("storage", on);
  }, [owner]);
  const startLive = (todos: Todo[]) => { saveLive(newSession(blankInput().timeOfDay, todos)); openLive(); };

  const isDrafting = !!draft;
  useEffect(() => { onDrafting?.(isDrafting); }, [onDrafting, isDrafting]);
  // Signed out: pick up changes made in other tabs.
  const isGuest = !!guest;
  useEffect(() => {
    if (!isGuest) return;
    const on = (e: StorageEvent) => { if (e.key === local.LOCAL_KEY) reload(); };
    addEventListener("storage", on);
    return () => removeEventListener("storage", on);
  }, [isGuest, reload]);

  useEffect(() => {
    const on = () => setRoute(parseHash());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 2200); return () => clearTimeout(t); }, [toast]);

  const sorted = useMemo(() => sortWorkouts(workouts), [workouts]);
  const detail = open ? sorted.find((w) => w.id === open) : undefined;

  const go = (v: View) => { sessionStorage.setItem("wd-view", v); location.hash = v === "diary" ? "" : v; setRoute({ view: v, open: null }); scrollTo(0, 0); };
  const openWorkout = (w: Workout) => { sessionStorage.setItem("wd-view", view); location.hash = `w/${encodeURIComponent(w.id)}`; setRoute({ view, open: w.id }); scrollTo(0, 0); };

  /** Queues exercises for the next workout, skipping ones already on the list. */
  const queue = async (activities: Activity[]) => {
    const have = new Set(plan.map((p) => nameKey(p.activity.name)));
    const fresh = activities.filter((a) => !have.has(nameKey(a.name)));
    if (!fresh.length) { setToast("Already in your next workout"); return; }
    const items = fresh.map((activity) => ({ id: crypto.randomUUID(), activity, createdAt: new Date().toISOString() }));
    setPlan((p) => [...p, ...items]);
    setToast(fresh.length === 1 ? `${fresh[0].name} added to next workout` : `${fresh.length} exercises added to next workout`);
    try {
      await writePlan(() => savePlanItems(items));
      if (!planLoaded) reload(); // the rest of the list is still missing
    } catch (e) {
      setPlan((p) => p.filter((x) => !items.some((i) => i.id === x.id)));
      setToast((e as Error).message); reload();
    }
  };
  const unqueue = async (id: string) => {
    setPlan((p) => p.filter((x) => x.id !== id));
    try { await writePlan(() => removeFromPlan([id])); } catch (e) { setToast((e as Error).message); reload(); }
  };
  const editQueued = async (id: string, activity: Activity) => {
    setPlan((p) => p.map((x) => (x.id === id ? { ...x, activity } : x)));
    try { await writePlan(() => updatePlanItem(id, activity)); } catch (e) { setToast((e as Error).message); reload(); }
  };
  // Exercises already in the workout in progress are left out of the list.
  const inLive = new Set(live?.items.flatMap((i) => i.planIds));
  const queued = plan.filter((p) => !inLive.has(p.id));
  const startPlan = () => {
    const todos = queued.map((p) => ({ activity: p.activity, planId: p.id }));
    if (!live) return startLive(todos);
    saveLive({ ...live, items: [...live.items, ...toItems(todos)] });
    openLive();
  };
  const closeDraft = () => { setDraft(null); setFinishing(false); };

  const toInput = (w: Workout): WorkoutInput => { const { createdAt: _c, ...rest } = w; return rest; };
  const onRepeat = (w: Workout) => { const { id: _id, ...rest } = toInput(w); setDraft({ ...rest, date: todayStr(), timeOfDay: blankInput().timeOfDay, source: "manual", sourceRef: null }); };
  const onDelete = async (w: Workout) => {
    go(view);
    setWorkouts((ws) => ws.filter((x) => x.id !== w.id));
    try { await deleteWorkout(w.id); setToast("Deleted"); } catch (e) { setToast((e as Error).message); reload(); }
  };

  const showLive = !!live && !!route.live;
  return (
    <div className="app">
      {showLive ? (
        <LiveWorkout session={live} workouts={sorted} onBack={() => go("diary")}
          onChange={(fn) => saveLive(fn(live))}
          onFinish={() => { setFinishing(true); setDraft(toWorkout(live)); }}
          onDiscard={() => { saveLive(null); go("diary"); setToast("Workout discarded"); }} />
      ) : <>
      <header className="top">
        <div className="brand">workout diaries</div>
        <div className="top-actions">
          <button className="link" onClick={() => setShowSettings(true)}>Settings</button>
          {user && <button className="link" disabled={leaving} onClick={() => leave(user)}>{leaving ? "Signing out" : "Sign out"}</button>}
          {guest && <button className="link" onClick={guest.onSignIn}>Sign in</button>}
        </div>
      </header>

      {guest && (
        <div className="banner">
          {guest.owner
            ? `Signed out. Changes are saved on this device and will sync when you sign in again as ${guest.owner.email || "the same account"}.`
            : "Saved on this device only. Sign in to save it to your account."}
        </div>
      )}

      {error && <div className="banner err">Couldn't load your diary: {error} <button className="link" onClick={reload}>Retry</button></div>}

      <main>
        {loading ? <div className="empty small">Loading</div> : open ? (
          detail
            ? <Detail w={detail} workouts={sorted} onBack={() => go(view)} onEdit={(w) => setDraft(toInput(w))} onRepeat={onRepeat} onDelete={onDelete} onStartLive={live ? undefined : (x) => startLive(x.activities.map((activity) => ({ activity: { ...activity, note: "" } })))} onShare={() => setSharing(true)} onStart={queue} plan={plan} />
            : <div className="empty"><b>Workout not found</b><button className="btn sm" onClick={() => go(view)}>Back</button></div>
        ) : (
          <>
            {view === "diary" && <Feed workouts={sorted} onOpen={openWorkout} onQueue={queue} plan={queued} live={live} onOpenLive={openLive} onStartPlan={startPlan} onUnqueue={unqueue} onEditQueued={editQueued} showHints={settings.staleHints} />}
            {view === "calendar" && <Calendar workouts={sorted} onOpen={openWorkout} selected={calSel} onSelect={setCalSel} onLogDay={(d) => setDraft(blankInput(d))} />}
            {view === "trends" && <Trends workouts={sorted} onStart={queue} plan={plan} />}
          </>
        )}
      </main>

      {!open && view === "diary" && !loading && !live && !queued.length && (
        <button className="fab start" onClick={() => startLive([])}>Start workout</button>
      )}
      {!open && (
        <button className="fab" aria-label="Log a workout" onClick={() => setDraft(blankInput(view === "calendar" ? calSel : todayStr()))}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden><path d="M9 3v12M3 9h12" /></svg>Log workout
        </button>
      )}

      <nav className="tabbar" aria-label="Sections">
        {VIEWS.map(([v, l, d]) => (
          <button key={v} aria-current={view === v ? "page" : undefined} onClick={() => go(v)}>
            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden><path d={d} /></svg>{l}
          </button>
        ))}
      </nav>
      </>}

      {draft && (
        <Composer
          initial={draft}
          finishing={finishing}
          workouts={workouts}
          onClose={closeDraft}
          onSave={async (w) => {
            await saveWorkout(w);
            if (finishing) {
              await writePlan(() => removeFromPlan(live?.items.filter(isLogged).flatMap((i) => i.planIds) ?? [])).catch(() => undefined);
              saveLive(null); go("diary");
            }
            await reload(); closeDraft(); setToast(finishing ? "Workout saved" : w.id ? "Updated" : "Logged");
          }}
          onSaveMany={async (ws) => {
            try { for (const w of ws) await saveWorkout(w); } finally { await reload(); }
            closeDraft(); setToast(`Added ${ws.length} run${ws.length === 1 ? "" : "s"}`);
          }}
          onDelete={async (id) => { await deleteWorkout(id); await reload(); closeDraft(); go(view); setToast("Deleted"); }}
        />
      )}
      {sharing && detail && <ShareSheet w={detail} profile={profile ?? null} onSignIn={guest?.onSignIn} onClose={closeShare} />}
      {showSettings && <SettingsSheet settings={settings} onChange={changeSettings} onClose={closeSettings} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
