// "Frame" rows of the Axis popup of a panel, a cell of a panel window or a single plot: a rectangle of its own round the plot area (on or off,
// colour, width in points), drawn on screen and in the export. Absent = the page as it is. Three rows of the popup's own grid (label, then the field), so none is
// wider than the popup.
import SizeCombo from "../../primitives/SizeCombo";
import type { CSSProperties, ReactNode } from "react";

import { FRAME_PT } from "../../../lib/panelFrame";
import type { FrameDraft } from "../../../lib/panelFrameEdit";
import AxisColorField from "./AxisColorField";
import Icon from "../../primitives/Icon";
import { DOT } from "../../../lib/glyphPaths";

const ROW: CSSProperties = { display: "grid", gridTemplateColumns: "130px minmax(0, 1fr)", alignItems: "center", gap: 8 };

function Line({ label, mark, children }: { label: string; mark?: string | null; children: ReactNode }) {
  return (
    <label className="qzk-field-lbl" style={ROW} title={mark ?? undefined}>
      <span>{label}{mark ? <span aria-label={mark} style={{ color: "var(--accent)", marginLeft: 4 }}><Icon d={DOT} solid /></span> : null}</span>
      {children}
    </label>
  );
}

export default function PanelFrameRow({ draft, set, mark, what = "panel" }: { draft: FrameDraft; set: (d: FrameDraft) => void; mark: string | null; what?: "panel" | "plot" }) {
  return (
    <>
      <Line label="Frame" mark={mark}>
        <input type="checkbox" aria-label={`${what === "plot" ? "Plot" : "Panel"} frame`} title={`A frame of its own round this ${what}'s plot area`} checked={draft.on} onChange={(e) => set({ ...draft, on: e.target.checked })} />
      </Line>
      <Line label="Frame color">
        <AxisColorField label="Frame color" value={draft.color} disabled={!draft.on} onChange={(v) => set({ ...draft, color: v })} />
      </Line>
      <Line label="Frame width (pt)">
        <SizeCombo presets="line" label="Frame width" onPick={(v) => set({ ...draft, width: v })}><input className="qz-input qz-num" style={{ minWidth: 0, width: "100%" }} aria-label="Frame width" placeholder={String(FRAME_PT)} value={draft.width} onChange={(e) => set({ ...draft, width: e.target.value })} /></SizeCombo>
      </Line>
    </>
  );
}
