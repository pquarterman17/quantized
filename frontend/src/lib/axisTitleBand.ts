// A wrapped axis title inside the band a page plan gave it. `axisTitleFit.planAxisTitles` wraps a title along its AXIS and grows the band for
// its lines; a framed page then shrinks that band (`panelBandScale.scaledAxis`: the band by `s ** 1.75`, the text by `s`), so the lines can
// stand taller than the band and run into the panel below (#1416: the X titles of the scatter panels over the histogram strips of
// `SOP_meas` Graph54). The order is the title rule's own: the same lines at a smaller size (down to `MIN_TITLE_PX`), then one line with
// an ellipsis. The title is never drawn past its band. Pure.
import { ellipsize, GLYPH_EM } from "./panelBandScale";

export const MIN_TITLE_PX = 5;
const LINE_EM = 1.25;

/** What `axisTitleFit` leaves on a planned axis. */
interface Titled {
  label?: string;
  labelFont?: unknown;
  labelSize?: number;
  labelGap?: number;
  _qzFull?: string;
  _qzLines?: string[];
  _qzRoom?: number;
}

const sizeOf = (font: unknown): number => Number(/([\d.]+)px/.exec(String(font ?? ""))?.[1]) || 0;

/** The band each of the first three axes takes at scale 1 (ticks and title): what the page plan scaled by its band ratio. */
export function bandTotals(opts: { axes?: unknown[] }): number[] {
  return (opts.axes ?? []).slice(0, 3).map((a) => {
    const x = a as { size?: unknown; labelSize?: number };
    return (typeof x.size === "number" ? x.size : 0) + (x.labelSize ?? 0);
  });
}

/** `opts` with each wrapped title that no longer stands in the band the plan gave its axis (`totals` x `ratio`: the band the plan judged against
 *  the gap to the next panel, less the tick band the axis kept) made smaller, or one ellipsized line. */
export function fitTitlesToBands<A extends { axes?: unknown[] }>(opts: A, totals: readonly number[], ratio: number): A {
  (opts.axes ?? []).slice(0, 3).forEach((raw, i) => {
    const a = raw as Titled;
    const extra = a._qzLines;
    const px = sizeOf(a.labelFont);
    if (!extra?.length || !px || typeof a.labelSize !== "number") return;
    const size = typeof (raw as { size?: unknown }).size === "number" ? ((raw as { size: number }).size) : 0;
    const room = Math.min(a.labelSize, (totals[i] ?? Infinity) * ratio - size) - (a.labelGap ?? 0);
    const n = extra.length + 1;
    if (n * px * LINE_EM <= room) return;
    const fit = Math.floor(room / (n * LINE_EM));
    const font = (v: number): string => String(a.labelFont).replace(/[\d.]+px/, `${v}px`);
    if (fit >= MIN_TITLE_PX) {
      a.labelFont = font(fit);
      return;
    }
    // not even at the smallest size: ONE line, ellipsized to the title's own room, in what the band holds
    const one = Math.max(MIN_TITLE_PX, Math.min(px, Math.floor(room / LINE_EM)));
    a.labelFont = font(one);
    a._qzLines = undefined;
    if (a._qzFull) a.label = ellipsize(a._qzFull, Math.max(3, Math.floor((a._qzRoom ?? Infinity) / (GLYPH_EM * one))));
  });
  return opts;
}
