// The shape popup's line tab: stroke colour (palette in front), width in points, dash from the app's list, opacity.
import { SHAPE_DASHES } from "../../../../lib/shapeStyle";
import { Select } from "../../../primitives";
import ColorField from "../ColorField";
import type { ShapeDraft } from "./shapeDraft";

export type SetShape = <K extends keyof ShapeDraft>(key: K, value: ShapeDraft[K]) => void;

export default function ShapeLineTab({ draft, set, legacyDash = false }: { draft: ShapeDraft; set: SetShape; legacyDash?: boolean }) {
  const row = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } as const;
  const lbl = { margin: 0, minWidth: 96 } as const;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <ColorField label="Line colour" value={draft.stroke} onChange={(c) => set("stroke", c)} autoLabel="Plot's text colour" />
      <div style={row}>
        <label className="qzk-field-lbl" style={lbl} htmlFor="shape-w">Width (pt)</label>
        <input id="shape-w" type="text" className="qz-input" style={{ width: 64 }} value={draft.widthPt} onChange={(e) => set("widthPt", e.target.value)} />
      </div>
      <div style={row}>
        <label className="qzk-field-lbl" style={lbl} htmlFor="shape-dash">Dash</label>
        {legacyDash && <span className="qzk-helptext">A measurement draws solid or dashed.</span>}
        <Select id="shape-dash" aria-label="Shape dash" options={SHAPE_DASHES.filter((d) => !legacyDash || d.id === "solid" || d.id === "dash").map((d) => ({ value: d.id, label: d.label }))} value={draft.dash} onChange={(e) => set("dash", e.target.value as ShapeDraft["dash"])} />
      </div>
      <div style={row}>
        <label className="qzk-field-lbl" style={lbl} htmlFor="shape-op">Opacity (%)</label>
        <input id="shape-op" type="text" className="qz-input" style={{ width: 64 }} value={draft.opacity} onChange={(e) => set("opacity", e.target.value)} />
        <span className="qzk-helptext">Line and fill together.</span>
      </div>
    </div>
  );
}
