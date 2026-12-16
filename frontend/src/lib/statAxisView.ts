// The page's axis settings as a statistics plot draws them: ONE function reads the window's `PlotView` fields (the same
// ones the X-Y plot and the Axis popup write) and returns what the canvas painters and the export both apply. Nothing
// is copied into the stage's own state; a plot nobody touched gives `null`, so its pixels and its exported bytes are
// what they were before.
//
// A field is read only where the popup lets it apply (`lib/statAxisFields`): a stale value of a field a plot type
// cannot draw is ignored, as the popup shows it greyed out. A new axis look (a line width, a tick length, a grid
// width) is one more key on `StatAxisSide`, one line in `side()` below, and one in the painters' shared axis drawers.

import type { AxisGrid } from "./axisFormat";
import { BLANK_TITLE } from "./sharedAxisTitle";
import type { PlotView } from "./plotview";
import { RANGE_MODES, sizeOwner, statAxisKind, statAxisWhy, type StatAxisId } from "./statAxisFields";
import type { FrameSide } from "./statFrameSides";
import type { StatMode } from "./statstage";

/** The `PlotView` fields a statistics plot reads for its axes: the focused window's live fields, or a background
 *  window's snapshot, picked by the same names. */
export type StatAxisFields = Pick<
  PlotView,
  "xLim" | "yLim" | "xScale" | "yScale" | "xStep" | "yStep" | "xFmt" | "yFmt" | "xReversed" | "xAxisLabel" | "yAxisLabel" | "axisLabelStyles" | "showAxisBox"
> & {
  /** An imported page's frame: the sides Origin draws (`StatPicks.dist2Extra.frameSides`); absent = the full frame. */
  frameSides?: readonly FrameSide[];
  /** An imported page's decimal places per axis (`StatPicks.dist2Extra.axisDecimals`); absent = the painters' own labels. */
  axisDecimals?: { x?: number; y?: number };
};

/** The tick-label number format a typed setting asks for (null: the painter's own labels). */
/** The scales a statistics plot draws: linear, and the logs of base 10, e and 2. */
export type StatScale = "linear" | "log" | "ln" | "log2";

export interface StatTickFormat {
  mode: "fixed" | "sci" | "eng" | "auto";
  digits: number;
  prefix: string;
  suffix: string;
}

/** What one screen axis is asked to do. */
export interface StatAxisSide {
  /** Typed range ends, in data units; an end that is null stays automatic. Null: none typed. */
  lim: [number | null, number | null] | null;
  reversed: boolean;
  scale: StatScale;
  /** Major tick step, data units. */
  step: number | null;
  /** Minor ticks between two majors. */
  minor: number;
  fmt: StatTickFormat | null;
  /** The typed axis title ("" = the plot's own name for it). */
  title: string;
  /** The page proves this axis title hidden (`BLANK_TITLE`): no caption at all, not the plot's own name for the axis. */
  blank?: boolean;
  /** Bold / italic of the axis title, as a canvas font prefix ("" = upright). */
  titleStyle: string;
  grid: AxisGrid | null;
  /** The axis as the canvas DREW it (low end first) and its major tick values: added by `withResolvedAxes` when the figure is
   *  exported, never by `statAxisView`. The figure then spans and ticks exactly the screen's axis. */
  domain?: [number, number];
  ticks?: number[];
}

export interface StatAxisView {
  x: StatAxisSide;
  y: StatAxisSide;
  /** false: the frame is drawn on the left and the bottom only (`PlotView.showAxisBox`); a list: on those sides only (an imported page); null = the full frame. */
  frame: false | readonly FrameSide[] | null;
  /** The tick-label size and the axis-title size in px, or null (the canvas's own default sizes). One pair per plot. */
  tickPx: number | null;
  titlePx: number | null;
}

const NEUTRAL: StatAxisSide = { lim: null, reversed: false, scale: "linear", step: null, minor: 0, fmt: null, title: "", titleStyle: "", grid: null };

const finite = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** A half-open pair as typed: null when neither end is set. */
function limOf(lim: PlotView["xLim"]): [number | null, number | null] | null {
  const lo = lim && finite(lim[0]) ? lim[0] : null;
  const hi = lim && finite(lim[1]) ? lim[1] : null;
  return lo === null && hi === null ? null : [lo, hi];
}

function scaleOf(scale: string | undefined, base: string | undefined): StatScale {
  return scale !== "log" ? "linear" : base === "e" ? "ln" : base === "2" ? "log2" : "log";
}

function side(f: StatAxisFields, mode: StatMode, axis: "x" | "y", turned: boolean): StatAxisSide {
  const fmt = axis === "x" ? f.xFmt : f.yFmt;
  const ok = (key: string) => statAxisWhy(mode, axis, key, "linear", turned) === null;
  const style = f.axisLabelStyles?.[axis];
  const out: StatAxisSide = { ...NEUTRAL };
  const typed = axis === "x" ? f.xAxisLabel : f.yAxisLabel;
  if (typeof typed === "string" && typed.trim() !== "") {
    out.title = typed;
    out.titleStyle = `${style?.italic ? "italic " : ""}${style?.bold ? "bold " : ""}`;
  }
  if (typed === BLANK_TITLE) out.blank = true;
  if (ok("from")) out.lim = limOf(axis === "x" ? f.xLim : f.yLim);
  if (ok("reverse")) out.reversed = axis === "x" ? !!f.xReversed : !!fmt?.reverse;
  if (ok("scale")) out.scale = scaleOf(axis === "x" ? f.xScale : f.yScale, fmt?.base);
  if (ok("increment") && out.scale === "linear") {
    const step = axis === "x" ? f.xStep : f.yStep;
    out.step = finite(step) && step > 0 ? step : null;
  }
  if (ok("minor")) out.minor = finite(fmt?.minor) && fmt.minor > 0 ? Math.min(20, Math.round(fmt.minor)) : 0;
  if (ok("mode") && fmt && (fmt.mode === "fixed" || fmt.mode === "sci" || fmt.mode === "eng" || fmt.prefix || fmt.suffix)) {
    const mode2 = fmt.mode === "fixed" || fmt.mode === "sci" || fmt.mode === "eng" ? fmt.mode : "auto";
    out.fmt = { mode: mode2, digits: finite(fmt.digits) ? Math.max(0, Math.min(10, Math.round(fmt.digits))) : 2, prefix: fmt.prefix ?? "", suffix: fmt.suffix ?? "" };
  }
  const places = f.axisDecimals?.[axis]; // an imported page: Origin prints a fixed number of decimals, or as many as the step needs (-1)
  if (places !== undefined && !out.fmt && ok("mode") && out.scale === "linear") out.fmt = { mode: "fixed", digits: Math.max(0, places), prefix: "", suffix: "" };
  if (ok("gridLines") && fmt?.grid && (fmt.grid.major || fmt.grid.minor)) {
    const { major, minor, color, dash } = fmt.grid; // the grid's width and minor look are not drawn on statistics plots yet
    out.grid = { major, minor, ...(color ? { color } : {}), ...(dash ? { dash } : {}) };
  }
  return out;
}

/** The axis settings of `mode`'s plot, or null when nothing is set (the plot is drawn as it always was). */
/** `turned`: the plot lies the other way (a lollipop's names down the Y axis, a Q-Q plot's sample on X). */
export function statAxisView(f: StatAxisFields, mode: StatMode, turned = false): StatAxisView | null {
  const x = side(f, mode, "x", turned);
  const y = side(f, mode, "y", turned);
  const owner = sizeOwner(mode);
  const px = (pt: number | undefined) => (finite(pt) && pt > 0 ? Math.round((pt * 96) / 72) : null);
  const tickPx = px((owner === "x" ? f.xFmt : f.yFmt)?.size);
  const rawTitle = f.axisLabelStyles?.[owner]?.size;
  const titlePx = finite(rawTitle) && rawTitle > 0 ? rawTitle : null;
  const frame = f.showAxisBox === false ? false : (f.frameSides ?? null);
  const same = (a: StatAxisSide) => JSON.stringify(a) === JSON.stringify(NEUTRAL);
  if (same(x) && same(y) && frame === null && tickPx === null && titlePx === null) return null;
  return { x, y, frame, tickPx, titlePx };
}

/** The numeric axes of this plot type that take a range: for the painters' domain helper. */
export const takesRange = (mode: StatMode, axis: StatAxisId): boolean => statAxisKind(mode, axis) !== "category" && RANGE_MODES.includes(mode);

/** A typed range ends merged over the painter's own `domain` (an automatic end keeps the painter's). */
export function mergeLim(domain: [number, number], lim: [number | null, number | null] | null): [number, number] {
  return lim ? [lim[0] ?? domain[0], lim[1] ?? domain[1]] : domain;
}
