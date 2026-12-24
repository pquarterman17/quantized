// The bodies of two workbook-transfer actions that only lazy chunks call (bundle
// diet slice 39, `plans/BUNDLE_HEADROOM.md`), moved verbatim out of the entry
// chunk: the Paste-availability probe and Duplicate. store/moreActionsLazy.ts is
// the eager proxy; store/workbookTransfer.ts keeps the interface and the doc comments.
import { clipboardHere } from "../lib/focusedDoc";
import { nextFigureId } from "./figureLifecycle";
import { fail, transferRun, type SliceGet, type SliceSet, type WorkbookTransferSlice } from "./workbookTransfer";

export type WorkbookTransferMoreRun = Pick<WorkbookTransferSlice, "canPasteWorkbook" | "duplicateWorkbook">;

export function createWorkbookTransferMoreRun(set: SliceSet, get: SliceGet): WorkbookTransferMoreRun {
  const ctx = { set, get, fail, figureId: nextFigureId };
  return {
    canPasteWorkbook: async () => {
      try {
        const text = await clipboardHere()?.readText();
        if (typeof text !== "string") return false;
        // Not `transferRun()`: this probe answers a plain boolean and must
        // never toast — a Paste command merely asking "is anything pastable?"
        // has not failed at anything the user did.
        return (await import("../lib/workbookTransfer")).canPasteText(text);
      } catch {
        return false;
      }
    },
    duplicateWorkbook: async (workbookId) => {
      const workbook = get().workbooks.find((w) => w.id === workbookId);
      const name = workbook?.name ?? "workbook";
      const hasPending = get().datasets.some((d) => d.workbookId === workbookId && d.pending);
      if (hasPending) {
        get().setStatus(`resolving worksheets before duplicating "${name}"…`);
        try {
          await get().resolvePendingDatasets();
        } catch (e) {
          fail(get, `duplicate "${name}" failed — couldn't load every worksheet: ${e instanceof Error ? e.message : "error"}`);
          return null;
        }
      }
      const run = await transferRun(get, `duplicate "${name}"`);
      return run ? run.duplicateWorkbook(ctx, workbookId, name, workbook?.folderId) : null;
    },
  };
}
