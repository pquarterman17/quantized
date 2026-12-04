// Which Axis-popup fields apply on a statistics plot, and why one does not (the popup greys a field out WITH this
// reason; `lib/statAxisView.ts` ignores the same fields, so the popup, the screen and the export never disagree).
// Pure, dependency-free. The popup's own fields are `AxisDraft` keys (`lib/axisDialogModel.ts`); here they are named
// by the same key.
//
// A statistics plot has two screen axes, the horizontal one (the popup's "X") and the vertical one ("Y"), as an
// X-Y plot has. What an axis SHOWS depends on the plot type (`KINDS`): a value axis and a count / proportion axis
// are numeric, a group axis shows names. A turned plot (a lollipop lying down) is read by the screen axis too.

import type { StatMode } from "./statstage";

export type StatAxisId = "x" | "y" | "y2";
export type StatAxisKind = "category" | "value" | "count";

/** [horizontal, vertical] for each plot type. */
const KINDS: Record<StatMode, readonly [StatAxisKind, StatAxisKind]> = {
  box: ["category", "value"], strip: ["category", "value"], violin: ["category", "value"], bar: ["category", "value"],
  sideviolin: ["category", "value"], paired: ["category", "value"], lollipop: ["category", "value"], pareto: ["category", "value"],
  histogram: ["value", "count"], cdf: ["value", "count"], qq: ["value", "value"], marginal: ["value", "value"],
  ridgeline: ["value", "category"],
};

/** What the axis shows on this plot type (null: the plot has no such axis; none has a right-hand Y2). */
export function statAxisKind(mode: StatMode, axis: StatAxisId): StatAxisKind | null {
  return axis === "y2" ? null : KINDS[mode][axis === "x" ? 0 : 1];
}

/** The plot types whose painters take a typed range and a reversed axis; the others fit their own. */
export const RANGE_MODES: readonly StatMode[] = ["box", "strip", "violin", "bar", "histogram", "cdf", "qq"];
/** The plot types that draw a break of their Y axis (`lib/statBreaks.breaksApply`). */
const BREAK_MODES: readonly StatMode[] = ["sideviolin", "paired", "lollipop", "histogram"];

const NAME: Record<StatMode, string> = {
  box: "a box plot", strip: "a strip plot", violin: "a violin plot", bar: "a bar chart", sideviolin: "a half / split violin",
  paired: "a paired plot", lollipop: "a lollipop plot", pareto: "a Pareto chart", histogram: "a histogram", cdf: "a CDF",
  qq: "a Q-Q plot", marginal: "a marginal plot", ridgeline: "a ridgeline plot",
};
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The popup fields that carry a setting on a statistics plot, by the setting they carry. */
const FIELD: Record<string, "scale" | "lim" | "reverse" | "step" | "minor" | "format" | "size" | "title" | "grid" | "break"> = {
  title: "title", scale: "scale", from: "lim", to: "lim", reverse: "reverse", increment: "step", minor: "minor",
  mode: "format", digits: "format", prefix: "format", suffix: "format", size: "size", titleSize: "size",
  gridLines: "grid", gridColor: "grid", gridDash: "grid", breakFrom: "break", breakTo: "break",
};

/** The one axis whose tick-label and title size the plot draws with (the canvas has one tick size). */
export function sizeOwner(mode: StatMode): "x" | "y" {
  return mode === "histogram" || mode === "cdf" || mode === "ridgeline" ? "x" : "y";
}

/** Why the popup field `key` of `axis` does not apply on `mode` (null = it applies). */
export function statAxisWhy(mode: StatMode, axis: StatAxisId, key: string): string | null {
  const kind = statAxisKind(mode, axis);
  if (kind === null) return "Statistics plots have no right-hand axis.";
  const field = FIELD[key];
  if (key === "rotate") return "Group-label rotation is set with the label options of the Marks card.";
  if (!field) return "Not drawn on statistics plots.";
  if (field === "title") return null;
  if (field === "break") return BREAK_MODES.includes(mode) ? null : "A Y break is drawn on half / split violin, paired, lollipop and histogram plots only (lib/statBreaks).";
  if (field === "size") {
    const owner = sizeOwner(mode);
    return axis === owner ? null : `Statistics plots draw one tick-label and title size; set it on the ${owner.toUpperCase()} axis.`;
  }
  if (kind === "category") return field === "grid" ? "No grid lines across a group axis." : "A group axis shows names, not numbers.";
  if (field === "scale") return "Log and the other scales are not drawn on statistics plots yet (values would have to be mapped through the scale, with error bars and whiskers that reach zero named).";
  if (field === "lim" || field === "reverse") return RANGE_MODES.includes(mode) ? null : `${cap(NAME[mode])} fits its own range.`;
  return null;
}
