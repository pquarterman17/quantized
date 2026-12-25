// UX-A (S5): a selected axis' key fields inline in the Inspector's Selection
// section — scale, limits and title for THAT axis — through the same store
// setters the Axes and Titles cards use. Everything else (ticks, breaks, top
// axis, fonts …) stays in the Axis popup, behind the section's Format axis….
// Not mounted while `lib/objectEditorMode.ts` is "popup".

import type { AxisId } from "../../store/figureDialogs";
import { useApp } from "../../store/useApp";
import { Select } from "../primitives";
import AxisLimPair from "../Stage/minibar/AxisLimPair";
import PageAxisGate from "./PageAxisGate";
import RichLabelInput from "../primitives/RichLabelInput";
import { setAxisTitleText } from "../../store/axisTitleText";
import { useAxisScaleChoice } from "../../store/axisScaleChoice";

export const AXIS_NAMES: Record<AxisId, string> = { x: "X axis", y: "Y axis", y2: "Y2 (right) axis" };
const SHORT: Record<AxisId, string> = { x: "X", y: "Y", y2: "Y2" };

export default function AxisQuickFields({ axis }: { axis: AxisId }) {
  const scale = useAxisScaleChoice(axis);
  const title = useApp((s) => (axis === "x" ? s.xAxisLabel : axis === "y" ? s.yAxisLabel : s.y2AxisLabel));
  const short = SHORT[axis];

  const setTitle = (v: string) => setAxisTitleText(axis, v);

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
      <AxisLimPair axis={axis} name={(side) => `Selected ${short} axis ${side}`} />
      <span className="qzk-field-lbl">Title</span>
      <RichLabelInput value={title} name={`Selected ${short} axis title`} placeholder="auto" onCommit={setTitle} />
      </PageAxisGate>
    </div>
  );
}
