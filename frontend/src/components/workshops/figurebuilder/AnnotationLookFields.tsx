// The note's own look in the Figure Builder's annotation editor (plan item 56, P62 to P65): colour, font family, bold, italic,
// rotation and the frame's line width: the same fields the note popup sets on the plot, written into the export request's keys
// (`lib/noteLookWire.ts`, `calc/figure_note_look.py`). Only what is typed is written; a cleared field is no key.
import type { FigureOverrides } from "../../../lib/figureOverrides";
import { NumberField } from "../../primitives/NumberField";
import { Checkbox } from "../../primitives/Checkbox";
import PropertyNumberField from "./PropertyNumberField";

type Annotation = NonNullable<FigureOverrides["annotations"]>[number];

export default function AnnotationLookFields({
  annotation,
  index,
  update,
  updateFrame,
}: {
  annotation: Annotation;
  index: number;
  update: (change: Partial<Annotation>) => void;
  updateFrame: (change: { width?: number }) => void;
}) {
  const n = index + 1;
  return (
    <>
      <span className="qzk-ds-meta" style={{ width: "100%" }}>Text look</span>
      <span style={{ display: "inline-flex", flexDirection: "column", gap: 2 }}>
        <label className="qzk-field-lbl">text colour</label>
        <NumberField aria-label={`annotation ${n} text colour`} title='A hex colour such as "#d33"' numeric={false} width={80} value={annotation.color ?? ""} placeholder="(plot's)"
          onChange={(c) => update({ color: /^#[0-9a-f]{6}$/i.test(c.trim()) ? c.trim() : undefined })} />
      </span>
      <span style={{ display: "inline-flex", flexDirection: "column", gap: 2 }}>
        <label className="qzk-field-lbl">font</label>
        <NumberField aria-label={`annotation ${n} font family`} numeric={false} width={110} value={annotation.family ?? ""} placeholder="(plot's)"
          onChange={(f) => update({ family: f.trim() || undefined })} />
      </span>
      <Checkbox checked={!!annotation.bold} ariaLabel={`annotation ${n} bold`} onChange={(v) => update({ bold: v ? true : undefined })}>bold</Checkbox>
      <Checkbox checked={!!annotation.italic} ariaLabel={`annotation ${n} italic`} onChange={(v) => update({ italic: v ? true : undefined })}>italic</Checkbox>
      <PropertyNumberField label="rotation (deg)" ariaLabel={`annotation ${n} rotation`} value={annotation.rotate} min={-3600} max={3600}
        onValue={(r) => update({ rotate: r ? r : undefined })} />
      {annotation.frame ? (
        <PropertyNumberField label="frame line (pt)" ariaLabel={`annotation ${n} frame line width`} value={annotation.frame.width} min={0} max={50}
          onValue={(w) => updateFrame({ width: w })} />
      ) : (
        <span className="qzk-ds-meta">Give the text box a fill or stroke to set its line width.</span>
      )}
    </>
  );
}
