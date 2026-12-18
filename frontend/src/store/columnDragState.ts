// What the worksheet column-header drag publishes to the rest of the app
// (components/Stage/worksheet/columnDrag.ts): the drag in flight (every plot
// window that can take it lights up) and the reorder status line.

import { useApp } from "./useApp";

/** A drag of column header(s) of sheet `datasetId` began (or, null, ended). */
export function publishColumnDrag(datasetId: string | null): void {
  useApp.getState().setActiveDrag(datasetId ? { kind: "column", id: datasetId } : null);
}

export const columnDragStatus = (msg: string): void => useApp.getState().setStatus(msg);
