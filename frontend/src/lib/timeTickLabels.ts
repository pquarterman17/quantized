// The tick labels of a date or time-of-day axis whose column has a display pattern (a closed list, lib/columnTimeKinds.ts):
// each tick reads in the column's own pattern, as a cell of the worksheet does (`formatTimeCell`), and the export reads it
// from `calc/time_patterns.py` (`tests/fixtures/wire/time_patterns.json`). The ticks themselves sit where the automatic date
// axis puts them. A label equal to the one before it (a pattern coarser than the ticks: "2026" under daily ticks) is left
// blank, so two ticks never wear the same label; the rule looks at the neighbouring tick VALUES, never at positions in a
// list. A column with no pattern keeps the automatic look. Loaded with the axis extras (lib/axisExtras.ts).

import type uPlot from "uplot";

import { formatTimeCell } from "./columnTime";

/** The labels of `splits` (any order) for a column of `kind` read in `pattern`. */
export function timeTickTexts(kind: "date" | "time", pattern: string, splits: readonly (number | null)[]): (string | null)[] {
  const text = (v: number): string => formatTimeCell(v, { kind, pattern });
  const order = splits.map((v, i) => [v, i] as const).filter((p): p is [number, number] => p[0] != null && Number.isFinite(p[0])).sort((a, b) => a[0] - b[0]);
  const out: (string | null)[] = splits.map(() => null);
  let prev: string | null = null;
  for (const [v, i] of order) {
    const t = text(v);
    out[i] = t === prev ? "" : t;
    prev = t;
  }
  return out;
}

export const timePatternValues = (kind: "date" | "time", pattern: string) => (_u: uPlot, splits: number[]): (string | null)[] => timeTickTexts(kind, pattern, splits);
