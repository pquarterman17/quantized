// The half of lib/axisFormat.ts that only lazy chunks call (break layouts, panels): re-exported there (bundle diet).

import type { AxisFormat } from "./axisFormat";

export const MAX_AXIS_BREAKS = 4;

/** `raw` as a valid break list -- finite `[lo, hi]` pairs with `lo < hi`,
 *  sorted and non-overlapping, at most `MAX_AXIS_BREAKS` -- or `undefined`
 *  when nothing valid is left. An invalid entry is dropped, never repaired. */
export function normalizeBreaks(raw: unknown): [number, number][] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const pairs = raw
    .filter((b): b is [number, number] => Array.isArray(b) && b.length === 2 && Number.isFinite(b[0]) && Number.isFinite(b[1]) && b[0] < b[1])
    .map(([lo, hi]) => [lo, hi] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const b of pairs) if (out.length < MAX_AXIS_BREAKS && (out.length === 0 || b[0] >= out[out.length - 1][1])) out.push(b);
  return out.length ? out : undefined;
}

/** `fmt` without its axis line / tick / opposite-side look: small-multiples and X-break panels, where the export draws none. */
export const withoutLines = (fmt: AxisFormat): AxisFormat => {
  const { lines: _l, ...rest } = fmt;
  void _l;
  return fmt.lines ? rest : fmt;
};
