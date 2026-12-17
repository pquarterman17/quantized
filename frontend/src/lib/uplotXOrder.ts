// Which X order a fill between two series can trust (F-1430). Kept apart from `uplotCrossFill` so the eager `uplotFill` does not pull the painter in.

type Num = number | null | undefined;
const ok = (v: Num): v is number => v != null && Number.isFinite(v);

/** Whether uPlot's own band (one curve's fill clipped by the other's path) draws the pair right: every row finite for X and both curves, and X
 *  running one way (ties allowed, a tie is not a turn). A pair with rows missing (the other plots of a cross-book overlay sit in the rows
 *  between its own: `Colors@8` to `@13` of `origin_scientific_colors`, six of twelve bands lost) or an X that goes back (the Bi-grid rows then
 *  the Cl rows of `XPS_in_situ` `Cl_2p`: a pink wedge where D equals E) is filled row by row instead (`uplotCrossFill.rowBand`). */
export function xMonotone(xs: ArrayLike<Num>, own: ArrayLike<Num>, other: ArrayLike<Num>): boolean {
  let prev: number | null = null, dir = 0;
  for (let i = 0; i < xs.length; i++) {
    if (!ok(xs[i]) || !ok(own[i]) || !ok(other[i])) return false;
    const x = xs[i] as number;
    if (prev !== null) {
      const d = Math.sign(x - prev);
      if (d !== 0 && dir !== 0 && d !== dir) return false;
      if (d !== 0) dir = d;
    }
    prev = x;
  }
  return true;
}
