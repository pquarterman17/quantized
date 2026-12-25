// Which file a problems-card row is about, and taking it off the card once that
// file has imported. Apart from lib/importProblems.ts (which reports failures)
// so an import that succeeds never depends on the reporting chunk.

import { useImportSurfaces } from "./importSurfaces";

/** Identity of an import item: an uploaded File, or a desktop path. */
export const problemKey = (item: unknown): string =>
  item instanceof File ? `file:${item.name}|${item.size}|${item.lastModified}` : `path:${String(item)}`;

/** `item` has imported: drop its row. */
export function dropImportProblem(item: unknown): void {
  const key = problemKey(item);
  const name = item instanceof File ? item.name : null;
  useImportSurfaces.setState((s) => ({
    // A desktop path's failure answered with a picked file matches by name.
    problems: s.problems.filter((p) => p.key !== key && !(name !== null && !p.file && p.name === name)),
  }));
}
