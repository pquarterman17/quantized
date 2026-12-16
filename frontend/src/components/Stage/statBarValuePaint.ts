// The value written on each bar of the Stat Stage's bar chart (the X-Y plot's "value on the bar", on the bars of a statistics plot). The text and
// the sizes are `lib/barValues.ts`; where it goes is `lib/statBarValueRule.ts`, which keeps it clear of the error whisker, its cap and the "n="
// caption, and turns a label that is wider than its bar and lifts it over the taller neighbour it would meet (`lib/statBarValueLift`). The export is `calc/figure_stat_bar_values.py`.
// Lengths are points (a screen pixel is 3/4 pt). Lazy with the bar painter.
import { alignment, cleanBarValue, type BarValueSpec } from "../../lib/barValues";
import { resolveToHex } from "../../lib/color";
import { seriesColor } from "../../lib/seriesStyleCycle";
import { placeLabels } from "../../lib/statBarValueLift";
import { LEGACY_TEXT } from "../../lib/niceTicks";
import { labelBarsOf, PX } from "./statBarValueBars";
import { drawStatOriginValues } from "./statBarValueOrigin";
import type { DrawMarks } from "./statDrawMarks";
import type { Rect, StatDrawData } from "./statRender";
import { figureFont } from "../../lib/figureFont";

/** The tick text of the default figure style, pt: the screen's tick size stands for it. */
const EXPORT_TICK_PT = 10;
type Bar = Extract<StatDrawData, { mode: "bar" }>;

/** The label each series asks for, by its position in the draw (null: none). */
export function barValueSpecs(d: Bar, m: DrawMarks): (BarValueSpec | null)[] {
  return d.data.seriesLabels.map((label) => cleanBarValue(m.seriesLooks?.[label] ? { ...m.seriesLooks[label], bars: true } : undefined));
}

/** Some series writes its value on its bars. */
export const hasBarValues = (d: Bar, m: DrawMarks): boolean => barValueSpecs(d, m).some(Boolean);

/** Write the values. `vy` maps a value to canvas y; `baseY` is where bars start. */
export function drawBarValues(
  ctx: CanvasRenderingContext2D, rect: Rect, d: Bar, m: DrawMarks, slots: readonly { cx: number }[], vy: (v: number) => number, baseY: number, ink: string,
): void {
  const specs = barValueSpecs(d, m);
  if (!specs.some(Boolean)) return;
  // the written size follows the tick text, as the figure's does (`size` pt against its 10 pt ticks): a value reads the same size against the numbers beside it
  const scale = (rect.t?.tick ?? LEGACY_TEXT.tick) / EXPORT_TICK_PT;
  const { bars, writes } = labelBarsOf(rect, d, m, specs, slots, vy, baseY, scale / PX);
  // turned to fit its bar when wider than it, then lifted over the taller neighbour it would meet (`lib/statBarValueLift`)
  placeLabels(bars).forEach((p, i) => {
    const w = writes[i];
    if (!p || !w || w.spec.origin) return;
    const [ha, va] = alignment(p.side * w.dir, true, p.turn);
    const color = w.spec.color ? resolveToHex(seriesColor(0, { color: w.spec.color })) ?? ink : ink;
    ctx.save();
    ctx.fillStyle = color;
    ctx.font = figureFont(w.spec.size * scale);
    ctx.translate(w.cx, w.baseV - w.dir * p.at * PX);
    if (p.turn) ctx.rotate(-Math.PI / 2);
    ctx.textAlign = ha;
    ctx.textBaseline = va;
    ctx.fillText(w.text, 0, 0);
    ctx.restore();
  });
  drawStatOriginValues(ctx, rect, writes, (rect.t?.tick ?? LEGACY_TEXT.tick), ink); // the labels an imported Origin page carried (F-1270)
}
