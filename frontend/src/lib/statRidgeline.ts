// The ridgeline plot's wire types and vertices (plan item 20): one filled
// Gaussian-KDE curve per group, stacked. The densities come from
// `POST /api/statplots/ridgeline` (the violin's KDE); `ridgelineGeometry` builds
// the vertices `calc/statplots_ridgeline.py` builds for the matplotlib export,
// pinned to `tests/fixtures/wire/stat_ridgeline.json`
// (`Stage/statDist2Parity.test.ts`, `tests/test_stat_dist2.py`).
//
// One density scale for every group: the TALLEST peak is `overlap` row spacings
// high. The first group is the TOP row; ridges are listed in drawing order, so a
// lower ridge paints over the one above. `each` (opt-in) scales every ridge to its OWN
// peak instead, which is then `overlap` rows high. Lazy only (the Stat Stage).

export type RidgeBw = "scott" | "silverman" | number;

export const RIDGE_PAD = 0.05;
export const RIDGE_FILL_ALPHA = 0.7;
/** The outline an opt-in `outline` strokes over each ridge along its open path base, curve, base (`RIDGE_OUTLINE_COLOR` in `calc/statplots_ridge_style.py`). */
export const RIDGE_OUTLINE_COLOR = "#000000";

export interface RidgelineWire {
  bw: RidgeBw;
  domain: [number, number];
  d_max: number;
  groups: { n: number; x: number[]; density: number[]; bandwidth: number }[];
}
export interface RidgelineGeometry {
  domain: [number, number];
  y_domain: [number, number];
  baselines: number[];
  ridges: { base: number; fill: [number, number][]; line: [number, number][] }[];
}

/** The value window: the data's domain with either end replaced by the opt-in limit, never cutting the vertices or
 *  rescaling a density (the densities are those of the full grid). Throws when the window has no width. */
export function ridgeWindow(domain: [number, number], xMin?: number, xMax?: number): [number, number] {
  const lo = xMin ?? domain[0];
  const hi = xMax ?? domain[1];
  if (!(lo < hi)) throw new Error(`the value axis window ${lo} to ${hi} has no width: change the limits`);
  return [lo, hi];
}

/** `sharedMax` (opt-in): the tallest density over every panel of a grid, replacing this panel's own. `xMin` / `xMax`
 *  (opt-in): the value-axis window (`ridgeWindow`). */
export function ridgelineGeometry(r: RidgelineWire, overlap: number, each = false, sharedMax?: number, xMin?: number, xMax?: number): RidgelineGeometry {
  const top = sharedMax != null && !each ? sharedMax : r.d_max;
  const n = r.groups.length;
  const ridges = r.groups.map((g, k) => {
    const base = n - 1 - k;
    const scale = overlap / (each ? Math.max(...g.density) : top);
    const line = g.x.map((x, i): [number, number] => [x, base + g.density[i] * scale]);
    const fill: [number, number][] = [[line[0][0], base], ...line, [line[line.length - 1][0], base]];
    return { base, fill, line };
  });
  return {
    domain: ridgeWindow(r.domain, xMin, xMax),
    y_domain: [-RIDGE_PAD, n - 1 + overlap + RIDGE_PAD],
    baselines: ridges.map((g) => g.base),
    ridges,
  };
}
