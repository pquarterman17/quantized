// A plot recipe whose facet is a CSV TEXT column (key = TEXT_FACET_BASE + sidecar position, lib/textFacet.ts).
// The key is a position on the sheet it was saved from, so the recipe records the column's NAME (the signature
// entry's label) and applying it to another sheet finds the text column of that name there, or refuses with the
// reason. It never reuses the number: another sheet's column at that position is a different column.

import { textColumnEntries } from "./originTextColumnCells";
import type { RecipeSignatureEntry } from "./plotRecipeSchema";
import { TEXT_FACET_BASE } from "./textFacet";
import type { DataStruct } from "./types";

/** The name of the text column behind facet key `key` of `data` (null: not a text facet key, or no such column). */
export function textFacetName(data: DataStruct, key: number): string | null {
  return key >= TEXT_FACET_BASE ? textColumnEntries(data)[key - TEXT_FACET_BASE]?.[0] ?? null : null;
}

/** Whether a signature entry is a text-column facet (its recorded position is a text facet key). */
export const isTextFacetEntry = (entry: RecipeSignatureEntry): boolean =>
  entry.role === "facet" && (entry.position ?? 0) >= TEXT_FACET_BASE;

/** The facet key of the text column `entry` names on `data`, or why there is none. An exact name wins; otherwise a
 *  case / whitespace-insensitive match must be unique. */
export function resolveTextFacet(data: DataStruct, entry: RecipeSignatureEntry): { key: number } | { reason: string } {
  const names = textColumnEntries(data).map(([name]) => name);
  const fold = (s: string): string => s.trim().toLowerCase();
  for (const same of [(n: string) => n === entry.label, (n: string) => fold(n) === fold(entry.label)]) {
    const hits = names.flatMap((n, i) => (same(n) ? [i] : []));
    if (hits.length === 1) return { key: TEXT_FACET_BASE + hits[0] };
    if (hits.length > 1) return { reason: `this sheet has ${hits.length} text columns matching "${entry.label}"` };
  }
  return { reason: `this sheet has no text column named "${entry.label}"` };
}
