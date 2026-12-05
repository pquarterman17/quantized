// Size / bold / italic for one text part (the legend's, the plot title's): controlled, so a popup can hold a draft
// until Apply and a card can write at once. Size is shown in POINTS (px x 0.75, as the Axis popup's title size) and
// stored in CSS px (`PlotView.legendFont` / `titleFont`). An empty size keeps the template's.

import { useEffect, useState } from "react";

import type { AxisLabelStyle } from "../../../lib/types";
import { Checkbox } from "../../primitives/Checkbox";
import SizeCombo from "../../primitives/SizeCombo";

export const pxToPt = (px: number | undefined): string => (px == null ? "" : String(Math.round(px * 75) / 100));
/** The CSS px of a size typed in points: undefined for blank or not a positive number (the template's size). */
export const ptToPx = (pt: string): number | undefined => {
  const n = Number(pt.trim());
  return pt.trim() !== "" && Number.isFinite(n) && n > 0 ? Math.round((n * 4 * 10000) / 3) / 10000 : undefined;
};

export default function FontFields({ name, font, onChange }: {
  /** The part, named for assistive tech: "Legend" -> "Legend font size (pt)". */
  name: string;
  font: AxisLabelStyle | undefined;
  onChange: (patch: Partial<AxisLabelStyle>) => void;
}) {
  const [size, setSize] = useState(pxToPt(font?.size));
  useEffect(() => setSize(pxToPt(font?.size)), [font?.size]);
  const commit = () => { const px = ptToPx(size); if (px !== font?.size) onChange({ size: px }); };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <label className="qzk-field-lbl" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
        {name} size (pt)
        <SizeCombo presets="font" label={`${name} font size (pt)`} onPick={(t) => { const px = ptToPx(t); setSize(t); if (px !== font?.size) onChange({ size: px }); }}>
          <input
            type="text"
            className="qz-input"
            style={{ width: 64 }}
            aria-label={`${name} font size (pt)`}
            placeholder="template"
            value={size}
            onChange={(e) => setSize(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
          />
        </SizeCombo>
      </label>
      <Checkbox checked={!!font?.bold} ariaLabel={`${name} bold`} onChange={(bold) => onChange({ bold })}>Bold</Checkbox>
      <Checkbox checked={!!font?.italic} ariaLabel={`${name} italic`} onChange={(italic) => onChange({ italic })}>Italic</Checkbox>
    </div>
  );
}
