// "Delete permanently" takes the purged items out of undo history too, so Ctrl+Z cannot bring back what the confirm
// said was gone: the sheets, the workbooks they leave empty, and the folders, figures, pages, reports and results.
// Lazy, with the delete path (lib/datasetRemoval.ts).

import type { HistoryEntry } from "./history";
import { rewritten } from "./historyNav";
import { scrubDatasetsFromHistory } from "./removeDatasets";
import { trashEntryId, type TrashEntry } from "./trash";
import type { AppState } from "./useApp";

export function scrubPurgedFromHistory(s: AppState, entries: readonly TrashEntry[]): Pick<AppState, "history" | "future"> {
  const sheets = entries.flatMap((e) => (e.kind === "dataset" ? [e.dataset.id] : []));
  const scrubbed = sheets.length ? scrubDatasetsFromHistory(s, sheets) : { history: s.history, future: s.future };
  const gone = new Set<string>();
  const books = new Set<string>();
  /** Where a purged folder's members go in a snapshot: where its delete sent them. */
  const moved = new Map<string, string | undefined>();
  for (const e of entries) {
    if (e.kind === "editableFigure") gone.add(`editableFigures:${e.document.id}`);
    else if (e.kind === "figureDoc") gone.add(`figureDocs:${e.doc.id}`);
    else if (e.kind === "page") gone.add(`pages:${e.page.id}`);
    else if (e.kind === "report") gone.add(`reports:${e.report.id}`);
    else if (e.kind === "analysisResult") gone.add(`analysisResults:${e.result.id}`);
    else if (e.kind === "folder") {
      for (const f of e.folders) moved.set(f.id, e.dest);
      for (const b of e.books?.list ?? []) books.add(b.id);
    }
  }
  const purged = new Set(entries.map(trashEntryId));
  const liveBooks = new Set(s.workbooks.map((w) => w.id));
  const keep = <T extends { id: string }>(list: T[], kind: string): T[] => list.filter((x) => !gone.has(`${kind}:${x.id}`));
  const rehome = <T extends { folderId?: string }>(x: T): T => (x.folderId && moved.has(x.folderId) ? { ...x, folderId: moved.get(x.folderId) } : x);
  const scrub = (stack: HistoryEntry[], before: HistoryEntry[]): HistoryEntry[] =>
    stack.map((h, i) => {
      const snap = h.snapshot;
      const had = new Set(before[i].snapshot.datasets.map((d) => d.workbookId));
      const has = new Set(snap.datasets.map((d) => d.workbookId));
      const empty = (id: string): boolean => !liveBooks.has(id) && !has.has(id) && (had.has(id) || books.has(id));
      // Built on the step's OWN properties, so the getter a restore step keeps on `trash` stays a getter.
      const own = Object.getOwnPropertyDescriptors(before[i].snapshot) as PropertyDescriptorMap;
      const held = (own.trash as { get?: (this: void) => TrashEntry[] } | undefined)?.get;
      if (held) own.trash = { enumerable: true, configurable: true, get: () => held().filter((e) => !purged.has(trashEntryId(e))) };
      const next = {
        ...Object.fromEntries(Object.entries(snap).filter(([key]) => key !== "trash")),
        datasets: snap.datasets.map(rehome),
        workbooks: snap.workbooks.filter((w) => !empty(w.id)).map(rehome),
        folders: snap.folders
          .filter((f) => !moved.has(f.id))
          .map((f) => (f.parentId && moved.has(f.parentId) ? { ...f, parentId: moved.get(f.parentId) ?? null } : f)),
        editableFigures: keep(snap.editableFigures, "editableFigures"),
        figureDocs: keep(snap.figureDocs, "figureDocs"),
        pages: keep(snap.pages, "pages"),
        reports: keep(snap.reports, "reports"),
        analysisResults: keep(snap.analysisResults, "analysisResults"),
      };
      return { ...h, snapshot: rewritten(snap, Object.defineProperties({}, { ...own, ...Object.getOwnPropertyDescriptors(next) }) as typeof snap) };
    });
  return { history: scrub(scrubbed.history, s.history), future: scrub(scrubbed.future, s.future) };
}
