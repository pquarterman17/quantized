// The axis mini-bar's controls: scale, range, autoscale and the full popup.

import { commitTypedLim } from "../../../store/typedLimits";
import { useAxisScaleChoice } from "../../../store/axisScaleChoice";
import { openFigureDialog, type AxisId } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import { Button, Select } from "../../primitives/ButtonSelect";
import AxisLimPair from "./AxisLimPair";

const SHORT: Record<AxisId, string> = { x: "X", y: "Y", y2: "Y2" };

export default function AxisMiniBar({ axis }: { axis: AxisId }) {
  const scale = useAxisScaleChoice(axis);
  const lim = useApp((s) => (axis === "x" ? s.xLim : axis === "y" ? s.yLim : s.y2Lim));
  const setY2Lim = useApp((s) => s.setY2Lim);
  const short = SHORT[axis];
  return (
    <>
      <Select aria-label={`${short} axis type`} title="Axis type" options={scale.options} value={scale.value} onChange={(e) => scale.set(e.target.value)} />
      <AxisLimPair axis={axis} name={(side) => `${short} axis range, ${side}`} width={72} />
      <Button size="sm" title="Fit this axis to the data" disabledReason={lim === null && "This axis is on automatic."} onClick={() => (axis === "y2" ? setY2Lim(null) : commitTypedLim(axis, null))}>
        Autoscale
      </Button>
      <Button size="sm" onClick={() => openFigureDialog({ kind: "axis", axis })}>Format axis…</Button>
    </>
  );
}
