// Does a hysteresis loop's field sweep hold both branches? The same split the backend makes
// (`calc.magnetometry_branches`): the sweep direction of each step, a segment per
// run of one direction (field readback jitter does not start one, a deliberate reversal does), the segment with the widest field span becoming that branch, and a
// leading ascending run that starts near zero field being the virgin curve rather than a branch.
// Coercivity and remanence are read off the two branches, so a subset range that leaves only
// one is refused with the reason (never guessed). Pure: no store, no React.

export interface LoopBranches {
  ascending: boolean;
  descending: boolean;
}

/** A return is a reversal once it is this many times the measured readback scatter, at least
 *  `MIN_STEPS` median field steps, and at most `JITTER_CAP` of the range (twin of the constants
 *  in `calc.magnetometry_branches`). */
const JITTER_SIGMAS = 9;
const MIN_STEPS = 3;
const JITTER_CAP = 0.25;

const median = (v: readonly number[]): number => {
  const s = [...v].sort((x, y) => x - y);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/** Scatter of the readings about a steady sweep (0 for a clean one): the robust spread (MAD) of the second
 *  difference, whose variance for independent readback noise `s` is `6 s^2` (twin of `_readback_scatter`). */
function readbackScatter(h: readonly number[]): number {
  if (h.length < 5) return 0;
  const d2 = h.slice(2).map((v, i) => v - 2 * h[i + 1] + h[i]);
  const m = median(d2);
  return (1.4826 * median(d2.map((v) => Math.abs(v - m)))) / Math.sqrt(6);
}

/** Field travel back from an extreme below which it is readback jitter and not a turn: nine times the
 *  measured scatter of the readings, at least three median field steps (twin of
 *  `calc.magnetometry_branches.reversal_tolerance`). A deliberate small reversal is monotonic over many
 *  points and clears it at any size. */
export function reversalTolerance(h: readonly number[]): number {
  if (h.length < 3) return 0;
  const steps = h.slice(1).map((v, i) => Math.abs(v - h[i])).filter((d) => d > 0);
  if (steps.length === 0) return 0;
  const span = Math.max(...h) - Math.min(...h);
  return Math.min(Math.max(JITTER_SIGMAS * readbackScatter(h), MIN_STEPS * median(steps)), JITTER_CAP * span);
}

const travel = (h: readonly number[], a: number, b: number): number => (b - a >= 2 ? h[b - 1] - h[a] : 0);

/** The runs `[start, stop)` of one field direction; readback jitter does not start one (twin of `split_runs`). */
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
  const turns = [0];
  let direction = 0, lo = 0, hi = 0; // rows of the lowest and highest field since the last turn
  for (let k = 1; k < n; k++) {
    if (h[k] >= h[hi]) hi = k;
    if (h[k] < h[lo]) lo = k;
    if (direction >= 0 && h[hi] - h[k] >= tol) {
      if (direction > 0) turns.push(hi);
      direction = -1;
      lo = k;
    } else if (direction <= 0 && h[k] - h[lo] >= tol) {
      if (direction < 0) turns.push(lo);
      direction = 1;
      hi = k;
    }
  }
  return turns.map((start, k): [number, number] => [start, turns[k + 1] ?? n]);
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
