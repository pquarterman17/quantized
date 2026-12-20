// Which fit a results table belongs to when the layer does not say (a file saved before layers carried an `owner`). The table is a
// snapshot of one fit's parameters, so a saved fit on the plot "produces" it when printing that fit's values the way the table does
// (lib/fitTableLayer.valueWithError) gives the table's Value cells. Exactly one such fit: that is the owner. None, or more than one
// (two datasets fitted to the same numbers): the owner is unknown, and a view that needs it leaves the table out and says so. Pure.

import type { GraphLayer, TableOwner } from "./graphLayersSanitize";
import { valueWithError } from "./fitTableLayer";
import type { Dataset } from "./types";

/** The Value cells (first column after the name) of a single-fit table's parameter rows, or null when it is no such table. */
function printedValues(rows: readonly (readonly string[])[]): string[] | null {
  const head = rows[0];
  if (!head || head[0] !== "Parameter" || head[1] !== "Value") return null;
  const out: string[] = [];
  for (const r of rows.slice(1)) {
    if (/^(R²|Reduced χ²|χ²|N)$/.test(r[0] ?? "")) break; // the statistics rows follow the parameters
    out.push(r[1] ?? "");
  }
  return out;
}

export function inferTableOwner(layer: GraphLayer, datasets: readonly Dataset[]): TableOwner | undefined {
  if (layer.kind !== "table") return undefined;
  const printed = printedValues(layer.rows);
  if (!printed || printed.length === 0) return undefined;
  const hits: TableOwner[] = [];
  for (const d of datasets) {
    const f = d.fitSpec;
    if (!f || typeof f.yKey !== "number" || f.yKey < 0 || !Array.isArray(f.params) || f.params.length !== printed.length) continue;
    const same = f.params.every((p, i) => valueWithError(p, f.errors?.[i] ?? null) === printed[i]);
    if (same) hits.push({ datasetId: d.id, yKey: f.yKey });
  }
  return hits.length === 1 ? hits[0] : undefined;
}
