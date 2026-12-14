// What a bar curve brings into an AUTOMATIC range (wave 52), lazy (the marks chunk; `marksLoader.wantsMarks` loads it for a bar series and the
// plot is built again when it lands). Rules and the export's counterparts below.

import type { BarEnds } from "./uplotErrorRange";
import type { PlotPayload } from "./plotdata";
import type { SeriesStyle } from "./seriesStyleTypes";

type Col = readonly (number | null | undefined)[];
const ok = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** Bars of these values are compared from zero: the values have both signs, or the smallest |value| is less than 5/6 of the largest (5 to 6 is
 *  exactly the border, so it is not). `calc/figure_bar_kinds.zero_in_view` is the export's. */
export function zeroInView(v: readonly number[]): boolean {
  let [neg, pos, least, most] = [false, false, Infinity, 0];
  for (const x of v) { // a loop: `Math.min(...v)` overflows the stack on a long column
    neg ||= x < 0;
    pos ||= x > 0;
    least = Math.min(least, Math.abs(x));
    most = Math.max(most, Math.abs(x));
  }
  return (neg && pos) || least * 6 < most * 5;
}

/** What a bar curve brings into an AUTOMATIC range (wave 52). On X, half a slot of room before the first bar and after the last (the slot is
 *  the smallest gap between X values, as the bar's own width rule). On its own Y axis, zero: a bar stands on zero, so a range that cuts its foot
 *  off shows wrong lengths; the soft zero of the range keeps it unpadded below when every value is positive, above when every one is negative.
 *  By default every plain bar brings zero (owner decision 2026-12-13: bars of 9.9 to 10.4 stand on a zero baseline, never look cut off). An axis
 *  that turned "Include zero" off (`zeroOff`, `lib/barZeroOff.ts`) keeps the earlier rule: zero only when the values spread enough to be compared
 *  from zero (`zeroInView`, the rule spreadsheets use), so bars of 1000 to 1010 are ranged over their values. A stack brings its totals (`stackReach`); a floating column (it stands on its low end), a histogram (it sizes itself) and a log
 *  axis (it cannot show zero) bring none.
 *  `calc/figure_bar_kinds.bar_room` and `calc/figure_autoscale._values` are the export's. */
export function barReach(payload: PlotPayload, styles: readonly (SeriesStyle | undefined)[], zeroOff?: ReadonlySet<number>): BarEnds[] {
  const xs = payload.data[0] as Col;
  const sorted = xs.filter(ok).sort((a, b) => a - b);
  let slot = Infinity;
  for (let k = 1; k < sorted.length; k++) if (sorted[k] > sorted[k - 1]) slot = Math.min(slot, sorted[k] - sorted[k - 1]);
  return payload.series.flatMap((s, i) => {
    const bars = styles[i]?.bars && !styles[i]?.hist;
    const drawn = (r: number) => ok(xs[r]) && ok(payload.data[i + 1]?.[r]);
    return !bars ? [] : [
      ...(Number.isFinite(slot) ? [{ series: i, on: "x" as const, rows: xs.map((x, r) => (drawn(r) ? [(x as number) - slot / 2, (x as number) + slot / 2] : [])) }] : []),
      ...(styles[i]?.float || styles[i]?.stack || (zeroOff?.has(s.axis ?? 0) && !zeroInView(xs.flatMap((_, r) => (drawn(r) ? [payload.data[i + 1][r] as number] : [])))) ? []
        : [{ series: i, on: s.axis ?? 0, rows: xs.map((_, r) => (drawn(r) ? [0] : [])) }]),
    ];
  });
}

