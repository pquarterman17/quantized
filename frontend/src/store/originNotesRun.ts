// The lazy half of adopting an Origin project's notes (store/originNotesAdopt.ts).

import type { Dataset } from "../lib/types";
import { adoptOriginNotes } from "./projectNotesRun";
import { useApp } from "./useApp";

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

/** Only while one of the imported datasets is still in the project: an Undo before this chunk loaded must not leave notes behind. */
export function adoptNotesOf(datasets: readonly Dataset[], ids: readonly string[]): number {
  if (!useApp.getState().datasets.some((d) => ids.includes(d.id))) return 0;
  return adoptOriginNotes(originNotesOf(datasets, ids));
}
