// Which plotted values sit inside an elided stretch of a broken axis. Twin of
// `calc/axis_break_cut.py`: ONE predicate and ONE note, called by the canvas and (through the
// Python twin) by the export, pinned by `tests/fixtures/wire/stat_value_breaks.json`. A value
// strictly between a break's ends is drawn in the break's gap, not to scale; the plot says so
// and neither moves nor hides it. Pure.

import { normalizeBreaks } from "./axisFormat";

/** The finite `values` lying strictly inside one of the valid breaks of `raw` (a value ON a
 *  break's edge sits at the seam's own end, so it is not inside). */
export function valuesInCut(values: Iterable<number>, raw: unknown): number[] {
  const breaks = normalizeBreaks(raw);
  if (!breaks) return [];
  const out: number[] = [];
  for (const v of values) if (Number.isFinite(v) && breaks.some(([lo, hi]) => lo < v && v < hi)) out.push(v);
  return out;
}

/** The one-line note for the plotted `values`, or null when none lies inside a break. */
export function cutNote(values: Iterable<number>, raw: unknown): string | null {
  const n = valuesInCut(values, raw).length;
  if (!n) return null;
  const what = n === 1 ? "1 plotted value lies" : `${n} plotted values lie`;
  return `${what} inside an elided stretch: drawn in the break gap, not to scale`;
}
