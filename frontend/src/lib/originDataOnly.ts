// Origin "data only" books (ledger F-914, owner decision 2026-12-11). A graph can plot a dataset whose
// book was deleted or renamed in Origin (a "loose" dataset). The importer keeps such a dataset, and only
// that, in a book flagged `metadata.origin_data_only` so the figure can bind to it. The flag is the whole
// contract: it round-trips through .dwk inside the book's metadata (no schema change), and
//   - HIDDEN: the Library leaves the book out of its tree unless "Show hidden data" is on
//     (`withoutHiddenData`; the figures that plot it stay where they were);
//   - READ-ONLY: the import sets the existing sheet protection on its sheets (`protectedSheet`,
//     lib/sheetProtection.ts), so every edit path refuses with that notice.
// Derived and pure: nothing here is stored besides the flag and `protectedSheet`.

import type { LibraryHierarchy, LibraryNode, LibraryNodeKey } from "./libraryHierarchy";
import type { Dataset } from "./types";
import type { WorkbookNode } from "./workbooks";

export const isDataOnlyMeta = (meta: unknown): boolean =>
  (meta as Record<string, unknown> | null | undefined)?.origin_data_only === true;

/** Workbooks whose every sheet is a data-only book (a mixed book is real content and stays shown). */
export function dataOnlyWorkbookIds(workbooks: readonly WorkbookNode[], datasets: readonly Dataset[]): Set<string> {
  const sheets = new Map<string, boolean>();
  for (const d of datasets) if (d.workbookId) sheets.set(d.workbookId, (sheets.get(d.workbookId) ?? true) && isDataOnlyMeta(d.data.metadata));
  return new Set(workbooks.filter((w) => sheets.get(w.id) === true).map((w) => w.id));
}

/** `h` without the given workbooks and their sheets. What else sat inside such a workbook (a figure of
 *  its data) moves up into the place the workbook held, so it never disappears with it. */
export function withoutHiddenData(h: LibraryHierarchy, hidden: ReadonlySet<string>): LibraryHierarchy {
  if (hidden.size === 0) return h;
  const walk = (nodes: readonly LibraryNode[], depth: number, parentKey: LibraryNodeKey | null): LibraryNode[] =>
    nodes.flatMap((n): LibraryNode[] => {
      if (n.kind === "workbook" && hidden.has(n.entityId)) return walk(n.children, depth, parentKey);
      if (n.kind === "worksheet" && n.entity.workbookId && hidden.has(n.entity.workbookId)) return [];
      return [{ ...n, depth, parentKey, children: walk(n.children, depth + 1, n.key) } as LibraryNode];
    });
  const roots = walk(h.roots, 0, null);
  const byKey = new Map<LibraryNodeKey, LibraryNode>();
  const index = (nodes: readonly LibraryNode[]) => nodes.forEach((n) => { byKey.set(n.key, n); index(n.children); });
  index(roots);
  return { roots, byKey, warnings: h.warnings };
}

/** The Library tree with the hidden data-only books left out (what the hierarchy hook applies unless they are shown). */
export const hideDataOnly = (h: LibraryHierarchy, workbooks: readonly WorkbookNode[], datasets: readonly Dataset[]): LibraryHierarchy =>
  withoutHiddenData(h, dataOnlyWorkbookIds(workbooks, datasets));
