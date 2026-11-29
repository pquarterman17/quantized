// Does a hysteresis loop's field sweep hold both branches? The same split the backend makes
// (`calc.magnetometry.hysteresis_analysis`): the sweep direction of each step, a segment per
// run of one direction, the segment with the widest field span becoming that branch, and a
// leading ascending run that starts near zero field being the virgin curve rather than a branch.
// Coercivity and remanence are read off the two branches, so a subset range that leaves only
// one is refused with the reason (never guessed). Pure: no store, no React.

export interface LoopBranches {
  ascending: boolean;
  descending: boolean;
}

/** The branches a field sweep `h` (finite values, in sweep order) contains. */
export function loopBranches(h: readonly number[]): LoopBranches {
  const n = h.length;
  if (n < 2) return { ascending: false, descending: false };
  const sign: number[] = [];
  for (let i = 1; i < n; i++) sign.push(Math.sign(h[i] - h[i - 1]) || 1); // a repeated field counts as ascending, as numpy's sign==0 -> 1
  // 1-based boundaries of the segments, exactly as the backend builds them.
  const starts = [1];
  const ends: number[] = [];
  for (let i = 1; i < sign.length; i++) {
    if (sign[i] !== sign[i - 1]) {
      starts.push(i + 2);
      ends.push(i + 1);
    }
  }
  ends.push(n);
  const direction = starts.map((s, k) => (ends[k] > s ? Math.sign(h[ends[k] - 1] - h[s - 1]) : 0));
  let ascending = direction.flatMap((d, k) => (d > 0 ? [k] : []));
  const descending = direction.flatMap((d, k) => (d < 0 ? [k] : []));
  if (ascending.length > 0 && ascending[0] === 0) {
    const peak = Math.max(...h.map(Math.abs));
    if (Math.abs(h[starts[0] - 1]) < 0.1 * peak) ascending = ascending.slice(1); // the virgin curve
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
