// A fixed axis range can leave a plot with nothing of its curves in view (a recipe's range recorded for other data, a file opened
// into a window that holds a range, a template, a zoom into a gap). The canvas is then empty of data and nothing says why. This is
// the test for that state, over what is really drawn: the POINTS and the straight LINES between them. It claims "nothing in view"
// only when it is sure; whenever ink may reach the view some other way (a step or spline connector, a fill, bars, drop lines, error
// bars, a fit curve or other overlay in view, a layer, a waterfall, a series on a Y3+ axis, a very dense curve) it says nothing.
// Pure; it never changes a range.

import type { PlotPayload } from "./plotdata";
import type { DefaultTrace, SeriesStyle } from "./types";

type Lim = readonly [number | null, number | null] | null | undefined;

export interface FixedRanges {
  xLim?: Lim;
  yLim?: Lim;
  y2Lim?: Lim;
}

/** What the test needs to know about how the curves are drawn. */
export interface InkContext {
  /** The style of each display series (1:1 with `payload.series`). */
  styles?: readonly (SeriesStyle | undefined)[];
  /** The default look of a series with no style of its own. */
  defaultTrace?: DefaultTrace;
  /** Ink that is not a curve: error bars or spans, graph layers. Any of it means "not sure". */
  moreInk?: boolean;
  xScale?: string | null;
  yScale?: string | null;
  y2Scale?: string | null;
}

/** True when some axis has a fixed side (a half-open range has one free side). */
export function anyRangeFixed(r: FixedRanges): boolean {
  return [r.xLim, r.yLim, r.y2Lim].some((l) => !!l && (l[0] !== null || l[1] !== null));
}

/** A box side beyond the range by this share of its width still counts as in view: a marker or a stroke has size. */
const MARGIN = 0.05;
/** A curve with more points than this inside the X window is drawn decimated (min/max per pixel): only its bounding box is judged. */
const EXACT_IN_WINDOW = 1000;
/** The style keys of a plain curve (a line and / or symbols at the data points). Any other key may add ink away from the points. */
const PLAIN = new Set([
  "color", "width", "line", "dash", "marker", "markerSize", "markerShape", "markerEdgeWidth", "markerInterior", "markerKind",
  "markerFill", "markerEdge", "markerFillColor", "markerAlpha", "markerEvery", "rampRank", "lineAlpha", "lineFront",
]);

interface Box { x0: number; x1: number; y0: number; y1: number }

function side(lim: Lim, log: boolean): [number, number] {
  if (!lim) return [-Infinity, Infinity];
  let [a, b] = [lim[0] ?? -Infinity, lim[1] ?? Infinity];
  if (log) [a, b] = [a > 0 ? Math.log10(a) : -Infinity, b > 0 ? Math.log10(b) : -Infinity];
  const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
  const pad = Number.isFinite(lo) && Number.isFinite(hi) ? (hi - lo) * MARGIN : 0;
  return [lo - pad, hi + pad];
}

/** Does the straight segment A-B cross (or touch) the box? Liang-Barsky over the two sides; an infinite side is no limit. */
export function segmentCrossesBox(ax: number, ay: number, bx: number, by: number, box: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  for (const [a, d, lo, hi] of [[ax, bx - ax, box.x0, box.x1], [ay, by - ay, box.y0, box.y1]] as const) {
    if (d === 0) {
      if (a < lo || a > hi) return false;
      continue;
    }
    let [u, v] = [(lo - a) / d, (hi - a) / d];
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u);
    t1 = Math.min(t1, v);
    if (t0 > t1) return false;
  }
  return true;
}

/** Does the curve (x, y) have ink in the box? `null` breaks the line, `undefined` and a non-finite value are skipped and the line
 *  joins across them. `lines` false = symbols only. `undefined` = cannot tell (too many points to follow the decimated drawing). */
function curveInk(
  x: ArrayLike<number | null | undefined>, y: ArrayLike<number | null | undefined>,
  box: Box, lines: boolean, logX: boolean, logY: boolean,
): boolean | undefined {
  const n = Math.min(x.length, y.length);
  const tx = (v: number) => (logX ? (v > 0 ? Math.log10(v) : null) : v);
  const ty = (v: number) => (logY ? (v > 0 ? Math.log10(v) : null) : v);
  // pass 1: the bounding box of every drawn point, and how many lie inside the X window
  let [bx0, bx1, by0, by1] = [Infinity, -Infinity, Infinity, -Infinity];
  let inWindow = 0;
  for (let i = 0; i < n; i += 1) {
    const [xv, yv] = [x[i], y[i]];
    if (typeof xv !== "number" || typeof yv !== "number" || !Number.isFinite(xv) || !Number.isFinite(yv)) continue;
    const [px, py] = [tx(xv), ty(yv)];
    if (px === null || py === null) continue;
    bx0 = Math.min(bx0, px); bx1 = Math.max(bx1, px); by0 = Math.min(by0, py); by1 = Math.max(by1, py);
    if (px >= box.x0 && px <= box.x1) inWindow += 1;
  }
  if (bx0 > bx1) return false; // nothing drawn
  // every segment between two of the points lies inside their bounding box: no overlap, no ink (decimation cannot change that)
  if (bx1 < box.x0 || bx0 > box.x1 || by1 < box.y0 || by0 > box.y1) return false;
  if (lines && inWindow > EXACT_IN_WINDOW) return undefined;
  // pass 2: the points, and the segments between neighbours
  let prev: [number, number] | null = null;
  for (let i = 0; i < n; i += 1) {
    const [xv, yv] = [x[i], y[i]];
    if (xv === null || yv === null) { prev = null; continue; } // a gap breaks the line
    if (typeof xv !== "number" || typeof yv !== "number" || !Number.isFinite(xv) || !Number.isFinite(yv)) continue; // joined across
    const [px, py] = [tx(xv), ty(yv)];
    if (px === null || py === null) { prev = null; continue; } // not drawable on a log axis: a gap
    if (px >= box.x0 && px <= box.x1 && py >= box.y0 && py <= box.y1) return true;
    if (lines && prev && segmentCrossesBox(prev[0], prev[1], px, py, box)) return true;
    prev = [px, py];
  }
  return false;
}

/** Could a straight line between two points of this curve be in view? (True when unsure.) For the status text of a recipe. */
export function lineEntersView(x: ArrayLike<number | null | undefined>, y: ArrayLike<number | null | undefined>, xLim: Lim, yLim: Lim): boolean {
  const [x0, x1] = side(xLim, false);
  const [y0, y1] = side(yLim, false);
  return curveInk(x, y, { x0, x1, y0, y1 }, true, false, false) !== false;
}

const SCALES = new Set<string | null | undefined>([undefined, null, "linear", "log"]);

/** True when the curves have points but NOTHING of them (point or line between points) can be in view under the fixed ranges, and
 *  nothing else can draw there. False whenever any of it is possible or unknown. */
export function fixedRangesHideEverything(payload: PlotPayload, r: FixedRanges, ctx: InkContext = {}): boolean {
  if (!anyRangeFixed(r) || ctx.moreInk) return false;
  if (payload.xCategories || payload.yCategories || payload.blockRows || payload.yShift) return false;
  if (!SCALES.has(ctx.xScale) || !SCALES.has(ctx.yScale) || !SCALES.has(ctx.y2Scale)) return false;
  if (ctx.defaultTrace === "Step") return false;
  const x = payload.data[0] as ArrayLike<number | null | undefined>;
  const [bx0, bx1] = side(r.xLim, ctx.xScale === "log");
  let any = false;
  for (let s = 0; s < payload.series.length; s += 1) {
    const spec = payload.series[s];
    const axis = spec.axis ?? 0;
    const style = ctx.styles?.[s];
    if (axis > 1 || spec.band !== undefined || spec.part !== undefined) return false; // Y3+ or a fill between curves
    if (style && Object.entries(style).some(([k, v]) => v !== undefined && !PLAIN.has(k))) return false;
    const ys = payload.data[s + 1] as ArrayLike<number | null | undefined> | undefined;
    if (!ys) continue;
    const right = axis === 1;
    const [by0, by1] = side(right ? r.y2Lim : r.yLim, (right ? ctx.y2Scale : ctx.yScale) === "log");
    const symbolsOnly = spec.kind === "points" || style?.width === 0 || (ctx.defaultTrace === "Scatter" && style?.width === undefined);
    const ink = curveInk(x, ys, { x0: bx0, x1: bx1, y0: by0, y1: by1 }, !symbolsOnly, ctx.xScale === "log", (right ? ctx.y2Scale : ctx.yScale) === "log");
    if (ink !== false) return false; // some ink, or cannot tell
    for (let i = 0; i < ys.length && !any; i += 1) any = typeof ys[i] === "number" && Number.isFinite(ys[i] as number) && Number.isFinite(x[i] as number);
  }
  return any;
}
