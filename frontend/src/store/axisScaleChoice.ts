// The scale of one axis as the live controls show and set it (the Axes card,
// the Selection section and the axis mini-bar). A probability type (set in the
// Axis popup) is drawn instead of the stored linear scale, so the control
// names it: an extra entry while it is active. Picking Linear, Log or
// Reciprocal replaces it, in one undo step.

import type { AxisFormat } from "../lib/axisFormat";
import type { AxisScale } from "../lib/types";
import type { AxisId } from "./figureDialogs";
import { useApp } from "./useApp";

const SCALES: { value: AxisScale; label: string }[] = [
  { value: "linear", label: "Linear" },
  { value: "log", label: "Log" },
  { value: "reciprocal", label: "Reciprocal" },
];
const PROB = {
  fraction: { value: "probit", label: "Probability (0–1)" },
  percent: { value: "probitPct", label: "Probability (%)" },
  probit: { value: "probitZ", label: "Probit" },
  logit: { value: "logit", label: "Logit" },
} as const;
/** Y2 with no scale of its own follows Y. */
const SAME_AS_Y = { value: "", label: "Same as Y" };

export function useAxisScaleChoice(axis: AxisId): { value: string; options: { value: string; label: string }[]; set: (value: string) => void } {
  const scale = useApp((s) => (axis === "x" ? s.xScale : axis === "y" ? s.yScale : (s.y2Scale ?? "")));
  const fmt: AxisFormat | null = useApp((s) => (axis === "x" ? s.xFmt : axis === "y" ? s.yFmt : s.y2Fmt));
  const prob = fmt?.prob ? PROB[fmt.prob] : null;
  return {
    value: prob?.value ?? scale,
    options: [...(axis === "y2" ? [SAME_AS_Y] : []), ...SCALES, ...(prob ? [prob] : [])],
    set: (value) => pickAxisScale(axis, value),
  };
}

export function pickAxisScale(axis: AxisId, value: string): void {
  if (value !== "" && !SCALES.some((o) => o.value === value)) return; // the entry that names the active probability type
  const s = useApp.getState();
  const next = value as AxisScale;
  const fmt = axis === "x" ? s.xFmt : axis === "y" ? s.yFmt : s.y2Fmt;
  if (!fmt?.prob) {
    if (axis === "x") s.setXScale(next);
    else if (axis === "y") s.setYScale(next);
    else s.setY2Scale(value === "" ? null : next);
    return;
  }
  const { prob: _prob, ...rest } = fmt;
  void _prob;
  s.recordHistory(`change ${axis.toUpperCase()} scale`);
  useApp.setState(axis === "x" ? { xScale: next, xFmt: rest } : axis === "y" ? { yScale: next, yFmt: rest } : { y2Scale: value === "" ? null : next, y2Fmt: rest });
}
