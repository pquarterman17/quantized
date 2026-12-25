// What the two import surfaces show (plan 6.4): the paste preview that is
// waiting for an answer, and the files that could not be imported. Eager and
// tiny on purpose: AppOverlayPanels only needs to know whether to mount them;
// everything that fills or draws them is in lazy chunks. Taking an imported
// file off the card is here too, so an import that succeeds never depends on
// the reporting chunk (lib/importProblems.ts).

import { create } from "zustand";

export type PasteAnswer = "import" | "cancel" | "options";

export interface PasteAsk {
  rowCount: number;
  columns: { name: string; unit: string }[];
  /** The first rows, already as text. */
  rows: string[][];
  delimiter: string;
  decimal: string;
  header: string;
  notes: string[];
  answer: (a: PasteAnswer) => void;
}

export interface ImportProblem {
  /** Which file: two files of one name stay two problems. */
  key: string;
  name: string;
  headline: string;
  technical: string;
  /** The upload itself; absent for a desktop path import. */
  file?: File;
  /** What "Try as text" found, when it could not import the file either. */
  note?: string;
}

interface ImportSurfacesState {
  paste: PasteAsk | null;
  problems: ImportProblem[];
  /** "Imported 2 of 5 files." for the latest batch that had failures. */
  landed: string;
}

export const useImportSurfaces = /* @__PURE__ */ create<ImportSurfacesState>(() => ({ paste: null, problems: [], landed: "" }));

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
