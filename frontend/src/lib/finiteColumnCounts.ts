/** `finitePairCount(x, column c)` for every column in `columns`, in one pass
 *  over the rows and without copying a column out (a 1M-row sheet re-runs this
 *  on every edit). `xs` is null when the x column is `values[row][xKey]`. */
export function finiteColumnCounts(
  xs: readonly number[] | null,
  xKey: number,
  values: readonly (readonly number[])[],
  columns: readonly number[],
): number[] {
  const counts = columns.map(() => 0);
  const n = xs ? Math.min(xs.length, values.length) : values.length;
  for (let i = 0; i < n; i++) {
    const row = values[i];
    if (!Number.isFinite(xs ? xs[i] : row[xKey])) continue;
    for (let k = 0; k < columns.length; k++) if (Number.isFinite(row[columns[k]])) counts[k]++;
  }
  return counts;
}
