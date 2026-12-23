// Plot payload for the Combine scans window (pure): each scan in its own
// colour, the joined curve last (drawn on top). Series are laid end to end on
// one x column with nulls on the other series' rows, like the force curve's.

import type { CombineCurve } from "../../../lib/api/combineScans";
import type { PlotPayload } from "../../../lib/plotdata";

export function combinePlot(curve: CombineCurve, yLabel: string, xLabel: string, xUnit: string): PlotPayload {
  const parts = [
    ...curve.scanCurves.map((s) => ({ name: s.name, x: s.x, y: s.y })),
    { name: "Joined", x: curve.x, y: curve.y },
  ];
  const xs: number[] = [];
  const cols: (number | null)[][] = parts.map(() => []);
  parts.forEach((p, k) => {
    p.x.forEach((v, i) => {
      xs.push(v);
      cols.forEach((c, j) => c.push(j === k ? p.y[i] : null));
    });
  });
  return {
    data: [xs, ...cols] as PlotPayload["data"],
    series: parts.map((p) => ({ label: p.name, unit: "" })),
    xLabel, xUnit, yTitle: yLabel,
  };
}

/** Number of seams whose scale differs from 1 by more than its own error twice over. */
export function seamSummary(curve: CombineCurve): { text: string; flag: boolean }[] {
  return curve.seams.map((s) => {
    if (s.factor == null) return { text: `${s.between[0]} to ${s.between[1]}: no shared points above background, scale left at 1`, flag: true };
    const ratios = s.seam.map((p) => p[1]).sort((a, b) => a - b);
    const med = ratios.length ? ratios[Math.floor(ratios.length / 2)] : NaN;
    return {
      text: `${s.between[0]} to ${s.between[1]}: scale ${s.factor.toPrecision(4)} ± ${s.err.toPrecision(2)} from ${s.nPairs} points; ratio in the overlap ${Number.isFinite(med) ? med.toFixed(3) : "n/a"}`,
      flag: Number.isFinite(med) && Math.abs(med - 1) > Math.max(3 * s.err / s.factor, 0.02),
    };
  });
}
