// Actions of `./quickFigureBuilder` that only lazy chunks call, moved verbatim (bundle diet slice 46).
// store/moreActionsLazy.ts is their eager proxy; callers import store/moreActionsReady.

import type { AppState } from "./useApp";

type SliceSet = (partial: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void;
type SliceGet = () => AppState;

export type QuickFigureBuilderLaterRun = Pick<AppState, "openQuickFigureBuilder">;

export function createQuickFigureBuilderLaterRun(set: SliceSet, get: SliceGet): QuickFigureBuilderLaterRun {
  return {
    openQuickFigureBuilder: (datasetId, seed, overlays) => {
      if (!get().datasets.some((dataset) => dataset.id === datasetId)) {
        set({ status: "Quick Figure Builder unavailable: worksheet not found" });
        return false;
      }
      set({
        quickFigureBuilderDatasetId: datasetId,
        quickFigureBuilderOverlays: overlays ?? null,
        quickFigureBuilderSeed: seed ? {
          ...seed,
          yKeys: [...seed.yKeys],
          errorBindings: seed.errorBindings.map((binding) => ({ ...binding })),
          ignoredKeys: [...seed.ignoredKeys],
          ...(seed.xKeyByY ? { xKeyByY: { ...seed.xKeyByY } } : {}),
        } : null,
      });
      return true;
    },
  };
}
