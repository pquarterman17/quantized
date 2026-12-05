// "Frame" row of a panel's Axis popup: a rectangle of the panel's own round its plot area (on or off, colour, width in points), drawn
// on screen and in "Export page". Absent = the page as it is.
import { FRAME_PT } from "../../../lib/panelFrame";
import type { FrameDraft } from "../../../lib/panelFrameEdit";
import AxisColorField from "./AxisColorField";

export default function PanelFrameRow({ draft, set, mark }: { draft: FrameDraft; set: (d: FrameDraft) => void; mark: string | null }) {
  return (
    <label className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "130px 1fr", alignItems: "center", gap: 8 }} title={mark ?? "A frame of its own round this panel's plot area"}>
      <span>{mark ? "Frame •" : "Frame"}</span>
      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <input type="checkbox" aria-label="Panel frame" checked={draft.on} onChange={(e) => set({ ...draft, on: e.target.checked })} />
        <AxisColorField label="Frame color" value={draft.color} disabled={!draft.on} onChange={(v) => set({ ...draft, color: v })} />
        <input className="qz-input qz-num" style={{ width: 52 }} aria-label="Frame width" disabled={!draft.on} placeholder={String(FRAME_PT)} value={draft.width} onChange={(e) => set({ ...draft, width: e.target.value })} />
        <span className="qzk-ds-meta">pt</span>
      </span>
    </label>
  );
}
