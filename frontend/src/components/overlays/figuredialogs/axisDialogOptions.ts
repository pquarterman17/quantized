// The option lists of the Axis popup's Scale & text tab (scale types, tick-label number modes, grid lines and dashes, top-axis kinds,
// tick directions). Split from AxisDialog.tsx to keep it under the component ceiling.

import type { TickMode } from "../../../lib/types";
import type { AxisDraft } from "../../../lib/axisDialogModel";

export const SCALES: { value: AxisDraft["scale"]; label: string }[] = [
  { value: "linear", label: "Linear" },
  { value: "log", label: "Log10" },
  { value: "ln", label: "Ln" },
  { value: "log2", label: "Log2" },
  { value: "reciprocal", label: "Reciprocal (1/x)" },
  { value: "probit", label: "Probability (0–1)" },
  { value: "probitPct", label: "Probability (%)" },
  { value: "probitZ", label: "Probit (z + 5)" },
  { value: "logit", label: "Logit" },
  { value: "offsetRecip", label: "Offset reciprocal" },
  { value: "category", label: "Category (the column's levels)" },
];
/** The scales a statistics plot draws (the others are not offered there). */
export const LOG_SCALES: readonly string[] = ["linear", "log", "ln", "log2"];
export const MODES: { value: TickMode; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "fixed", label: "Decimal" },
  { value: "sci", label: "Scientific" },
  { value: "eng", label: "Engineering" },
];
export const GRID_LINES: { value: AxisDraft["gridLines"]; label: string }[] = [
  { value: "plot", label: "As the graph (Grid on/off)" },
  { value: "none", label: "None" },
  { value: "major", label: "Major" },
  { value: "minor", label: "Minor" },
  { value: "both", label: "Major & minor" },
];
export const DASHES: { value: AxisDraft["gridDash"]; label: string }[] = [
  { value: "solid", label: "Solid" },
  { value: "dash", label: "Dash" },
  { value: "dot", label: "Dot" },
  { value: "dashdot", label: "Dash dot" },
  { value: "dashdotdot", label: "Dash dot dot" },
  { value: "shortdash", label: "Short dash" },
  { value: "shortdot", label: "Short dot" },
  { value: "shortdashdot", label: "Short dash dot" },
];
export const TOP_KINDS: { value: AxisDraft["topKind"]; label: string }[] = [
  { value: "none", label: "None" },
  { value: "reciprocal", label: "Reciprocal (factor / x), e.g. 1/T" },
  { value: "dspacing", label: "d-spacing from 2θ (λ / 2 sin θ)" },
  { value: "linear", label: "Linear (factor · x + shift)" },
  { value: "expr", label: "Expression of x, e.g. 1240/x" },
];
/** Cu Kα1, Å: the usual lab diffractometer, prefilled for d-spacing. */
export const CU_KALPHA = "1.5406";
export const TICKS: { value: AxisDraft["ticks"]; label: string }[] = [
  { value: "out", label: "Out" },
  { value: "in", label: "In" },
  { value: "both", label: "In & out" },
  { value: "none", label: "None" },
];
