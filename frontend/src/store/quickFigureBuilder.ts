// Transient launch state for the Quick Figure Builder (LIBRARY_WORKBOOK_UX
// plan PR G). The builder edits a local draft; this slice stores the source
// worksheet identity plus an optional caller-provided draft seed. Opening or
// cancelling therefore cannot mutate raw data, figures, templates, selection,
// or the surface underneath.

import { moreActions } from "./moreActionsLazy";
import type { AppState } from "./useApp";
import type { QuickFigureMapping } from "../lib/quickFigureMapping";
import type { FigureOverlays } from "../lib/figureOverlays";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;

export interface QuickFigureBuilderSlice {
  quickFigureBuilderDatasetId: string | null;
  /** Optional caller-provided starting assignments. This is transient draft
   * state, not a saved template or a mutation of the worksheet. */
  quickFigureBuilderSeed: QuickFigureMapping | null;
  /** Gap audit 5 lane C: a saved result's fit curve the created figure keeps
   *  (Analysis Results' Build source figure), row-aligned to this worksheet.
   *  Handed to the new figure only -- the canvas' fit slot is never touched. */
  quickFigureBuilderOverlays: FigureOverlays | null;
  openQuickFigureBuilder: (datasetId: string, seed?: QuickFigureMapping, overlays?: FigureOverlays) => boolean;
  closeQuickFigureBuilder: () => void;
}

export function createQuickFigureBuilderSlice(set: SliceSet, get: () => AppState): QuickFigureBuilderSlice {
  const later = moreActions(set, get);
  return {
    // Actions only lazy chunks call (store/moreActionsLazy.ts). Only this slice's own: a whole
    // spread would overwrite the wrappers other slices put around their proxies.
    openQuickFigureBuilder: later.openQuickFigureBuilder,
    quickFigureBuilderDatasetId: null,
    quickFigureBuilderSeed: null,
    quickFigureBuilderOverlays: null,
    closeQuickFigureBuilder: () => set({ quickFigureBuilderDatasetId: null, quickFigureBuilderSeed: null, quickFigureBuilderOverlays: null }),
  };
}
