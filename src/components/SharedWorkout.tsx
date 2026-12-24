import { useCallback, useEffect, useState } from "react";
import { getSharedWorkout, type SharedWorkout as Shared } from "../lib/share";
import { headline } from "../lib/summary";
import { Person } from "./Person";
import { WorkoutView } from "./WorkoutView";

/** The public page behind a share link (/s/<id>). Read-only, no account needed. */
export function SharedWorkout({ id }: { id: string }) {
  const [shared, setShared] = useState<Shared | null | undefined>(id ? undefined : null); // null: the link is off
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!id) return;
    setError("");
    try { setShared(await getSharedWorkout(id)); } catch (e) { setError((e as Error).message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  // A page left open would keep showing a workout after its link is turned off, so check again on every return to it.
  useEffect(() => {
    if (!id) return;
    const recheck = () => { if (document.visibilityState === "visible") getSharedWorkout(id).then(setShared, () => undefined); };
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("pageshow", recheck);
    return () => { document.removeEventListener("visibilitychange", recheck); window.removeEventListener("pageshow", recheck); };
  }, [id]);
  useEffect(() => { if (shared) document.title = `${headline(shared.w)} · workout diaries`; }, [shared]);

  return (
    <div className="app shared">
      <header className="top">
        <a className="brand" href="/">workout diaries</a>
      </header>
      <main>
        {error ? <div className="banner err" role="alert">Couldn't load this workout: {error} <button className="link" onClick={load}>Retry</button></div>
          : shared === undefined ? <div className="empty small">Loading</div>
          : shared === null ? <div className="empty"><b>This link doesn't work</b>It may be incomplete, or the person who shared it turned it off.</div>
          : (
            <div className="detail">
              <Person name={shared.name} photo={shared.photo} note="shared a workout" />
              <WorkoutView w={shared.w} />
              <a className="btn big shared-cta" href="/">Keep your own workout diary</a>
            </div>
          )}
      </main>
    </div>
  );
}
