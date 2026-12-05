// The top margin a bar chart needs for the significance letters that are lifted over the frame (`statNoteClearCap`): a letter whose box the frame's
// top edge would cross sits wholly above it, and the layout makes the margin that tall (the axis range is left alone). Pure; `plotRect` reads it.
import type { Annotation, Shape } from "../../lib/types";
import { barCaps, barOver, liftLetters, linesOver } from "./statNoteClearCap";
import { noteSizePx } from "./statNoteFrame";
import { barLegendDomain } from "./statBarLegendPlace";
import type { StatDrawData } from "./statRender";

/** The notes and shapes of the plot, as the layout needs them (the draw's bars carry their error whiskers only at layout time, so the caps are read then). */
export interface LetterSource {
  notes: readonly Annotation[];
  marks: readonly Shape[];
}

/** Room kept between a letter over the frame and the canvas edge, px. */
const EDGE_PX = 2;

/** The extra px of top margin the lifted letters need over `margin` (the margin there is), for a plot frame of height `h` with axis title `title` px. */
export function letterRoom(d: StatDrawData | null, h: number, title: number, margin: number): number {
  if (!d || d.mode !== "bar" || !d.letterSrc?.notes.length) return 0;
  const domain = barLegendDomain(d);
  if (!domain) return 0;
  const caps = barCaps(d, d.letterSrc.marks);
  const items = d.letterSrc.notes.flatMap((n) => {
    const sizePx = n.size ?? noteSizePx(n, title) ?? 0;
    const bar = sizePx > 0 && Number.isFinite(n.x) && Number.isFinite(n.y) ? barOver(n, caps) : null;
    return bar ? [{ y: n.y, bar, others: linesOver(n, caps, bar), sizePx }] : [];
  });
  if (!items.length) return 0;
  let extra = 0;
  for (let pass = 0; pass < 3; pass++) {
    const frameH = Math.max(1, h - extra);
    const span = domain[1] - domain[0];
    const frame = { yPx: (v: number) => ((domain[1] - v) / span) * frameH, yVal: (px: number) => domain[1] - (px / frameH) * span };
    const { rise } = liftLetters(frame, items, domain[1]);
    const next = Math.max(0, Math.ceil(rise + EDGE_PX - margin));
    if (next <= extra) break;
    extra = next;
  }
  return extra;
}
