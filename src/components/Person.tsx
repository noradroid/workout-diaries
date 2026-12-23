import { useState } from "react";

/** Who shared a workout: their photo and name, or an anonymous figure. */
export function Person({ name, photo, note }: { name: string | null; photo: string | null; note: string }) {
  const [broken, setBroken] = useState<string | null>(null); // the photo that failed to load
  return (
    <div className="person">
      <span className="avatar" aria-hidden>
        {photo && photo !== broken ? <img src={photo} alt="" referrerPolicy="no-referrer" onError={() => setBroken(photo)} />
          : name ? [...name][0].toUpperCase()
          : <svg width="24" height="24" viewBox="0 0 24 24"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5" /></svg>}
      </span>
      <span className="person-txt"><b>{name ?? "Anonymous"}</b><small>{note}</small></span>
    </div>
  );
}
