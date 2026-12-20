// Two spectra of the same quantity stored on different scales (transmittance 0-1 beside transmittance in percent,
// 0-100) share one Y axis when overlaid, and the 0-1 curves lie flat along the bottom (S18). The overlay never
// rescales a source silently; it says so, with the ranges, so the user can scale one deliberately.

import type { Dataset, LinkedCurve } from "./types";
import { fmtNum } from "./format";

/** The largest finite |value| of a curve's Y column, or null when it has none. */
function peak(ds: Dataset, yKey: number): number | null {
  let top: number | null = null;
  for (const row of ds.data.values) {
    const v = row[yKey];
    if (typeof v === "number" && Number.isFinite(v) && (top === null || Math.abs(v) > top)) top = Math.abs(v);
  }
  return top;
}

/** Units a fraction or a percentage can carry. A quantity in emu, A/m, counts or cps merely differs in size from one sheet to
 *  the next (a 0.8 emu and a 120 emu moment are two samples, not two scalings), so it is never told it is "percent". */
const DIMENSIONLESS = new Set(["", "%", "a.u.", "au", "arb. units", "arb. unit", "fraction", "ratio", "1"]);
const isDimensionless = (unit: string): boolean => DIMENSIONLESS.has(unit.trim().toLowerCase());

/** The 0-1 curve must reach nearly its full scale and the other nearly 100 (a percentage tops out near 100, not at 12 or
 *  4000): anything else is just a bigger signal. */
const FRACTION_TOP = [0.5, 1.5] as const;
const PERCENT_TOP = [50, 150] as const;

/** A sentence naming the curves of one DIMENSIONLESS quantity (same column name and unit) that look like 0 to 1 beside
 *  0 to 100; "" when the curves agree on a scale, or differ the way two measurements of any other quantity do. */
export function scaleMismatchNote(curves: readonly LinkedCurve[], datasets: readonly Dataset[]): string {
  const byId = new Map(datasets.map((d) => [d.id, d]));
  const seen: { name: string; label: string; unit: string; top: number }[] = [];
  for (const c of curves) {
    const ds = byId.get(c.datasetId);
    const top = ds ? peak(ds, c.yKey) : null;
    if (!ds || top === null || top === 0) continue;
    seen.push({ name: ds.name, label: ds.data.labels[c.yKey] ?? "", unit: ds.data.units[c.yKey] ?? "", top });
  }
  for (const a of seen) {
    for (const b of seen) {
      if (a.label !== b.label || a.unit !== b.unit || a.label === "" || !isDimensionless(a.unit)) continue;
      if (!(a.top >= FRACTION_TOP[0] && a.top <= FRACTION_TOP[1] && b.top >= PERCENT_TOP[0] && b.top <= PERCENT_TOP[1])) continue;
      const low = seen.filter((s) => s.label === a.label && s.unit === a.unit && s.top <= FRACTION_TOP[1]).map((s) => s.name);
      return `${[...new Set(low)].join(", ")} reaches ${fmtNum(a.top)} but ${b.name} reaches ${fmtNum(b.top)}: they look like 0 to 1 and 0 to 100 (percent) and share one axis as stored; rescale one to compare them`;
    }
  }
  return "";
}
