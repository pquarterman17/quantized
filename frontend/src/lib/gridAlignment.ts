// Mirror of `calc/_rsm_grid.grid_alignment` — `map_shape` only says the cloud
// is (frames x pixels). A snapshot map's columns are not one 2Theta and a
// coupled map's rows are not one omega, so `box_cut` takes its exact grid path
// only when both hold; the client preview must make the same choice.

/** Median of |v[i + stride] - v[i]| over the pairs `pair` accepts. */
function medianStep(v: Float64Array, stride: number, pair: (i: number) => boolean): number {
  const d: number[] = [];
  for (let i = 0; i + stride < v.length; i++) if (pair(i)) d.push(Math.abs(v[i + stride]! - v[i]!));
  if (d.length === 0) return 0;
  d.sort((a, b) => a - b);
  const mid = d.length >> 1;
  return d.length % 2 ? d[mid]! : (d[mid - 1]! + d[mid]!) / 2;
}

/** `mapShape` when every column holds one x and every row one y (to 10 % of a
 *  grid step), else null. `x`/`y` are row-major (`row * nCols + col`). */
export function alignedShape(
  x: Float64Array,
  y: Float64Array,
  mapShape: [number, number] | null,
): [number, number] | null {
  if (!mapShape) return null;
  const [nRows, nCols] = mapShape;
  if (nRows * nCols !== x.length) return null;
  const xTol = 0.1 * medianStep(x, 1, (i) => (i + 1) % nCols !== 0);
  const yTol = 0.1 * medianStep(y, nCols, () => true);
  for (let c = 0; c < nCols; c++) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let r = 0; r < nRows; r++) {
      const v = x[r * nCols + c]!;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    if (hi - lo > xTol) return null;
  }
  for (let r = 0; r < nRows; r++) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let c = 0; c < nCols; c++) {
      const v = y[r * nCols + c]!;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    if (hi - lo > yTol) return null;
  }
  return mapShape;
}
