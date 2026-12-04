// An Origin project's notes windows (`metadata.origin_notes`, {window name: text}) become editable notes of the project's Notes
// group on import, marked with their source (lib/projectNotes.ts). The imported text stays in the dataset's metadata untouched.
// The adopting action loads lazily and only when a just-imported dataset actually carries notes.

import { runLazy } from "../lib/runLazy";
import type { Dataset } from "../lib/types";

const isTextMap = (v: unknown): v is Record<string, string> =>
  typeof v === "object" && v !== null && !Array.isArray(v) && Object.values(v).every((t) => typeof t === "string");

/** The notes the datasets `ids` brought, merged by window name (first one wins). */
export function originNotesOf(datasets: readonly Dataset[], ids: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  const wanted = new Set(ids);
  for (const d of datasets) {
    const notes = wanted.has(d.id) ? (d.data.metadata as Record<string, unknown> | undefined)?.origin_notes : undefined;
    if (isTextMap(notes)) for (const [w, t] of Object.entries(notes)) if (t.trim() && !(w in out)) out[w] = t;
  }
  return out;
}

/** Pass `ids` through, adopting the notes of those datasets on the side. */
export function adoptingNotes(get: () => { datasets: readonly Dataset[] }, ids: string[]): string[] {
  const notes = originNotesOf(get().datasets, ids);
  if (Object.keys(notes).length > 0) void runLazy("Adding the Origin notes…", () => import("./projectNotesRun")).then((m) => m.adoptOriginNotes(notes));
  return ids;
}
