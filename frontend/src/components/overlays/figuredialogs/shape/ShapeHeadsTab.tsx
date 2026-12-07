// The shape popup's heads tab (arrow and line): which ends carry a head, its length and width in points, filled or open.
import { Select } from "../../../primitives";
import IconSelect from "../../../primitives/IconSelect";
import { headOptions } from "../../../primitives/iconPictures";
import { Checkbox } from "../../../primitives/Checkbox";
import type { HeadChoice, ShapeDraft } from "./shapeDraft";
import type { SetShape } from "./ShapeLineTab";

const CHOICES: { value: HeadChoice; label: string }[] = [
  { value: "none", label: "None" },
  { value: "end", label: "At the end" },
  { value: "start", label: "At the start" },
  { value: "both", label: "At both ends" },
];

const SHAPES: { value: ShapeDraft["headShape"]; label: string }[] = [
  { value: "arrow", label: "Arrow" },
  { value: "bar", label: "Cross bar" },
  { value: "sq", label: "Square" },
  { value: "ci", label: "Circle" },
  { value: "di", label: "Diamond" },
];

const SHAPE_ICONS = headOptions(SHAPES);

export default function ShapeHeadsTab({ draft, set }: { draft: ShapeDraft; set: SetShape }) {
  const bar = draft.headShape === "bar";
  const dashed = draft.dash !== "solid" && draft.headShape === "arrow";
  const off = draft.heads === "none";
  const row = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } as const;
  const lbl = { margin: 0, minWidth: 96 } as const;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={row}>
        <label className="qzk-field-lbl" style={lbl} htmlFor="shape-heads">Head</label>
        <Select id="shape-heads" aria-label="Arrow head" options={CHOICES} value={draft.heads} onChange={(e) => set("heads", e.target.value as HeadChoice)} />
      </div>
      <div style={row}>
        <label className="qzk-field-lbl" style={lbl} htmlFor="shape-hshape">Head shape</label>
        <IconSelect id="shape-hshape" aria-label="Head shape" disabled={off} options={SHAPE_ICONS} value={draft.headShape} onChange={(v) => set("headShape", v as ShapeDraft["headShape"])} />
      </div>
      <fieldset disabled={off} style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 10, opacity: off ? 0.5 : 1 }}>
        <div style={row}>
          <label className="qzk-field-lbl" style={lbl} htmlFor="shape-hl">Length (pt)</label>
          <input id="shape-hl" type="text" className="qz-input" style={{ width: 64 }} disabled={bar} title={bar ? "A bar has no length: set its width." : undefined} value={draft.headLen} onChange={(e) => set("headLen", e.target.value)} />
          <label className="qzk-field-lbl" style={{ margin: 0 }} htmlFor="shape-hw">Width (pt)</label>
          <input id="shape-hw" type="text" className="qz-input" style={{ width: 64 }} value={draft.headWid} onChange={(e) => set("headWid", e.target.value)} />
        </div>
        <Checkbox checked={draft.headOpen} ariaLabel="Open head" disabled={bar || (dashed && !draft.headOpen)} title={bar ? "A bar is a line already." : dashed ? "Open heads are for solid lines: the export draws a dashed line with an open head differently from the screen." : undefined} onChange={(v) => set("headOpen", v)}>Open head (outline, not filled)</Checkbox>
      </fieldset>
      {off && <div className="qzk-helptext">Pick where the head goes to set its size.</div>}
    </div>
  );
}
