// The ONE shared Y range of an x-break plot (plan item 51, brk-ydomain), the screen half of the rule the
// export's `calc/figure_break_range.py` applies to the same rows: pinned both ways by
// `tests/fixtures/wire/break_y_range.json` (`breakYRangeFixture.test.ts` / `test_export_break_y_range.py`).
//
// Every panel of a break draws the SAME y range (an axis break elides x only). It covers the drawn series AND
// both ends of every drawn error bar on every panel, so nothing is clipped, and is then padded exactly as an
// UNBROKEN plot's y is: uPlot's `rangeNum` (a log y snaps to its decades with `rangeLog`; a reciprocal y is
// left unpadded), or the 10 % soft-zero scan pad when the x is not a plain ascending sweep (a loop, or a panel
// whose first or last row draws no point), as `uplotErrorRange.fullYExtents` does. Hidden series count for
// nothing, and neither do reference lines, annotations, rug ticks or the break's elided rows: none is a row of
// a panel. Split out of `Stage/breakPanelRender.ts`, which renders the panels.

import uPlot from "uplot";

import type { ErrorSpan } from "./errorbars";
import type { BreakPanel } from "./facet";
import { errorReach, flatView } from "./uplotErrorRange";
import { xSortedFast } from "./uplotXRange";

/** One panel's drawn error bars, keyed by its payload column like the flat plot's. */
export interface PanelBars {
  errorBars?: Map<number, (number | null)[]>;
  errorSpans?: Map<number, ErrorSpan[]>;
}

/** `lim` widened by every visible panel's y bar ends: the flat plot's autoscale rule, ends under the log floor
 *  (two decades below the lowest point) skipped as `uplotErrorRange.errorRange` skips them. */
export function widenBreakY(
  lim: [number, number],
  panels: readonly BreakPanel[],
  bars: readonly PanelBars[],
  hidden: readonly number[],
  positiveOnly: boolean,
): [number, number] {
  let [lo, hi] = lim;
  const floor = positiveOnly ? lim[0] / 100 : -Infinity;
  panels.forEach((p, i) => {
    for (const e of errorReach(p.payload, bars[i].errorBars, bars[i].errorSpans) ?? []) {
      if (e.on !== 0 || hidden.includes(p.channels[e.series])) continue;
      for (const v of e.rows.flat()) if (v > floor) [lo, hi] = [Math.min(lo, v), Math.max(hi, v)];
    }
  });
  return [lo, hi];
}

/** Does the unbroken canvas range y by its full scan for this panel? An x that is not a plain ascending sweep does
 *  (`xSortedFast`), and so does one whose first or last row no visible series draws (the export's `_x_scanned`). */
function panelScans(p: BreakPanel, hidden: readonly number[], positiveOnly: boolean): boolean {
  const xs = p.payload.data[0] as (number | null)[];
  if (!xSortedFast(xs)) return true;
  const drawn = (r: number): boolean =>
    p.payload.data.slice(1).some((col, s) => {
      const v = (col as (number | null)[])[r];
      return !hidden.includes(p.channels[s]) && v != null && Number.isFinite(v) && (!positiveOnly || v > 0);
    });
  return xs.length > 0 && (!drawn(0) || !drawn(xs.length - 1));
}

/** The shared extent `lim` padded as an unbroken plot's y is (see the module header); null leaves it unpadded. */
export function padBreakY(
  lim: [number, number],
  panels: readonly BreakPanel[],
  hidden: readonly number[],
  yScale: "linear" | "log" | "reciprocal",
): [number, number] | null {
  const [lo, hi] = lim;
  if (yScale === "reciprocal" || typeof uPlot.rangeNum !== "function") return null; // (a test's mock may lack it)
  if (yScale === "log") return uPlot.rangeLog(lo, hi, 10, false) as [number, number];
  if (!panels.some((p) => panelScans(p, hidden, false))) return uPlot.rangeNum(lo, hi, 0.1, true) as [number, number];
  const flat = lo === hi && flatView(lo, false);
  if (flat) return flat;
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.1; // `fullYExtents`: a soft pad that never crosses zero
  return [lo < 0 ? lo - pad : Math.max(0, lo - pad), hi >= 0 ? hi + pad : Math.min(0, hi + pad)];
}
