// A Pareto of a sheet that is already tallied. Counting rows is the Pareto's default, but when every category appears exactly once
// (a Defect / Count sheet) every bar would be 1 and the chart says nothing: the sheet's own numbers are the totals. So an UNSET
// "bars" pick (`StatPicks.paretoSum` absent) reads as "Sum of" the value column then, and the stage's note says what it summed and
// offers "Count rows" back. A pick the user made (either way, saved with the plot) always wins; only the default is smart.
//
// Fail closed: the sum is chosen only when it is safe to draw: at least two categories, none repeated, the value column a number
// column other than the category, and a finite, non-negative value on every row that has a category (a blank or negative cell is not
// a tally, so the rows keep being counted).
import { paretoRows, paretoValueRefusal } from "../../lib/statPareto";
import type { DataStruct } from "../../lib/types";

export function autoParetoSum(data: DataStruct | null, catCol: number | null, valueCol: number): boolean {
  if (!data || catCol == null || valueCol === catCol || paretoValueRefusal(data, valueCol, "") !== null) return false;
  const { labels } = paretoRows(data, catCol, null);
  // levels-allowlist: the drawn bar labels (`paretoRows`), already resolved to text, checked for a repeat; not a column's levels
  if (labels.length < 2 || new Set(labels).size !== labels.length) return false;
  const { values } = paretoRows(data, catCol, valueCol);
  return !!values && values.every((v) => Number.isFinite(v) && v >= 0);
}
