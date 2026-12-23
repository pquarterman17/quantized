// How a value is shared between the data sets, as a plain choice: Same, Per data set, Groups. Shown only where two or more data sets
// are switched on, and it changes nothing about whether the value is fitted (the box beside the number) or its limits. Groups bring
// a letter for each data set, on a short row of their own. The explanations are on hover.

import { LETTERS, type Choice, type Sharing } from "../../../lib/reflWsFamily";
import type { SetInfo } from "./reflWsCells";

export type Structure = "shared" | "separate" | "groups";
export const STRUCTURE_WORD: Record<Structure, string> = { shared: "Same", separate: "Per data set", groups: "Groups" };

type Share = Exclude<Choice, { state: "fixed" }>;

export function SharingSelect({ name, info, onChoose }: { name: string; info: Sharing; onChoose: (c: Share) => void }) {
  const pick = (s: Structure): Share => {
    if (s !== "groups") return { state: s };
    // First data set in A, the rest in B: a start the user edits on the row of letters.
    const letters = Object.fromEntries(info.sets.map((id, k) => [id, LETTERS[k === 0 ? 0 : 1]]));
    return { state: "groups", letters };
  };
  return (
    <select
      className="qz-select qzk-wsl-share"
      aria-label={`Sharing of ${name}`}
      value={info.structure}
      disabled={info.locked !== null}
      data-tip="Sharing"
      data-tip-desc={info.locked ?? "Same: one value for every data set. Per data set: each has its own. Groups: data sets in a group share one."}
      onChange={(e) => onChoose(pick(e.target.value as Structure))}
    >
      {(Object.keys(STRUCTURE_WORD) as Structure[]).map((s) => (
        <option key={s} value={s}>
          {STRUCTURE_WORD[s]}
        </option>
      ))}
    </select>
  );
}

export function GroupLetters({ info, sets, onChoose }: { info: Sharing; sets: SetInfo[]; onChoose: (c: Share) => void }) {
  if (info.structure !== "groups") return null;
  return (
    <div className="qzk-wsl-groups" role="group" aria-label="Groups of data sets">
      {info.sets.map((id) => {
        const s = sets.find((x) => x.id === id);
        return (
          <label key={id} className="qzk-wsl-group" style={{ color: s?.colour }}>
            <span>{s?.name ?? "data set"}</span>
            <select className="qz-select" aria-label={`Group of ${s?.name ?? "data set"}`} value={info.letters[id] ?? "A"} onChange={(e) => onChoose({ state: "groups", letters: { ...info.letters, [id]: e.target.value } })}>
              {LETTERS.slice(0, Math.max(2, info.sets.length)).map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        );
      })}
    </div>
  );
}
