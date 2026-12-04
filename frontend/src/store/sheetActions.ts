// The sheets of a workbook: add, duplicate, rename, reorder and delete (plan item 61, W33). LAZY: the sheet tabs, the Library menus
// and the tab menu reach it through `import("../../store/sheetActions")`. A sheet is a worksheet (`Dataset`) whose `workbookId` is the
// book's; the tabs list them in `datasets` order, so "reorder" swaps two sheets of ONE book in that array and touches nothing else.
// Each action is ONE undo step. A book from an Origin import keeps Origin's sheet order and its own tab strip, so every action here
// refuses one with the reason (`sheetRefusal`) rather than add a sheet the strip would not show.

import { cloneDatasetFields } from "./cloneDatasetFields";
import { copyRangesForClone } from "./duplicateNamedRanges";
import { nextDatasetId } from "./idSeq";
import { blankWorksheetData } from "./newWorkbook";
import { useApp } from "./useApp";
import { isOriginBookDataset } from "../lib/grouping";
import { deriveWorkbooks } from "../lib/workbooks";
import { nextWorkbookId } from "./workbookIds";
import type { AppState } from "./useApp";
import type { Dataset } from "../lib/types";

const get = () => useApp.getState();

/** The sheets of `workbookId`, in tab order. */
export const sheetsOf = (workbookId: string | undefined): Dataset[] => (workbookId ? get().datasets.filter((d) => d.workbookId === workbookId) : []);

/** Why `ds` (or its book) cannot take a sheet action, or null. */
export function sheetRefusal(ds: Dataset | undefined): string | null {
  if (!ds) return "no such sheet";
  if (ds.pending) return "its full data has not loaded yet";
  if (isOriginBookDataset(ds) || sheetsOf(ds.workbookId).some(isOriginBookDataset)) return "an Origin book keeps Origin's sheets and their order";
  return null;
}

/** `base`, or `"<book> base"` when another worksheet already has that name (sheet("Name", A) links go by name). */
function freeName(base: string, book: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  const withBook = `${book} ${base}`;
  if (!taken.has(withBook)) return withBook;
  for (let i = 2; ; i++) if (!taken.has(`${withBook} (${i})`)) return `${withBook} (${i})`;
}

/** The book `ds` is in. A lone worksheet that was never wrapped (a new or demo workbook) gets one named after it, the way an import
 *  or a restored sheet does (`deriveWorkbooks`), expanded so the new row is not hidden. Returns the patch to apply with the new sheet. */
export function bookOf(ds: Dataset): { workbookId: string; patch: Partial<AppState>; name: string } {
  const s = get();
  if (ds.workbookId && s.workbooks.some((w) => w.id === ds.workbookId)) {
    return { workbookId: ds.workbookId, patch: {}, name: s.workbooks.find((w) => w.id === ds.workbookId)!.name };
  }
  const derived = deriveWorkbooks([ds], s.folders, nextWorkbookId);
  const workbookId = derived.membership[ds.id];
  return {
    workbookId, name: derived.workbooks[0]?.name ?? ds.name,
    patch: {
      workbooks: [...s.workbooks, ...derived.workbooks],
      expandedWorkbookIds: [...new Set([...s.expandedWorkbookIds, ...derived.workbooks.map((w) => w.id)])],
      datasets: s.datasets.map((d) => (d.id === ds.id ? { ...d, workbookId } : d)),
    },
  };
}

function show(id: string): void {
  useApp.setState({ worksheetId: id, selectedIds: [id], librarySelection: null });
}

/** Insert `sheet` right after the last sheet of its book. */
export function insertAfterBook(datasets: Dataset[], workbookId: string, sheet: Dataset): Dataset[] {
  let at = -1;
  datasets.forEach((d, i) => { if (d.workbookId === workbookId) at = i; });
  const next = [...datasets];
  next.splice(at + 1, 0, sheet);
  return next;
}

/** A blank sheet at the end of the book of worksheet `fromId`; the worksheet view shows it. Returns its id. */
export function addSheet(fromId: string): string | null {
  const s = get();
  const from = s.datasets.find((d) => d.id === fromId);
  const why = sheetRefusal(from);
  if (why || !from) { s.setStatus(`can't add a sheet: ${why}`, "warn"); return null; }
  const book = bookOf(from);
  const names = new Set(s.datasets.map((d) => d.name));
  const n = Math.max(sheetsOf(book.workbookId).length, 1) + 1;
  const id = nextDatasetId();
  const sheet: Dataset = { id, name: freeName(`Sheet${n}`, book.name, names), data: blankWorksheetData(), workbookId: book.workbookId, ...(from.folderId ? { folderId: from.folderId } : {}) };
  s.recordHistory("add sheet");
  useApp.setState({ ...book.patch, datasets: insertAfterBook((book.patch.datasets as Dataset[] | undefined) ?? s.datasets, book.workbookId, sheet) });
  show(id);
  return id;
}

/** A copy of sheet `id` in the same book, right after it. Its data and column settings come along, its fit and plot do not. */
export function duplicateSheet(id: string): string | null {
  const s = get();
  const src = s.datasets.find((d) => d.id === id);
  const why = sheetRefusal(src);
  if (why || !src) { s.setStatus(`can't duplicate the sheet: ${why}`, "warn"); return null; }
  const book = bookOf(src);
  const copy: Dataset = {
    ...cloneDatasetFields(src, nextDatasetId(), freeName(`${src.name} copy`, book.name, new Set(s.datasets.map((d) => d.name)))),
    workbookId: book.workbookId, ...(src.folderId ? { folderId: src.folderId } : {}),
  };
  const copied = copyRangesForClone(s.namedRanges, src, copy, [...s.datasets, copy], copy.formulas);
  copy.formulas = copied.formulas ?? copy.formulas;
  s.recordHistory("duplicate sheet");
  const datasets = [...((book.patch.datasets as Dataset[] | undefined) ?? s.datasets)];
  datasets.splice(datasets.findIndex((d) => d.id === id) + 1, 0, copy);
  useApp.setState({ ...book.patch, datasets, ...copied.patch });
  show(copy.id);
  return copy.id;
}

/** Rename sheet `id`; a spreadsheet's own sheet name (`metadata.sheet_name`, what its tab shows) follows. */
export function renameSheet(id: string, name: string): void {
  const s = get();
  const before = s.datasets.find((d) => d.id === id);
  const next = name.trim();
  if (!before || !next || next === before.name || sheetRefusal(before)) return;
  s.renameDataset(id, next); // refuses a protected sheet or a name its links could not show, with its own status
  const after = get().datasets.find((d) => d.id === id);
  const meta = after?.data.metadata as Record<string, unknown> | undefined;
  if (after && after.name === next && typeof meta?.sheet_name === "string") {
    useApp.setState({ datasets: get().datasets.map((d) => (d.id === id ? { ...d, data: { ...d.data, metadata: { ...meta, sheet_name: next } } } : d)) });
  }
}

/** Move sheet `id` one place left (-1) or right (1) among its book's sheets. */
export function moveSheet(id: string, dir: -1 | 1): void {
  const s = get();
  const ds = s.datasets.find((d) => d.id === id);
  if (!ds || sheetRefusal(ds)) return;
  const sheets = sheetsOf(ds.workbookId);
  const from = sheets.findIndex((d) => d.id === id);
  const other = sheets[from + dir];
  if (!other) return;
  s.recordHistory("move sheet");
  const i = s.datasets.findIndex((d) => d.id === id);
  const j = s.datasets.findIndex((d) => d.id === other.id);
  const datasets = [...s.datasets];
  [datasets[i], datasets[j]] = [datasets[j], datasets[i]];
  useApp.setState({ datasets });
}

/** Delete sheet `id` to the Trash (undo and Trash bring it back). A book's last sheet is refused: delete the workbook instead. */
export function deleteSheet(id: string): void {
  const s = get();
  const ds = s.datasets.find((d) => d.id === id);
  if (!ds) return;
  const why = sheetRefusal(ds) ?? (sheetsOf(ds.workbookId).length < 2 ? "it is the last sheet: delete the workbook instead" : null);
  if (why) { s.setStatus(`can't delete the sheet: ${why}`, "warn"); return; }
  const rest = sheetsOf(ds.workbookId).filter((d) => d.id !== id);
  s.removeDatasets([id]);
  if (get().worksheetId === id) show(rest[0].id);
}
