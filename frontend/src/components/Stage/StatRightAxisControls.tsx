// The Stat Stage's right-hand Y axis for a box or violin plot (F-967): which plotted columns are drawn against it, its range, tick
// step and title. Opt-in: with no column assigned the plot has one axis, as always. Each change is ONE `setDist2Extra` write (one
// undo step; the keys are sparse, `lib/statRightAxis`). The columns are the plot's own (one box per plotted column), so the list
// is absent while a "group by" pick or another plot kind is active. A facet grid (F-985) draws the same assignment in every panel.

import { useState, type ReactNode } from "react";

import { axisLimitRefusal } from "../../lib/statOptionRules";
import { Button } from "../primitives";
import { Checkbox } from "../primitives/Checkbox";
import { TitleField } from "./StatDist2ExtraControls";
import StatOptionField from "./StatOptionField";
import { rightRefusal } from "./statRightSpace";
import type { StatStageState } from "./useStatStageTypes";

function Field({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }} title={title}>
      {label}
      {children}
    </label>
  );
}

const positive = (n: number) => (n > 0 ? null : "the step must be greater than 0");

export default function StatRightAxisControls({ st }: { st: StatStageState }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<{ lo?: number; hi?: number }>({});
  const e = st.dist2.extra;
  const cols = (st.plotted.length ? st.plotted : [st.valueCol]).filter((c) => c >= 0);
  if ((st.mode !== "box" && st.mode !== "violin") || st.groupCol != null || cols.length < 2) return null;
  const on = new Set(e.rightCols ?? []);
  const label = (c: number) => st.columns.find((k) => k.index === c)?.label ?? `column ${c}`;
  const lo = draft.lo ?? e.rightRange?.[0];
  const hi = draft.hi ?? e.rightRange?.[1];
  const setEnd = (end: "lo" | "hi", v: number | undefined) => {
    const next = { lo, hi, [end]: v };
    setDraft(next.lo !== undefined && next.hi !== undefined ? {} : { lo: next.lo, hi: next.hi }); // a pair is stored once both ends are set
    st.setDist2Extra({ rightRange: next.lo !== undefined && next.hi !== undefined ? [next.lo, next.hi] : undefined, ...(next.lo === undefined || next.hi === undefined ? { rightStep: undefined } : {}) });
  };
  const toggle = (c: number, v: boolean) => {
    const next = [...(v ? [...on, c] : [...on].filter((x) => x !== c))].sort((a, b) => a - b);
    st.setDist2Extra({ rightCols: next.length ? next : undefined, ...(next.length ? {} : { rightRange: undefined, rightStep: undefined, rightTitle: undefined }) });
  };
  const why = e.rightCols?.length ? rightRefusal(st.draw) : null;
  return (
    <>
      <Button
        size="sm" aria-expanded={open} aria-label="Right axis"
        title="Draw some columns against a second, right-hand value axis with its own range and title"
        onClick={() => setOpen(!open)}
      >
        {`Right axis${on.size ? ` (${on.size})` : ""} ${open ? "▴" : "▾"}`}
      </Button>
      {open && (
        <div role="group" aria-label="Right axis options" style={{ flexBasis: "100%", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 10px" }}>
          {cols.map((c) => (
            <Checkbox key={c} checked={on.has(c)} onChange={(v) => toggle(c, v)} ariaLabel={`${label(c)} on the right axis`} title={`Draw ${label(c)} against the right axis`}>
              {label(c)}
            </Checkbox>
          ))}
          {on.size > 0 && (
            <>
              <Field label="from" title="The lowest value of the right axis (blank: fitted to the right-hand columns)">
                <StatOptionField value={lo} refusal={axisLimitRefusal} label="right axis from" onValue={(v) => setEnd("lo", v)} />
              </Field>
              <Field label="to" title="The highest value of the right axis (blank: fitted to the right-hand columns)">
                <StatOptionField value={hi} refusal={(n) => axisLimitRefusal(n) ?? (lo !== undefined && n <= lo ? "the top must be above the bottom" : null)} label="right axis to" onValue={(v) => setEnd("hi", v)} />
              </Field>
              <Field label="step" title="Distance between the right axis' ticks, from its first end (blank: automatic); needs both ends">
                <StatOptionField value={e.rightStep} refusal={positive} label="right axis step" width={44} disabled={e.rightRange === undefined} onValue={(rightStep) => st.setDist2Extra({ rightStep })} />
              </Field>
              <Field label="title" title="The right axis' title (blank: none)">
                <TitleField label="right axis title" value={e.rightTitle ?? ""} onCommit={(rightTitle) => st.setDist2Extra({ rightTitle })} />
              </Field>
              {why && <span role="note" style={{ fontSize: 10, opacity: 0.8 }}>{`Right axis not drawn: ${why}`}</span>}
            </>
          )}
        </div>
      )}
    </>
  );
}
