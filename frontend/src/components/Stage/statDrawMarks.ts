// What a categorical stat draw SHOWS (P2.6 box 1) — its resolved marks, its
// category-axis label options, and the value domain / error extents that
// follow from them. Pure, and shared by every consumer that must agree with
// the painter: the renderers (`statRenderBox`, `statRenderBar`, `statRender`),
// the click hit-test (`statRenderSelection`, which used to keep a private copy
// of each domain rule), and the plot rect's bottom margin.
//
// A draw built by the stage carries `marks` (`lib/statMarks.resolveStatMarks`
// over the persisted `PlotView.statMarks`), which is ALWAYS the case in
// production (`statStageMarks.withMarks` stamps it on every non-qq/histogram
// draw unconditionally). A draw without one — a test that builds a minimal
// `StatDrawData` by hand — falls back to the mode's own plain defaults
// (review finding 9: the pre-P2.6-box-1 legacy flags `showMeanCI`/
// `connectMeans` this used to sniff for are gone from the type entirely;
// every test that needs non-default behaviour sets `marks` directly now).

import { labelRise } from "./statBarLabelRise";
import { notchHalf } from "../../lib/boxGlyph";
import { lookOf } from "../../lib/boxLook";
import type { BarSeriesStat } from "../../lib/barlayout";
import { stackedTotal } from "../../lib/barMatrix";
import { resolveStatMarks, errorBounds, errorHalfWidth, type ResolvedStatMarks } from "../../lib/statMarks";
import { barValueDomain, finiteDomain, type BoxStat } from "../../lib/statstage";
import { barMarkExtents } from "./statBarMarks";
import type { StatDrawData } from "./statRender";
import type { CategoryAxisStyle } from "./statRenderAxes";
import { tableOfDraw } from "./statAxisTable";
import type { AxisTable } from "../../lib/axisTable";
import { slotPlan } from "./statRenderSlots";
import { curveExtents } from "./statCurveExtent";

type Categorical = Extract<StatDrawData, { mode: "box" | "strip" | "violin" | "bar" }>;

/** `legacyFliers` is always false now (review finding 9) — kept on the type
 *  rather than removed so every existing `DrawMarks` consumer (comparisons,
 *  destructuring) stays byte-identical; a later pass can drop the field
 *  itself once nothing reads it. */
export interface DrawMarks extends ResolvedStatMarks {
  legacyFliers: boolean;
}

/** The marks `d` is drawn with. */
export function drawMarks(d: Categorical): DrawMarks {
  if (d.marks) return { ...d.marks, legacyFliers: false };
  return { ...resolveStatMarks(d.mode, null), legacyFliers: false };
}

/** The category-axis label options `d` is drawn with. With neither a
 *  rotation nor wrapping chosen, the long-label rule applies (`fit: "auto"`,
 *  `statRenderAxes` header) — the same request `axisStyleWire` posts. */
export function axisStyleOf(d: StatDrawData | null): CategoryAxisStyle {
  const nestLabel = d && "nestLabel" in d ? d.nestLabel : null;
  const cells = d && "tickMerge" in d && d.tickMerge && "tickText" in d ? d.tickText : null;
  if (!d || !("marks" in d) || !d.marks) return { nestLabel, cells };
  const auto = d.marks.labelRotation === 0 && !d.marks.labelWrap;
  return { rotation: d.marks.labelRotation, wrap: d.marks.labelWrap, nestLabel, cells, ...(auto ? { fit: "auto" as const } : {}), ...(d.marks.tierBrackets ? { brackets: true } : {}), ...tableStyle(d) };
}

/** The tick labels `d` draws, one per AXIS slot (empty slots included). */
export function axisLabelsOf(d: StatDrawData | null): string[] {
  if (!d) return [];
  if (d.mode === "bar") return d.data.groups.map((g) => g.label);
  if (d.mode === "box") return axisTextOf(d, slotPlan(d.slots, d.boxes.map((b) => b.label)).labels);
  if (d.mode === "strip") return axisTextOf(d, slotPlan(d.slots, d.points.map((g) => g.label)).labels);
  if (d.mode === "violin") return axisTextOf(d, slotPlan(d.slots, d.violins.map((v) => v.label)).labels);
  return [];
}

/** The tick text of a categorical draw: Origin's own (`StatDrawData.tickText`) when it names every axis slot, else the labels given. */
export function axisTextOf(d: StatDrawData, labels: string[]): string[] {
  const t = "tickText" in d ? d.tickText : null;
  return t && t.length === labels.length ? [...t] : labels;
}

/** The top of the significance brackets / letters (`statCompareLayout`), as a
 *  value-domain candidate: the domain grows to hold them, never clips them. */
export function comparisonExtent(d: Categorical): number[] {
  const t = d.comparisons?.top;
  const curves = d.mode === "box" ? curveExtents(d, drawMarks(d)) : []; // a curve beside a box may leave the data: the axis holds it too
  return t !== undefined && Number.isFinite(t) ? [t, ...curves] : curves;
}

/** The summary marker's error bar for one group, or null. */
export function summaryErrorBounds(b: BoxStat, m: ResolvedStatMarks): [number, number] | null {
  return m.summary === "mean" ? errorBounds(b, m.errorBars, m.ciLevel) : null;
}

/** Every value the summary marker reaches for one group (its centre and its
 *  error bar) — folded into the value domain, since at small n a t-based CI
 *  reaches far past the whiskers and nothing clips the canvas. */
export function summaryExtents(b: BoxStat, m: ResolvedStatMarks): number[] {
  if (m.summary === "none") return [];
  const centre = m.summary === "mean" ? b.mean : b.median;
  return [centre, ...(summaryErrorBounds(b, m) ?? [])].filter((v) => Number.isFinite(v));
}

/** Box mode's value domain: whiskers and fliers span every raw datum
 *  (Tukey's definition), so the points overlay adds nothing; the summary
 *  marker is folded in when shown. */
export function boxValueDomain(
  boxes: readonly BoxStat[], m: ResolvedStatMarks, extra: readonly number[] = [],
): [number, number] {
  return finiteDomain([...boxes.map((b) => [b.whislo, b.whishi, ...b.fliers]), boxes.flatMap((b) => summaryExtents(b, m)), boxes.flatMap((b) => notchExtents(b, m)), extra]);
}

/** The ends of a notched box's notch (median +- 1.57 IQR / sqrt(n)): they may leave the data range, and the axis grows to hold them (screen and export read this). */
export function notchExtents(b: BoxStat, m: ResolvedStatMarks): number[] {
  if (lookOf(m.boxLooks, b.label)?.style !== "notched") return [];
  const h = notchHalf(b);
  return [b.median - h, b.median + h];
}

/** Strip mode's value domain: every point (drawn or not, so hiding points
 *  never rescales the plot) plus the summary marker. */
export function stripValueDomain(d: Extract<StatDrawData, { mode: "strip" }>): [number, number] {
  const m = drawMarks(d);
  return finiteDomain([
    ...d.points.map((g) => g.points.map((p) => p.value)), d.boxes.flatMap((b) => summaryExtents(b, m)), comparisonExtent(d),
  ]);
}

/** Violin mode's value domain: every KDE curve's own extent (points never
 *  reach past it) plus the summary marker and its error bar (P2.6 box 1) —
 *  shared by the painter and the click hit-test. */
export function violinValueDomain(
  d: Extract<StatDrawData, { mode: "violin" }>, m: ResolvedStatMarks = drawMarks(d),
): [number, number] {
  return finiteDomain([
    ...d.violins.map((v) => [v.x[0] ?? 0, v.x[v.x.length - 1] ?? 0]),
    (d.boxes ?? []).flatMap((b) => summaryExtents(b, m)),
    comparisonExtent(d),
  ]);
}

/** A bar's error-bar half-width under `d`'s error-bar kind (NaN: none).
 *  Review finding 10: takes the ALREADY-resolved marks (`m`) when the
 *  caller has one (a loop over many groups/series shares ONE `drawMarks(d)`
 *  rather than re-deriving it — cheap on its own, but re-allocated once per
 *  series/group otherwise); omitted, it resolves `d`'s own, byte-identical
 *  to before this fix. */
export function barErrorHalf(
  d: Extract<StatDrawData, { mode: "bar" }>, s: BarSeriesStat, m: DrawMarks = drawMarks(d),
): number {
  return errorHalfWidth(m.errorBars, s.sem, s.n, s.err, m.ciLevel);
}

/** Every extent bar mode draws (bar tops/bottoms, error whiskers, 0, and a
 *  grouped bar's raw points / median square) — the
 *  candidates `barValueDomain` spans. Review finding 10: resolves `d`'s
 *  marks ONCE (or takes the caller's own, e.g. `statRenderBar.drawBar`'s,
 *  so the two never re-derive it separately) and shares it across every
 *  group/series' `barErrorHalf`, rather than once per call. */
export function barDomainCandidates(
  d: Extract<StatDrawData, { mode: "bar" }>, m: DrawMarks = drawMarks(d),
): number[] {
  const out: number[] = [0, ...comparisonExtent(d)];
  for (const g of d.data.groups) {
    if (d.stacked) {
      const total = stackedTotal(g.series);
      out.push(total);
      const last = g.series[g.series.length - 1];
      const half = last ? barErrorHalf(d, last, m) : NaN;
      if (Number.isFinite(half)) out.push(total + half, total - half);
    } else {
      for (const s of g.series) {
        // P2.6 box 1: a grouped bar's points / median square (none stacked).
        out.push(...barMarkExtents(s, m));
        if (!Number.isFinite(s.mean)) continue;
        out.push(s.mean);
        const half = barErrorHalf(d, s, m);
        if (Number.isFinite(half)) out.push(s.mean + half, s.mean - half);
      }
    }
  }
  return out;
}

/** The pad over the bars (a share of the span) when a value is written on them: a line of text on a plot of ordinary height. */
export const BAR_VALUE_PAD = 0.2;

/** The bar chart's value domain: the draw's fixed `valueRange` (an Origin
 *  layer's Y range) when it has one, else every drawn extent, padded
 *  (`barValueDomain`). Shared by the painter and the click hit-test. */
export function barDomain(d: Extract<StatDrawData, { mode: "bar" }>, m: DrawMarks = drawMarks(d)): [number, number] {
  if (d.valueRange) return [d.valueRange[0], d.valueRange[1]];
  // a value written on the bars needs room over the tallest (one line of text and its gap; `lib/statBarValueRule`)
  const written = Object.values(m.seriesLooks ?? {}).some((l) => l.barValue);
  const base = barValueDomain(barDomainCandidates(d, m), written ? BAR_VALUE_PAD : undefined);
  return written ? withValueRoom(d, base) : base;
}

/** `domain` with the head room the written values need over the bars: a value turned a quarter turn stands as tall as its text is long, and the
 *  axis grows until the highest one ends inside it (the value's height in value units grows with the axis, so this settles in a few rounds).
 *  Screen and export read the same domain, so a value is never written over the bar's own whisker for want of room (`statBarLabelRise`). */
function withValueRoom(d: Extract<StatDrawData, { mode: "bar" }>, domain: [number, number]): [number, number] {
  const lo = domain[0];
  let hi = domain[1];
  for (let i = 0; i < 8; i++) {
    const top = Math.max(0, ...labelRise(d, [lo, hi]).boxes.map((b) => b.y1));
    if (top <= 1) break;
    hi = lo + top * (hi - lo);
  }
  return [lo, hi];
}

/** The group table of `d` as the axis style carries it (nothing for a draw without one). */
const tableStyle = (d: StatDrawData): { table?: AxisTable } => {
  const table = tableOfDraw(d);
  return table ? { table } : {};
};
