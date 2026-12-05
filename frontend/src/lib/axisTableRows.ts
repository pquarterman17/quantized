// The names of the group table's rows and the reading of a saved choice of them (plan item 53, S57). Its own tiny module because the
// saved-view reader needs it at start-up, while the table's numbers and layout (`axisTable.ts`) load with the statistics stage only.

export const TABLE_ROWS = ["n", "mean", "sd", "se", "median"] as const;
export type TableRow = (typeof TABLE_ROWS)[number];

/** The rows a saved choice names: known names only, each once, in the table's own order. */
export function cleanTableRows(v: unknown): TableRow[] {
  const asked = new Set(Array.isArray(v) ? v : []);
  return TABLE_ROWS.filter((r) => asked.has(r));
}
