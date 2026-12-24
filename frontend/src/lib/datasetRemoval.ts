// The ONE Library delete path (GUI_REDESIGN_PLAN 3.5): 1 or N items, by the Delete key, a row menu or the
// selection bar. The items go to the Trash at once, a toast offers Undo (one undo step), and the user is asked
// first only with Preferences "Confirm before deleting" on, once, whatever the count. "Delete permanently" exists
// only in the Trash (purgeForever). Sheets that depend on a deleted one stay and go stale, as before.
// Lazy: only lazy surfaces (Library rows and menus, the Delete key's resolver) reach it.

import "../store/moreActionsWarm"; // report / figure removes are lazy: in before the toast reads the history
import { askParams } from "../components/overlays/ParamDialog";
import { computeDependencyImpact, formatDependencyImpact, hasDependencyImpact } from "./dependencyImpact";
import { subtreeIds } from "./foldertree";
import { pagesReferencingFigure } from "./pageDocumentActions";
import { plural } from "./plural";
import { refuseProtected } from "./sheetProtection";
import { toast } from "../store/toasts";
import { withAnalysisResultActions } from "../store/analysisResultLazy";
import { removeDatasetsPruningCollapsed, removeToTrash } from "../store/collapsedWorkbookActions";
import { scrubDatasetsFromHistory } from "../store/removeDatasets";
import { takeTrashNotice, trashEntryId, type TrashEntry } from "../store/trash";
import { captureFolderDeletion } from "../store/folderDelete";
import { folderBooks } from "../store/trashEverything";
import { asOneEditStep } from "../store/undoStep";
import { useApp } from "../store/useApp";
import { workbookDeleteBlockers } from "../store/workbookActions";

export type ArtifactKind = "analysis-result" | "editable-figure" | "publication-figure" | "page" | "report";

export type LibraryDeleteItem =
  | { kind: "datasets"; ids: readonly string[] }
  | { kind: "workbook"; id: string }
  | { kind: "folder"; id: string; withContents?: boolean }
  | { kind: "artifact"; type: ArtifactKind; id: string; name: string };

/** Announce a delete with an Undo (lib/undoToast, loaded on demand). The history entry is captured NOW,
 *  synchronously; one that predates `since` is not this delete's to undo. */
export function toastRemoved(msg: string, since: number | undefined): void {
  const h = useApp.getState().history;
  const t = h.at(-1);
  const top = t && t.seq !== since ? { seq: t.seq, label: t.label, depth: h.length } : undefined;
  const lost = takeTrashNotice();
  if (lost) msg = `${msg}. ${lost}`;
  void import("./undoToast").then((m) => m.toastWithUndo(msg, "info", top), () => toast(msg, "info"));
}

interface Plan {
  /** What the toast names: `Deleted <subject>`. */
  subject: string;
  /** The confirm's title and extra consequence text. */
  title: string;
  warning?: string;
  /** The sheets whose dependents the confirm names. Walked only when the question is asked: with many formula
   *  sheets the walk takes seconds. */
  removes?: readonly string[];
  run: (done: () => void) => void;
}

const impactOf = (ids: readonly string[]): string | undefined => {
  // What the delete leaves behind: a live overlay loses the curve, a derived sheet goes stale.
  const impact = computeDependencyImpact(useApp.getState().datasets, [...ids], { removed: true });
  return hasDependencyImpact(impact) ? formatDependencyImpact(impact) : undefined;
};

function planFor(item: LibraryDeleteItem): Plan | null {
  const s = useApp.getState();
  if (item.kind === "datasets") {
    const live = item.ids.filter((id) => s.datasets.some((d) => d.id === id));
    if (live.length === 0 || refuseProtected(s, live)) return null;
    const subject = live.length === 1 ? s.datasets.find((d) => d.id === live[0])!.name : `${live.length} items`;
    return { subject, title: `Delete ${live.length === 1 ? `"${subject}"` : subject}?`, removes: live, run: (done) => (removeDatasetsPruningCollapsed(live), done()) };
  }
  if (item.kind === "workbook") {
    const book = s.workbooks.find((w) => w.id === item.id);
    const members = s.datasets.filter((d) => d.workbookId === item.id).map((d) => d.id);
    if (!book || workbookDeleteBlockers(s, item.id) != null || refuseProtected(s, members)) return null;
    const sheets = members.length > 1 ? ` Its ${members.length} worksheets go to the Trash with it.` : "";
    return {
      subject: book.name,
      title: `Delete "${book.name}"?`,
      warning: sheets.trim() || undefined,
      removes: members,
      run: (done) => (useApp.getState().deleteWorkbook(item.id), done()),
    };
  }
  if (item.kind === "folder") {
    const folder = s.folders.find((f) => f.id === item.id);
    if (!folder) return null;
    const inside = subtreeIds(s.folders, item.id);
    const books = new Set(s.workbooks.filter((w) => w.folderId && inside.has(w.folderId)).map((w) => w.id));
    const members = s.datasets
      .filter((d) => (d.folderId && inside.has(d.folderId)) || (d.workbookId != null && books.has(d.workbookId)))
      .map((d) => d.id);
    if (!item.withContents) {
      return { subject: folder.name, title: `Delete folder "${folder.name}"?`, warning: "Its contents move up a level.", run: (done) => (useApp.getState().deleteFolder(item.id), done()) };
    }
    if (refuseProtected(s, members)) return null;
    const subject = `${folder.name} and ${members.length} dataset${plural(members.length)}`;
    return {
      subject,
      title: `Delete "${folder.name}" and its ${members.length} dataset${plural(members.length)}?`,
      removes: members,
      run: (done) => {
        // Captured before anything goes: where each item sat, and the workbooks no dataset would bring back.
        const now = useApp.getState();
        const capture = captureFolderDeletion(now, item.id, "cascade");
        const held = { datasets: capture?.datasets ?? [], workbooks: capture?.workbooks ?? [], withContents: members, books: folderBooks(now, books) };
        asOneEditStep(useApp.getState, "delete folder", () => {
          removeToTrash(members, books);
          useApp.getState().deleteFolder(item.id, "cascade");
        });
        useApp.setState((st) => ({ trash: st.trash.map((e) => (trashEntryId(e) === `folder:${item.id}` ? { ...e, ...held } as TrashEntry : e)) }));
        done();
      },
    };
  }
  const { type, id, name } = item;
  const refs = type === "editable-figure" ? pagesReferencingFigure(s.pages, id) : [];
  return {
    subject: name,
    title: `Delete "${name}"?`,
    warning: refs.length
      ? `Used by ${refs.map((r) => `"${r.page.name}" (panel ${r.labels.join(", ")})`).join("; ")}; those panels will show as missing.`
      : type === "analysis-result" ? "Its linked worksheets and scientific data are kept." : undefined,
    run: (done) => {
      const st = useApp.getState();
      if (type === "analysis-result") return withAnalysisResultActions((m) => (m.removeAnalysisResult(id), done()));
      if (type === "editable-figure") st.deleteEditableFigure(id);
      else if (type === "publication-figure") st.removeFigureDoc(id);
      else if (type === "page") st.deletePageDocument(id);
      else st.removeReport(id);
      done();
    },
  };
}

/** Delete `item` (dead or refused targets are a no-op; a protected sheet says why in the status bar). */
export function requestLibraryDelete(item: LibraryDeleteItem): void {
  const first = planFor(item);
  if (!first) return;
  const go = (plan: Plan): void => {
    const since = useApp.getState().history.at(-1)?.seq;
    plan.run(() => {
      const msg = `Deleted ${plan.subject}`;
      useApp.getState().setStatus(plan.warning ? `${msg}. ${plan.warning}` : msg);
      toastRemoved(msg, since);
    });
  };
  if (!useApp.getState().confirmRemove) return go(first);
  const message = [first.warning, first.removes && impactOf(first.removes)].filter(Boolean).join(" ");
  void askParams(first.title, [], { confirmLabel: "Delete", ...(message ? { message } : {}) }).then((ok) => {
    // Planned again: the library may have changed while the question was open.
    const plan = ok ? planFor(item) : null;
    if (plan) go(plan);
  });
}

export const requestDatasetRemoval = (ids: readonly string[]): void => requestLibraryDelete({ kind: "datasets", ids });

/** The Trash's "Delete permanently": the entries leave the Trash, and deleted datasets leave undo history too,
 *  so Ctrl+Z cannot bring back what the confirm said was gone. */
export function purgeForever(entries: readonly TrashEntry[]): void {
  const gone = new Set(entries);
  const datasets = entries.flatMap((e) => (e.kind === "dataset" ? [e.dataset.id] : []));
  useApp.setState((s) => ({
    trash: s.trash.filter((e) => !gone.has(e)),
    ...(datasets.length ? scrubDatasetsFromHistory(s, datasets) : {}),
  }));
}
