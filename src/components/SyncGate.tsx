import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { clearLocal, hasChanges, hasEntries, readLocal, syncNeed, type LocalDiary, type Owner } from "../lib/localStore";
import { syncLocal } from "../lib/sync";

type State = { s: "ready"; notice: string } | { s: "syncing" } | { s: "conflict" } | { s: "failed"; error: string; overwrite: boolean };
const count = (n: number) => `${n} workout${n === 1 ? "" : "s"}`;
const contents = (d: LocalDiary | null) =>
  count(d?.workouts.length ?? 0) + (d?.plan.length ? ` and ${d.plan.length} queued exercise${d.plan.length === 1 ? "" : "s"}` : "");

interface Props {
  user: Owner;
  onSignOut: () => Promise<string | null>;
  children: (notice: string) => ReactNode;
}

/** After sign-in, settles what happens to the diary on this device before showing the account's. */
export function SyncGate({ user, onSignOut, children }: Props) {
  const [state, setState] = useState<State>(() => {
    const need = syncNeed(user.id);
    return need === "none" ? { s: "ready", notice: "" } : { s: need === "merge" ? "syncing" : "conflict" };
  });
  const [armed, setArmed] = useState<"" | "overwrite" | "discard">("");
  const [err, setErr] = useState("");
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => { dialog.current?.focus(); }, [state.s]);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(""), 4000);
    return () => clearTimeout(t);
  }, [armed]);

  const sync = useCallback(async (overwrite: boolean) => {
    setState({ s: "syncing" });
    setArmed("");
    try {
      const n = await syncLocal(user.id, { overwrite });
      setState({ s: "ready", notice: n ? `${count(n)} saved to your account` : "" });
    } catch (e) { setState({ s: "failed", error: (e as Error).message, overwrite }); }
  }, [user.id]);
  useEffect(() => { if (syncNeed(user.id) === "merge") sync(false); }, [sync, user.id]);

  if (state.s === "ready") return children(state.notice);
  if (state.s === "syncing") return <div className="center muted" role="status">Saving this device's diary to your account</div>;

  const local = readLocal();
  const discard = () => {
    if (syncNeed(user.id) !== "none") clearLocal();
    setState({ s: "ready", notice: "" });
  };
  const signOut = async () => setErr((await onSignOut()) ?? "");
  const me = user.email || "this account";
  const owner = local?.owner?.email || "another account";
  const removeButton = (
    <button className="btn big danger" onClick={() => (armed === "discard" ? discard() : setArmed("discard"))}>
      {armed === "discard" ? "Tap again to remove it for good" : "Remove it and continue"}
    </button>
  );

  return (
    <div className="center">
      <div className="sync" ref={dialog} tabIndex={-1} role="alertdialog" aria-modal="true" aria-labelledby="sync-title" aria-describedby="sync-text">
        {state.s === "conflict" ? (
          <>
            <h1 id="sync-title">This device has another account's diary</h1>
            <p id="sync-text">
              The diary on this device ({contents(local)}) belongs to {owner}, so it can't sync to {me}.
              {local && hasChanges(local) && ` It has changes that were never saved to ${owner}.`} If you continue without it, it will be removed from this device.
            </p>
            <button className="btn primary big" onClick={signOut}>Sign out and keep it</button>
            {local && hasEntries(local) && (
              <button className="btn big danger" onClick={() => (armed === "overwrite" ? sync(true) : setArmed("overwrite"))}>
                {armed === "overwrite" ? `Tap again to replace everything in ${me}` : "Overwrite my account with it"}
              </button>
            )}
            {removeButton}
          </>
        ) : (
          <>
            <h1 id="sync-title">Couldn't save this device's diary</h1>
            <p id="sync-text">It is still on this device. If you continue without it, anything not yet saved to {me} will be lost.</p>
            <div className="banner err" role="alert">{state.error}</div>
            <button className="btn primary big" onClick={() => sync(state.overwrite)}>Try again</button>
            <button className="btn big" onClick={signOut}>Sign out and keep it</button>
            {removeButton}
          </>
        )}
        {err && <div className="banner err" role="alert">Couldn't sign out: {err}</div>}
      </div>
    </div>
  );
}
