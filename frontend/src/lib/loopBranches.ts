// Does a hysteresis loop's field sweep hold both branches? The same split the backend makes
// (`calc.magnetometry_branches`): the sweep direction of each step, a segment per
// run of one direction (field readback jitter joined into its neighbours), the segment with the widest field span becoming that branch, and a
// leading ascending run that starts near zero field being the virgin curve rather than a branch.
// Coercivity and remanence are read off the two branches, so a subset range that leaves only
// one is refused with the reason (never guessed). Pure: no store, no React.

export interface LoopBranches {
  ascending: boolean;
  descending: boolean;
}

/** Field travel below which a run is readback jitter and not a reversal: three median field steps, between 1 % and
 *  5 % of the range (twin of `calc.magnetometry_branches.reversal_tolerance`). */
export function reversalTolerance(h: readonly number[]): number {
  if (h.length < 3) return 0;
  const steps = h.slice(1).map((v, i) => Math.abs(v - h[i])).filter((d) => d > 0).sort((x, y) => x - y);
  if (steps.length === 0) return 0;
  const mid = steps.length >> 1;
  const median = steps.length % 2 ? steps[mid] : (steps[mid - 1] + steps[mid]) / 2;
  const span = Math.max(...h) - Math.min(...h);
  return Math.min(Math.max(3 * median, 0.01 * span), 0.05 * span);
}

const travel = (h: readonly number[], a: number, b: number): number => (b - a >= 2 ? h[b - 1] - h[a] : 0);

/** The runs `[start, stop)` of one field direction; jitter is joined into its neighbours (twin of `split_runs`). */
export function splitRuns(h: readonly number[]): [number, number][] {
  const n = h.length;
  if (n < 2) return [[0, n]];
  const sign: number[] = [];
  for (let i = 1; i < n; i++) sign.push(Math.sign(h[i] - h[i - 1]) || 1); // a repeated field counts as ascending, as numpy's sign==0 -> 1
  const bounds = [0];
  for (let i = 1; i < sign.length; i++) if (sign[i] !== sign[i - 1]) bounds.push(i);
  bounds.push(n);
  const runs = bounds.slice(1).map((stop, k): [number, number] => [bounds[k], stop]);
  const tol = reversalTolerance(h);
  if (tol <= 0 || runs.length < 3) return runs;
  const out: [number, number][] = [];
  for (const [a, b] of runs) {
    const prev = out[out.length - 1];
    if (prev) {
      const own = travel(h, a, b), before = travel(h, prev[0], prev[1]);
      if (Math.abs(own) < tol || Math.abs(before) < tol || own * before > 0) {
        prev[1] = b;
        continue;
      }
    }
    out.push([a, b]);
  }
  return out;
}

/** The branches a field sweep `h` (finite values, in sweep order) contains. */
export function loopBranches(h: readonly number[]): LoopBranches {
  if (h.length < 2) return { ascending: false, descending: false };
  const runs = splitRuns(h);
  const direction = runs.map(([a, b]) => Math.sign(travel(h, a, b)));
  let ascending = direction.flatMap((d, k) => (d > 0 ? [k] : []));
  const descending = direction.flatMap((d, k) => (d < 0 ? [k] : []));
  if (ascending.length > 0 && ascending[0] === 0) {
    const peak = Math.max(...h.map(Math.abs));
    if (Math.abs(h[runs[0][0]]) < 0.1 * peak) ascending = ascending.slice(1); // the virgin curve
  }
  return { ascending: ascending.length > 0, descending: descending.length > 0 };
}

/** Why `h` (the field values a range leaves, gaps dropped) cannot give a loop, or null. */
export function loopBranchRefusal(h: readonly number[], noun = "hysteresis range"): string | null {
  const { ascending, descending } = loopBranches(h);
  if (ascending && descending) return null;
  const missing = !ascending && !descending ? "either branch" : ascending ? "the descending branch" : "the ascending branch";
  return `The ${noun} leaves ${missing} of the loop. Coercivity and remanence need both the ascending and the descending branch: widen the range.`;
}
