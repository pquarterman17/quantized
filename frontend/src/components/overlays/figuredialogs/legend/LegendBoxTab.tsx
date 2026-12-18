// The Legend popup's box tab: shown or not, its corner, the title, the frame (colour, width), the background (colour, opacity), the
// columns (or one row), the swatch length and the gap between rows. Controlled over the popup's draft.
import SizeCombo from "../../../primitives/SizeCombo";
import { Select } from "../../../primitives";
import { Checkbox } from "../../../primitives/Checkbox";
import ColorField from "../ColorField";
import LegendPositionField from "../LegendPositionField";
import type { LegendDraft } from "./legendDraft";

export type SetLegend = <K extends keyof LegendDraft>(key: K, value: LegendDraft[K]) => void;

const COLUMNS = [{ value: "", label: "One column" }, ...[2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: `${n} columns` })), { value: "row", label: "One row" }];
const row = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } as const;
const lbl = { margin: 0, minWidth: 96 } as const;

export default function LegendBoxTab({ draft, set, layoutOff, extra = false }: { draft: LegendDraft; set: SetLegend; layoutOff: string | null; /** A legend after the first: it is shown with the plot and sits where it is dragged. */ extra?: boolean }) {
  const num = (id: string, label: string, key: "frameWidth" | "bgOpacity" | "swatch" | "gap", hint: string, off?: string | null, presets?: "line") => (
    <div style={row}>
      <label className="qzk-field-lbl" style={lbl} htmlFor={id}>{label}</label>
      <SizeCombo presets={presets} label={label} onPick={(v) => set(key, v)}><input id={id} type="text" className="qz-input" style={{ width: 64 }} value={draft[key]} placeholder="auto" disabled={!!off} title={off ?? undefined} onChange={(e) => set(key, e.target.value)} /></SizeCombo>
      <span className="qzk-helptext">{off ?? hint}</span>
    </div>
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {!extra && <Checkbox checked={draft.show} onChange={(v) => set("show", v)}>Show legend</Checkbox>}
      {!extra && <LegendPositionField value={draft.pos} onChange={(v) => set("pos", v)} />}
      <div style={row}>
        <label className="qzk-field-lbl" style={lbl} htmlFor="legend-title">Title</label>
        <input id="legend-title" type="text" className="qz-input" style={{ width: 220 }} value={draft.title} placeholder="no title" onChange={(e) => set("title", e.target.value)} />
      </div>
      <ColorField label="Frame colour" value={draft.frameColor} onChange={(c) => set("frameColor", c)} autoLabel="Legend's own" />
      {num("legend-fw", "Frame width (px)", "frameWidth", "0 draws no frame.", null, "line")}
      <ColorField label="Background" value={draft.bg} onChange={(c) => set("bg", c)} autoLabel="Legend's own" />
      {num("legend-bgo", "Opacity (%)", "bgOpacity", "Of the background colour.")}
      <div style={row}>
        <label className="qzk-field-lbl" style={lbl} htmlFor="legend-cols">Columns</label>
        <Select id="legend-cols" aria-label="Legend columns" options={COLUMNS} value={draft.columns} disabled={!!layoutOff} title={layoutOff ?? undefined} onChange={(e) => set("columns", e.target.value)} />
        {layoutOff && <span className="qzk-helptext">{layoutOff}</span>}
      </div>
      {num("legend-sw", "Swatch length", "swatch", "In text heights.", layoutOff)}
      {num("legend-gap", "Row spacing", "gap", "In text heights.", layoutOff)}
    </div>
  );
}
