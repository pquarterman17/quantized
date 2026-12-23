// Plot payloads for the Combine scans window (pure): each scan in its own
// colour, the joined curve last (drawn on top), and a small plot of each seam's
// ratio. Series are laid end to end on one x column with nulls on the other
// series' rows, like the force curve's.

import type { CombineCurve } from "../../../lib/api/combineScans";
import type { PlotPayload } from "../../../lib/plotdata";

type Part = { name: string; x: number[]; y: number[] };

function stack(parts: Part[], extra?: (k: number, i: number) => number | null, _owners?: boolean): { xs: number[]; cols: (number | null)[][]; extra: (number | null)[]; owner: number[] } {
  const xs: number[] = [];
  const owner: number[] = [];
  const cols: (number | null)[][] = parts.map(() => []);
  const ex: (number | null)[] = [];
  parts.forEach((p, k) => {
    p.x.forEach((v, i) => {
      xs.push(v);
      cols.forEach((c, j) => c.push(j === k ? p.y[i] : null));
      ex.push(extra ? extra(k, i) : null);
      owner.push(k);
    });
  });
  return { xs, cols, extra: ex, owner };
}

/** The scans of the curve on show, then its joined curve, then the other curves' joined ones (a polarised pair shows both):
 *  every joined curve is drawn with its error bars when asked. `errorBars` is keyed by uPlot column (1-based). */
export function combinePlot(
  curve: CombineCurve, yLabel: string, xLabel: string, xUnit: string, others: { label: string; curve: CombineCurve }[] = [], shown = "Joined",
): { payload: PlotPayload; errorBars: Map<number, (number | null)[]> } {
  const joined = [{ name: shown, curve }, ...others.map((o) => ({ name: o.label, curve: o.curve }))];
  const parts: Part[] = [...curve.scanCurves, ...joined.map((j) => ({ name: j.name, x: j.curve.x, y: j.curve.y }))];
  const firstJoined = curve.scanCurves.length;
  const s = stack(parts, (k, i) => (k >= firstJoined ? joined[k - firstJoined].curve.err[i] : null), true);
  return {
    payload: { data: [s.xs, ...s.cols] as PlotPayload["data"], series: parts.map((p) => ({ label: p.name, unit: "" })), xLabel, xUnit, yTitle: yLabel },
    errorBars: new Map(joined.map((_, j) => [firstJoined + j + 1, s.extra.map((e, r) => (s.owner[r] === firstJoined + j ? e : null))])),
  };
}

/** Each seam's ratio (earlier scan over the later one, scale applied) over the overlap; a line at 1 is the caller's. */
export function seamPlot(curve: CombineCurve, xLabel: string, xUnit: string): { payload: PlotPayload; colours: number[] } | null {
  // A seam is drawn in the colour of the later scan, which is what the table's dot shows.
  const used = curve.seams.map((s, i) => ({ s, colour: i + 1 })).filter((u) => u.s.seam.length);
  const parts = used.map(({ s }) => ({ name: `${s.between[0]} / ${s.between[1]}`, x: s.seam.map((p) => p[0]), y: s.seam.map((p) => p[1]) }));
  if (!parts.length) return null;
  const st = stack(parts);
  return {
    payload: { data: [st.xs, ...st.cols] as PlotPayload["data"], series: parts.map((p) => ({ label: p.name, unit: "" })), xLabel, xUnit, yTitle: "ratio" },
    colours: used.map((u) => u.colour),
  };
}

export interface SeamNote { text: string; flag: boolean }

/** Per seam: the scale with its error, and a flag when the ratio is off by more than 3 errors (or there is nothing to fit). */
export function seamSummary(curve: CombineCurve): SeamNote[] {
  return curve.seams.map((s) => {
    if (s.factor == null) return { text: `${s.between[1]}: too few shared points above background, scale left at 1`, flag: true };
    const ratios = s.seam.map((p) => p[1]).sort((a, b) => a - b);
    const med = ratios.length ? ratios[Math.floor(ratios.length / 2)] : NaN;
    const off = Number.isFinite(med) && Math.abs(med - 1) > Math.max(3 * s.err / s.factor, 0.02);
    return { text: `${s.between[1]}: the seam is off by ${(100 * Math.abs(med - 1)).toFixed(1)}%`, flag: off };
  });
}
