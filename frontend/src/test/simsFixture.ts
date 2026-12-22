// A SIMS sheet for tests of the readers of a column's values (lane sims-audit). Element N is measured at 7 depths, element O at 7
// other depths; the sheet has a row for every measured depth (14 rows), each element filled on the straight line between its own
// neighbours and blank outside its range, as `io/_sims_grid.paired_grid` makes it. The numbers are written out, not computed from
// the code under test: the measured values of N are NY, of O are OY.

import type { Dataset } from "../lib/types";

export const NX = [0.5, 1, 2.5, 4, 6, 8, 9];
export const NY = [2e17, 1e18, 6e18, 9e18, 4e18, 1e18, 5e17];
export const OX = [0, 1.7, 3.1, 5.2, 7.4, 8.6, 10];
export const OY = [5e20, 4e20, 8e20, 1e20, 2e20, 3e20, 2e20];
export const GRID = [0, 0.5, 1, 1.7, 2.5, 3.1, 4, 5.2, 6, 7.4, 8, 8.6, 9, 10];

export const lerp = (xs: number[], ys: number[], x: number): number => {
  if (x < xs[0] || x > xs[xs.length - 1]) return NaN;
  const k = xs.findIndex((v) => v >= x);
  return xs[k] === x ? ys[k] : ys[k - 1] + ((ys[k] - ys[k - 1]) * (x - xs[k - 1])) / (xs[k] - xs[k - 1]);
};

/** Rows of GRID where N was only filled (not measured). */
export const FILLED_N = GRID.filter((x) => !NX.includes(x));

export const sims = (own = true, extra: Partial<Dataset> = {}): Dataset => ({
  id: "sims",
  name: "profile",
  ...extra,
  data: {
    time: [...GRID],
    values: GRID.map((x) => [lerp(NX, NY, x), lerp(OX, OY, x)]),
    labels: ["N", "O"],
    units: ["atoms/cc", "atoms/cc"],
    metadata: { parser_name: "import_sims", x_column_unit: "nm", ...(own ? { sims_own_depths: { N: NX, O: OX } } : {}) },
  },
});
