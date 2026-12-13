// How a stepped curve is DRAWN, for the click hit test (`Stage/plotPick`): a series built with a step path carries its alignment, and
// the vertices of its drawn outline are made from the data vertices here. Pure.
import type uPlot from "uplot";

import type { StepMode } from "./seriesStyleTypes";

/** A uPlot series that was given a step path builder (`uplotSeries`). */
export type StepSeries = uPlot.Series & { qzStep?: StepMode };

type Pt = [number, number];

/** The outline of the steps through `run` (vertices in plot px, in data order): "post" holds a value until the next X then jumps,
 *  "pre" jumps at each point's own X, "mid" jumps half way. `acrossX` is the index of the coordinate that runs along X (0, or 1 on a
 *  turned plot). */
export function stepOutline(run: readonly Pt[], mode: StepMode, acrossX: 0 | 1): Pt[] {
  if (run.length < 2) return run.map((p) => [p[0], p[1]] as Pt);
  const a = acrossX, b = (1 - acrossX) as 0 | 1;
  const at = (x: number, y: number): Pt => (a === 0 ? [x, y] : [y, x]);
  const out: Pt[] = [run[0]];
  for (let k = 1; k < run.length; k++) {
    const [p, q] = [run[k - 1], run[k]];
    if (mode === "post") out.push(at(q[a], p[b]), q);
    else if (mode === "pre") out.push(at(p[a], q[b]), q);
    else {
      const m = (p[a] + q[a]) / 2;
      out.push(at(m, p[b]), at(m, q[b]), q);
    }
  }
  return out;
}
