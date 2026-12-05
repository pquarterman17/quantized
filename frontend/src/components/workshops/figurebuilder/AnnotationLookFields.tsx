// The note's own look in the Figure Builder's annotation editor (plan item 56, P62 to P65): colour, font family, bold, italic,
// rotation and the frame's line width: the fields the note popup sets on the plot, written into the annotation's `look` (the
// nested shape `Annotation.look` has, read key by key through `lib/objectLookRead.readNoteLook`; `calc/figure_note_look.py` reads
// it on the export). Only what is typed is written; a cleared field is no key.
import type { FigureOverrides } from "../../../lib/figureOverrides";
import { readNoteLook } from "../../../lib/objectLookRead";
import type { Annotation as PlotNote } from "../../../lib/types";
import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import PropertyNumberField from "./PropertyNumberField";

type Annotation = NonNullable<FigureOverrides["annotations"]>[number];
type Look = NonNullable<PlotNote["look"]>;

export default function AnnotationLookFields({ annotation, index, update }: { annotation: Annotation; index: number; update: (change: Partial<Annotation>) => void }) {
  const n = index + 1;
  const look = readNoteLook(annotation.look) ?? {};
  // `value` undefined removes the key; the rest of the look (size, colour from an import) stays as it was
  const put = <K extends keyof Look>(key: K, value: Look[K] | undefined) => {
    const next: Look = { ...annotation.look, ...(value === undefined ? {} : { [key]: value }) };
    if (value === undefined) delete next[key];
    update({ look: readNoteLook(next) });
  };
  return (
    <>
      <span className="qzk-ds-meta" style={{ width: "100%" }}>Text look</span>
      <span style={{ display: "inline-flex", flexDirection: "column", gap: 2 }}>
        <label className="qzk-field-lbl">text colour</label>
        <NumberField aria-label={`annotation ${n} text colour`} title='A hex colour such as "#d33"' numeric={false} width={80} value={look.color ?? ""} placeholder="(plot's)"
          onChange={(c) => put("color", /^#[0-9a-f]{6}$/i.test(c.trim()) ? c.trim() : undefined)} />
      </span>
      <span style={{ display: "inline-flex", flexDirection: "column", gap: 2 }}>
        <label className="qzk-field-lbl">font</label>
        <NumberField aria-label={`annotation ${n} font family`} numeric={false} width={110} value={look.family ?? ""} placeholder="(plot's)" onChange={(f) => put("family", f.trim() || undefined)} />
      </span>
      <Checkbox checked={!!look.b} ariaLabel={`annotation ${n} bold`} onChange={(v) => put("b", v ? true : undefined)}>bold</Checkbox>
      <Checkbox checked={!!look.i} ariaLabel={`annotation ${n} italic`} onChange={(v) => put("i", v ? true : undefined)}>italic</Checkbox>
      <PropertyNumberField label="rotation (deg)" ariaLabel={`annotation ${n} rotation`} value={look.rot} min={-3600} max={3600} onValue={(r) => put("rot", r ? r : undefined)} />
      {annotation.frame ? (
        <PropertyNumberField label="frame line (pt)" ariaLabel={`annotation ${n} frame line width`} value={look.bw} min={0} max={50} presets="line" onValue={(w) => put("bw", w)} />
      ) : (
        <span className="qzk-ds-meta">Give the text box a fill or stroke to set its line width.</span>
      )}
    </>
  );
}
