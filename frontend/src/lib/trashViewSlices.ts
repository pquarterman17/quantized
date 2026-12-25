// The state a Trash view selects: only the lazy Trash surfaces (bundle diet).

import type { LiveState } from "./trashVisible";

/** Exactly the state `visibleTrash` reads: a view selects these (shallow-compared), so nothing else re-renders it. */
export const trashSlices = ({ trash, docEpoch, datasets, editableFigures, figureDocs, pages, reports, analysisResults, folders }: LiveState): LiveState => ({
  trash, docEpoch, datasets, editableFigures, figureDocs, pages, reports, analysisResults, folders,
});
