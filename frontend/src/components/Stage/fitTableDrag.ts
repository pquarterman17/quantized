// The Curve Fit results table's drag from its handle to a graph. What is dragged is a closure (the fit's cells for the
// statistics chosen), which a dataTransfer cannot carry, so the source parks it here for the drop; the dataTransfer
// holds only the marker type. While it goes, the document says so (`data-qz-drag`, which the plot windows' "drop here"
// label reads) and the last pointer point is kept, because the drop lands through the shared graph drop
// (Stage/graphDrop), which is handed the data and not the event. The drop is registered with the graph drop only while the drag goes, so the layer code stays out of the startup bundle.

import type { TableOwner } from "../../lib/graphLayersSanitize";
import { addFitTableLayer } from "../../store/fitTableAdd";
import { FIT_TABLE_DND } from "../Library/dnd";
import { setFitTableDrop } from "./graphDrop";
import { listenEachDocument, queryAnywhere } from "../../lib/focusedDoc";
import { ownerDoc } from "../../lib/ownDocument";

export interface FitTableDrag {
  sourceKey: string;
  /** The cells now (chosen statistics, cut to the caps) and the note on a cut. */
  make: () => { rows: string[][]; note: string };
  data?: { x: readonly number[]; y: readonly number[] };
  /** The curve the table was made for (lib/layerPanels). */
  owner?: TableOwner | null;
}

let current: FitTableDrag | null = null;
let point: { x: number; y: number; doc: Document } | null = null; // the window it was in: px are that window's
const track = (e: DragEvent) => { point = { x: e.clientX, y: e.clientY, doc: ownerDoc(e.target as Node) }; };

/** The focused graph's plot frame in px (what the button's table is sized against), or null when none is on screen. */
export function focusedPlotArea(): { w: number; h: number } | null {
  const r = queryAnywhere(".qzk-wl-frame.focused .u-over, .qzk-plotwin.focused .u-over, .qzk-stage .u-over")?.getBoundingClientRect();
  return r && r.width > 0 && r.height > 0 ? { w: r.width, h: r.height } : null;
}

let offTrack: (() => void) | null = null;

/** Begin a drag of the table (a handle's `onDragStart`). */
export function beginFitTableDrag(e: { dataTransfer: DataTransfer }, drag: FitTableDrag): void {
  current = drag;
  point = null;
  e.dataTransfer.setData(FIT_TABLE_DND, drag.sourceKey);
  e.dataTransfer.effectAllowed = "copy";
  document.documentElement.dataset.qzDrag = "fit-table"; // own-document: main-only (the pop-out host mirrors it to every window)
  offTrack = listenEachDocument("dragover", track, true);
  setFitTableDrop(dropFitTable);
}

/** The drag ended, dropped or not (a handle's `onDragEnd`): the drop has already read what it needs. */
export function endFitTableDrag(): void {
  current = null;
  delete document.documentElement.dataset.qzDrag; // own-document: main-only (the pop-out host mirrors it to every window)
  offTrack?.();
  offTrack = null;
  setFitTableDrop(null);
}

/** The results table dropped on a graph: the same table the button adds (store/fitTableAdd), its top-left corner at the
 *  drop point, taken in the layer's own frame (shares of the plot area `u-over` of the graph under the pointer, as
 *  `GraphLayerBox` reads `at`). */
function dropFitTable(): void {
  if (!current) return;
  const drag = current;
  const over = point ? point.doc.elementFromPoint(point.x, point.y)?.closest(".qzk-plotwin, .qzk-stage")?.querySelector<HTMLElement>(".u-over") : null;
  const r = over?.getBoundingClientRect();
  const drop = point && r && r.width > 0 && r.height > 0 ? { x: (point.x - r.left) / r.width, y: (point.y - r.top) / r.height } : undefined;
  const { rows, note } = drag.make();
  addFitTableLayer({ sourceKey: drag.sourceKey, rows, note, data: drag.data, drop, area: r && { w: r.width, h: r.height }, owner: drag.owner });
}
