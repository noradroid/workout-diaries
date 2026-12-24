import { useEffect, useRef, useState } from "react";
import { contents, differences, type Answers, type Choice, type Clash, type ClashKind } from "../lib/clash";
import { fmtDay } from "../lib/format";

const WHY: Record<ClashKind, string> = {
  "changed-here": "You edited this workout on this device while signed out.",
  "changed-account": "This workout was edited in your account since this device last synced.",
  "changed-both": "This workout was edited both on this device and in your account.",
  changed: "This device and your account have different versions of this workout.",
  "deleted-here": "You deleted this workout on this device while signed out. It is still in your account.",
  "deleted-account": "This workout was deleted from your account. It is still on this device.",
  similar: "These may be the same workout logged twice.",
};
const choices = (kind: ClashKind): [Choice, string][] =>
  kind === "deleted-here" ? [["device", "Delete it from my account"], ["account", "Keep it"]]
    : kind === "deleted-account" ? [["device", "Put it back in my account"], ["account", "Leave it deleted"]]
      : [["device", "Use this device's version"], ["account", "Use the account's version"], ["both", "Keep both"]];

interface Props { clashes: Clash[]; onDone: (answers: Answers) => void; onSignOut: () => void }

/** One page for each workout the user has to decide on. Nothing is applied before the last one. */
export function ClashPages({ clashes, onDone, onSignOut }: Props) {
  const [page, setPage] = useState(0);
  const [answers, setAnswers] = useState<Answers>(new Map());
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [page]);

  const c = clashes[page];
  const w = (c.device ?? c.account)!;
  const last = page === clashes.length - 1;
  return (
    <>
      <div className="muted">{page + 1} of {clashes.length}</div>
      <h1 id="sync-title" ref={heading} tabIndex={-1}>{w.title || w.activities.map((a) => a.name).join(", ") || "Workout"}, {fmtDay(w.date)}</h1>
      <p id="sync-text">{WHY[c.kind]}</p>
      {c.device && c.account ? (
        <table className="diff">
          <thead><tr><th scope="col">Difference</th><th scope="col">This device</th><th scope="col">Account</th></tr></thead>
          <tbody>
            {differences(c.device, c.account).map((r, i) => <tr key={i}><th scope="row">{r.label}</th><td>{r.device}</td><td>{r.account}</td></tr>)}
          </tbody>
        </table>
      ) : (
        <table className="diff">
          <tbody>{contents(w).map(([label, v], i) => <tr key={i}><th scope="row">{label}</th><td>{v}</td></tr>)}</tbody>
        </table>
      )}
      <fieldset className="picks" key={c.key}>
        <legend>What should happen?</legend>
        {choices(c.kind).map(([choice, label]) => (
          <label key={choice}>
            <input type="radio" name="choice" checked={answers.get(c.key) === choice} onChange={() => setAnswers(new Map(answers).set(c.key, choice))} />
            {label}
          </label>
        ))}
      </fieldset>
      <div className="pager">
        {page > 0 && <button className="btn big" onClick={() => setPage(page - 1)}>Back</button>}
        <button className="btn primary big" disabled={!answers.has(c.key)} onClick={() => (last ? onDone(answers) : setPage(page + 1))}>
          {last ? "Save choices" : "Next"}
        </button>
      </div>
      <p>Nothing changes until you save.</p>
      <button className="btn ghost" onClick={onSignOut}>Sign out and decide later</button>
    </>
  );
}
