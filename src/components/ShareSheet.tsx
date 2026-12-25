import { useEffect, useRef, useState } from "react";
import type { Workout } from "../lib/types";
import { getShare, NAME_MAX, saveShare, shareUrl, stopSharing, type Profile, type Share } from "../lib/share";
import { NATIVE } from "../lib/backend";
import { Person } from "./Person";
import { headline } from "../lib/summary";
import { workoutImage } from "./shareImage";

interface Props {
  w: Workout;
  profile: Profile | null; // null: signed out, so the workout is only on this device
  onSignIn?: () => void; // absent where there are no accounts (the artifact build): only the image is offered
  onClose: () => void;
}

/** Shares a workout as an image, and makes its share link and sets what that shows. */
export function ShareSheet({ w, profile, onSignIn, onClose }: Props) {
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; opener?.focus?.(); };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="scrim">
      <div className="sheet share" ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Share workout">
        <div className="sheet-head">
          <button className="btn ghost" onClick={onClose}>Close</button>
          <h2>Share workout</h2>
          <span />
        </div>
        {profile ? <Settings w={w} profile={profile} /> : (
          <div className="sheet-body">
            <ImagePanel w={w} />
            {onSignIn && (
              <>
                <h3 className="share-h">Link</h3>
                <p className="share-lead">This workout is saved on this device only. Sign in to save it to your account, then you can share a link to it.</p>
                <button className="btn primary big" onClick={onSignIn}>Sign in</button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Settings({ w, profile }: { w: Workout; profile: Profile }) {
  const [share, setShare] = useState<Share | null | undefined>(undefined); // undefined: loading
  const [showName, setShowName] = useState(false);
  const [name, setName] = useState(profile.name);
  const [showPhoto, setShowPhoto] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    let live = true;
    getShare(w.id).then((s) => {
      if (!live) return;
      setShare(s);
      if (!s) return;
      setShowName(s.name != null); setShowPhoto(s.photo != null); setShowNotes(s.showNotes);
      if (s.name) setName(s.name);
    }, (e: Error) => { if (live) setErr(e.message); });
    return () => { live = false; };
  }, [w.id]);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => { setArmed(false); setMsg("The link is still on. Tap twice to turn it off."); }, 5000);
    return () => clearTimeout(t);
  }, [armed]);

  if (share === undefined) {
    return (
      <div className="sheet-body">
        <ImagePanel w={w} />
        {err ? <div className="banner err" role="alert">Couldn't load sharing: {err}</div> : <div className="empty small">Loading</div>}
      </div>
    );
  }

  const photo = profile.photo ?? share?.photo ?? null;
  const want = { name: showName ? name.trim() : null, photo: showName && showPhoto ? photo : null, showNotes };
  const dirty = !!share && (want.name !== share.name || !want.photo !== !share.photo || want.showNotes !== share.showNotes);
  const hasNotes = !!w.notes || w.activities.some((a) => a.note);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr(""); setMsg("");
    try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const saveAndCopy = () => run(async () => {
    shareUrl(""); // throws before a link exists if this build can't make one
    const s = share && !dirty ? share : await saveShare(w.id, want, share?.id);
    setShare(s);
    // Browsers can refuse to copy (no permission, or too long after the tap); the link is on screen either way.
    try { await navigator.clipboard.writeText(shareUrl(s.id)); setMsg("Link copied"); }
    catch { setMsg("Your browser didn't allow copying. Select the link above and copy it."); }
  });
  const stop = () => run(async () => {
    await stopSharing(share!.id);
    setShare(null); setArmed(false); setMsg("Link turned off. The old link no longer works.");
  });
  let url = "";
  if (share) try { url = shareUrl(share.id); } catch { /* no address in this build; copying says so */ }

  return (
    <>
      <div className="sheet-body">
        <ImagePanel w={w} />
        <h3 className="share-h">Link</h3>
        <p className="share-lead">Anyone with the link can see this workout without an account: its title, date, time of day, effort, exercises and numbers. Later edits show too.</p>

        <div className="panel"><Person name={want.name || null} photo={want.photo} note="How you appear to them" /></div>

        <div className="panel switches">
          <Switch label="Show my name" hint="When off, you share anonymously" on={showName} onChange={setShowName} />
          {showName && (
            <input type="text" aria-label="Name to show" placeholder="Name to show" maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
          )}
          {showName && photo && <Switch label="Show my photo" hint="From your Google account" on={showPhoto} onChange={setShowPhoto} />}
          {(hasNotes || showNotes) && <Switch label="Show notes" hint="On the workout and its exercises" on={showNotes} onChange={setShowNotes} />}
        </div>

        {url && <input type="text" readOnly aria-label="Share link" value={url} onFocus={(e) => e.target.select()} />}
        {err && <div className="banner err" role="alert">{err}</div>}
        <div className="hint" role="status">{dirty ? "Your changes aren't on the link until you save." : msg}</div>
      </div>
      <div className="sheet-foot">
        <button className="btn primary big" disabled={busy || want.name === ""} onClick={saveAndCopy}>
          {!share ? "Create link and copy" : dirty ? "Save and copy link" : "Copy link"}
        </button>
        {share && (
          <button className="btn ghost danger big" disabled={busy} onClick={() => { if (armed) stop(); else { setMsg(""); setArmed(true); } }}>
            {armed ? "Tap again to turn it off for good" : "Turn off link"}
          </button>
        )}
      </div>
    </>
  );
}

function Switch({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="switch">
      <span><b>{label}</b><small>{hint}</small></span>
      <input type="checkbox" role="switch" aria-label={label} checked={on} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** Android app only. Not inside a try, where the bundler would keep the import in the web build. */
async function inApp(method: "saveImage" | "shareImage", f: File) {
  if (NATIVE) await (await import("../lib/native"))[method](f);
}

/** The workout as a picture, made only when asked for: shared straight to an app where the device can, else saved. */
function ImagePanel({ w }: { w: Workout }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const made = useRef<{ w: Workout; file: File } | null>(null); // kept so a second tap shares at once
  const canShare = NATIVE || !!navigator.canShare?.({ files: [new File([], "x.png", { type: "image/png" })] });

  const file = async () => {
    if (made.current?.w === w) return made.current.file;
    const f = new File([await workoutImage(w)], `workout-${w.date}.png`, { type: "image/png" });
    made.current = { w, file: f };
    return f;
  };
  const run = async (fn: (f: File) => Promise<void>) => {
    setBusy(true); setMsg("");
    try { await fn(await file()); } catch (e) { setMsg(`Couldn't make the image: ${(e as Error).message}`); } finally { setBusy(false); }
  };
  const save = () => run(async (f) => {
    if (NATIVE) {
      try { await inApp("saveImage", f); setMsg("Saved to your photos."); }
      catch (e) { setMsg(`Couldn't save the image: ${(e as Error).message}`); }
      return;
    }
    const url = URL.createObjectURL(f);
    const a = Object.assign(document.createElement("a"), { href: url, download: f.name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
  const share = () => run(async (f) => {
    try {
      if (NATIVE) await inApp("shareImage", f);
      else await navigator.share({ files: [f], title: headline(w) });
    }
    catch (e) {
      const name = (e as Error).name;
      // Some browsers allow sharing only straight after a tap, and making the image took a moment.
      if (name === "NotAllowedError") setMsg("The image is ready. Tap Share image again.");
      else if (name !== "AbortError") setMsg("Sharing didn't work here. Save the image and share it from your photos.");
    }
  });

  return (
    <section className="share-img" aria-label="Share as image">
      <h3 className="share-h">Image</h3>
      <div className="row">
        {canShare && <button className="btn primary" disabled={busy} onClick={share}>Share image</button>}
        <button className={`btn${canShare ? "" : " primary"}`} disabled={busy} onClick={save}>Save image</button>
      </div>
      <div className="hint" role="status">{busy ? "Making the image" : msg || "A picture of this workout with its muscles. Notes aren't included."}</div>
    </section>
  );
}
