// Dropping worksheet column header(s) between two others (Origin's drag to
// reorder): which order the base columns take. Pure; the caller applies it
// through store/worksheetColumns (moveColumn / reorderColumns, one undo step).

export type DropSide = "before" | "after";

/** The base-column order after moving `moved` next to `target` (`side`):
 *  `perm[k]` is the column that ends up at position `k` (reorderColumns'
 *  convention). The moved columns keep their own relative order. Null when
 *  nothing would change, or when `target` is itself one of the moved columns. */
export function reorderPerm(n: number, moved: readonly number[], target: number, side: DropSide): number[] | null {
  const set = new Set(moved.filter((c) => Number.isInteger(c) && c >= 0 && c < n));
  if (set.size === 0 || set.has(target) || target < 0 || target >= n) return null;
  const mine = [...set].sort((a, b) => a - b);
  const rest = Array.from({ length: n }, (_, c) => c).filter((c) => !set.has(c));
  const at = rest.indexOf(target) + (side === "after" ? 1 : 0);
  const perm = [...rest.slice(0, at), ...mine, ...rest.slice(at)];
  return perm.every((c, k) => c === k) ? null : perm;
}
