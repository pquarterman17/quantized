// Which Axis-popup fields apply on a statistics plot, and why one does not (the popup greys a field out WITH this
// reason; `lib/statAxisView.ts` ignores the same fields, so the popup, the screen and the export never disagree).
// Pure, dependency-free. The popup's own fields are `AxisDraft` keys (`lib/axisDialogModel.ts`); here they are named
// by the same key.
//
// A statistics plot has two screen axes, the horizontal one (the popup's "X") and the vertical one ("Y"), as an
// X-Y plot has. What an axis SHOWS depends on the plot type (`KINDS`): a value axis and a count / proportion axis
// are numeric, a group axis shows names. A turned plot (a lollipop lying down) is read by the screen axis too.

import { sanitizeHalfLim } from "./axisLimRead";
import type { PlotView } from "./plotview";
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

/** What the axis shows on this plot type (null: the plot has no such axis; none has a right-hand Y2). `turned`: a lollipop lying
 *  down has its values on X and its names on Y; a Q-Q plot with its sample on X (`orientation: "data"`) is `turned` too. */
export function statAxisKind(mode: StatMode, axis: StatAxisId, turned = false): StatAxisKind | null {
  if (axis === "y2") return null;
  const [h, v] = KINDS[mode];
  return mode === "lollipop" && turned ? (axis === "x" ? v : h) : axis === "x" ? h : v;
}

/** The plot types whose painters take a typed range and a reversed axis; the others fit their own. */
export const RANGE_MODES: readonly StatMode[] = ["box", "strip", "violin", "bar", "histogram", "cdf", "qq", "ridgeline", "sideviolin", "paired", "pareto", "marginal", "lollipop"];
/** The plot types and the axis that draw on a log, ln or log2 scale (values are placed through the scale; one at or below zero
 *  is left out and counted in the plot's note). */
const SCALE_AXES: Partial<Record<StatMode, "x" | "y">> = { box: "y", strip: "y", bar: "y", violin: "y", histogram: "x", cdf: "x", qq: "y" };
const SCALE_WHY: Partial<Record<StatMode, string>> = {
  histogram: "A histogram's count axis starts at zero: only its value axis (X) takes a log scale, with log-spaced bins.",
  cdf: "A CDF's proportion axis starts at zero: only its value axis (X) takes a log scale.",
  qq: "Only a Q-Q plot's sample axis takes a log scale; the theoretical quantiles are negative below the median.",
  violin: "A violin's group axis shows names; its value axis (Y) takes a log scale.",
};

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
  gridLines: "grid", gridColor: "grid", gridDash: "grid", breakRows: "break", breakOne: "break",
};

/** The one axis whose tick-label and title size the plot draws with (the canvas has one tick size). */
export function sizeOwner(mode: StatMode): "x" | "y" {
  return mode === "histogram" || mode === "cdf" || mode === "ridgeline" ? "x" : "y";
}

/** Why the popup field `key` of `axis` does not apply on `mode` (null = it applies). */
export function statAxisWhy(mode: StatMode, axis: StatAxisId, key: string, scale = "linear", turned = false): string | null {
  const kind = statAxisKind(mode, axis, turned);
  if (kind === null) return "Statistics plots have no right-hand axis.";
  const field = FIELD[key];
  if (key === "rotate") return "Group-label rotation is set with the label options of the Marks card.";
  if (!field) return "Not drawn on statistics plots.";
  if (field === "title") return null;
  if (field === "break" && mode === "lollipop" && turned) return "A lollipop lying down holds names on its Y axis; it has no Y break.";
  if (field === "break") return BREAK_MODES.includes(mode) ? null : "A Y break is drawn on half / split violin, paired, lollipop and histogram plots.";
  if (field === "size") {
    const owner = sizeOwner(mode);
    return axis === owner ? null : `Statistics plots draw one tick-label and title size; set it on the ${owner.toUpperCase()} axis.`;
  }
  if (kind === "category") return field === "grid" ? "No grid lines across a group axis." : "A group axis shows names, not numbers.";
  if (field === "scale") return (mode === "qq" && turned ? "x" : SCALE_AXES[mode]) === axis ? null : SCALE_WHY[mode] ?? "This graph's axes have no log scale.";
  if (field === "step" && scale !== "linear") return "A log axis ticks at every power of its base; use the minor ticks.";
  if (field === "lim" || field === "reverse") return RANGE_MODES.includes(mode) ? null : `${cap(NAME[mode])} fits its own range.`;
  return null;
}

// ── Switching a window between an X-Y plot and a statistics plot ─────────────────────────────────────────────────
// Switching a window between an X-Y plot and a statistics plot: the range, the major step and the typed axis titles are
// settings of ONE plot's quantities, so they do not travel to the other plot (an X-Y range on a box plot's value axis
// would be a range of a different quantity). The window parks the settings of the plot it is not showing in its own
// `PlotView.axesParked` (saved with the file, in undo, in a duplicated window; excluded from templates and Copy format)
// and gets them back on the way back; the first visit starts blank. The look settings (grid, number format, frame,
// sizes, reversed) are carried. Lazy: the store loads it on the first switch.
// (Kept in this module so the popup, the stage and the switch share ONE lazy chunk: the start-up bundle counts every chunk.)

export type ParkedAxes = Partial<Pick<PlotView, "xLim" | "yLim" | "xStep" | "yStep" | "xAxisLabel" | "yAxisLabel">>;
type Live = Required<ParkedAxes> & { statMode: boolean; axesParked?: ParkedAxes };

const BLANK: Required<ParkedAxes> = { xLim: null, yLim: null, xStep: null, yStep: null, xAxisLabel: "", yAxisLabel: "" };

const step = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const title = (v: unknown): string => (typeof v === "string" ? v.slice(0, 300) : "");

/** The parked settings as a file may have them, each part validated; anything unusable is the blank part. */
export function sanitizeParked(raw: unknown): Required<ParkedAxes> {
  const o = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    xLim: sanitizeHalfLim(o.xLim), yLim: sanitizeHalfLim(o.yLim), xStep: step(o.xStep), yStep: step(o.yStep),
    xAxisLabel: title(o.xAxisLabel), yAxisLabel: title(o.yAxisLabel),
  };
}

/** The fields to write when the window's `statMode` becomes `to` (nothing when it already is): the other plot's settings
 *  come back, and the ones it leaves are parked. */
export function swapAxes(state: object, to: boolean): Partial<PlotView> {
  const s = state as Live;
  if (s.statMode === to) return {};
  const here = { xLim: s.xLim, yLim: s.yLim, xStep: s.xStep, yStep: s.yStep, xAxisLabel: s.xAxisLabel, yAxisLabel: s.yAxisLabel };
  const nothing = JSON.stringify(here) === JSON.stringify(BLANK);
  return { ...sanitizeParked(s.axesParked), axesParked: nothing ? undefined : here };
}
