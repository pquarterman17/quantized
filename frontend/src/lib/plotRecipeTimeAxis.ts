// A recipe's X entry may name the dataset's TIME axis rather than a column: XRD, field sweeps and most instrument
// files keep their X in `DataStruct.time`, described by `metadata.x_column_name` / `x_column_long` / `x_column_unit`,
// so it never appears in `labels`. An older (v1) recipe names that X by its label ("2-Theta"), and matching only
// `labels` left it unmatched on every such file. The time axis is a candidate for an X entry, by the same exact-then-
// folded-then-alias tiers a column gets. A match binds the X to the time axis (`xKey: null`).

import { normalizeLabel } from "./quickPlotTemplates";
import type { RecipeSignatureEntry } from "./plotRecipeSchema";
import type { Dataset } from "./types";

/** The names the dataset's time axis answers to (short name first, then the long one), empties dropped. */
export function timeAxisNames(data: Dataset["data"]): string[] {
  const md = data.metadata ?? {};
  return [md["x_column_name"], md["x_column_long"]].flatMap((v) => (typeof v === "string" && v.trim() !== "" ? [v] : []));
}

/** True when `entry` (an X role) names `data`'s time axis. A recorded unit that the axis contradicts is not a match
 *  (the unit trap `resolveRecipe` applies to columns); `unitChanged` reports that case so the caller can say so. */
export function matchesTimeAxis(data: Dataset["data"], entry: RecipeSignatureEntry): { match: boolean; unitChanged: string | null } {
  if (entry.role !== "x") return { match: false, unitChanged: null };
  const names = timeAxisNames(data);
  const wanted = normalizeLabel(entry.label);
  const aliases = new Set(entry.aliases.map(normalizeLabel));
  const hit = names.some((n) => n === entry.label) || names.some((n) => normalizeLabel(n) === wanted) || names.some((n) => aliases.has(normalizeLabel(n)));
  if (!hit) return { match: false, unitChanged: null };
  const unit = data.metadata?.["x_column_unit"];
  const have = typeof unit === "string" ? unit : "";
  if (entry.unit && have !== entry.unit) return { match: false, unitChanged: have };
  return { match: true, unitChanged: null };
}
