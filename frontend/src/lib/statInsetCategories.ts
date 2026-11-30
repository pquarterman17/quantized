// A category plot's inset windows a contiguous run of CATEGORIES as well as values. The export axes
// put category `k` of a box or violin plot at x = k + 1 (domain [0.5, n + 0.5]) and of a bar plot at
// x = k (domain [-0.5, n - 0.5]), so a run of whole categories is a window whose two ends sit on the
// domain's category edges (`domain[0] + j`). That is the whole rule: a window that cuts a category,
// or leaves the plot, is refused, on screen (`statInsetWire`) and by the route
// (`calc.statplots_inset.category_window_refusal`, the same words). `tests/fixtures/wire/stat_inset.json`
// pins both. Pure; imported only by the Stat Stage chunk.

export const CATEGORY_INSET_MODES = ["box", "violin", "bar"] as const;
export const isCategoryMode = (mode: string): boolean => (CATEGORY_INSET_MODES as readonly string[]).includes(mode);

export const CATEGORY_WINDOW_REFUSAL =
  "An inset on a category plot windows whole categories: its x range must run from one category's edge to another's, inside the plot.";

const EDGE = 1e-6; // an edge is an integer step from the domain's start, to float noise

/** The first category and the end (exclusive) of the run a window covers, or null when it is no run of whole categories. */
export function categoryRun(x: readonly number[], domainX: readonly number[]): [number, number] | null {
  const n = domainX[1] - domainX[0];
  const j0 = x[0] - domainX[0];
  const j1 = x[1] - domainX[0];
  const whole = (v: number) => Number.isFinite(v) && Math.abs(v - Math.round(v)) <= EDGE;
  if (!whole(n) || !whole(j0) || !whole(j1)) return null;
  const [a, b, count] = [Math.round(j0), Math.round(j1), Math.round(n)];
  return count >= 1 && a >= 0 && b > a && b <= count ? [a, b] : null;
}

/** WHY this window is no run of whole categories (null: it is). The one predicate behind `statInsetRefusal`. */
export function categoryWindowRefusal(mode: string, x: readonly number[], domainX: readonly number[]): string | null {
  return !isCategoryMode(mode) || categoryRun(x, domainX) ? null : CATEGORY_WINDOW_REFUSAL;
}

/** `x` widened to the nearest category edges inside the domain (at least one category). */
export function snapToCategories(x: readonly number[], domainX: readonly number[]): [number, number] {
  const n = Math.max(1, Math.round(domainX[1] - domainX[0]));
  const j0 = Math.min(n - 1, Math.max(0, Math.floor(x[0] - domainX[0] + EDGE)));
  const j1 = Math.min(n, Math.max(j0 + 1, Math.ceil(x[1] - domainX[0] - EDGE)));
  return [domainX[0] + j0, domainX[0] + j1];
}
