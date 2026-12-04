// The shape popup's fill tab (rectangle and ellipse): no fill, or a fill colour with an opacity of its own.
import { Checkbox } from "../../../primitives/Checkbox";
import ColorField from "../ColorField";
import type { ShapeDraft } from "./shapeDraft";
import type { SetShape } from "./ShapeLineTab";

export default function ShapeFillTab({ draft, set }: { draft: ShapeDraft; set: SetShape }) {
  const row = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } as const;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <Checkbox checked={draft.noFill} ariaLabel="No fill" onChange={(v) => set("noFill", v)}>No fill</Checkbox>
      <fieldset disabled={draft.noFill} style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 10, opacity: draft.noFill ? 0.5 : 1 }}>
        <ColorField label="Fill colour" value={draft.fill} onChange={(c) => set("fill", c)} autoLabel="Same as the line" />
        <div style={row}>
          <label className="qzk-field-lbl" style={{ margin: 0, minWidth: 96 }} htmlFor="shape-fop">Fill opacity (%)</label>
          <input id="shape-fop" type="text" className="qz-input" style={{ width: 64 }} disabled={!draft.fill} value={draft.fillOpacity} onChange={(e) => set("fillOpacity", e.target.value)} />
          <span className="qzk-helptext">{draft.fill ? "Of the colour itself, times the opacity on the Line tab." : "Pick a fill colour to set its own opacity."}</span>
        </div>
      </fieldset>
    </div>
  );
}
