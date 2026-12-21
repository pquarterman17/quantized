// The shared X title of a graph that overlays sheets with different X columns. Split out of `sharedAxisTitle.ts`: only lazy modules call it.

import { MAX_LIST_CHARS, MAX_NAMES } from "./sharedAxisTitle";

/** The ONE X title of a graph that overlays sheets with different X columns: `[name, unit]` of each. The same quantity and unit twice
 *  reads once; one shared unit gives one title with it ("Temperature, T" in K); otherwise (units differ) each "name (unit)" joined
 *  with " / ", duplicates dropped. Names are listed while there are at most `MAX_NAMES` or the list fits `MAX_LIST_CHARS`, else
 *  counted ("5 columns"); never an ellipsis. Mirrors `quantityText` of the Y title. */
export function overlayXTitle(pairs: readonly (readonly [string, string])[]): [string, string] {
  const all = [...new Map(pairs.map(([n, u]) => [`${n}\0${u}`, [n, u] as const])).values()];
  const list = (xs: string[]) => {
    const joined = xs.join(", ");
    return xs.length <= MAX_NAMES || joined.length <= MAX_LIST_CHARS ? joined : `${xs.length} columns`;
  };
  if (new Set(all.map((p) => p[1])).size > 1) {
    const each = all.map(([n, u]) => (u ? `${n} (${u})` : n));
    const joined = each.join(" / ");
    return [each.length <= MAX_NAMES || joined.length <= MAX_LIST_CHARS ? joined : `${each.length} columns`, ""];
  }
  return [list([...new Set(all.map((p) => p[0]))]), all[0]?.[1] ?? ""];
}
