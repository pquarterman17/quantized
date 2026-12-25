// The dataset row menu's Delete entries (see lib/contextActions.ts for the registry engine). Both are the one
// Library delete (lib/datasetRemoval.ts): to the Trash at once, with Undo.

import { requestDatasetRemoval } from "./datasetRemoval";
import type { ContextAction, DatasetActionTarget } from "./contextActions";
import { multiSelected } from "./multiSelected";

export const datasetRemoveActions: ContextAction<DatasetActionTarget>[] = [
  {
    id: "dataset.remove",
    label: "Delete",
    hidden: (t) => multiSelected(t),
    danger: true,
    run: (t) => requestDatasetRemoval([t.dataset.id]),
  },
  {
    id: "dataset.removeSelected",
    label: (t) => `Delete ${t.selectedIds.length} items`,
    hidden: (t) => !multiSelected(t),
    danger: true,
    run: (t) => requestDatasetRemoval(t.selectedIds),
  },
];
