// The density and violin strips of a marginal plot (plan item 53, S51): a Gaussian kernel density of one axis's values, drawn beside the
// scatter as a filled curve (`density`) or mirrored about the strip's centre line (`violin`). Scott's rule (bandwidth n^(-1/5) x the sample
// SD) on 96 points over the data plus two bandwidths either side, as scipy's `gaussian_kde`. The export's twin is
// `calc/statplots_marginal_kde.py`; `tests/fixtures/wire/stat_marginal_kde.json` pins both against scipy. Pure.

const N_POINTS = 96;
const CUT = 2;
/** The tallest density reaches this much of the strip (a histogram's tallest bar likewise); a violin's half-width is this of its slot. */
export const DENSITY_PEAK = 0.9;
export const VIOLIN_HALF = 0.45;

/** `[grid, density]` of the finite `values`, or null below two values or for a constant column. */
export function kdeCurve(values: readonly number[]): [number[], number[]] | null {
  const v = values.filter(Number.isFinite);
  const n = v.length;
  if (n < 2) return null;
  const mean = v.reduce((s, x) => s + x, 0) / n;
  const sd = Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1));
  if (sd === 0) return null;
  const bw = n ** -0.2 * sd;
  let lo = Infinity;
  let hi = -Infinity;
  for (const x of v) {
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  lo -= CUT * bw;
  hi += CUT * bw;
  const grid = Array.from({ length: N_POINTS }, (_, i) => lo + ((hi - lo) * i) / (N_POINTS - 1));
  const norm = n * bw * Math.sqrt(2 * Math.PI);
  return [grid, grid.map((g) => v.reduce((s, x) => s + Math.exp(-0.5 * ((g - x) / bw) ** 2), 0) / norm)];
}

/** The tallest density of `values` (0 when there is none): what a group split shares between its strips. */
export const kdePeak = (values: readonly number[]): number => Math.max(0, ...(kdeCurve(values)?.[1] ?? []));

/** The strip polygon `[along, across]` of a `density` or `violin` strip (empty with no density). `peak` is the tallest density of the strips
 *  drawn together (a group split shares it); undefined: this column's own. */
export function kdePolygon(kind: "density" | "violin", values: readonly number[], slot = 0, slots = 1, peak?: number): [number, number][] {
  const curve = kdeCurve(values);
  if (!curve) return [];
  const [grid, dens] = curve;
  const top = (peak ?? Math.max(...dens)) || 1;
  if (kind === "density") {
    const rim = grid.map((a, i): [number, number] => [a, (DENSITY_PEAK * dens[i]) / top]);
    return [[grid[0], 0], ...rim, [grid[grid.length - 1], 0]];
  }
  const centre = (slot + 0.5) / slots;
  const half = VIOLIN_HALF / slots;
  const lower = grid.map((a, i): [number, number] => [a, centre - (half * dens[i]) / top]);
  const upper = grid.map((a, i): [number, number] => [a, centre + (half * dens[i]) / top]).reverse();
  return [...lower, ...upper];
}
