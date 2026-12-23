// The value menu: how one value is fitted. The mark after a number says it (hollow = fixed, filled = one value for all data,
// a diamond = separate for each data set, a half = in groups); a click opens the choices under the row, in the table's own flow
// (nothing floats over a plot or hides behind a scrolled table):
//
//   Fixed | Fit, one value for all data | Fit, separate for each data set | Fit, in groups (a letter per data set) | limits
//
// The same menu serves a value that has no data sets to share between (scale, background, the second domain): then it offers
// Fixed and Fit only. Pure view: the state and the choices come in, nothing is written here.

import { useState } from "react";

import BufferedNumberField from "../../primitives/BufferedNumberField";
import { LETTERS, type Choice, type Letter, type ShareState, type Sharing } from "./reflWsSharing";
import type { SampleId } from "./reflWsTypes";
import type { SetInfo } from "./reflWsCells";

const STATE_WORD: Record<ShareState, string> = { fixed: "fixed", shared: "fitted", separate: "fitted separately", groups: "fitted in groups" };
const STATE_GLYPH: Record<ShareState, string> = { fixed: "○", shared: "●", separate: "◆", groups: "◐" };

/** The mark after a value: its state at a glance, and the button that opens the menu. */
export function ValueMark({ label, state, open, onClick, tip }: { label: string; state: ShareState; open: boolean; onClick: () => void; tip?: string }) {
  return (
    <button
      type="button"
      className="qzk-ws-vmark"
      data-state={state}
      aria-label={`${label} ${STATE_WORD[state]}`}
      aria-haspopup="true"
      aria-expanded={open}
      data-tip={tip ?? "Fixed or fitted, and shared between data sets. Click to choose."}
      onClick={onClick}
    >
      <span aria-hidden="true">{STATE_GLYPH[state]}</span>
    </button>
  );
}

export interface LimitsView {
  min: number | null;
  max: number | null;
  /** The limits the fit uses where none is typed (grey in the empty box): the box shows what the fit really does. */
  usedMin?: number;
  usedMax?: number;
  /** The stored number as the box shows it, and back. */
  show: (v: number) => number;
  store: (v: number) => number;
}

const OPTIONS: { state: ShareState; text: string; tip: string }[] = [
  { state: "fixed", text: "Fixed", tip: "The fit leaves this value alone." },
  { state: "shared", text: "Fit, one value for all data", tip: "Every data set has the same value, and the fit finds it." },
  { state: "separate", text: "Fit, separate for each data set", tip: "Every data set has its own value, and the fit finds each." },
  { state: "groups", text: "Fit, in groups", tip: "Data sets in the same group share one value." },
];

export default function ValueMenu({
  label,
  sharing,
  sets,
  limits,
  message,
  free = false,
  onChoose,
  onLimits,
  onUnset,
}: {
  label: string;
  /** Null for a value with no data sets to share between. */
  sharing: Sharing | null;
  sets: SetInfo[];
  limits: LimitsView;
  /** Why the last choice was refused. */
  message: string | null;
  /** Without `sharing`: the value is fitted now. */
  free?: boolean;
  onChoose: (c: Choice) => void;
  onLimits: (p: { min?: number | null; max?: number | null }) => void;
  /** A value that may be left out altogether (a dead layer): the choice that sends nothing for it. */
  onUnset?: () => void;
}) {
  const several = sharing !== null && sharing.sets.length > 1;
  const state: ShareState = sharing ? sharing.state : free ? "shared" : "fixed";
  const [grouping, setGrouping] = useState(false);
  const letters = (sharing?.letters ?? {}) as Record<string, Letter>;
  const draft = (): Partial<Record<SampleId, Letter>> => {
    if (sharing?.structure === "groups") return letters as Partial<Record<SampleId, Letter>>;
    // A first split: the first data set alone, the others together.
    return Object.fromEntries((sharing?.sets ?? []).map((s, k) => [s, k === 0 ? "A" : "B"]));
  };
  const options = several ? OPTIONS : OPTIONS.filter((o) => o.state === "fixed" || o.state === "shared");
  return (
    <div className="qzk-ws-vmenu" role="group" aria-label={`How ${label} is fitted`}>
      <div className="qzk-ws-vopts">
        {options.map((o) => {
          const on = o.state === state;
          const text = !several && o.state === "shared" ? "Fit" : o.text;
          return (
            <button
              key={o.state}
              type="button"
              className="qzk-ws-vopt"
              aria-pressed={on}
              data-tip={o.tip}
              onClick={() => {
                if (o.state === "groups") {
                  setGrouping(true);
                  onChoose({ state: "groups", letters: draft() });
                } else {
                  setGrouping(false);
                  onChoose({ state: o.state } as Choice);
                }
              }}
            >
              <span aria-hidden="true">{STATE_GLYPH[o.state]}</span> {text}
            </button>
          );
        })}
      </div>
      {several && (grouping || state === "groups") && sharing && (
        <div className="qzk-ws-vgroups" role="group" aria-label="Groups of data sets">
          {sharing.sets.map((id) => {
            const info = sets.find((s) => s.id === id);
            return (
              <label key={id} className="qzk-ws-vgroup" style={{ color: info?.colour }}>
                <span className="qzk-ws-vgname">{info?.name ?? "data set"}</span>
                <select
                  className="qz-select"
                  aria-label={`Group of ${info?.name ?? "data set"}`}
                  value={letters[id] ?? "A"}
                  onChange={(e) => onChoose({ state: "groups", letters: { ...letters, [id]: e.target.value } })}
                >
                  {LETTERS.slice(0, Math.max(2, sharing.sets.length)).map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      )}
      {onUnset && (
        <button type="button" className="qzk-ws-vopt" onClick={onUnset} data-tip="The layer has none: nothing is sent for it.">
          Not used
        </button>
      )}
      <div className="qzk-ws-vlimits" role="group" aria-label="Limits">
        <span>Limits</span>
        <label className="qzk-ws-vlim">
          <span>min</span>
          <BufferedNumberField
            className="qzk-ws-num"
            aria-label={`${label} minimum`}
            placeholder={limits.usedMin === undefined ? undefined : String(Number(limits.show(limits.usedMin).toPrecision(5)))}
            width={64}
            value={limits.min === null ? undefined : limits.show(limits.min)}
            onValue={(v) => onLimits({ min: v === undefined ? null : limits.store(v) })}
          />
        </label>
        <label className="qzk-ws-vlim">
          <span>max</span>
          <BufferedNumberField
            className="qzk-ws-num"
            aria-label={`${label} maximum`}
            placeholder={limits.usedMax === undefined ? undefined : String(Number(limits.show(limits.usedMax).toPrecision(5)))}
            width={64}
            value={limits.max === null ? undefined : limits.show(limits.max)}
            onValue={(v) => onLimits({ max: v === undefined ? null : limits.store(v) })}
          />
        </label>
      </div>
      {message && (
        <div className="qzk-ws-msg" role="alert">
          {message}
        </div>
      )}
    </div>
  );
}
