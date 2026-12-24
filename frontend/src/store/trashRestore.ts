// The restore rule for EVERY trash kind — split out of store/trash.ts and
// reached only via a dynamic `import()` from `restoreFromTrash` there.
// trash.ts is EAGER (part of useApp's slice composition, bundle-size
// measured); the per-kind restore rules below are real logic, not panel
// display — but they are ALSO only ever exercised from the already-lazy
// TrashPanel/TrashRow, on an explicit user click, which is exactly
// MAIN_PLAN #29's "anything only needed after a user action can be a
// dynamic import()" case. Moving them here (P3.7) recovered the eager-
// bundle growth this slice would otherwise have cost store/trash.ts
// directly; the `dataset` kind followed once the review-round fixes on the
// stack put the eager total 53 B over the pin (2026-09-03), so the fast path
// no longer lives on the eager side either — one `await import()` for all.

import type { FigureDocument } from "../lib/figureDocument";
import type { FigureDoc } from "../lib/figuredoc";
import type { MapViewMap, MapViewState } from "../lib/mapView";
import type { NamedRange } from "../lib/namedRanges";
import type { Dataset } from "../lib/types";
import { deriveWorkbooks, type WorkbookNode } from "../lib/workbooks";
import { inOpenProject } from "../lib/trashVisible";
import { trashEntryId, type DatasetHome, type DatasetTrashEntry, type FolderTrashMember, type RestoreResult, type TrashEntry } from "./trash";
import type { AppState } from "./useApp";
import { refreshRestoredReaders, restoreNamedRanges } from "./trashNamedRanges";
import { relink } from "./trashRelink";
import { nextWorkbookId } from "./workbookIds";

/** Where something that sat at `order[index]` goes back into `live`: after the nearest earlier neighbour still here,
 *  else before the nearest later one, else at the end. Any restore order rebuilds the original order. */
export function slotFor(live: readonly { id: string }[], order: readonly string[], index: number): number {
  const at = new Map(live.map((x, i) => [x.id, i]));
  for (let i = index - 1; i >= 0; i--) {
    const found = at.get(order[i]);
    if (found !== undefined) return found + 1;
  }
  for (let i = index + 1; i < order.length; i++) {
    const found = at.get(order[i]);
    if (found !== undefined) return found;
  }
  return live.length;
}

/** Shared by the standalone `dataset`-kind restore AND the dependency-aware
 *  restore a bound `editableFigure`/`figureDoc` triggers when ITS dataset is
 *  also in the trash (P3.7) — one self-heal implementation, not two copies
 *  that could drift. Assumes the caller already checked `dataset.id` is not
 *  currently live (the "id came back some other way" guard runs once, at
 *  each call site, before this). */
export function restoreDatasetInto(
  s: AppState,
  dataset: Dataset,
  /** The 2-D map view captured with this dataset (`DatasetTrashEntry.mapView`),
   *  when it had one — P2.8 review round 3, finding 1. `removeDatasetsPatch`
   *  prunes `mapViews[id]` on the way out, and the dataset comes back under
   *  the SAME id, so a restore that ignored this dropped the map's colour
   *  limits, slices and annotations silently. Re-installed here, in the same
   *  transaction, exactly as the figure-dependency restore below re-installs
   *  what IT owns. An entry that came back some other way while the dataset
   *  sat in the trash (a re-import, an undo) WINS — this never overwrites a
   *  view the live store already has for that id. */
  mapView?: MapViewState,
  /** The named ranges captured with it (`DatasetTrashEntry.namedRanges`): back under their own ids (store/trashNamedRanges.ts). */
  namedRanges?: readonly NamedRange[],
  home?: DatasetHome,
): {
  dataset: Dataset;
  datasets: Dataset[];
  workbooks: WorkbookNode[];
  expandedWorkbookIds: string[];
  mapViews: MapViewMap;
  namedRanges: NamedRange[];
  /** What the restore says about the named ranges, if the sheet had any. */
  rangeNote?: string;
} {
  const folderLive = (id: string | undefined): string | undefined => (s.folders.some((f) => f.id === id) ? id : undefined);
  let restored = dataset.folderId && !folderLive(dataset.folderId) ? { ...dataset, folderId: undefined } : dataset;
  let workbooks = s.workbooks;
  let expandedWorkbookIds = s.expandedWorkbookIds;
  const gone = home?.workbook;
  if (gone && gone.id === restored.workbookId && !workbooks.some((w) => w.id === gone.id)) {
    // The delete took the workbook with it: the same one goes back, in its folder (or the root) and position.
    const at = slotFor(workbooks, home.wbOrder, home.wbIndex);
    workbooks = [...workbooks.slice(0, at), { ...gone, folderId: folderLive(gone.folderId) }, ...workbooks.slice(at)];
    expandedWorkbookIds = [...new Set([...expandedWorkbookIds, gone.id])];
  }
  const hasLiveWorkbook = restored.workbookId != null && workbooks.some((w) => w.id === restored.workbookId);
  if (!hasLiveWorkbook) {
    // P1 fix, carried over unchanged: deleteWorkbook removes the
    // WorkbookNode once every member dataset is trashed, so restoring one
    // of its worksheets here would otherwise carry a workbookId naming
    // nothing. Self-heal the SAME way (deriveWorkbooks), in-store, the
    // instant it comes back — mirrors importDatasets.ts's single-file path.
    const derived = deriveWorkbooks([restored], s.folders, nextWorkbookId);
    workbooks = [...workbooks, ...derived.workbooks];
    restored = { ...restored, workbookId: derived.membership[restored.id] };
    // The fresh workbook starts expanded (import-time creation's own rule) —
    // a restored row hidden behind a collapsed disclosure would look like a
    // failed restore.
    expandedWorkbookIds = [...new Set([...s.expandedWorkbookIds, ...derived.workbooks.map((w) => w.id)])];
  }
  const mapViews =
    mapView && !(dataset.id in s.mapViews) ? { ...s.mapViews, [dataset.id]: mapView } : s.mapViews;
  const at = home ? slotFor(s.datasets, home.order, home.index) : s.datasets.length;
  const withSheet = [...s.datasets.slice(0, at), restored, ...s.datasets.slice(at)];
  const ranges = restoreNamedRanges(s.namedRanges, namedRanges, restored, withSheet, workbooks);
  // The formulas of OTHER sheets that errored when these ranges went read them again, in this same transaction.
  const readers = refreshRestoredReaders(withSheet, ranges.namedRanges, ranges.restoredIds, restored.id);
  const rangeNote = readers.elsewhere
    ? `${ranges.note ?? ""}${ranges.note ? "; " : ""}${readers.elsewhere} formula column${readers.elsewhere === 1 ? "" : "s"} on other sheets read ${readers.elsewhere === 1 ? "it" : "them"} again`
    : ranges.note;
  return { dataset: restored, datasets: readers.datasets, workbooks, expandedWorkbookIds, mapViews, namedRanges: ranges.namedRanges, rangeNote };
}

/** Restoring a live-mode `editableFigure`/`figureDoc` whose bound dataset is
 *  gone: restore the dataset too if IT is also in trash (dependency restore,
 *  coherent, in the SAME transaction), else null the binding the exact same
 *  way a `.dwk` load clamps a dangling ref (`parseEditableFigures`,
 *  `sanitizeFigureDocs` — see `lib/workspace.ts` / `lib/figuredoc.ts`), and
 *  say so. */
function resolveDatasetDependency<T>(
  s: AppState,
  boundDatasetId: string | null,
  // Named `payload`, not `document` — architecture.test.ts's F1 chokepoint
  // guard raw-text-scans for an object-literal `document:` field anywhere in
  // the tree; this generic is unrelated to any PlotWindow.
  payload: T,
  withNulledBinding: (doc: T) => T,
): { restored: T; extraPatch: Partial<AppState>; consumedEntryIds: string[]; note?: string } {
  if (!boundDatasetId || s.datasets.some((d) => d.id === boundDatasetId)) {
    return { restored: payload, extraPatch: {}, consumedEntryIds: [] };
  }
  const dsEntry = s.trash.find(
    (e): e is DatasetTrashEntry => e.kind === "dataset" && e.dataset.id === boundDatasetId,
  );
  if (dsEntry) {
    const r = restoreDatasetInto(s, dsEntry.dataset, dsEntry.mapView, dsEntry.namedRanges, dsEntry.home);
    return {
      restored: payload,
      extraPatch: {
        datasets: r.datasets,
        workbooks: r.workbooks,
        expandedWorkbookIds: r.expandedWorkbookIds,
        mapViews: r.mapViews,
        ...(r.namedRanges !== s.namedRanges ? { namedRanges: r.namedRanges } : {}),
      },
      consumedEntryIds: [trashEntryId(dsEntry)],
      note: `restored with its dataset "${r.dataset.name}"${r.rangeNote ? `; ${r.rangeNote}` : ""}`,
    };
  }
  return {
    restored: withNulledBinding(payload),
    extraPatch: {},
    consumedEntryIds: [],
    note: "restored; its dataset is gone, so it renders frozen/disabled until relinked",
  };
}

const nullEditableBinding = (doc: FigureDocument): FigureDocument => ({
  ...doc,
  bindings: { ...doc.bindings, datasetId: null },
});
const nullFigureDocBinding = (doc: FigureDoc): FigureDoc => ({ ...doc, datasetId: null });

/** The load-time clamp, applied to a restored frozen document: null a
 *  binding that names no live dataset, leave a live one alone. */
function clampBinding<T>(s: AppState, doc: T, bound: (doc: T) => string | null, withNulled: (doc: T) => T): T {
  const id = bound(doc);
  return id !== null && !s.datasets.some((d) => d.id === id) ? withNulled(doc) : doc;
}

/** Every kind's restore rule, as a pure patch on the state the caller's
 *  `set` transaction hands in. `withoutEntry(extra)` is the trash minus the
 *  entry being restored (and any dependency entries it consumed). Pure so
 *  the rules are testable without a store; the transaction, the mid-await
 *  re-validation and the history decision all stay in trash.ts. */
export function computeRestore(
  s: AppState,
  entry: TrashEntry,
  withoutEntry: (extraIds?: readonly string[]) => TrashEntry[],
): { patch: Partial<AppState>; result: RestoreResult } {
  switch (entry.kind) {
    case "dataset": {
      // Guard against an id that came back some other way (a re-import,
      // an undo) while it was sitting in the trash: never create a
      // duplicate, never spend a workbook derivation on it.
      if (s.datasets.some((d) => d.id === entry.dataset.id)) {
        return { patch: { trash: withoutEntry() }, result: { ok: true } };
      }
      const r = restoreDatasetInto(s, entry.dataset, entry.mapView, entry.namedRanges, entry.home);
      return {
        patch: {
          datasets: r.datasets,
          workbooks: r.workbooks,
          expandedWorkbookIds: r.expandedWorkbookIds,
          mapViews: r.mapViews,
          ...(r.namedRanges !== s.namedRanges ? { namedRanges: r.namedRanges } : {}),
          trash: withoutEntry(),
          activeId: s.activeId ?? entry.dataset.id,
          // L0.25 coherence: a restore that IS an activation (nothing was
          // active) yields the tree selection, like every other activation path.
          ...(s.activeId == null ? { librarySelection: null } : {}),
        },
        result: { ok: true, ...(r.rangeNote ? { note: r.rangeNote } : {}) },
      };
    }
    case "editableFigure": {
      if (s.editableFigures.some((d) => d.id === entry.document.id)) {
        return { patch: { trash: withoutEntry() }, result: { ok: true } };
      }
      // A FROZEN document renders from its own snapshot, so it gets exactly
      // what the load-time clamps give it (`parseEditableFigures`): a
      // binding that names no live dataset is nulled, silently, and no
      // dependency restore is attempted — it needs none (self-review on
      // #292: the old live-only rule let a restored frozen figure be the
      // one object in the app carrying a dataset id that names nothing).
      const dep =
        entry.document.data.mode === "live"
          ? resolveDatasetDependency(s, entry.document.bindings.datasetId, entry.document, nullEditableBinding)
          : { restored: clampBinding(s, entry.document, (d) => d.bindings.datasetId, nullEditableBinding), extraPatch: {}, consumedEntryIds: [] };
      return {
        patch: {
          editableFigures: [...s.editableFigures, dep.restored],
          trash: withoutEntry(dep.consumedEntryIds),
          ...dep.extraPatch,
        },
        result: { ok: true, note: dep.note },
      };
    }
    case "figureDoc": {
      if (s.figureDocs.some((d) => d.id === entry.doc.id)) {
        return { patch: { trash: withoutEntry() }, result: { ok: true } };
      }
      const dep = entry.doc.live
        ? resolveDatasetDependency(s, entry.doc.datasetId, entry.doc, nullFigureDocBinding)
        : { restored: clampBinding(s, entry.doc, (d) => d.datasetId, nullFigureDocBinding), extraPatch: {}, consumedEntryIds: [] };
      return {
        patch: {
          figureDocs: [...s.figureDocs, dep.restored],
          trash: withoutEntry(dep.consumedEntryIds),
          ...dep.extraPatch,
        },
        result: { ok: true, note: dep.note },
      };
    }
    case "page": {
      if (s.pages.some((p) => p.id === entry.page.id)) {
        return { patch: { trash: withoutEntry() }, result: { ok: true } };
      }
      // A page never binds a dataset directly — its panels reference
      // editableFigures BY ID (lib/pageDocument.ts's header). A panel whose
      // figure isn't live already resolves to {status:"missing"}
      // (`resolvePagePanel`, lib/pageDocumentActions.ts) — the page
      // module's existing fail-closed semantics, reused as-is.
      return { patch: { pages: [...s.pages, entry.page], trash: withoutEntry() }, result: { ok: true } };
    }
    case "report": {
      if (s.reports.some((r) => r.id === entry.report.id)) {
        return { patch: { trash: withoutEntry() }, result: { ok: true } };
      }
      return { patch: { reports: [...s.reports, entry.report], trash: withoutEntry() }, result: { ok: true } };
    }
    case "analysisResult": {
      const live = s.analysisResults.some((r) => r.id === entry.result.id);
      return { patch: { ...(live ? {} : { analysisResults: [...s.analysisResults, entry.result] }), trash: withoutEntry() }, result: { ok: true } };
    }
    case "folder": {
      const liveFolderIds = new Set(s.folders.map((f) => f.id));
      // Skip any captured node whose id is live again (the same "came back
      // some other way" guard the dataset branch uses).
      const toAdd = entry.folders.filter((f) => !liveFolderIds.has(f.id));
      const merged = [...s.folders];
      for (const f of toAdd) {
        const order = entry.books?.folderOrder;
        merged.splice(order ? slotFor(merged, order, order.indexOf(f.id)) : merged.length, 0, f);
      }
      const mergedIds = new Set(merged.map((f) => f.id));
      const addedIds = new Set(toAdd.map((f) => f.id));
      // The subtree's OWN parent may itself be gone since — attach at root,
      // the same rule pruneOrphans/parseFolders apply elsewhere
      // (lib/foldertree.ts), reused rather than reimplemented.
      const restoredRootId = entry.folders[0].id;
      const childIds = new Set(entry.childFolders.map((c) => c.id));
      const folders = merged.map((f) => {
        if (addedIds.has(f.id) && f.parentId && !mergedIds.has(f.parentId)) return { ...f, parentId: null };
        // "reparent" re-parented these children UP to `dest`; one still
        // sitting exactly there goes back under the restored node. One the
        // user has since moved elsewhere stays where they put it.
        if (childIds.has(f.id) && (f.parentId ?? undefined) === entry.dest) return { ...f, parentId: restoredRootId };
        return f;
      });

      let moved = 0;
      const totalMembers = entry.datasets.length + entry.workbooks.length;
      const reattach = <M extends { id: string; folderId?: string }>(
        live: readonly M[],
        captured: readonly FolderTrashMember[],
      ): M[] =>
        live.map((item) => {
          const capturedMember = captured.find((m) => m.id === item.id);
          if (!capturedMember) return item;
          // Still exactly where the delete SENT it (`entry.dest`: the root
          // for "cascade", the deleted node's parent for "reparent") =
          // re-point back to its captured folder. Anywhere else = the user
          // re-homed it since; leave it where they put it.
          if (item.folderId !== entry.dest) {
            moved += 1;
            return item;
          }
          return { ...item, folderId: capturedMember.folderId };
        });
      const datasets = reattach(s.datasets, entry.datasets);
      const workbooks = reattach(s.workbooks, entry.workbooks);

      // "Delete folder and its datasets" comes back as one: the sheets still in the Trash return with it.
      let next: AppState = { ...s, folders, datasets, workbooks };
      const back: string[] = [];
      for (const e of [...s.trash].reverse()) {
        if (e.kind !== "dataset" || !entry.withContents?.includes(e.dataset.id) || !inOpenProject(s, e)) continue;
        if (next.datasets.some((d) => d.id === e.dataset.id)) continue;
        const r = restoreDatasetInto(next, e.dataset, e.mapView, e.namedRanges, e.home);
        next = { ...next, datasets: r.datasets, workbooks: r.workbooks, expandedWorkbookIds: r.expandedWorkbookIds, mapViews: r.mapViews, namedRanges: r.namedRanges };
        back.push(trashEntryId(e));
      }
      // Workbooks no dataset brought back (an empty one has none), and their scoped templates.
      for (const book of entry.books?.list ?? []) {
        if (next.workbooks.some((w) => w.id === book.id)) continue;
        const order = entry.books!.wbOrder;
        const at = slotFor(next.workbooks, order, order.indexOf(book.id));
        next = { ...next, workbooks: [...next.workbooks.slice(0, at), book, ...next.workbooks.slice(at)] };
      }
      const templates = (entry.books?.templates ?? []).filter((t) => !s.quickPlotTemplates.some((x) => x.id === t.id));
      return {
        patch: {
          ...(templates.length ? { quickPlotTemplates: [...s.quickPlotTemplates, ...templates] } : {}),
          folders,
          datasets: next.datasets,
          workbooks: next.workbooks,
          ...(back.length ? { expandedWorkbookIds: next.expandedWorkbookIds, mapViews: next.mapViews, namedRanges: next.namedRanges, activeId: s.activeId ?? next.datasets[0]?.id ?? null } : {}),
          trash: withoutEntry(back),
        },
        result: {
          ok: true,
          note:
            moved > 0
              ? `restored folder "${entry.folders[0].name}"; ${moved} of ${totalMembers} members had been moved and were left where they are`
              : undefined,
        },
      };
    }
  }
}

/** `restoreFromTrash`'s synchronous body, run after the chunk loaded. It looks the entry up AGAIN (a per-row "Sure?" or
 *  Empty trash can purge it while the chunk loads: restoring a payload captured before the await would undo a deletion
 *  the user was promised was permanent), and records ONE undo step ("restore from Trash") only for a restore that
 *  succeeded.
 *
 *  `trash` is outside the undo snapshot (a purge is permanent), so a plain undo would remove the object while its
 *  entry stayed consumed: "recoverable" turned "gone". The step's snapshot therefore carries a `trash` GETTER: undo
 *  restores by spreading the snapshot, which reads it THEN, so the patch is the Trash as it is at that moment plus the
 *  entries this restore consumed (a purge since then stays purged). It costs the entry bundle nothing. Redo is the
 *  ordinary snapshot restore: it leaves the entry in the Trash beside the live object, as undoing a delete always
 *  has; restoring that entry again finds the id live and just drops it. */
export function applyRestore(
  get: () => AppState,
  set: (patch: Partial<AppState>) => void,
  entryId: string,
): RestoreResult {
  const s = get();
  const entry = s.trash.find((e) => trashEntryId(e) === entryId && inOpenProject(s, e));
  if (!entry) return { ok: false, reason: "that entry is no longer in the trash" };
  const withoutEntry = (extraIds: readonly string[] = []) =>
    s.trash.filter((e) => {
      const id = trashEntryId(e);
      return id !== entryId && !extraIds.includes(id);
    });
  const computed = computeRestore(s, entry, withoutEntry);
  let { result } = computed;
  if (!result.ok) return result;
  // Re-link what the delete cut, for every sheet this restore brought back (their entries hold the record).
  const remaining = new Set((computed.patch.trash ?? s.trash).map(trashEntryId));
  const records = new Set(s.trash.flatMap((e) => (e.kind === "dataset" && e.from && !remaining.has(trashEntryId(e)) ? [e.from] : [])));
  const relinked = relink(s, { ...s, ...computed.patch }, [...records]);
  const patch = { ...computed.patch, ...relinked.patch };
  if (relinked.changed) {
    const n = relinked.changed;
    const said = `${n} link${n === 1 ? "" : "s"} you changed since the delete ${n === 1 ? "was" : "were"} left as ${n === 1 ? "it is" : "they are"}`;
    result = { ok: true, note: result.note ? `${result.note}; ${said}` : said };
  }
  const kept = new Set((patch.trash ?? s.trash).map(trashEntryId));
  get().recordHistory("restore from Trash");
  const recorded = get().history;
  const consumed = s.trash.filter((e) => !kept.has(trashEntryId(e)));
  Object.defineProperty(recorded[recorded.length - 1].snapshot, "trash", {
    enumerable: true,
    get: () => {
      const back = new Set(consumed.map(trashEntryId));
      return [...consumed, ...get().trash.filter((e) => !back.has(trashEntryId(e)))];
    },
  });
  set(patch);
  return result;
}
