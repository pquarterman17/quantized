// Fit Model workshop open state (GAP_AUDIT_9 G1). A standalone store, the
// store/variability.ts precedent: useApp sits at its size-ratchet pin, and
// panel visibility couples to nothing in the main app store. `request` is a
// saved result's recipe handed back by "Edit / rerun" in the Library.

import { create } from "zustand";
import type { SaveColumnOptions } from "../lib/fitModelColumns";
import type { FitModelRecipe } from "../lib/fitModelRecipe";

/** The column a reopened result's X window was read on, waiting for the window to land in the tool's slot (the slot's
 *  window is written by the shared replay, which knows no columns): the hook stamps it once the window is there. */
export interface PendingRangeColumn {
  datasetId: string;
  col: number;
  lo: number;
  hi: number;
}

interface FitModelStoreState {
  open: boolean;
  request: FitModelRecipe | null;
  pendingRangeColumn: PendingRangeColumn | null;
  /** Save columns options a reopened output was saved with; null = the section's defaults (type-only import: the store stays eager-light). */
  saveColumns: SaveColumnOptions | null;
  setSaveColumns: (saveColumns: SaveColumnOptions | null) => void;
  setPendingRangeColumn: (pending: PendingRangeColumn | null) => void;
  setOpen: (open: boolean) => void;
  openWith: (request: FitModelRecipe) => void;
  consumeRequest: () => void;
}

export const useFitModelStore = create<FitModelStoreState>((set) => ({
  open: false,
  request: null,
  pendingRangeColumn: null,
  saveColumns: null,
  setSaveColumns: (saveColumns) => set({ saveColumns }),
  setPendingRangeColumn: (pendingRangeColumn) => set({ pendingRangeColumn }),
  setOpen: (open) => set(open ? { open } : { open, saveColumns: null }),
  openWith: (request) => set({ open: true, request }),
  consumeRequest: () => set({ request: null }),
}));
