// The Axis popup's Y2 tab on a box / violin plot of the Statistics stage (F-986): which plotted columns sit on the right-hand
// value axis, its range, step and title. The tab edits a text draft and Apply writes ONE `StatPicks.dist2Extra` patch (the keys
// the stage's tray control writes, `StatRightAxisControls`), so the two are views of one state. Lazy (the popup's chunk).

import { useMemo, useState, type ReactNode } from "react";

import { effectiveChannels } from "../../../lib/plotdata";
import { cleanDist2Extra, mergeDist2Extra } from "../../../lib/statDist2Extra";
import { rightDraftErrors, rightDraftOf, rightDraftPatch, type RightDraft } from "../../../lib/statRightAxisEdit";
import { setStatPicks } from "../../../store/statLevelOptions";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { Checkbox } from "../../primitives/Checkbox";
import AxisTextInput from "./AxisTextInput";

const NAME = "Y2 (right) axis";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "130px 1fr", alignItems: "center", gap: 8 }}>
      <span>{label}</span>
      {children}
    </label>
  );
}

export interface StatRightAxis {
  /** The plot can carry a right-hand value axis (a box or violin plot): the popup offers the Y2 tab. */
  available: boolean;
  errors: string[];
  /** Write the draft when it differs from the saved picks (call inside the popup's apply session). */
  commit: () => void;
  tab: ReactNode;
}

export function useStatRightAxis(stat: string | null): StatRightAxis {
  const active = useActiveDataset();
  const yKeys = useApp((s) => s.yKeys), xKey = useApp((s) => s.xKey), seriesOrder = useApp((s) => s.seriesOrder);
  const picks = useApp((s) => s.statPicks);
  const saved = useMemo(() => rightDraftOf(cleanDist2Extra(picks.dist2Extra)), [picks.dist2Extra]);
  const [draft, setDraft] = useState<RightDraft>(saved);
  const available = stat === "box" || stat === "violin";
  const cols = useMemo( // the plotted columns; an Origin page's X-column box (-1) has no column to assign
    () => (active ? effectiveChannels(active.data, yKeys, xKey, active.channelRoles, seriesOrder) : []),
    [active, yKeys, xKey, seriesOrder],
  );
  const errors = available ? rightDraftErrors(draft) : [];
  const set = (patch: Partial<RightDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const toggle = (c: number, on: boolean) => set({ cols: on ? [...draft.cols, c].sort((a, b) => a - b) : draft.cols.filter((x) => x !== c) });
  const grouped = picks.cols?.group?.[0] != null;
  const tab = (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <h3 style={{ margin: "4px 0" }}>{NAME} — columns and scale</h3>
      <div className="qzk-helptext" role="note">
        Columns ticked here are drawn against the right-hand value axis, with its own range, step and title; the others stay on the left (Y) axis. It is not drawn with significance marks, a log or reversed value axis, or a &ldquo;group by&rdquo; pick.
      </div>
      {grouped && <div className="qzk-helptext" role="note">A &ldquo;group by&rdquo; column is picked: boxes are per group, so the right axis is not drawn until it is cleared.</div>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px" }} role="group" aria-label="Columns on the right axis">
        {cols.map((c) => {
          const label = active?.data.labels[c] ?? `column ${c}`;
          return (
            <Checkbox key={c} checked={draft.cols.includes(c)} onChange={(v) => toggle(c, v)} ariaLabel={`${label} on the right axis`} title={`Draw ${label} against the right axis`}>
              {label}
            </Checkbox>
          );
        })}
      </div>
      <Row label="Title">
        <AxisTextInput label={`${NAME} Title`} value={draft.title} placeholder="none" disabled={draft.cols.length === 0} title="The right axis' title, drawn turned to read downward (blank: none)" onText={(title) => set({ title })} />
      </Row>
      <Row label="From">
        <AxisTextInput label={`${NAME} From`} value={draft.from} placeholder="auto" disabled={draft.cols.length === 0} title="The lowest value of the right axis (blank with To: fitted to the right-hand columns)" onText={(from) => set({ from })} />
      </Row>
      <Row label="To">
        <AxisTextInput label={`${NAME} To`} value={draft.to} placeholder="auto" disabled={draft.cols.length === 0} title="The highest value of the right axis (blank with From: fitted to the right-hand columns)" onText={(to) => set({ to })} />
      </Row>
      <Row label="Major increment">
        <AxisTextInput label={`${NAME} Major increment`} value={draft.step} placeholder="auto" disabled={draft.cols.length === 0} title="Distance between the right axis' ticks from its first end (blank: automatic); needs From and To" onText={(step) => set({ step })} />
      </Row>
    </div>
  );
  return {
    available,
    errors,
    commit: () => {
      if (!available || JSON.stringify(draft) === JSON.stringify(saved)) return;
      const patch = rightDraftPatch(draft);
      setStatPicks((p) => ({ ...p, dist2Extra: mergeDist2Extra(p.dist2Extra, patch) }), "edit Y2 (right) axis");
    },
    tab,
  };
}
