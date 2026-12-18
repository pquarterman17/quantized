// A plot in a small cell (a panel window's cell): below the size at which its frame, its tick numbers and its titles all fit, the titles
// are left out first, then the numbers; text never stands over the frame or over other text. The same order as the page panels' band
// rule (`lib/panelBandScale.ts`: tick labels, then the title, are dropped when a band does not fit), judged here against the cell's own
// size, since a cell has neighbours only through the window's grid and its bands are measured, not planned. Pure.

import { autoPlainValues, autoTickValues } from "./autoTickValues";
import { titleEm } from "./axisTitleFit";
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

/** `opts` with what a cell of this size cannot hold left out; the very same object when everything fits. */
export function withCellFit<O extends { axes?: unknown[] }>(on: boolean, width: number, height: number, fontSize: number | undefined, opts: O): O {
  const [ax, ay] = (opts.axes ?? []) as { label?: string; _qzFull?: string }[];
  const len = (a?: { label?: string; _qzFull?: string }): number => a?._qzFull?.length ?? a?.label?.length ?? 0; // a wrapped title counts whole
  const text = (a?: { label?: string; _qzFull?: string }): string | undefined => a?._qzFull ?? a?.label;
  // A cell has no room for a "×10ⁿ" beside its tick numbers (it stood in the row of the X title and ran into it): its auto ticks read in full.
  if (on) opts.axes = opts.axes?.map((a) => ((a as { values?: unknown }).values === autoTickValues ? { ...(a as object), values: autoPlainValues } : a));
  const d = on ? cellDrops(width, height, fontSize, { x: len(ax), y: len(ay), xEm: cellTitleEm(text(ax)), yEm: cellTitleEm(text(ay)) }) : { x: 0, y: 0 };
  if (!opts.axes || (!d.x && !d.y)) return opts;
  opts.axes = opts.axes.map((a, i) => {
    const drop = i === 0 ? d.x : i === 1 ? d.y : 0;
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
  return opts;
}

/** Whether a resize from `a` to `b` changes what the cell drops (the plot is then rebuilt). */
export const cellFitStepped = (on: boolean, w: number, h: number, w0: number, h0: number, fontSize: number | undefined, titles?: CellTitles): boolean => {
  if (!on) return false;
  const a = cellDrops(w, h, fontSize, titles);
  const b = cellDrops(w0, h0, fontSize, titles);
  return a.x !== b.x || a.y !== b.y;
};
