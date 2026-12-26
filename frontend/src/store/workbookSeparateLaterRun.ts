// Actions of `./workbookSeparate` that only lazy chunks call, moved verbatim (bundle diet slice 46).
// store/moreActionsLazy.ts is their eager proxy; callers import store/moreActionsReady.
import { toast } from "./toasts";
import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

// P3 slice-2 fix (booked at slice 1, 2026-08-18): `nextWorkbookId()` used to
// be minted directly in `previewSeparateWorksheets`, once per call — safe
// for a static preview opened once per gesture, but a live-updating preview
// (recomputed as the user tweaks the separate selection) would burn a fresh
// session-unique id on every recompute for no reason. Every preview now
// shares this fixed placeholder instead; `computeSeparatePlan` only uses it
// as a structural key to diff "moves under the new workbook" in its
// hypothetical hierarchy build (lib/workbookSeparate.ts's header), never as
// an identity anyone persists — the REAL id is minted exactly once, in
// `commitSeparateWorksheets`, below.
const PENDING_SEPARATE_WORKBOOK_ID = "wb-pending-separate";

function hierarchyInput(s: AppState) {
  return {
    folders: s.folders,
    workbooks: s.workbooks,
    datasets: s.datasets,
    analysisResults: s.analysisResults,
    originFigures: s.originFigures,
    editableFigures: s.editableFigures,
    publicationFigures: s.figureDocs,
    pages: s.pages,
    reports: s.reports,
  };
}

export type WorkbookSeparateLaterRun = Pick<AppState, "previewSeparateWorksheets">;

export function createWorkbookSeparateLaterRun(set: SliceSet, get: SliceGet): WorkbookSeparateLaterRun {
  return {
    previewSeparateWorksheets: async (worksheetIds) => {
      if (worksheetIds.length === 0) {
        get().setStatus("Separate unavailable: nothing selected");
        return;
      }
      let builder: typeof import("../lib/workbookSeparate");
      try {
        builder = await import("../lib/workbookSeparate");
      } catch (e) {
        const msg = `Separate failed to load: ${e instanceof Error ? e.message : "error"}`;
        get().setStatus(msg);
        toast(msg, "danger");
        return;
      }
      // P3 slice-2 fix: shared placeholder, not a fresh mint per open — see
      // PENDING_SEPARATE_WORKBOOK_ID's doc above. Planned against the state
      // as of the load, not the click.
      const plan = builder.computeSeparatePlan(hierarchyInput(get()), worksheetIds, PENDING_SEPARATE_WORKBOOK_ID);
      set({ separatePreview: plan });
    },
  };
}
