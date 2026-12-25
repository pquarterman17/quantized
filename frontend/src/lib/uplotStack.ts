// Stacking (Origin's stacked column / stacked bar / stacked area): a series
// with `SeriesStyle.stack` sits on the running total of the stacked series
// plotted before it on the SAME Y axis, row by row (the shared X column).
// A missing or non-finite value adds nothing to the total. The export does
// the same in `calc/figure_bars.py` (`stacked_series`). Bars start at the
// total below instead of zero (`lib/uplotBars.barPaths`); an area is drawn
// here, its line at the new total and its fill between the two totals; the
// autoscale covers both totals (`stackReach`, merged by `errorReach`).
// Hand-rolled on uPlot's public pixel mapping with a type-only import, like
// `uplotBars`, so the series builder needs no uPlot runtime.
import type uPlot from "uplot";

import type { SeriesStyle } from "./seriesStyleTypes";
import type { BarEnds } from "./uplotErrorRange";
import { orientPaths } from "./uplotOrient";

type Col = readonly (number | null | undefined)[];
const ok = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** The uPlot data columns (1-based) of the stacked series below display
 *  series `i`: earlier stacked series on the same Y axis; [] when `i` is not
 *  stacked or is the first of its stack. */
export function stackedBelow(
  styles: readonly (SeriesStyle | undefined)[] | undefined,
  axes: readonly (number | undefined)[],
  i: number,
): number[] {
  if (!styles?.[i]?.stack) return [];
  const below: number[] = [];
  for (let j = 0; j < i; j++) if (styles[j]?.stack && (axes[j] ?? 0) === (axes[i] ?? 0)) below.push(j + 1);
  return below;
}

/** A floating column (Origin's FloatCol): a series flagged `float: "high"` that
 *  directly follows one flagged `"low"` on the same Y axis draws bars from the
 *  low series' value to its own, row by row (`calc/figure_bars.floating_series`
 *  pairs the same way on export). Returns the uPlot data column (1-based) of the
 *  low series when display series `i` is such a high, else null. */
export function floatLowColumn(
  styles: readonly (SeriesStyle | undefined)[] | undefined,
  axes: readonly (number | undefined)[],
  i: number,
): number | null {
  const paired = i > 0 && styles?.[i]?.float === "high" && !!styles[i]?.bars && styles[i - 1]?.float === "low";
  return paired && (axes[i - 1] ?? 0) === (axes[i] ?? 0) ? i : null;
}

/** True when display series `i` is the low of a floating pair: it draws nothing
 *  of its own (the bar spans it to the high). */
export const floatIsLow = (
  styles: readonly (SeriesStyle | undefined)[] | undefined,
  axes: readonly (number | undefined)[],
  i: number,
): boolean => styles?.[i]?.float === "low" && floatLowColumn(styles, axes, i + 1) !== null;

/** The columns of `cols` whose series is drawn: a curve hidden from the legend leaves its stack, as in the export (it is not sent). */
export const shown = (u: { series: readonly { show?: boolean }[] }, cols: readonly number[]): number[] => cols.filter((c) => u.series[c]?.show !== false);

/** A bar series that stacks its negative values apart from its positive ones (`SeriesStyle.stackSigned`, Origin's / Excel's / matplotlib's
 *  diverging stack): positives climb from zero upward, negatives from zero downward, each on its own running total. Bars only: an area has
 *  one outline, so it keeps the single total; a 100 % stack is shares of one sum. Export: `calc/figure_bars.stacked_series`; the rule is
 *  pinned by `tests/fixtures/wire/bar_signed_stack.json`. */
export const stackSignedOf = (style: SeriesStyle | undefined): boolean => !!style?.stack && !!style.bars && style.stackSigned === true && !style.stackPercent;

/** The running total of the `below` columns at row `r`. With `own` (a SIGNED stack, `stackSignedOf`) only the columns on the same side of
 *  zero as the series' own value count: its base is the positive total under a value >= 0, the negative total under a value < 0. */
export function stackBase(data: readonly Col[], below: readonly number[], r: number, own?: number | null): number {
  const side = own == null || !Number.isFinite(own) ? 0 : own < 0 ? -1 : 1;
  let sum = 0;
  for (const c of below) {
    const v = data[c]?.[r];
    if (ok(v) && (side === 0 || (side < 0) === (v < 0))) sum += v;
  }
  return sum;
}

/** The ends a stacked series' autoscale must cover: its base and its new
 *  total at every row it draws, on its own Y axis. */
export function stackReach(
  series: readonly { axis?: number }[],
  data: readonly Col[],
  styles: readonly (SeriesStyle | undefined)[],
): BarEnds[] {
  const axes = series.map((s) => s.axis);
  const out: BarEnds[] = [];
  series.forEach((s, i) => {
    if (!styles[i]?.stack) return;
    const below = stackedBelow(styles, axes, i);
    const ys = data[i + 1] ?? [];
    const signed = stackSignedOf(styles[i]);
    const over = (cols: readonly number[]) =>
      data[0].map((x, r) => {
        if (!ok(x) || !ok(ys[r])) return [];
        const base = stackBase(data, cols, r, signed ? ys[r] : undefined);
        return [base + ys[r], base];
      });
    const rows = over(below);
    // The rows without the stacked curves hidden from the legend; null when none of them is, so `rows` holds.
    const rowsFor = (hide: (series: number) => boolean) => (below.some((c) => hide(c - 1)) ? over(below.filter((c) => !hide(c - 1))) : null);
    if (rows.some((e) => e.length)) out.push({ series: i, on: s.axis ?? 0, rows, rowsFor });
  });
  return out;
}

/** A stacked area: the line at the new total, the fill between the total
 *  below and it. A row with no value breaks both. */
export const stackedAreaPaths =
  (below: readonly number[]): uPlot.Series.PathBuilder =>
  orientPaths((u, seriesIdx, idx0, idx1) => { // written upright; mirrored onto a turned plot
    const xs = u.data[0];
    const ys = u.data[seriesIdx];
    const scale = u.series[seriesIdx].scale ?? "y";
    const stroke = new Path2D();
    const fill = new Path2D();
    const under = shown(u, below);
    let run: { x: number; top: number; base: number }[] = [];
    const flush = () => {
      run.forEach((p, k) => (k ? stroke.lineTo(p.x, p.top) : stroke.moveTo(p.x, p.top)));
      if (run.length > 1) {
        run.forEach((p, k) => (k ? fill.lineTo(p.x, p.top) : fill.moveTo(p.x, p.top)));
        for (let k = run.length - 1; k >= 0; k--) fill.lineTo(run[k].x, run[k].base);
        fill.closePath();
      }
      run = [];
    };
    for (let i = idx0; i <= idx1; i++) {
      const x = xs[i];
      const y = ys[i];
      if (x == null || !ok(y)) {
        flush();
        continue;
      }
      const base = stackBase(u.data as unknown as Col[], under, i);
      run.push({ x: u.valToPos(x, "x", true), top: u.valToPos(base + y, scale, true), base: u.valToPos(base, scale, true) });
    }
    flush();
    return { stroke, fill };
  });
