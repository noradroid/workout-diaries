import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/auth-js";
import { supabase } from "./lib/supabase";
import { completeGoogleSignIn, devSignInEnabled, signInAsDevUser, signInWithGoogle } from "./lib/auth";
import { BACKEND } from "./lib/backend";
import { addToPlan, deleteWorkout, listPlan, listWorkouts, removeFromPlan, saveWorkout, updatePlanItem } from "./lib/api";
import type { Activity, PlanItem, Workout, WorkoutInput } from "./lib/types";
import { nameKey, sortWorkouts, todayStr } from "./lib/format";
import { Feed } from "./components/Feed";
import { Calendar } from "./components/Calendar";
import { Trends } from "./components/Trends";
import { Composer, blankInput } from "./components/Composer";
import { Detail } from "./components/Detail";

type View = "diary" | "calendar" | "trends";
const VIEWS: [View, string, string][] = [
  ["diary", "Diary", "M5 6h14M5 12h14M5 18h9"],
  ["calendar", "Calendar", "M4 10h16M9 3v4M15 3v4M7 5h10a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z"],
  ["trends", "Trends", "M4 17l5-5 4 3 7-8"],
];
/** #calendar, #trends, #w/<id> (a workout's detail), else the diary. */
const parseHash = (): { view: View; open: string | null } => {
  const h = location.hash.slice(1);
  if (h.startsWith("w/")) return { view: (sessionStorage.getItem("wd-view") as View) || "diary", open: decodeURIComponent(h.slice(2)) };
  return { view: h === "calendar" || h === "trends" ? h : "diary", open: null };
};

export default function App() {
  return BACKEND === "artifact" ? <Diary /> : <SupabaseApp />;
}

function SupabaseApp() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [authErr, setAuthErr] = useState("");

  useEffect(() => {
    let live = true;
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    (async () => {
      const err = await completeGoogleSignIn();
      if (!live) return;
      if (err) setAuthErr(err);
      const { data: d } = await supabase.auth.getSession();
      if (live) setSession(d.session);
    })();
    return () => { live = false; data.subscription.unsubscribe(); };
  }, []);

  if (session === undefined) return <div className="center muted">Loading</div>;
  if (!session) return <Login initialError={authErr} />;
  return <Diary />;
}

function Login({ initialError = "" }: { initialError?: string }) {
  const [err, setErr] = useState(initialError);
  return (
    <div className="center login">
      <h1>workout diaries</h1>
      <p className="muted">Log runs, lifts and pilates. See your month at a glance and watch the numbers move.</p>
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
      {err && <div className="banner err">{err}</div>}
    </div>
  );
}

function Diary() {
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [route, setRoute] = useState(parseHash);
  const [calSel, setCalSel] = useState(todayStr());
  const [draft, setDraft] = useState<WorkoutInput | null>(null);
  const [toast, setToast] = useState("");
  const [plan, setPlan] = useState<PlanItem[]>([]);
  const [fromPlan, setFromPlan] = useState<string[]>([]); // plan items pulled into the open draft
  const { view, open } = route;

  const reload = useCallback(async () => {
    try {
      const [ws, pl] = await Promise.all([listWorkouts(), listPlan().catch(() => [] as PlanItem[])]);
      setWorkouts(ws); setPlan(pl); setError("");
    }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { reload(); }, [reload]);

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
    try {
      await addToPlan(fresh);
      setPlan(await listPlan());
      setToast(fresh.length === 1 ? `${fresh[0].name} added to next workout` : `${fresh.length} exercises added to next workout`);
    } catch (e) { setToast((e as Error).message); }
  };
  const unqueue = async (id: string) => {
    setPlan((p) => p.filter((x) => x.id !== id));
    try { await removeFromPlan([id]); } catch (e) { setToast((e as Error).message); reload(); }
  };
  const editQueued = async (id: string, activity: Activity) => {
    setPlan((p) => p.map((x) => (x.id === id ? { ...x, activity } : x)));
    try { await updatePlanItem(id, activity); } catch (e) { setToast((e as Error).message); reload(); }
  };
  const startPlan = () => { setFromPlan(plan.map((p) => p.id)); setDraft({ ...blankInput(), activities: plan.map((p) => p.activity) }); };
  const closeDraft = () => { setDraft(null); setFromPlan([]); };

  const toInput = (w: Workout): WorkoutInput => { const { createdAt: _c, ...rest } = w; return rest; };
  const onRepeat = (w: Workout) => { const { id: _id, ...rest } = toInput(w); setDraft({ ...rest, date: todayStr(), timeOfDay: blankInput().timeOfDay, source: "manual", sourceRef: null }); };
  const onDelete = async (w: Workout) => {
    go(view);
    setWorkouts((ws) => ws.filter((x) => x.id !== w.id));
    try { await deleteWorkout(w.id); setToast("Deleted"); } catch (e) { setToast((e as Error).message); reload(); }
  };

  return (
    <div className="app">
      <header className="top">
        <div className="brand">workout diaries</div>
        {BACKEND === "supabase" && <button className="link" onClick={() => supabase.auth.signOut()}>Sign out</button>}
      </header>

      {error && <div className="banner err">Couldn't load your diary: {error} <button className="link" onClick={reload}>Retry</button></div>}

      <main>
        {loading ? <div className="empty small">Loading</div> : open ? (
          detail
            ? <Detail w={detail} workouts={sorted} onBack={() => go(view)} onEdit={(w) => setDraft(toInput(w))} onRepeat={onRepeat} onDelete={onDelete} onStart={queue} plan={plan} />
            : <div className="empty"><b>Workout not found</b><button className="btn sm" onClick={() => go(view)}>Back</button></div>
        ) : (
          <>
            {view === "diary" && <Feed workouts={sorted} onOpen={openWorkout} onQueue={queue} plan={plan} onStartPlan={startPlan} onUnqueue={unqueue} onEditQueued={editQueued} />}
            {view === "calendar" && <Calendar workouts={sorted} onOpen={openWorkout} selected={calSel} onSelect={setCalSel} onLogDay={(d) => setDraft(blankInput(d))} />}
            {view === "trends" && <Trends workouts={sorted} onStart={queue} plan={plan} />}
          </>
        )}
      </main>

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

      {draft && (
        <Composer
          initial={draft}
          workouts={workouts}
          onClose={closeDraft}
          onSave={async (w) => {
            await saveWorkout(w);
            if (fromPlan.length) await removeFromPlan(fromPlan).catch(() => undefined);
            await reload(); closeDraft(); setToast(w.id ? "Updated" : "Logged");
          }}
          onSaveMany={async (ws) => {
            try { for (const w of ws) await saveWorkout(w); } finally { await reload(); }
            closeDraft(); setToast(`Added ${ws.length} run${ws.length === 1 ? "" : "s"}`);
          }}
          onDelete={async (id) => { await deleteWorkout(id); await reload(); closeDraft(); go(view); setToast("Deleted"); }}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
