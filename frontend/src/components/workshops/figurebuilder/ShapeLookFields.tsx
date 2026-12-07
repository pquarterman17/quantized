// A drawn shape's dash and heads in the Figure Builder's shape panel (plan item 56, P69 to P72): the fields the shape popup sets on
// the plot, through the SAME draft helpers (`overlays/figuredialogs/shape/shapeDraft`), so a change here writes exactly what the
// popup would: the dash kind, which ends carry a head and the head's shape. Sizes and open heads stay in the popup.
import type { ReactNode } from "react";
import { SHAPE_DASHES } from "../../../lib/shapeStyle";
import type { Shape } from "../../../lib/types";
import { Select } from "../../primitives";
import IconSelect from "../../primitives/IconSelect";
import { headOptions } from "../../primitives/iconPictures";
import { draftFromShape, isHeadKind, shapePatch, type HeadChoice, type ShapeDraft } from "../../overlays/figuredialogs/shape/shapeDraft";

const HEADS: { value: HeadChoice; label: string }[] = [
  { value: "none", label: "no head" },
  { value: "end", label: "head at the end" },
  { value: "start", label: "head at the start" },
  { value: "both", label: "head at both ends" },
];
const SHAPES: { value: ShapeDraft["headShape"]; label: string }[] = [
  { value: "arrow", label: "arrow" },
  { value: "bar", label: "cross bar" },
  { value: "sq", label: "square" },
  { value: "ci", label: "circle" },
  { value: "di", label: "diamond" },
];

export default function ShapeLookFields({ shape, label, onStyle }: { shape: Shape; label: string; onStyle: (patch: Partial<Omit<Shape, "id">>) => void }) {
  const draft = draftFromShape(shape);
  const write = (change: Partial<ShapeDraft>) => onStyle(shapePatch(shape, { ...draft, ...change }, new Set(Object.keys(change) as (keyof ShapeDraft)[])));
  const field = (text: string, control: ReactNode) => (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 2 }}>
      <label className="qzk-field-lbl">{text}</label>
      {control}
    </span>
  );
  return (
    <>
      {field("dash", <Select aria-label={`${label} dash`} value={draft.dash} options={SHAPE_DASHES.map((d) => ({ value: d.id, label: d.label }))} onChange={(e) => write({ dash: e.target.value as ShapeDraft["dash"] })} />)}
      {isHeadKind(shape.kind) && field("heads", <Select aria-label={`${label} heads`} value={draft.heads} options={HEADS} onChange={(e) => write({ heads: e.target.value as HeadChoice })} />)}
      {isHeadKind(shape.kind) && field("head shape", <IconSelect aria-label={`${label} head shape`} value={draft.headShape} disabled={draft.heads === "none"} title={draft.heads === "none" ? "Pick where the head goes first." : undefined} options={headOptions(SHAPES)} onChange={(v) => write({ headShape: v as ShapeDraft["headShape"] })} />)}
    </>
  );
}
