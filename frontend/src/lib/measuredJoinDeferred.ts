// The half of `./measuredJoin` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./measuredJoin` re-exports it, so importers name that module.



/** The positions a column leaves `undefined` (`joinFilledRows`): what a figure request names in a curve's `skip_rows`, so the
 *  figure joins the measured points across them (`calc/figure_skip_rows.py`). */
export function joinedPositions(column: ArrayLike<number | null | undefined>): number[] {
  const out: number[] = [];
  for (let j = 0; j < column.length; j++) if (column[j] === undefined) out.push(j);
  return out;
}
