// A plot in a small cell (a panel window's cell): below the size at which its frame, its tick numbers and its titles all fit, the titles
// are left out first, then the numbers; text never stands over the frame or over other text. The same order as the page panels' band
// rule (`lib/panelBandScale.ts`: tick labels, then the title, are dropped when a band does not fit), judged here against the cell's own
// size, since a cell has neighbours only through the window's grid and its bands are measured, not planned. Pure.

import { hasAutoFactor } from "./autoTickValues";
import { planAxisTitles, titleEm } from "./axisTitleFit";
import { FIGURE_FAMILY } from "./figureFont";
import { fitTickPx, SCREEN_TICK_PX } from "./plotTemplates";

// (the drop bits and glyph width are those of `lib/panelBandScale.ts`, repeated here: that module is lazy, this one rides the plot viewport)
const DROP_TICKS = 1;
const DROP_TITLE = 2;
const GLYPH_EM = 0.58;
/** A title wraps into up to this many lines, at this share of its size, before it is left out (`lib/axisTitleFit.ts`: 70 %). */
const WRAP_LINES = 3;
const WRAP_SCALE = 0.7;
/** The frame must keep at least this many px each way. */
export const MIN_FRAME_PX = 48;
/** Pad above the frame (the plot's own top margin), and beside it on the side with no axis. */
const TOP_PX = 10;
const SIDE_PAD_PX = 10;
/** The pad right of the frame (`lib/uplotRightPad.ts`: never under uPlot's 25), which the one-line threshold does not count; a WRAPPED Y title is kept only if the frame still has its MIN_FRAME_PX beside it. */
const RIGHT_PAD_PX = 25;
/** What each further line of a wrapped title adds to its band, px (a 14 px title at the wrap's 1.25 line step, rounded up). */
const LINE_PX = 18;

/** The title size `holds` judges at, px. */
const TITLE_PX = 14;

/** A title's average glyph width as a fraction of its size, MEASURED on the canvas the title fitter uses (`titleEm`, at the figure family); the
 *  `GLYPH_EM` estimate where there is no canvas (jsdom) or no text. A cell and its resize test read the same value, so they agree on a step. */
export const cellTitleEm = (text: string | undefined): number => titleEm(text, `${TITLE_PX}px ${FIGURE_FAMILY}`) ?? GLYPH_EM;

/** The titles' lengths in characters, and (when measured) their average glyph width as a fraction of the size (`cellTitleEm`). */
export interface CellTitles { x: number; y: number; xEm?: number; yEm?: number }

/** What the X (bottom) and Y (left) axes of a cell `width` x `height` px drop: `DROP_TITLE`, then `DROP_TICKS` with it. */
export function cellDrops(width: number, height: number, fontSize: number | undefined, titles: CellTitles = { x: 0, y: 0 }): { x: number; y: number } {
  const tick = fitTickPx(fontSize ?? SCREEN_TICK_PX, width);
  const yNums = Math.max(tick * 2 + 16, Math.ceil(tick * 0.62 * 5) + 17); // about five characters and the tick marks
  const yTitle = 30;
  const xNums = Math.max(50, tick + 42) - 20;
  const xTitle = 30;
  const pick = (room: number, nums: number, title: number): number => (room >= nums + title ? 0 : room >= nums ? DROP_TITLE : DROP_TITLE | DROP_TICKS);
  const x0 = pick(height - MIN_FRAME_PX - TOP_PX, xNums, xTitle);
  const y0 = pick(width - MIN_FRAME_PX, yNums, yTitle);
  // a title runs along the FRAME, not the cell: what is left of the cell's side once the other axis has taken its numbers and title
  const alongX = width - SIDE_PAD_PX - (y0 & DROP_TICKS ? 4 : yNums) - (y0 & DROP_TITLE ? 0 : yTitle);
  const alongY = height - TOP_PX - (x0 & DROP_TICKS ? 4 : xNums) - (x0 & DROP_TITLE ? 0 : xTitle);
  // a title is wrapped (`axisTitleFit`: 3 lines, then 70 %), so it is left out only when even that would not hold it along its frame
  const need = (chars: number, em: number | undefined): number => chars * (em ?? GLYPH_EM) * TITLE_PX;
  const holds = (chars: number, em: number | undefined, along: number): boolean => need(chars, em) * WRAP_SCALE <= WRAP_LINES * (along - 8);
  // each line a title wraps into beyond the first takes another LINE_PX of its band: of the width for a Y title, of the height for an X one
  const extra = (chars: number, em: number | undefined, along: number): number => (Math.min(WRAP_LINES, Math.max(1, Math.ceil(need(chars, em) / Math.max(along, 1)))) - 1) * LINE_PX;
  const x = pick(height - MIN_FRAME_PX - TOP_PX, xNums, xTitle + extra(titles.x, titles.xEm, alongX));
  const yExtra = extra(titles.y, titles.yEm, alongY);
  const y = pick(width - MIN_FRAME_PX, yNums, yTitle + yExtra + (yExtra ? RIGHT_PAD_PX : 0)); // a one-line title keeps the old threshold
  return { x: holds(titles.x, titles.xEm, alongX) ? x : x | DROP_TITLE, y: holds(titles.y, titles.yEm, alongY) ? y : y | DROP_TITLE };
}

type FitAxis = { values?: unknown; size?: unknown; space?: unknown };
/** The row under the tick numbers that the "×10ⁿ" factor stands in, at the axis' right end (lib/axisDivideLabel.ts), px: the X title is one band lower. */
const FACTOR_ROW_PX = 16;
/** A cell's X axis: room for the factor's row (so it never shares the title's), and ticks close enough that a frame of at least this wide shows two. */
const TWO_TICKS_PX = 40;
function withFactorRow(a: FitAxis, width: number): FitAxis {
  const out: FitAxis = { ...a };
  if (typeof a.values === "function" && typeof a.size !== "undefined") {
    const base = a.size;
    out.size = (u: uPlot, values: unknown, i: number, cycle: number): number =>
      (typeof base === "function" ? (base as (...r: unknown[]) => number)(u, values, i, cycle) : Number(base)) + (hasAutoFactor(u, i) ? FACTOR_ROW_PX : 0);
  }
  const space = a.space;
  if (width >= TWO_TICKS_PX + 20) {
    out.space = (u: uPlot, i: number, lo: number, hi: number, dim: number): number => {
      const own = typeof space === "function" ? (space as (...r: unknown[]) => number)(u, i, lo, hi, dim) : Number(space ?? 50);
      return dim >= TWO_TICKS_PX ? Math.min(own, dim / 2.2) : own; // a frame this narrow still gets two numbers: thin them, not drop them
    };
  }
  return out;
}

/** What a right (Y2) axis takes beside the left one: its numbers and title. A cell with one gives the main axes what is left, and drops its own first. */
const Y2_BAND_PX = 56;

/** The numbers of a Y axis (px): a curve is never drawn without its scale, so they stay however narrow the cell is. */
const Y_NUMBERS_PX = 44;

/** The drops of the bottom, left and Y2 axes. A Y or Y2 axis gives up its title, never its numbers (a curve without a scale is no figure);
 *  Y2 gives its title up first, and the others are judged against what it leaves. */
function cellStep(w: number, h: number, fontSize: number | undefined, titles: CellTitles | undefined, y2: boolean): readonly [{ x: number; y: number }, number] {
  const d2 = y2 ? cellDrops(w - 2 * Y2_BAND_PX, h, fontSize, titles).y & ~DROP_TICKS : 0;
  const d = cellDrops(y2 ? w - (d2 & DROP_TITLE ? Y_NUMBERS_PX : Y2_BAND_PX) : w, h, fontSize, titles);
  return [{ x: d.x, y: d.y & ~DROP_TICKS }, d2];
}

/** Whether the plot frame of a cell `width` px wide (its Y numbers, and Y2's, taken off) is too narrow to read: the cell says so in its header. */
export const cellNarrow = (width: number, y2: boolean): boolean => width - Y_NUMBERS_PX * (y2 ? 2 : 1) - SIDE_PAD_PX < MIN_FRAME_PX;

/** `opts` with what a cell of this size cannot hold left out; the very same object when everything fits. */
export function withCellFit<O extends { axes?: unknown[] }>(on: boolean, width: number, height: number, fontSize: number | undefined, opts: O): O {
  const [ax, ay] = (opts.axes ?? []) as { label?: string; _qzFull?: string }[];
  const len = (a?: { label?: string; _qzFull?: string }): number => a?._qzFull?.length ?? a?.label?.length ?? 0; // a wrapped title counts whole
  const text = (a?: { label?: string; _qzFull?: string }): string | undefined => a?._qzFull ?? a?.label;
  if (on) opts.axes = opts.axes?.map((a, i) => (i === 0 ? withFactorRow(a as FitAxis, width) : a));
  const y2 = (opts.axes?.length ?? 0) > 2;
  const titles = { x: len(ax), y: len(ay), xEm: cellTitleEm(text(ax)), yEm: cellTitleEm(text(ay)) };
  const [d, d2] = on ? cellStep(width, height, fontSize, titles, y2) : [{ x: 0, y: 0 }, 0];
  if (!opts.axes || (!d.x && !d.y && !d2)) return opts;
  opts.axes = opts.axes.map((a, i) => {
    const drop = i === 0 ? d.x : i === 1 ? d.y : i === 2 ? d2 : 0;
    if (!drop) return a;
    const out = { ...(a as Record<string, unknown>) };
    if (drop & DROP_TITLE) {
      out.label = undefined;
      out.labelSize = 0;
    }
    if (drop & DROP_TICKS) {
      out.size = 4; // a measured band is a function: a dropped one takes (almost) no room
      out.values = (_u: unknown, splits: unknown[]) => splits.map(() => "");
    }
    return out;
  });
  // the titles were wrapped against the bands of a Y2 axis this cell has since dropped (a negative room left the X title whole, and clipped)
  if (y2) planAxisTitles(opts.axes as uPlot.Axis[], width, height, []);
  return opts;
}

/** Whether a resize from `a` to `b` changes what the cell drops (the plot is then rebuilt). */
export const cellFitStepped = (on: boolean, w: number, h: number, w0: number, h0: number, fontSize: number | undefined, titles?: CellTitles, y2 = false): boolean => {
  if (!on) return false;
  const [a, a2] = cellStep(w, h, fontSize, titles, y2);
  const [b, b2] = cellStep(w0, h0, fontSize, titles, y2);
  return a.x !== b.x || a.y !== b.y || a2 !== b2;
};
