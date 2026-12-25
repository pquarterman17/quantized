// UX-A (S5): a selected axis' key fields inline in the Inspector's Selection
// section — scale, limits and title for THAT axis — through the same store
// setters the Axes and Titles cards use. Everything else (ticks, breaks, top
// axis, fonts …) stays in the Axis popup, behind the section's Format axis….
// Not mounted while `lib/objectEditorMode.ts` is "popup".

import { useEffect, useState } from "react";

import type { HalfLim } from "../../lib/axisLim";
import { limFieldDisplay, limFieldUnchanged, parseLimFields } from "../../lib/axisLimFields";
import type { AxisId } from "../../store/figureDialogs";
import { commitTypedLim } from "../../store/typedLimits";
import { useApp } from "../../store/useApp";
import { Select } from "../primitives";
import PageAxisGate from "./PageAxisGate";
import { NumberField } from "../primitives/NumberField";
import RichLabelInput from "../primitives/RichLabelInput";
import { setAxisTitleText } from "../../store/axisTitleText";
import { useAxisScaleChoice } from "../../store/axisScaleChoice";

export const AXIS_NAMES: Record<AxisId, string> = { x: "X axis", y: "Y axis", y2: "Y2 (right) axis" };
const SHORT: Record<AxisId, string> = { x: "X", y: "Y", y2: "Y2" };

export default function AxisQuickFields({ axis }: { axis: AxisId }) {
  const scale = useAxisScaleChoice(axis);
  const lim: HalfLim | null = useApp((s) => (axis === "x" ? s.xLim : axis === "y" ? s.yLim : s.y2Lim));
  const title = useApp((s) => (axis === "x" ? s.xAxisLabel : axis === "y" ? s.yAxisLabel : s.y2AxisLabel));
  const setY2Lim = useApp((s) => s.setY2Lim);
  const short = SHORT[axis];

  const [lo, setLo] = useState(limFieldDisplay(lim, 0));
  const [hi, setHi] = useState(limFieldDisplay(lim, 1));
  useEffect(() => {
    setLo(limFieldDisplay(lim, 0));
    setHi(limFieldDisplay(lim, 1));
  }, [lim]);

  const commitLim = () => {
    if (limFieldUnchanged(lim, lo, hi)) return; // untouched: keep the full-precision limit
    const next = parseLimFields(lo, hi);
    if (next === undefined) return;
    if (axis !== "y2") commitTypedLim(axis, next);
    // Y2 takes a fully fixed range or none (its store field has no half-open form).
    else if (next === null || (next[0] != null && next[1] != null)) setY2Lim(next as [number, number] | null);
  };
  const setTitle = (v: string) => setAxisTitleText(axis, v);
  const limField = (side: "minimum" | "maximum", value: string, set: (v: string) => void) => (
    <NumberField
      value={value}
      width={88}
      title={value}
      placeholder="auto"
      aria-label={`Selected ${short} axis ${side}`}
      onChange={set}
      onBlur={commitLim}
      onKeyDown={(e) => e.key === "Enter" && commitLim()}
    />
  );

  return (
    <div className="qzk-sel-fields">
      <PageAxisGate>
      <label className="qzk-field-lbl">
        Scale
        <Select
          aria-label={`Selected ${short} axis scale`}
          options={scale.options}
          value={scale.value}
          onChange={(e) => scale.set(e.target.value)}
        />
      </label>
      <span className="qzk-field-lbl">Limits</span>
      <div className="qzk-sel-row">
        {limField("minimum", lo, setLo)}
        <span className="qzk-sel-dash">–</span>
        {limField("maximum", hi, setHi)}
      </div>
      <span className="qzk-field-lbl">Title</span>
      <RichLabelInput value={title} name={`Selected ${short} axis title`} placeholder="auto" onCommit={setTitle} />
      </PageAxisGate>
    </div>
  );
}
