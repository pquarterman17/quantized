// The ONE scaling rule for a framed multi-panel page, shared by the screen (uPlot, `components/Stage/
// useMultiPanelStage.ts`) and the export (matplotlib, `calc/figure_page_bands.py`). The Python port is pinned to
// this file by the wire fixture `tests/fixtures/wire/panel_band_scale.json`: both sides read the same cases.
//
// A decoded Origin frame is the PLOT area; tick labels and axis titles sit OUTSIDE it, in the gap to the next
// frame. The bands are fixed (in px on screen, in points in the export), so when a window is narrow or the page
// small, a gap is smaller than the bands that must fit in it and the texts land on each other. The rule:
//   1. Shrink the bands, the tick fonts, the title fonts and the markers TOGETHER by one scale `s`. Choose the
//      LARGEST step of `BAND_STEP` (down from 1, never below `BAND_FLOOR`, the smallest readable size) at which
//      every pair fits in the layout AT THAT scale: shrinking the bands also grows the frames and their gaps (the
//      stage fits frames plus bands), so a gap measured at scale 1 would drop labels for a layout that no longer
//      exists. `rectsAt` is the layout formula, so the screen's placement and this search never disagree.
//   2. Only if the floor still fails, drop what does not fit, from the floor's own layout: the TICK LABELS of the
//      offending axis first, then its title. A title that does not fit its own space is shortened with an ellipsis
//      (as `clipAxisTitle` does), or dropped when fewer than `MIN_TITLE_CHARS` would remain: two texts are never
//      drawn over each other and a text is never cut by the edge.
// A page whose gaps already hold its bands and whose titles fit gets `null` (nothing changes), which also covers
// every single-panel figure. The export's frame rects are fixed in inches (the page rect), so its `rectsAt` is
// constant: it has no layout-grows-with-the-bands dependency.
//
// Units are CSS px; the export converts inches at 96 per inch, so the same numbers decide both sides.
import { plotRatio } from "./plotRatio";
import { titleEm } from "./axisTitleFit";
import type { PixelRect } from "./panelLayout";

/** Smallest scale at which text stays readable: a 12 px tick -> 7.8 px, a 14 px title -> 9.1 px. */
export const BAND_FLOOR = 0.65;
/** `s` moves in steps of this, so a window drag does not rebuild every panel on every pixel. */
export const BAND_STEP = 0.05;
/** An axis band narrower than this holds no text (a suppressed shared axis, an unused side): it never collides. */
export const MIN_BAND_PX = 6;
/** Average glyph width, as a fraction of the font size, for sizing a title without measuring it. */
export const GLYPH_EM = 0.58;
/** A shortened title keeps at least this many characters (ellipsis included), or it is dropped. */
export const MIN_TITLE_CHARS = 6;
/** What an axis drops, as bits: its tick labels first, then (with them) its title. */
export const DROP_TICKS = 1;
export const DROP_TITLE = 2;
/** A WRAPPED title shrinks to ONE line (ellipsized to its panel) before it is dropped: it takes the band of one line. */
export const DROP_LINES = 4;
/** The steps a crowded title shrinks by, and the gap between its ticks and tick numbers once it does (px). */
const FIT_STEP = 0.15;
const TIGHT_GAP = 3;
const NO_TITLE_TIGHT = 0.99; // the fit of a crowded X axis without a title: close numbers, nothing to shrink

/** How a band shrinks with the text: bands carry slack the text does not need, so they shrink faster than the
 *  text (`s ** k`, k > 1). uPlot's default bands are generous (k = 1.75: a 12 px tick band is 54 px for text that needs about 30); a matplotlib band is the text plus its
 *  pads, with no slack (k = 1). The two sides pass their own k and share everything else. */
export const SCREEN_K = 1.75;
export const EXPORT_K = 1;
/** uPlot's own gap between ticks and tick numbers, and tick length, in px (what an axis that sets none draws). */
const UPLOT_GAP = 5;
const UPLOT_TICK = 10;

export const bandRatio = (s: number, k: number = SCREEN_K): number => s ** k;

/** The room one more line of a wrapped title takes, as a multiple of its font size (`calc/figure_page_bands.py` `TITLE_LINE_EM`). */
export const TITLE_LINE_EM = 1.25;
/** What a title of `lines` lines at `px` takes beyond its first line, px (0 for one line). */
export const extraLinesPx = (lines: number, px: number): number => Math.max(0, lines - 1) * px * TITLE_LINE_EM;
/** A title band at scale `s`: its slack shrinks by the band ratio `r`, but the extra lines of a WRAPPED title are text, which shrinks by `s`
 *  itself: `titleBand(...)` is the title's own part of a band whose title takes `title` px (`extra` of them the lines past the first). */
export const titleBand = (title: number, extra: number, s: number, r: number): number => {
  const ex = Math.min(Math.max(extra, 0), title);
  return (title - ex) * r + ex * s;
};

export interface Outsets4 {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** One panel as the rule sees it, at scale 1. */
export interface BandFrame {
  /** An inset sits inside its parent and has its own compact bands: never a neighbour. */
  inset: boolean;
  /** The measured axis bands around the frame. */
  out: Outsets4;
  /** The share (0..1) of the x band (bottom) and of the y band (left) that is tick labels; the rest is the title. */
  xTick: number;
  yTick: number;
  /** The x and y titles' lengths along their axis at scale 1, and the title font size (0 length = no title). */
  xTitleLen: number;
  yTitleLen: number;
  xTitlePx: number;
  yTitlePx: number;
  /** How many lines the x and y titles take at scale 1 (1 = unwrapped), counted by the title fitter's own wrap (<= 3). */
  xLines: number;
  yLines: number;
  /** The MEASURED average glyph width of the x and y titles, as a fraction of the font size (`titleEm`); absent = the `GLYPH_EM` estimate. */
  xEm?: number;
  yEm?: number;
  /** The x and y axes as built at scale 1, when known: the plan then reads each band the way `scaledAxis` DRAWS it (its tick-number floor and its
   *  8 px minimums), not as a share of the measured total. A page without them (the export's) keeps the share rule. */
  xRaw?: AxisRaw;
  yRaw?: AxisRaw;
  /** The tick numbers' font, px, when there is no raw axis: the smallest a crowded title is taken to. */
  xTickPx?: number;
  yTickPx?: number;
  /** This panel's own band exponent (`bandRatio(s, bandK)`) when it is not the screen's `SCREEN_K`: a statistics panel's canvas margins hold text with no
   *  slack, so they shrink as the text does (k = 1), and its layout (`spatialFrameFit.statOutsets`) uses the same number. */
  bandK?: number;
}

/** An axis at scale 1 as `buildOpts` made it: its tick band and title band, the tick length (null: the axis sets none, and uPlot's own 10 px is not scaled) and gap, and the two font sizes (px). */
export interface AxisRaw { /** `MEASURED`: a band uPlot measures from the drawn numbers; the plan takes it from the panel's measured band. */ size: number; labelSize: number; tick: number | null; gap: number; font: number; labelFont: number }

export interface BandPlan {
  /** The one scale for fonts, bands and markers, in [BAND_FLOOR, 1]. */
  scale: number;
  /** Per panel, what its x axis (bottom) and y axis (left) drop: `DROP_TICKS` and/or `DROP_TITLE`. */
  xDrop: number[];
  yDrop: number[];
  /** Per panel, the size of a crowded title against the page's scale (1 = not crowded); absent = none is. */
  xFit?: number[];
  yFit?: number[];
  /** Panels whose X numbers have no room and whose X range is the panel below's: drawn as sharing its axis. */
  lost?: number[];
  /** Per panel, the most characters (ellipsis included) its x / y title may keep; null = the whole title. */
  xChars: (number | null)[];
  yChars: (number | null)[];
}

/** The frame rects for these (scaled) bands at scale `s`, or null when the frames are untrusted. */
export type RectsAt = (out: Outsets4[], s: number) => PixelRect[] | null;

const round2 = (v: number): number => Math.round(v * 100) / 100;
const overlap = (a0: number, a1: number, b0: number, b1: number): number => Math.min(a1, b1) - Math.max(a0, b0);

/** The bands as drawn at scale `s` with these drops: tick labels and title shrink by the band ratio; a dropped
 *  part takes no room. The top padding does not scale. */
/** The band `scaledAxis` gives an axis at scale `s` under `drop`: its tick band (never under the room its own tick numbers take, for a bottom axis) plus its
 *  title band (never under 8 px). `extra` is the px the lines past a wrapped title's first take. One formula for the drawing and the plan. */
export function axisBandPx(a: AxisRaw, s: number, drop: number, k: number, horizontal: boolean, extra: number, fit = 1): number {
  const r = bandRatio(s, k);
  const fs = (v: number): number => Math.max(6, Math.round(v * s));
  const title = fit < 1 ? Math.max(6, Math.round(fs(a.labelFont) * fit)) : fs(a.labelFont);
  let size = drop & DROP_TICKS ? 4 : Math.max(8, Math.round(a.size * r));
  if (horizontal && !(drop & DROP_TICKS)) {
    const tight = fit < 1 || !!(drop & DROP_TITLE); // crowded: the numbers move up to their ticks
    const gap = Math.round(a.gap * s);
    const need = Math.ceil((a.tick === null ? UPLOT_TICK : Math.round(a.tick * s)) + (tight ? Math.min(gap, TIGHT_GAP) : gap) + fs(a.font) + titleClear(title));
    size = tight ? need : Math.max(size, need);
  }
  const oneLine = !!(drop & DROP_LINES) && !(drop & DROP_TITLE);
  if (drop & DROP_TITLE) return size;
  if (fit < 1) return size + (a.labelSize ? Math.ceil(title * TITLE_LINE_EM + (oneLine ? 0 : extra * s * fit)) : 0);
  return size + Math.max(8, Math.round(oneLine ? Math.max(0, a.labelSize - extra) * r : titleBand(a.labelSize, extra, s, r)));
}

/** The measured band `total` (at scale 1) as it is at `s`: the measurement times how `axisBandPx` takes the axis from scale 1 to `s`, so a band whose raw
 *  numbers do not add up to the measurement (a test double, an axis with padding of its own) is still exact at scale 1. */
function exactBand(total: number, a: AxisRaw, s: number, drop: number, k: number, horizontal: boolean, extra: number, fit: number): number {
  if (s >= 1 && !drop && fit >= 1) return total;
  const drawn = a.size + a.labelSize; // at scale 1 the band is as built: the tick-number floor is `scaledAxis`'s, for a shrunk page
  return drawn > 0 ? (total * axisBandPx(a, s, drop, k, horizontal, extra, fit)) / drawn : total;
}

export function scaledOuts(frames: readonly BandFrame[], s: number, xDrop: readonly number[], yDrop: readonly number[], k: number, xFit: readonly number[] = [], yFit: readonly number[] = [], exact = false): Outsets4[] {
  return frames.map((f, i) => {
    const r = bandRatio(s, f.bandK ?? k);
    const part = (total: number, tick: number, drop: number, extra: number, fit: number): number =>
      (drop & DROP_TICKS ? 0 : total * tick * r) +
      (drop & DROP_TITLE ? 0 : fit * (drop & DROP_LINES ? Math.max(0, total * (1 - tick) - extra) * r : titleBand(total * (1 - tick), extra, s, r)));
    const band = (total: number, raw: AxisRaw | undefined, tick: number, drop: number, horizontal: boolean, extra: number, fit: number): number =>
      raw ? exactBand(total, raw, s, drop, k, horizontal, extra, fit) : part(total, tick, drop, extra, fit);
    // `exact`: a MEASURED band under a shrunk title as `scaledAxis` DRAWS it (numbers at their drawn font, tick, gap, title); the ratio estimate runs short
    const measured = (total: number, a: AxisRaw, drop: number, extra: number, fit: number): number => {
      if (!exact || fit >= 1 || drop & DROP_TITLE) return exactBand(total, { ...a, size: Math.max(0, total - a.labelSize) }, s, drop, k, false, extra, fit);
      const raw = { ...a, size: Math.max(0, total - a.labelSize) };
      const text = Math.max(0, raw.size - (a.tick ?? UPLOT_TICK) - a.gap);
      const tick = a.tick === null ? UPLOT_TICK : Math.round(a.tick * s);
      const numbers = drop & DROP_TICKS ? 4 : Math.ceil((text * Math.max(6, Math.round(a.font * s))) / a.font + tick + Math.round(a.gap * s));
      return numbers + axisBandPx(raw, s, drop, k, false, extra, fit) - (drop & DROP_TICKS ? 4 : Math.max(8, Math.round(raw.size * r)));
    };
    const yExtra = extraLinesPx(f.yLines, f.yTitlePx);
    return {
      l: f.yRaw?.size === MEASURED ? measured(f.out.l, f.yRaw, yDrop[i] ?? 0, yExtra, yFit[i] ?? 1) : band(f.out.l, f.yRaw, f.yTick, yDrop[i] ?? 0, false, yExtra, yFit[i] ?? 1),
      t: f.out.t,
      r: f.out.r * r,
      b: band(f.out.b, f.out.b > 0 ? f.xRaw : undefined, f.xTick, xDrop[i] ?? 0, true, extraLinesPx(f.xLines, f.xTitlePx), xFit[i] ?? 1),
    };
  });
}

interface Fit {
  /** The pairs that collide (band against gap), as [panel to drop from, axis]. */
  bands: { axis: "x" | "y"; i: number }[];
  /** The titles that collide, as the panel holding the LONGER one. */
  titles: { axis: "x" | "y"; i: number }[];
  rects: PixelRect[];
  out: Outsets4[];
}

function evaluate(frames: readonly BandFrame[], rectsAt: RectsAt, s: number, xDrop: number[], yDrop: number[], k: number, xFit: number[], yFit: number[], exact = false): Fit | null {
  const out = scaledOuts(frames, s, xDrop, yDrop, k, xFit, yFit, exact);
  const rects = rectsAt(out, s);
  if (!rects) return null;
  const tiled = frames.map((_, i) => i).filter((i) => !frames[i].inset);
  const bands: Fit["bands"] = [];
  const titles: Fit["titles"] = [];
  const len = (i: number, axis: "x" | "y") => ((axis === "x" ? xDrop : yDrop)[i] & DROP_TITLE ? 0 : (axis === "x" ? frames[i].xTitleLen * xFit[i] : frames[i].yTitleLen * yFit[i]) * s);
  for (const i of tiled) {
    const a = rects[i];
    const ar = a.left + a.width;
    const ab = a.top + a.height;
    // The nearest frame BELOW whose columns overlap, and the nearest RIGHT whose rows overlap.
    let below = -1;
    let right = -1;
    for (const j of tiled) {
      if (j === i) continue;
      const b = rects[j];
      if (b.top >= ab - 1 && overlap(a.left, ar, b.left, b.left + b.width) > 0.5 * Math.min(a.width, b.width) && (below < 0 || b.top < rects[below].top)) below = j;
      if (b.left >= ar - 1 && overlap(a.top, ab, b.top, b.top + b.height) > 0.5 * Math.min(a.height, b.height) && (right < 0 || b.left < rects[right].left)) right = j;
    }
    if (below >= 0 && frames[i].out.b > MIN_BAND_PX && rects[below].top - ab + 0.5 < out[i].b) bands.push({ axis: "x", i });
    if (right >= 0 && frames[right].out.l > MIN_BAND_PX && rects[right].left - ar + 0.5 < out[right].l + out[i].r) bands.push({ axis: "y", i: right });
    // Two x titles in one row (y titles in one column) are centred on their own frames: they collide when their
    // lengths overlap.
    if (right >= 0 && len(i, "x") > 0 && len(right, "x") > 0) {
      const dist = rects[right].left + rects[right].width / 2 - (a.left + a.width / 2);
      if (len(i, "x") + len(right, "x") > 2 * dist) titles.push({ axis: "x", i: len(i, "x") >= len(right, "x") ? i : right });
    }
    if (below >= 0 && len(i, "y") > 0 && len(below, "y") > 0) {
      const dist = rects[below].top + rects[below].height / 2 - (a.top + a.height / 2);
      if (len(i, "y") + len(below, "y") > 2 * dist) titles.push({ axis: "y", i: len(i, "y") >= len(below, "y") ? i : below });
    }
  }
  return { bands, titles, rects, out };
}

/** The plan for a page, or null when every gap holds its bands and every title fits its space. `clip`: shorten a title that outgrows its own panel. */
/** The smallest a crowded title is taken to, against the page's scale: its tick numbers' size (a statistics panel draws its own titles: 1). */
function titleFloor(f: BandFrame, x: boolean): number {
  const title = x ? f.xTitlePx : f.yTitlePx;
  const tick = (x ? (f.xTickPx ?? f.xRaw?.font) : (f.yTickPx ?? f.yRaw?.font)) ?? BAND_FLOOR * title;
  return f.bandK !== undefined || !title ? 1 : round2(Math.min(1, tick / title));
}

export function framedBandPlan(frames: readonly BandFrame[], rectsAt: RectsAt, k: number = SCREEN_K, clip = true): BandPlan | null {
  const n = frames.length;
  const none = () => new Array<number>(n).fill(0);
  let xDrop = none();
  let yDrop = none();
  const xFit = new Array<number>(n).fill(1);
  const yFit = new Array<number>(n).fill(1);
  let scale = 1;
  let fit = evaluate(frames, rectsAt, 1, xDrop, yDrop, k, xFit, yFit);
  if (!fit) return null;
  // 1. the largest scale at which every pair fits in the layout AT THAT scale
  while ((fit.bands.length || fit.titles.length) && scale > BAND_FLOOR + 1e-9) {
    scale = Math.max(BAND_FLOOR, round2(scale - BAND_STEP));
    fit = evaluate(frames, rectsAt, scale, xDrop, yDrop, k, xFit, yFit)!;
  }
  // 2. the floor still fails: drop from the floor's own layout. A number that belongs to an axis is the last to go: the title shrinks (never
  //    under the numbers' size), then loses a wrapped title's extra lines, then goes; only numbers that do not fit on their own go, and the
  //    title is then tried again without them
  for (let pass = 0; pass < 40 && (fit.bands.length || fit.titles.length); pass++) {
    const before = [xDrop, yDrop, xFit, yFit].join("|");
    const nx = xDrop.slice();
    const ny = yDrop.slice();
    const seen = new Set<string>();
    for (const b of fit.bands) {
      const x = b.axis === "x";
      if (seen.has(b.axis + b.i)) continue;
      seen.add(b.axis + b.i);
      const f = frames[b.i];
      const d = x ? nx : ny;
      const size = x ? xFit : yFit;
      const titled = (x ? f.xTitleLen : f.yTitleLen) > 0 && !(d[b.i] & DROP_TITLE);
      const floor = titleFloor(f, x);
      if (titled && size[b.i] > floor) size[b.i] = Math.max(floor, round2(size[b.i] - FIT_STEP));
      else if (titled && (x ? f.xLines : f.yLines) > 1 && !(d[b.i] & DROP_LINES)) d[b.i] |= DROP_LINES;
      else if (titled || d[b.i] & DROP_TICKS) d[b.i] |= DROP_TITLE;
      else if (k === SCREEN_K && x && size[b.i] >= 1) size[b.i] = NO_TITLE_TIGHT; // screen, no title: the numbers move up to their ticks first
      else {
        d[b.i] = DROP_TICKS;
        size[b.i] = 1;
      }
    }
    for (const t of fit.titles) (t.axis === "x" ? nx : ny)[t.i] |= DROP_TITLE;
    xDrop = nx;
    yDrop = ny;
    if ([xDrop, yDrop, xFit, yFit].join("|") === before) break;
    fit = evaluate(frames, rectsAt, scale, xDrop, yDrop, k, xFit, yFit)!;
  }
  // the screen's frames move as bands are dropped, so numbers dropped early may fit now: try each again, without its title
  if (k === SCREEN_K) for (const axis of ["x", "y"] as const) frames.forEach((_f, i) => {
    const drops = axis === "x" ? xDrop : yDrop;
    if (!(drops[i] & DROP_TICKS)) return;
    const titled = (axis === "x" ? frames[i].xTitleLen : frames[i].yTitleLen) > 0;
    const tried = drops.slice();
    tried[i] = titled || axis === "y" ? DROP_TITLE : 0; // a y axis with no title still reserves its band
    const fits = axis === "x" && !titled ? xFit.map((v, j) => (j === i ? NO_TITLE_TIGHT : v)) : xFit;
    const next = evaluate(frames, rectsAt, scale, axis === "x" ? tried : xDrop, axis === "y" ? tried : yDrop, k, fits, yFit)!;
    if (next.bands.some((b) => b.axis === axis && b.i === i)) return;
    if (axis === "x") xFit[i] = fits[i];
    if (axis === "x") xDrop = tried;
    else yDrop = tried;
    fit = next;
  });
  // a title kept smaller must fit beside the numbers as they are drawn, else it goes
  if (k === SCREEN_K) for (const b of evaluate(frames, rectsAt, scale, xDrop, yDrop, k, xFit, yFit, true)!.bands) {
    if (b.axis !== "y" || yFit[b.i] >= 1 || yDrop[b.i] & DROP_TITLE || frames[b.i].yRaw?.size !== MEASURED) continue;
    yDrop[b.i] |= DROP_TITLE;
    fit = evaluate(frames, rectsAt, scale, xDrop, yDrop, k, xFit, yFit)!;
  }
  // 3. a title longer than its own panel: shortened, or dropped when too little would remain
  const xChars: (number | null)[] = new Array(n).fill(null);
  const yChars: (number | null)[] = new Array(n).fill(null);
  // a title kept to ONE line is cut to its panel's own length, clip or not (the lines it lost were its way of fitting)
  frames.forEach((f, i) => {
    if (f.inset) return;
    const r = fit!.rects[i];
    (["x", "y"] as const).forEach((axis) => {
      const drops = axis === "x" ? xDrop : yDrop;
      if (!(drops[i] & DROP_LINES) || drops[i] & DROP_TITLE) return;
      const chars = Math.floor((axis === "x" ? r.width : r.height) / (((axis === "x" ? f.xEm : f.yEm) ?? GLYPH_EM) * (axis === "x" ? f.xTitlePx : f.yTitlePx) * scale));
      if (chars < MIN_TITLE_CHARS) drops[i] |= DROP_TITLE;
      else (axis === "x" ? xChars : yChars)[i] = chars;
    });
  });
  if (clip) {
    frames.forEach((f, i) => {
      if (f.inset) return;
      const r = fit!.rects[i];
      const o = fit!.out[i];
      const fits = (axis: "x" | "y") => {
        const length = axis === "x" ? f.xTitleLen : f.yTitleLen;
        const px = axis === "x" ? f.xTitlePx : f.yTitlePx;
        const drop = (axis === "x" ? xDrop : yDrop)[i];
        const size = scale * (axis === "x" ? xFit : yFit)[i];
        if (length <= 0 || drop & (DROP_TITLE | DROP_LINES)) return;
        // the panel's canvas along the title, less a little air at both ends: a MEASURED title is exact, so it keeps none (the 6 px was the
        // estimate's slack, and it cut a title that was 0.5 px inside its frame)
        const air = (axis === "x" ? f.xEm : f.yEm) ? 0 : 6;
        const avail = (axis === "x" ? r.width + o.l + o.r : r.height + o.t + o.b) - air;
        if (length * size <= avail) return;
        const chars = Math.floor(avail / (((axis === "x" ? f.xEm : f.yEm) ?? GLYPH_EM) * px * size));
        if (chars < MIN_TITLE_CHARS) (axis === "x" ? xDrop : yDrop)[i] |= DROP_TITLE;
        else (axis === "x" ? xChars : yChars)[i] = chars;
      };
      fits("x");
      fits("y");
    });
  }
  xDrop.forEach((d, i) => d & DROP_TITLE && (xFit[i] = 1));
  yDrop.forEach((d, i) => d & DROP_TITLE && (yFit[i] = 1));
  const resized = { ...(xFit.some((v) => v < 1) ? { xFit } : {}), ...(yFit.some((v) => v < 1) ? { yFit } : {}) };
  const changed = scale < 1 || xDrop.some((v) => v) || yDrop.some((v) => v) || xChars.some((v) => v !== null) || yChars.some((v) => v !== null) || "xFit" in resized || "yFit" in resized;
  return changed ? { scale, xDrop, yDrop, xChars, yChars, ...resized } : null;
}

export function samePlan(a: BandPlan | null, b: BandPlan | null): boolean {
  const key = (p: BandPlan) => [p.scale, p.xDrop.join(), p.yDrop.join(), p.xChars.join(), p.yChars.join(), p.lost?.join(), p.xFit?.join(), p.yFit?.join()].join("|");
  return a === b || (!!a && !!b && key(a) === key(b));
}

/** The marker scale a panel's own size asks for: a marker is a fixed size on screen, but an export's panel is
 *  inches, and a 7 pt marker on a 3 in frame is three times the screen's share of it. `MARKER_REF_PX` is the frame
 *  size (geometric mean of width and height) at which a marker keeps its full size. */
export const MARKER_FLOOR = 0.5;
export const MARKER_REF_PX = 288; // 3 in
export function markerScale(width: number, height: number): number {
  const m = Math.sqrt(Math.max(width, 0) * Math.max(height, 0)) / MARKER_REF_PX;
  return Math.min(1, Math.max(MARKER_FLOOR, m));
}

// ---- applying a plan to a uPlot panel ------------------------------------------------------------------------

const MEASURED = -1;
/** A measured Y band (`lib/uplotAxisSize.ts`) at the plan's size: the widest number in the SCALED font, its ticks and gap. The builder's
 *  own function keeps the font and the floor of the unscaled page, so a shrunk panel kept a band its neighbour's gap could not hold. */
const measuredBand = (font: string, tick: number, gap: number) => (u: { ctx: CanvasRenderingContext2D }, values: (string | null)[] | null): number => {
  const prev = u.ctx.font;
  u.ctx.font = font.replace(/([\d.]+)px/, (_m, v: string) => `${parseFloat(v) * plotRatio(u as never)}px`);
  const wide = Math.max(0, ...(values ?? []).map((v) => (v ? u.ctx.measureText(v).width : 0)));
  u.ctx.font = prev;
  return Math.max(8, Math.ceil(wide / plotRatio(u as never) + tick + gap + 2));
};

const px = (font: unknown): number | null => {
  const m = /([\d.]+)px/.exec(String(font ?? ""));
  return m ? parseFloat(m[1]) : null;
};
const scaleFont = (font: unknown, s: number): string | undefined => {
  const v = px(font);
  return v == null ? undefined : String(font).replace(/[\d.]+px/, `${Math.max(6, Math.round(v * s))}px`);
};

/** The share of an axis band that is tick labels, from the sizes `buildOpts` gave it (tick band vs title band). */
export function tickShare(axis: { size?: unknown; labelSize?: number } | undefined): number {
  const size = typeof axis?.size === "number" ? axis.size : 0;
  const title = axis?.labelSize ?? 0;
  return size + title > 0 ? size / (size + title) : 1;
}

/** What the rule needs of a panel's built options: the tick share of each band and the titles' length and size. */
export function panelBandInfo(opts: { axes?: unknown[] }): Pick<BandFrame, "xTick" | "yTick" | "xTitleLen" | "yTitleLen" | "xTitlePx" | "yTitlePx" | "xLines" | "yLines" | "xEm" | "yEm" | "xRaw" | "yRaw" | "bandK"> {
  type Ax = { size?: unknown; labelSize?: number; label?: string; font?: unknown; labelFont?: unknown; gap?: number; ticks?: { size?: number }; _qzLines?: string[]; _qzFull?: string };
  const [x, y] = (opts.axes ?? []) as (Ax | undefined)[];
  const raw = (a: Ax | undefined): AxisRaw | undefined =>
    typeof a?.size === "number" || typeof a?.size === "function" ? { size: typeof a.size === "number" ? a.size : MEASURED, labelSize: a.labelSize ?? 0, tick: a.ticks ? (a.ticks.size ?? UPLOT_TICK) : null, gap: a.gap ?? UPLOT_GAP, font: px(a.font) ?? 12, labelFont: px(a.labelFont) ?? 14 } : undefined;
  const xTitlePx = px(x?.labelFont) ?? 14;
  const yTitlePx = px(y?.labelFont) ?? 14;
  // the titles are measured with the canvas the title fitter uses; only where there is none (jsdom) is the average-glyph estimate kept
  const xEm = titleEm(x?._qzFull ?? x?.label, x?.labelFont);
  const yEm = titleEm(y?._qzFull ?? y?.label, y?.labelFont);
  return {
    xTick: tickShare(x),
    yTick: tickShare(y),
    xTitleLen: (x?.label?.length ?? 0) * (xEm ?? GLYPH_EM) * xTitlePx,
    yTitleLen: (y?.label?.length ?? 0) * (yEm ?? GLYPH_EM) * yTitlePx,
    xTitlePx,
    yTitlePx,
    xLines: 1 + (x?._qzLines?.length ?? 0),
    yLines: 1 + (y?._qzLines?.length ?? 0),
    ...(xEm ? { xEm } : {}),
    ...(yEm ? { yEm } : {}),
    ...(raw(x) && typeof x?.size === "number" ? { xRaw: raw(x) } : {}),
    ...(raw(y) ? { yRaw: raw(y) } : {}),
  };
}

/** `text` cut to `chars` characters, the last being an ellipsis (what `clipAxisTitle` writes). */
export const ellipsize = (text: string, chars: number): string => (text.length <= chars ? text : `${text.slice(0, Math.max(0, chars - 1))}…`);

/** The least room between an axis' tick numbers and its title, px: 3, or a quarter of the title's size (`tests/fixtures/wire/title_gap.json`;
 *  the export's half is `calc/figure_title_gap.py`). */
export const titleClear = (titlePx: number): number => Math.max(3, titlePx * 0.25);

/** One axis scaled by `s`, with what the plan drops from it and the longest title it may keep. */
export function scaledAxis<A extends { size?: unknown; gap?: number; labelGap?: number; labelSize?: number; font?: unknown; labelFont?: unknown; ticks?: { size?: number }; label?: string; values?: unknown; _qzFull?: string; _qzLines?: string[] }>(
  axis: A,
  s: number,
  drop: number,
  chars: number | null = null,
  k: number = SCREEN_K,
  horizontal = false,
  fit = 1,
): A {
  const r = bandRatio(s, k);
  const size = typeof axis.size === "number" ? axis.size : null;
  const out: A = { ...axis };
  if (size !== null) out.size = drop & DROP_TICKS ? 4 : Math.max(8, Math.round(size * r));
  const measured = !horizontal && typeof axis.size === "function" && (s < 1 || !!(drop & DROP_TICKS));
  if (measured && drop & DROP_TICKS) out.size = 4;
  // the lines past the first of a wrapped title are text: they shrink by `s`, the rest of the title band by `r` (the plan's own `titleBand`)
  const extra = extraLinesPx(1 + ((axis as { _qzLines?: string[] })._qzLines?.length ?? 0), px(axis.labelFont) ?? 14);
  const oneLine = !!(drop & DROP_LINES) && !(drop & DROP_TITLE);
  if (axis.labelSize != null) out.labelSize = drop & DROP_TITLE ? 0 : Math.max(8, Math.round(oneLine ? Math.max(0, axis.labelSize - extra) * r : titleBand(axis.labelSize, extra, s, r)));
  // an axis that sets no gap or tick length draws uPlot's own (5 and 10): they shrink with the band too, or the tick numbers run into the title
  out.gap = Math.round((axis.gap ?? UPLOT_GAP) * s);
  if (axis.labelGap != null) out.labelGap = Math.round(axis.labelGap * s);
  const font = scaleFont(axis.font, s);
  if (font) out.font = font;
  const labelFont = scaleFont(axis.labelFont, s);
  if (labelFont) out.labelFont = labelFont;
  if (axis.ticks) out.ticks = { ...axis.ticks, size: Math.round((axis.ticks.size ?? UPLOT_TICK) * s) };
  const tight = fit < 1 || !!(drop & DROP_TITLE); // crowded: a smaller title or none, and the numbers close to their ticks
  if (tight && horizontal) out.gap = Math.min(out.gap, TIGHT_GAP);
  if (fit < 1 && !(drop & DROP_TITLE)) {
    const small = Math.max(6, Math.round((px(labelFont) ?? 14) * fit));
    out.labelFont = String(labelFont ?? "12px sans-serif").replace(/[\d.]+px/, `${small}px`);
    if (axis.labelSize) out.labelSize = Math.ceil(small * TITLE_LINE_EM + (oneLine ? 0 : extra * s * fit));
  }
  if (measured && !(drop & DROP_TICKS)) out.size = measuredBand(font ?? "12px sans-serif", out.ticks?.size ?? UPLOT_TICK, out.gap);
  // a bottom or top band keeps the room its own tick numbers take (tick, gap, text height) and `titleClear` px of the title under them: the band shrinks by a ratio, the text by another
  if (horizontal && out.size !== undefined && !(drop & DROP_TICKS)) {
    const need = Math.ceil((out.ticks?.size ?? UPLOT_TICK) + (out.gap ?? 0) + (px(out.font) ?? 12) + titleClear(px(out.labelFont) ?? 14));
    out.size = tight ? need : Math.max(out.size as number, need);
  }
  if (drop & DROP_TICKS) (out as { values?: unknown }).values = (_u: unknown, splits: unknown[]) => splits.map(() => "");
  const lines = out as { _qzLines?: string[]; _qzFull?: string };
  if (drop & DROP_TITLE) {
    out.label = undefined;
    lines._qzLines = undefined; // the extra lines of a dropped title are not drawn either
  } else if (oneLine) {
    // ONE line, the whole title cut to its panel (the lines past the first are gone)
    lines._qzLines = undefined;
    const full = lines._qzFull ?? axis.label;
    if (typeof full === "string" && full) out.label = chars !== null ? ellipsize(full, chars) : full;
  } else if (chars !== null && typeof axis.label === "string" && axis.label) out.label = ellipsize(axis.label, chars);
  return out;
}

/** `opts` with every axis scaled by the plan's scale; the arguments are this panel's own drops and title limits. */
export function scalePanelAxes<O extends { axes?: unknown[] }>(
  opts: O,
  s: number,
  x: { drop: number; chars: number | null; fit?: number },
  y: { drop: number; chars: number | null; fit?: number },
): O {
  if (!opts.axes || (s >= 1 && !x.drop && !y.drop && x.chars === null && y.chars === null && (x.fit ?? 1) >= 1 && (y.fit ?? 1) >= 1)) return opts;
  opts.axes = opts.axes.map((a, i) => scaledAxis(a as Parameters<typeof scaledAxis>[0], s, i === 0 ? x.drop : y.drop, i === 0 ? x.chars : y.chars, undefined, i === 0, (i === 0 ? x.fit : y.fit) ?? 1));
  return opts;
}
