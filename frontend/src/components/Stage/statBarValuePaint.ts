// The value written on each bar of the Stat Stage's bar chart (the X-Y plot's "value on the bar", on the bars of a statistics plot). The text and
// the sizes are `lib/barValues.ts`; where it goes is `lib/statBarValueRule.ts`, which keeps it clear of the error whisker, its cap and the "n="
// caption. The export is `calc/figure_stat_bar_values.py`. Lengths are points (a screen pixel is 3/4 pt). Lazy with the bar painter.
import { barGeometry, barRule } from "../../lib/barGeometry";
import { stackedSegments } from "../../lib/barMatrix";
import { alignment, cleanBarValue, formatValue, labelExtent, type BarValueSpec } from "../../lib/barValues";
import { resolveToHex } from "../../lib/color";
import { LEGACY_TEXT } from "../../lib/niceTicks";
import { seriesColor } from "../../lib/seriesStyleCycle";
import { placeStatLabel, type BarReach } from "../../lib/statBarValueRule";
import { barErrorHalf, type DrawMarks } from "./statDrawMarks";
import type { Rect, StatDrawData } from "./statRender";

type Bar = Extract<StatDrawData, { mode: "bar" }>;
const PX = 96 / 72;
/** The room the "n=" caption takes over a whisker, px: its gap (4) and its text. */
export const nCaptionPx = (rect: Rect): number => 4 + (rect.t ?? LEGACY_TEXT).note;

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
  const showN = d.showN !== false && !d.stacked;
  const rule = barRule(m);
  const nSeries = d.data.seriesLabels.length;
  const boxes = barGeometry(nSeries, false, rule);
  const stackBar = barGeometry(nSeries, true, rule)[0]!;
  const slotW = rect.w / Math.max(1, d.data.groups.length);
  d.data.groups.forEach((g, gi) => {
    const cx0 = rect.x + slots[gi]!.cx * rect.w;
    const segs = d.stacked ? stackedSegments(g.series) : null;
    g.series.forEach((s, si) => {
      const spec = specs[si];
      if (!spec || !Number.isFinite(s.mean)) return;
      const sub = d.stacked ? { offset: 0, width: stackBar.width } : boxes[si]!;
      const cx = cx0 + sub.offset * slotW;
      const [from, to] = segs ? [segs[si]!.base, segs[si]!.top] : [0, s.mean];
      const baseV = segs && from !== 0 ? vy(from) : baseY;
      const dir = to < from || (!segs && s.mean < 0) ? -1 : 1; // +1: the value lies up
      const endPx = segs ? vy(to) : s.mean < 0 ? vy(s.mean) : vy(Math.max(s.mean, 0));
      const half = !d.stacked || si === g.series.length - 1 ? barErrorHalf(d, s, m) : NaN;
      const tip = segs ? to : s.mean;
      const outV = Number.isFinite(half) ? vy(dir > 0 ? tip + half : tip - half) : endPx;
      const inV = Number.isFinite(half) ? vy(dir > 0 ? tip - half : tip + half) : endPx;
      const len = (px: number) => Math.max(0, (baseV - px) * dir) / PX; // points outward from the base
      const end = len(endPx);
      const out = Math.max(end, len(outV)) + (showN && dir > 0 ? nCaptionPx(rect) / PX : 0);
      const inner = Math.min(end, len(inV));
      const edge = dir > 0 ? (baseV - rect.y) / PX : (rect.y + rect.h - baseV) / PX;
      const text = formatValue(s.mean, spec.fmt, spec.digits);
      const { along, across } = labelExtent(text, spec.size, spec.turn, true);
      const place = placeStatLabel(spec.position, { end, out, inner, edge, width: (sub.width * slotW) / PX } satisfies BarReach, along, across);
      if (!place) return;
      const [ha, va] = alignment(place.side * dir, true, spec.turn);
      const color = spec.color ? resolveToHex(seriesColor(0, { color: spec.color })) ?? ink : ink;
      ctx.save();
      ctx.fillStyle = color;
      ctx.font = `${spec.size * PX}px sans-serif`;
      ctx.translate(cx, baseV - dir * place.at * PX);
      if (spec.turn) ctx.rotate(-Math.PI / 2);
      ctx.textAlign = ha;
      ctx.textBaseline = va;
      ctx.fillText(text, 0, 0);
      ctx.restore();
    });
  });
}
