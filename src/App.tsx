import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/auth-js";
import { supabase } from "./lib/supabase";
import { completeGoogleSignIn, devSignInEnabled, signInAsDevUser, signInWithGoogle } from "./lib/auth";
import { BACKEND } from "./lib/backend";
import { deleteWorkout, listWorkouts, saveWorkout } from "./lib/api";
import type { Workout, WorkoutInput } from "./lib/types";
import { sortWorkouts, todayStr } from "./lib/format";
import { Feed } from "./components/Feed";
import { Calendar } from "./components/Calendar";
import { Trends } from "./components/Trends";
import { Composer, blankInput } from "./components/Composer";

type View = "diary" | "calendar" | "trends";
const VIEWS: [View, string][] = [["diary", "Diary"], ["calendar", "Calendar"], ["trends", "Trends"]];
const viewFromHash = (): View => {
  const h = location.hash.slice(1);
  return h === "calendar" || h === "trends" ? h : "diary";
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
  const [view, setView] = useState<View>(viewFromHash);
  const [calSel, setCalSel] = useState(todayStr());
  const [draft, setDraft] = useState<WorkoutInput | null>(null);
  const [toast, setToast] = useState("");

  const reload = useCallback(async () => {
    try { setWorkouts(await listWorkouts()); setError(""); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    const on = () => setView(viewFromHash());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 2200); return () => clearTimeout(t); }, [toast]);

  const sorted = useMemo(() => sortWorkouts(workouts), [workouts]);

  const toInput = (w: Workout): WorkoutInput => { const { createdAt: _c, ...rest } = w; return rest; };
  const cardProps = {
    onEdit: (w: Workout) => setDraft(toInput(w)),
    onRepeat: (w: Workout) => { const { id: _id, ...rest } = toInput(w); setDraft({ ...rest, date: todayStr(), timeOfDay: blankInput().timeOfDay, source: "manual", sourceRef: null }); },
    onDelete: async (w: Workout) => {
      setWorkouts((ws) => ws.filter((x) => x.id !== w.id));
      try { await deleteWorkout(w.id); setToast("Deleted"); } catch (e) { setToast((e as Error).message); reload(); }
    },
  };

  const go = (v: View) => { location.hash = v === "diary" ? "" : v; setView(v); scrollTo(0, 0); };

  return (
    <div className="app">
      <header className="top">
        <div className="top-inner">
          <div className="brand">workout diaries</div>
          {BACKEND === "supabase" && <button className="link" onClick={() => supabase.auth.signOut()}>Sign out</button>}
        </div>
        <nav className="tabs">
          {VIEWS.map(([v, l]) => <button key={v} className="tab" aria-selected={view === v} onClick={() => go(v)}>{l}</button>)}
        </nav>
      </header>

      {error && <div className="banner err">Couldn't load your diary: {error} <button className="link" onClick={reload}>Retry</button></div>}

      <main>
        {loading ? <div className="empty small">Loading</div> : (
          <>
            {view === "diary" && <Feed workouts={sorted} cardProps={cardProps} />}
            {view === "calendar" && <Calendar workouts={sorted} cardProps={cardProps} selected={calSel} onSelect={setCalSel} onLogDay={(d) => setDraft(blankInput(d))} />}
            {view === "trends" && <Trends workouts={sorted} />}
          </>
        )}
      </main>

      <button className="fab" aria-label="Log a workout" onClick={() => setDraft(blankInput(view === "calendar" ? calSel : todayStr()))}><span>+</span>Log workout</button>

      {draft && (
        <Composer
          initial={draft}
          workouts={workouts}
          onClose={() => setDraft(null)}
          onSave={async (w) => { await saveWorkout(w); await reload(); setDraft(null); setToast(w.id ? "Updated" : "Logged"); }}
          onSaveMany={async (ws) => {
            try { for (const w of ws) await saveWorkout(w); } finally { await reload(); }
            setDraft(null); setToast(`Added ${ws.length} run${ws.length === 1 ? "" : "s"}`);
          }}
          onDelete={async (id) => { await deleteWorkout(id); await reload(); setDraft(null); setToast("Deleted"); }}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
