// Searching the fit-model picker: name, category, formula text and aliases.
// Every typed word must match somewhere. Matches are ordered by how well the
// NAME matches, and each category keeps one heading.

import { fitModelAliases } from "./fitModelAliases";
import type { ModelGroup, ModelOption } from "./fitModelCatalog";

const lower = (s: string) => s.toLowerCase().trim();
const tight = (s: string) => s.replace(/\s+/g, "");

/** Higher is better; 0 = no match. */
export function modelScore(o: ModelOption, group: string, query: string): number {
  const q = lower(query).replace(/\s+/g, " ");
  const name = lower(o.value.replace(/^custom:/, ""));
  const label = lower(o.label);
  const alias = fitModelAliases(o.value).toLowerCase();
  if (name === q) return 6;
  if (name.startsWith(q)) return 5;
  const words = q.split(" ");
  const inName = `${name} ${label}`;
  if (words.every((w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(inName))) return 4;
  if (words.every((w) => alias.includes(w))) return 3;
  if (words.every((w) => inName.includes(w))) return 2;
  const rest = `${inName} ${alias} ${lower(group)} ${lower(o.formula ?? "")}`;
  if (words.every((w) => rest.includes(w))) return 1;
  // Formula text typed without the spaces it is printed with.
  return tight(lower(o.formula ?? "")).includes(tight(q)) ? 1 : 0;
}

/** `groups` cut to the matches of `query`, best first within and between groups. */
export function searchModels(groups: readonly ModelGroup[], query: string): ModelGroup[] {
  if (lower(query) === "") return [...groups];
  return groups
    .map((g) => {
      const scored = g.options
        .map((o) => ({ o, s: modelScore(o, g.group, query) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s);
      return { group: g.group, best: scored[0]?.s ?? 0, options: scored.map((x) => x.o) };
    })
    .filter((g) => g.options.length > 0)
    .sort((a, b) => b.best - a.best)
    .map(({ group, options }) => ({ group, options }));
}
