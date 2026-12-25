// The rarely-used Origin-export command bodies, split out of
// fileCommands.ts (bundle-size ratchet — scripts/check-bundle-size.mjs) and
// lazily imported on click. "Send to Origin (COM)" is a Windows-only,
// feature-flagged path most sessions never touch (CLAUDE.md's "Optional
// Origin (COM)" note); "Export Origin (.ogs)" and "Export consolidated CSV"
// are occasional bulk-export actions.
//
// "Export XRD CSV…"/"Export HDF5…" joined this module for the SAME bundle
// reason (PRIMARY_SOFTWARE_AUDIT_PLAN P3.4's safe-cancel-for-export work):
// wiring their cancel affordance through lib/exportActive.ts grew that
// shared module past the point fileCommands.ts's own eager import of it
// could still afford. Moving these two bodies here — the exact "reductions
// first" move the ratchet's own review process asks for before any pin
// raise — took `exportActive` itself off fileCommands.ts's eager import
// list entirely (every remaining eager caller of it was already gone), so
// the module and its P3.4 growth are lazy-only now, like every other export
// body in this file.
//
// "Remove all…" joined for the same bundle reason: its confirm/clear body runs
// only after a click. Its imports all live in chunks that are already
// separate from the entry chunk, so no shared code moves.
//
// The actual `lib/api.ts` calls stay imported EAGERLY in fileCommands.ts and
// are passed in as parameters, rather than re-imported here — api.ts is
// already reachable synchronously elsewhere (store/useApp.ts's
// fftSpectral/fitModel/peaksIntegrate/uploadFile), and MEASURING (never
// guessing, per CLAUDE.md) showed that importing even a few of its OTHER
// exports from this lazy module forces Rollup to extract api.ts (plus its
// lib/http.ts dependency) into a new shared chunk that — because it is
// STILL reachable synchronously — gets modulepreloaded (i.e. counted as
// eager) anyway, on top of real chunk-boundary overhead: a same-environment
// A/B build measured that approach as a net INCREASE in eager bytes (roughly
// +0.2 kB), not the intended decrease. Accepting the functions as
// parameters keeps api.ts's reachability graph byte-identical to the
// pre-split baseline, so only the actual body logic (try/catch, the
// Origin-graph object literal, resolveDatasets/toast calls) leaves the
// eager bundle.

// Slice 40: Remove all records its undo toast right after clearAll, so the bodies must be in first.
import { declineProjectRead } from "../lib/desktopLockBridge";
import { readFileNames } from "../lib/readFileNames";
import "../store/moreActionsReady";
import { askConfirm } from "../components/overlays/ConfirmDialog";
import { exportActive, type StoreGet } from "../lib/exportActive";
import { splitPick, type ImportPick } from "../lib/importEntry";
import { rejectIfImportRunning } from "../lib/importRunningGuard";
import { unmaskedForExport, withLiveErrorRoles } from "../lib/liveErrorRoles";
import { clearAutosave } from "../lib/autosave";
import type { LoadedWorkspace } from "../lib/workspace";
import { loadSampleDataset } from "../lib/sampleDataset";
import {
  hasWorkspaceContent,
  needsReplaceConfirm,
  recordNativeOpen,
  replaceConfirmMessage,
  replaceWorkspace,
  replaceWorkspaceSafely,
  skipLayoutNote,
} from "../lib/openWorkspaceReplace";
import { importPathsAppended } from "../store/importPathsAppended";
import { useImportBatch } from "../store/importBatch";
import { runCancellable } from "../store/pendingOpActions";
import { beginOp, endOp, updateOp } from "../store/pendingOps";
import { followProjectHistory, removeAllUndoBlock } from "../store/projectFollowsHistory";
import { takeTrashNotice } from "../store/trash";
import { trashEverything } from "../store/trashEverything";
import { closeProjectLockAwaitable } from "../store/projectLockLifecycle";
import { toast } from "../store/toasts";
import { nextDatasetId } from "../store/useApp";
import { historyTop, toastWithUndo } from "../lib/undoToast";
import type {
  exportConsolidated,
  exportHdf5,
  exportOrigin,
  exportXrdCsv,
  originComStatus,
  sendToOrigin,
} from "../lib/api";
import { EXTENSION } from "../lib/nameTail";

export async function runExportXrdCsv(s: StoreGet, exportXrdCsvFn: typeof exportXrdCsv): Promise<void> {
  await exportActive(s, (stem, ds, signal) => exportXrdCsvFn({ dataset: unmaskedForExport(ds.data, ds.columnProps), filename: stem }, signal));
}

export async function runExportHdf5(s: StoreGet, exportHdf5Fn: typeof exportHdf5): Promise<void> {
  await exportActive(s, (stem, ds, signal) =>
    exportHdf5Fn(
      ds.raw ? { dataset: ds.raw, corrected: unmaskedForExport(ds.data, ds.columnProps), filename: stem } : { dataset: unmaskedForExport(ds.data, ds.columnProps), filename: stem },
      signal,
    ),
  );
}

export async function runSendToOrigin(
  s: StoreGet,
  originComStatusFn: typeof originComStatus,
  sendToOriginFn: typeof sendToOrigin,
): Promise<void> {
  // Selected datasets when a multi-selection exists, else the active one.
  const all = s().datasets;
  const sel = all.filter((d) => s().selectedIds.includes(d.id));
  const targets = sel.length > 0 ? sel : all.filter((d) => d.id === s().activeId);
  if (targets.length === 0) {
    s().setStatus("no dataset to send");
    toast("no dataset to send", "danger");
    return;
  }
  try {
    const { available } = await originComStatusFn();
    if (!available) {
      const msg =
        "Origin COM unavailable (needs Windows + QZ_ORIGIN_COM=1 + a running Origin) — use Export Origin script (.ogs) instead";
      s().setStatus(msg);
      toast(msg, "danger");
      return;
    }
    // Owner decision (2026-11-15): COM attaches to the Origin session the
    // user already has open, so say so and ask before touching it.
    const n = targets.length;
    const ok = await askConfirm(
      "Send to Origin?",
      `Add ${n} workbook${n === 1 ? "" : "s"} to the Origin project you have open?`,
      "Send",
    );
    if (!ok) {
      s().setStatus("send to Origin cancelled");
      return;
    }
    // #38 deferred edge: a multi-selection can include datasets never
    // activated/rendered — resolve every target's full data first (bounded
    // concurrency) rather than silently sending previews.
    const resolved = await s().resolveDatasets(targets.map((d) => d.id));
    const r = await sendToOriginFn({
      datasets: resolved.map((d) => ({
        // The live error bindings + Set As map, as the .ogs/.opj exports send
        // them: the COM writer now sets designations from them (plan item 9).
        dataset: withLiveErrorRoles(d),
        name: d.name.replace(EXTENSION, ""),
      })),
    });
    const msg = `sent to Origin: ${r.books.join(", ")}`;
    s().setStatus(msg);
    toast(msg, "ok");
  } catch (e: unknown) {
    const msg = `send failed: ${e instanceof Error ? e.message : "error"}`;
    s().setStatus(msg);
    toast(msg, "danger");
  }
}

export async function runExportOrigin(s: StoreGet, exportOriginFn: typeof exportOrigin): Promise<void> {
  await exportActive(s, (stem, ds, signal) =>
    exportOriginFn(
      {
        dataset: withLiveErrorRoles(ds),
        filename: stem,
        log_x: s().xScale === "log", // Origin's own axis type is boolean-only
        log_y: s().yScale === "log",
        // Current plot state -> an Origin GRAPH, not just the workbook (item 26).
        graph: {
          y_keys: s().yKeys,
          x_key: s().xKey,
          x_log: s().xScale === "log",
          y_log: s().yScale === "log",
          x_lim: s().xLim,
          y_lim: s().yLim,
          y2_keys: s().y2Keys ?? [],
          x_reversed: s().xReversed,
        },
      },
      signal,
    ),
  );
}

export async function runExportConsolidated(
  s: StoreGet,
  exportConsolidatedFn: typeof exportConsolidated,
): Promise<void> {
  const all = s().datasets;
  if (all.length === 0) {
    s().setStatus("no datasets to consolidate");
    return;
  }
  try {
    // P3.4 safe cancel: one StatusBar op whose Cancel aborts the request; a
    // cancelled export saves no file and raises no error toast.
    const done = await runCancellable(`Exporting ${all.length} dataset${all.length === 1 ? "" : "s"}…`, async (signal) => {
      // #38 deferred edge: consolidate touches EVERY loaded dataset, including
      // ones never activated/rendered — resolve them all first (bounded
      // concurrency) rather than silently exporting previews.
      const resolved = await s().resolveDatasets(all.map((d) => d.id));
      signal.throwIfAborted();
      await exportConsolidatedFn({
        datasets: resolved.map((d) => ({ dataset: withLiveErrorRoles(d), name: d.name })),
      }, signal);
      return resolved.length;
    });
    if (!done) return s().setStatus("export cancelled");
    const msg = `exported ${done.value} dataset${done.value === 1 ? "" : "s"} to consolidated.csv`;
    s().setStatus(msg);
    toast(msg, "ok", { replaces: "file-saved" });
  } catch (e: unknown) {
    const msg = `export failed: ${e instanceof Error ? e.message : "error"}`;
    s().setStatus(msg, "danger");
    toast(msg, "danger");
  }
}

/** File ▸ Delete all… — confirm, then clear the whole session. Undoable, and the Library items go to the Trash. */
export async function runNewProject(s: StoreGet): Promise<void> {
  if (!rejectIfImportRunning()) await runRemoveAll(s, true);
}

export async function runRemoveAll(s: StoreGet, fresh = false): Promise<void> {
  const n = s().datasets.length;
  if (!hasWorkspaceContent(s)) {
    s().setStatus(fresh ? "this is already a new, empty project" : "library is already empty");
    return;
  }
  const subject =
    n > 0
      ? `${n === 1 ? "the dataset" : `all ${n} datasets`}, plus every folder, report, and imported figure`
      : "every folder, workbook, report, page, and saved figure in this dataset-free project";
  const ok = await askConfirm(
    fresh ? "Start a new project?" : "Delete everything?",
    `${fresh ? "Changes you have not saved are lost. This closes the project and" : "This"} deletes ${subject}. The items go to the Trash. Edit ▸ Undo brings them back while this delete is still in the undo history.`,
    fresh ? "New project" : "Delete all",
    true,
  );
  if (!ok) return;
  // Re-check at commit time: an import may have started while the
  // confirmation dialog was open.
  if (rejectIfImportRunning()) return;
  const trashAll = trashEverything();
  followProjectHistory(); // before the entry is pushed: the project follows this Remove all's undo/redo
  s().clearAll();
  trashAll();
  void closeProjectLockAwaitable(); // after the clear: a throwing clear keeps the loaded project's lock
  const lost = takeTrashNotice();
  const done = fresh ? "Started a new project" : "Deleted everything";
  toastWithUndo(lost ? `${done}. ${lost}` : done, "ok", historyTop(), removeAllUndoBlock);
}

/** File ▸ Import & append as one dataset… — marks the import batch running
 *  for its duration and registers the StatusBar op with a Cancel that aborts
 *  the in-flight upload (nothing lands). The guard is re-checked here, at the
 *  commit point: another import may have started while the chunk loaded. */
export async function runImportAppend(s: StoreGet, pick: ImportPick | File[]): Promise<void> {
  const { files, paths } = splitPick(pick);
  const count = (paths ?? files!).length;
  if (count === 0 || rejectIfImportRunning()) return;
  useImportBatch.setState({ running: true });
  const ctl = new AbortController();
  const op = beginOp(`Importing ${count} files to append…`, () => ctl.abort());
  try {
    const run = {
      signal: ctl.signal,
      onProgress: (i: number, total: number, name: string) => updateOp(op, `Importing ${i}/${total} to append: ${name}…`),
    };
    if (paths) await importPathsAppended(s, paths, run);
    else await s().importFilesAppended(files!, run);
  } catch {
    /* importFilesAppended already reports its own status/toast */
  } finally {
    endOp(op);
    useImportBatch.setState({ running: false });
  }
}

// Bodies moved out of fileCommands.ts (bundle diet): each runs only after a pick.

/** "Load sample dataset (bundled)". */
export async function runLoadSample(s: StoreGet): Promise<void> {
  const { data, name, offline } = await loadSampleDataset();
  s().addDataset({ id: nextDatasetId(), name, data });
  const msg = offline ? "sample endpoint unavailable — added offline demo instead" : `loaded sample dataset (${name})`;
  s().setStatus(msg);
  toast(msg, offline ? "info" : "ok");
}

/** "Clear autosaved workspace…". */
export async function runClearAutosave(s: StoreGet): Promise<void> {
  const ok = await askConfirm(
    "Delete the recovery copy?",
    "The autosaved copy of your work is deleted, so it cannot be restored after a crash or reload until the next autosave. Your open project is not affected.",
    "Delete recovery copy",
    true,
  );
  if (!ok) return;
  const failed = await clearAutosave();
  if (failed === null) return s().setStatus("autosaved project cleared (current library unchanged)");
  s().setStatus(`couldn't clear the autosaved project — ${failed}`, "danger");
  toast(`couldn't clear the autosaved project — ${failed}`, "danger");
}

type Native = Parameters<typeof replaceWorkspace>[2];

/** "Open workspace (.dwk)…" once the file has parsed: replace-and-confirm. */
export async function confirmReplaceWorkspace(s: StoreGet, ws: LoadedWorkspace, native?: Native): Promise<void> {
  const load = (ok: boolean): void => {
    if (!(ok && replaceWorkspace(s, ws, native))) declineProjectRead(native?.path);
  };
  if (!needsReplaceConfirm(s)) return load(true);
  void askConfirm("Replace the current project?", replaceConfirmMessage(s().datasets.length), "Replace", true).then(load);
}

/** "Open without layout…": the same flow through replaceWorkspaceSafely. */
export async function confirmReplaceWorkspaceSafely(s: StoreGet, ws: LoadedWorkspace, native?: Native): Promise<void> {
  const load = (ok: boolean): void => {
    if (!(ok && replaceWorkspaceSafely(s, ws, native))) declineProjectRead(native?.path);
  };
  if (!needsReplaceConfirm(s)) return load(true);
  const extra = skipLayoutNote(s().layoutMode === "windows");
  void askConfirm("Replace the current project?", replaceConfirmMessage(s().datasets.length, extra), "Replace", true).then(load);
}

/** "Append workspace (.dwk)…": merge, and record the Recent Projects entry at the merge. */
export async function appendLoadedWorkspace(s: StoreGet, ws: LoadedWorkspace, native?: Native): Promise<void> {
  if (!(await s().appendWorkspace(ws))) return;
  if (ws.fileName) readFileNames.add(ws.fileName.toLowerCase()); // read as data: never saved over
  recordNativeOpen(native);
}
