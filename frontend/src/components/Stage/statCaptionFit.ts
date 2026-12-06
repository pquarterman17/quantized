// An axis caption never runs past the canvas edge: when it is wider than the room on either side of its centre it is cut (in the middle,
// so the ending "· 1 in 2 labels shown" hint stays) with an ellipsis. Nothing changes while the caption fits.

/** `text` as drawn centred at `cx` on a canvas `canvasW` px wide (0 or less: unknown, the text is kept). */
export function fitCaption(ctx: CanvasRenderingContext2D, text: string, cx: number, canvasW: number): string {
  if (canvasW <= 0) return text;
  const room = 2 * Math.max(0, Math.min(cx, canvasW - cx) - 2);
  if (ctx.measureText(text).width <= room) return text;
  const cps = Array.from(text);
  for (let keep = cps.length - 1; keep >= 1; keep--) {
    const head = cps.slice(0, Math.ceil(keep / 2)).join("");
    const tail = cps.slice(cps.length - Math.floor(keep / 2)).join("");
    const cut = `${head}\u2026${tail}`;
    if (ctx.measureText(cut).width <= room) return cut;
  }
  return "\u2026";
}

/** The canvas's width in CSS px, 0 when it has none (a test canvas). */
export const canvasCssWidth = (ctx: CanvasRenderingContext2D): number => ctx.canvas?.clientWidth ?? 0;

/** The caption with its "1 in N labels shown" note, the note shortened ("1 in N") and then dropped before any of it is cut: a
 *  middle ellipsis turned it into "1 … shown". `extra` (a table note) follows the caption. Only a caption too long on its own is cut. */
export function fitNotedCaption(ctx: CanvasRenderingContext2D, caption: string, step: number, extra: string, cx: number, canvasW: number): string {
  const join = (...parts: string[]) => parts.filter((p) => p.trim() !== "").join(" · ");
  const room = canvasW > 0 ? 2 * Math.max(0, Math.min(cx, canvasW - cx) - 2) : Infinity;
  const tries = step > 1 ? [`1 in ${step} labels shown`, `1 in ${step}`, ""] : [""];
  for (const note of tries) {
    const text = join(caption, note, extra);
    if (canvasW <= 0 || ctx.measureText(text).width <= room) return text;
  }
  return fitCaption(ctx, join(caption, extra), cx, canvasW);
}
