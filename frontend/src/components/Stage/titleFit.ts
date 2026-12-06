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
