// The Points tab of the box-look popup (plan item 53, S12): where the raw points of a box stand (over the box, or beside it, left or
// right), their jitter, size, shape, colour and opacity. Whether points are shown at all is the plot's own Points setting: while it is
// not "All" the fields are disabled with that reason.

import type { ReactNode } from "react";

import { POINT_PLACES, type BoxLook, type PointPlace, type PointsLook } from "../../../lib/boxLook";
import { Select } from "../../primitives";
import { Num, rowStyle, ShapeSelect, Well } from "./StatBoxFields";
import type { TabProps } from "./StatBoxTabs";

const PLACES: Record<PointPlace, string> = { over: "Over the box", left: "Left of the box", right: "Right of the box" };
const label = { margin: 0, minWidth: 92 } as const;

export function PointsTab({ look, set, base, pointsShown, jitter }: TabProps & { pointsShown: boolean; jitter: number }): ReactNode {
  const p: PointsLook = look.points ?? {};
  const patch = (q: Partial<PointsLook>): void => {
    const next: Record<string, unknown> = { ...p, ...q };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    set({ points: Object.keys(next).length ? (next as PointsLook) : undefined } as Partial<BoxLook>);
  };
  const why = pointsShown ? undefined : "Points are shown by the graph's Points setting: set it to All.";
  return (
    <div style={{ marginTop: 8 }} title={why}>
      {why && <div className="qzk-ds-meta">{why}</div>}
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Place</span>
        <Select aria-label="Points place" disabled={!pointsShown} value={p.where ?? "over"} options={POINT_PLACES.map((v) => ({ value: v, label: PLACES[v] }))} onChange={(e) => patch({ where: e.target.value === "over" ? undefined : (e.target.value as PointPlace) })} />
        <span className="qzk-ds-meta">jitter</span>
        <Num label="Points jitter" value={p.jitter} lo={0} hi={100} scale={100} unit="%" placeholder={String(Math.round(jitter * 100))} off={!pointsShown} onSet={(v) => patch({ jitter: v })} />
      </div>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Symbol</span>
        <ShapeSelect label="Points shape" value={p.shape} fallback="circle" onChange={(s) => patch({ shape: s === "circle" ? undefined : s })} />
        <Num label="Points size" value={p.size} lo={1} hi={20} unit="pt" presets="symbol" placeholder="4" off={!pointsShown} onSet={(v) => patch({ size: v })} />
      </div>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Colour</span>
        <Well label="Points colour" value={p.fill} fallback={base} onChange={(c) => patch({ fill: c })} />
        <span className="qzk-ds-meta">edge</span>
        <Well label="Points edge" value={p.edge} fallback={p.fill ?? base} onChange={(c) => patch({ edge: c })} />
        <span className="qzk-ds-meta">opacity</span>
        <Num label="Points opacity" value={p.opacity} lo={0} hi={100} scale={100} unit="%" placeholder="55" off={!pointsShown} onSet={(v) => patch({ opacity: v })} />
      </div>
    </div>
  );
}
