// The bars of a statistics bar chart as the value labels see them: where each stands across, how far it reaches (whisker, "n=" caption) and the
// label it asks, in points (`lib/statBarValueLift`). The painter reads them on the real plot; the letter and bracket layout reads them on a
// reference plot (`statBarLabelRise`), so the two agree on where a label goes. Pure.
import { barGeometry, barRule } from "../../lib/barGeometry";
import { stackedSegments } from "../../lib/barMatrix";
import { labelExtent, type BarValueSpec } from "../../lib/barValues";
import { LEGACY_TEXT } from "../../lib/niceTicks";
import type { LabelBar } from "../../lib/statBarValueLift";
import { originValueText } from "../../lib/barValueOrigin";
import { statValueText } from "../../lib/statBarValueRule";
import { barErrorHalf, type DrawMarks } from "./statDrawMarks";
import type { Rect, StatDrawData } from "./statRender";

type Bar = Extract<StatDrawData, { mode: "bar" }>;
export const PX = 96 / 72;
/** The room the "n=" caption takes over a whisker, px: its gap (4) and its text. */
export const nCaptionPx = (rect: Rect): number => 4 + (rect.t ?? LEGACY_TEXT).note;

/** What the painter needs to write one bar's value (null: the bar writes nothing). */
export interface BarWrite {
  spec: BarValueSpec;
  text: string;
  cx: number; // canvas px
  baseV: number; // canvas px of the bar's base
  endV: number; // canvas px of the bar's end (its value)
  value: number;
  dir: 1 | -1;
}

/** Every drawn bar's reach and ask, in the draw's order. `vy` maps a value to canvas y; `baseY` is where bars start; `sizeK` scales the written size. */
export function labelBarsOf(
  rect: Rect, d: Bar, m: DrawMarks, specs: readonly (BarValueSpec | null)[], slots: readonly { cx: number }[], vy: (v: number) => number, baseY: number, sizeK = 1,
): { bars: LabelBar[]; writes: (BarWrite | null)[] } {
  const showN = d.showN !== false && !d.stacked;
  const rule = barRule(m);
  const nSeries = d.data.seriesLabels.length;
  const boxes = barGeometry(nSeries, false, rule);
  const stackBar = barGeometry(nSeries, true, rule)[0]!;
  const slotW = rect.w / Math.max(1, d.data.groups.length);
  const floor = rect.y + rect.h;
  const bars: LabelBar[] = []; // every bar, with or without a label
  const writes: (BarWrite | null)[] = [];
  d.data.groups.forEach((g, gi) => {
    const cx0 = rect.x + slots[gi]!.cx * rect.w;
    const segs = d.stacked ? stackedSegments(g.series) : null;
    g.series.forEach((s, si) => {
      if (!Number.isFinite(s.mean)) return;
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
      const widthPt = (sub.width * slotW) / PX;
      const spec = specs[si] ?? null;
      const own = spec && !spec.origin ? spec : null; // an imported Origin label has its own text, size and place (`statBarValueOrigin.ts`): the plain rule never sees it
      const text = own ? statValueText(s.mean, own.fmt, own.digits) : spec?.origin ? originValueText(s.mean, spec.origin) : "";
      const size = own ? own.size * sizeK : 0; // the written size on this plot's own grid (`sizeK`: the painter scales it with the tick text)
      bars.push({
        series: si, lo: cx / PX - widthPt / 2, hi: cx / PX + widthPt / 2, baseUp: (floor - baseV) / PX, dir, end, out, inner: Math.min(end, len(inV)),
        edge: dir > 0 ? (baseV - rect.y) / PX : (rect.y + rect.h - baseV) / PX,
        ask: own ? { position: own.position, textW: labelExtent(text, size, true, true).along, size, turn: own.turn } : null,
      });
      writes.push(spec ? { spec, text, cx, baseV, endV: endPx, value: s.mean, dir } : null);
    });
  });
  return { bars, writes };
}
