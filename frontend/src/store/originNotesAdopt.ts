// An Origin project's notes windows (`metadata.origin_notes`, {window name: text}) become editable notes of the project's Notes
// group on import, marked with their source (lib/projectNotes.ts). The imported text stays in the dataset's metadata untouched.
// This eager half only asks "did a just-imported dataset bring notes?"; the reading and adopting load lazily
// (store/originNotesRun.ts) and only then.

import { runLazy } from "../lib/runLazy";
import type { Dataset } from "../lib/types";

/** Pass `ids` through, adopting the notes of those datasets on the side. */
export function adoptingNotes(get: () => { datasets: readonly Dataset[] }, ids: string[]): string[] {
  if (get().datasets.some((d) => ids.includes(d.id) && (d.data.metadata as { origin_notes?: unknown } | undefined)?.origin_notes)) {
    void runLazy("Adding the Origin notes…", () => import("./originNotesRun")).then((m) => m.adoptNotesOf(get().datasets, ids));
  }
  return ids;
}
