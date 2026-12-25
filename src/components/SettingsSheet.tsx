import { useEffect, useRef } from "react";
import type { Settings } from "../lib/settings";

/** Preferences for this device. */
export function SettingsSheet({ settings, onChange, onClose }: { settings: Settings; onChange: (s: Settings) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = ""; document.removeEventListener("keydown", onKey); opener?.focus?.(); };
  }, [onClose]);

  return (
    <div className="scrim">
      <div className="sheet share" ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Settings">
        <div className="sheet-head">
          <span />
          <h2>Settings</h2>
          <button className="btn ghost end" onClick={onClose}>Close</button>
        </div>
        <div className="sheet-body">
          <div className="panel switches">
            <label className="switch">
              <span><b>Muscles to work on</b><small>Suggestions in your diary for muscles you haven't trained lately</small></span>
              <input type="checkbox" role="switch" aria-label="Muscles to work on" checked={settings.staleHints}
                onChange={(e) => onChange({ ...settings, staleHints: e.target.checked })} />
            </label>
          </div>
          <div className="hint">Saved on this device.</div>
        </div>
      </div>
    </div>
  );
}
