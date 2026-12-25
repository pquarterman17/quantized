// The tabs of the violin, strip and paired look popups (plan item 53, S30-S32, S35-S37). Every field is optional: empty / "auto" keeps what the
// plot was drawn with.

import type { ReactNode } from "react";

import type { InnerKind } from "../../../lib/statModeLook";
import { INNER_KINDS } from "../../../lib/statModeLook";
import { VIOLIN_DEFAULTS } from "../../../lib/statModeLookWire";
import type { PointsLook } from "../../../lib/boxLook";
import BandwidthPicker from "../../Stage/StatBandwidth";
import { Select } from "../../primitives";
import { MarkRow } from "./StatBoxMarksTab";
import { Num, rowStyle, ShapeSelect, Well } from "./StatBoxFields";
import type { TabProps } from "./StatBoxTabs";

const label = { margin: 0, minWidth: 92 } as const;
const INNER_NAMES: Record<InnerKind, string> = { box: "Inner box", none: "None", median: "Median", quartiles: "Quartiles", both: "Median and quartiles" };

export function BodyTab({ look, set, base }: TabProps): ReactNode {
  const D = VIOLIN_DEFAULTS;
  return (
    <div style={{ marginTop: 8 }}>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Fill</span>
        <Well label="Fill colour" value={look.fillColor} fallback={base} onChange={(c) => set({ fillColor: c })} />
        <span className="qzk-ds-meta">opacity</span>
        <Num label="Fill opacity" value={look.fillAlpha} lo={0} hi={100} scale={100} unit="%" placeholder={String(D.fillAlpha * 100)} onSet={(v) => set({ fillAlpha: v })} />
      </div>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Border</span>
        <Well label="Border colour" value={look.edgeColor} fallback={base} onChange={(c) => set({ edgeColor: c })} />
        <span className="qzk-ds-meta">width</span>
        <Num label="Border width" value={look.edgeWidth} lo={0.1} hi={10} unit="pt" presets="line" placeholder={String(D.edgeWidth)} onSet={(v) => set({ edgeWidth: v })} />
      </div>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Width</span>
        <Num label="Violin width" value={look.width} lo={5} hi={100} unit="%" placeholder={String(D.width)} title="The violin's width in percent of its slot" onSet={(v) => set({ width: v })} />
        <span className="qzk-ds-meta">of its slot</span>
      </div>
    </div>
  );
}

export function InnerTab({ look, set, base }: TabProps): ReactNode {
  const kind = look.inner ?? "box";
  return (
    <div style={{ marginTop: 8 }}>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Inside</span>
        <Select aria-label="Inner marks" options={INNER_KINDS.map((k) => ({ value: k, label: INNER_NAMES[k] }))} value={kind} onChange={(e) => set({ inner: e.target.value === "box" ? undefined : (e.target.value as InnerKind) })} />
      </div>
      <div style={rowStyle} title={kind === "none" ? "Nothing is drawn inside the violin" : undefined}>
        <span className="qzk-field-lbl" style={label}>Colour</span>
        <Well label="Inner colour" value={look.innerColor} fallback="#222222" onChange={(c) => set({ innerColor: c })} />
        <span className="qzk-ds-meta">{kind === "box" ? "bar width" : "line width"}</span>
        <Num label="Inner width" value={look.innerWidth} lo={0.1} hi={10} unit="pt" presets="line" placeholder={kind === "box" ? "3" : "2 / 1"} off={kind === "none"} onSet={(v) => set({ innerWidth: v })} />
      </div>
      <MarkRow name="Mean" mark={look.mean} def={{ shape: "diamond", size: 7 }} on={!!look.mean?.on} base={base} onChange={(m) => set({ mean: Object.keys(m).length ? m : undefined })} />
    </div>
  );
}

export function KernelTab({ look, setAll, scopeAll }: { look: TabProps["look"]; setAll: (patch: Partial<TabProps["look"]>) => void; scopeAll: boolean }): ReactNode {
  const why = scopeAll ? undefined : "The kernel belongs to the whole plot: choose All groups.";
  return (
    <div style={{ marginTop: 8 }} title={why}>
      {why && <div className="qzk-ds-meta">{why}</div>}
      <div style={{ ...rowStyle, opacity: scopeAll ? 1 : 0.5, pointerEvents: scopeAll ? "auto" : "none" }}>
        <BandwidthPicker value={look.bandwidth ?? "scott"} onChange={(bandwidth) => setAll({ bandwidth: bandwidth === "scott" ? undefined : bandwidth })} />
      </div>
    </div>
  );
}

export function StripPointsTab({ look, set, base, pointsShown }: TabProps & { pointsShown: boolean }): ReactNode {
  const p: PointsLook = look.points ?? {};
  const patch = (q: Partial<PointsLook>): void => {
    const next: Record<string, unknown> = { ...p, ...q };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    set({ points: Object.keys(next).length ? (next as PointsLook) : undefined });
  };
  const why = pointsShown ? undefined : "Points are hidden by the graph's Points setting: set it to All.";
  return (
    <div style={{ marginTop: 8 }} title={why}>
      {why && <div className="qzk-ds-meta">{why}</div>}
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Symbol</span>
        <ShapeSelect label="Points shape" value={p.shape} fallback="circle" onChange={(s) => patch({ shape: s === "circle" ? undefined : s })} />
        <Num label="Points size" value={p.size} lo={1} hi={20} unit="pt" presets="symbol" placeholder="4" off={!pointsShown} onSet={(v) => patch({ size: v })} />
      </div>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={label}>Colour</span>
        <Well label="Points fill" value={p.fill} fallback={base} onChange={(c) => patch({ fill: c })} />
        <span className="qzk-ds-meta">edge</span>
        <Well label="Points edge" value={p.edge} fallback={p.fill ?? base} onChange={(c) => patch({ edge: c })} />
        <span className="qzk-ds-meta">opacity</span>
        <Num label="Points opacity" value={p.opacity} lo={0} hi={100} scale={100} unit="%" placeholder="55" off={!pointsShown} onSet={(v) => patch({ opacity: v })} />
      </div>
    </div>
  );
}
