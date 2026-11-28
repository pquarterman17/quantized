// lowess(A, frac, it): LOWESS of the column A against the sheet's x column, the app twin of the
// exported script's `statsmodels.nonparametric.lowess(A, x, frac, it, delta=0)`. A line-for-line port of
// statsmodels' `_smoothers_lowess.pyx` (delta = 0), so the numbers are statsmodels', not a look-alike:
//
//   * rows are ordered by x (ties keep row order; the script sorts stably too), the fit is returned in row order;
//   * each row fits a weighted line to its k = int(frac * n + 1e-10) nearest rows (k clamped to 2..n), tricube
//     weights (1 - (d / radius)^3)^3, radius the larger distance to the window's ends;
//   * fewer than two weights above 1e-12: the row keeps its own value (statsmodels does the same);
//   * `it` further passes multiply the weights by bisquare weights of the residuals (6 x median |residual|).
//
// Both columns must have no blanks. A tie in x repeats the first fit of that x.

/** Median of a copy, numpy's rule (mean of the two middle values for an even count). */
function median(v: readonly number[]): number {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function lowess(x: readonly number[], y: readonly number[], frac: number, it: number): number[] {
  const n = x.length;
  const order = x.map((_, i) => i).sort((a, b) => x[a] - x[b] || a - b);
  const xs = order.map((i) => x[i]);
  const ys = order.map((i) => y[i]);
  const k = Math.min(n, Math.max(2, Math.trunc(frac * n + 1e-10)));
  let resid = new Array<number>(n).fill(1);
  let fit = new Array<number>(n).fill(0);
  for (let pass = 0; pass <= it; pass++) {
    fit = new Array<number>(n).fill(0);
    let i = 0;
    let last = -1;
    let left = 0;
    let right = k;
    while (last < n - 1) {
      const xv = xs[i];
      while (right < n && xv > (xs[left] + xs[right]) / 2) {
        left++;
        right++;
      }
      const radius = Math.max(xv - xs[left], xs[right - 1] - xv);
      const w = new Array<number>(n).fill(0);
      let sum = 0;
      for (let j = left; j < right; j++) {
        const d = Math.abs(xs[j] - xv) / radius;
        const c = d * d * d;
        const t = 1 - c;
        w[j] = t * t * t * resid[j];
        sum += w[j];
      }
      let nonzero = 0;
      for (let j = left; j < right; j++) nonzero += w[j] > 1e-12 ? 1 : 0;
      if (nonzero < 2) {
        fit[i] = ys[i];
      } else {
        for (let j = left; j < right; j++) w[j] /= sum;
        let mx = 0;
        for (let j = left; j < right; j++) mx += w[j] * xs[j];
        let sq = 0;
        for (let j = left; j < right; j++) sq += w[j] * (xs[j] - mx) ** 2;
        sq = Math.max(sq, 1e-12);
        for (let j = left; j < right; j++) fit[i] += w[j] * (1 + ((xv - mx) * (xs[j] - mx)) / sq) * ys[j];
      }
      last = i;
      for (let q = i + 1; q < n && xs[q] <= xv; q++) {
        if (xs[q] === xv) {
          fit[q] = fit[i];
          last = q;
        }
      }
      i = last + 1;
    }
    const res = ys.map((v, j) => Math.abs(v - fit[j]));
    const med = median(res);
    resid = res.map((r) => {
      const u = Math.min(med === 0 ? (r > 0 ? 1 : 0) : r / (6 * med), 1);
      return (1 - u * u) ** 2;
    });
  }
  const out = new Array<number>(n);
  order.forEach((row, j) => (out[row] = fit[j]));
  return out;
}
