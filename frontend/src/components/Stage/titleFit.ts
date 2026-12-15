// An axis title cut to the room it has: a rotated Y title longer than its panel's height ran past the panel's top and
// bottom into the panel above and the labels below (soil deep `Graph20` at 800 x 600). Cut with an ellipsis; a title that
// fits is returned as it is. Measured with the canvas's own font, so call it after `ctx.font` is set.

/** `text` as long as `maxPx` allows on `ctx` (current font), ending in "…" when it was cut; at least one letter and the mark. */
export function fitTitle(ctx: Pick<CanvasRenderingContext2D, "measureText">, text: string, maxPx: number): string {
  // a context that cannot measure (a test double) leaves the title whole
  const width = (s: string): number => (typeof ctx.measureText === "function" ? ctx.measureText(s)?.width : 0) ?? 0;
  if (!(maxPx > 0) || width(text) <= maxPx) return text;
  let lo = 1;
  let hi = text.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (width(`${text.slice(0, mid)}…`) <= maxPx) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo)}…`;
}

/** The shares of its size a title is set smaller by before it is cut (the export's `SCALES` of `calc/figure_title_fit.py`, which also shrinks
 *  before it cuts), and the smallest size it is set at, px (the export's `MIN_PT`). */
export const TITLE_SHRINK = [0.85, 0.7, 0.6, 0.5] as const;
export const MIN_TITLE_PX = 5;

/** `text` for `maxPx` of room at a size of `basePx`: whole at full size when it fits, else the whole text SMALLER (the first of
 *  `TITLE_SHRINK` that holds it, never under `MIN_TITLE_PX`), and cut with an ellipsis only at the smallest size allowed. Widths are measured at the
 *  canvas's current font (the full size) and scaled, which is what a smaller size of the same face does. */
export function fitTitleScaled(ctx: Pick<CanvasRenderingContext2D, "measureText">, text: string, maxPx: number, basePx: number): { text: string; scale: number } {
  const whole = fitTitle(ctx, text, maxPx);
  if (whole === text) return { text, scale: 1 };
  const w = ctx.measureText(text).width; // fitTitle returned a cut one, so the context can measure
  let floor = 1;
  for (const s of TITLE_SHRINK) {
    if (!(basePx * s >= MIN_TITLE_PX)) break;
    floor = s;
    if (w * s <= maxPx) return { text, scale: s };
  }
  return { text: fitTitle(ctx, text, maxPx / floor), scale: floor };
}
