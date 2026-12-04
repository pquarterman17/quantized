// One pending pie / doughnut request, handed from an Origin pie figure apply
// (`lib/originFigureMap.ts`) to the pie workshop's state hook
// (`components/workshops/pie/usePie.ts`), which takes it when it next
// (re)derives its picks for that dataset — the `lib/ternaryPending` shape.
// LAZY: imported only by those two lazy modules, never by eager code (the
// workshop opens through `ternaryPending.openAuxFigure`, already eager).

import { closeAuxFigure, openAuxFigure } from "./ternaryPending";

export interface PendingPie {
  datasetId: string;
  /** Channel holding the wedge labels; -1 = the X column. */
  labels: number;
  /** One channel per ring, the first innermost. */
  values: number[];
  /** Hole radius / outer radius (0 = a plain pie). */
  hole: number;
}

let pending: PendingPie | null = null;
let ofPage = false; // the Pie window was opened by an Origin page (not by hand)

/** Queue `pie` and open the pie workshop. */
export function requestPie(pie: PendingPie): void {
  pending = pie;
  ofPage = true;
  openAuxFigure("pieOpen");
}

/** Another page is shown: a Pie window that a page opened goes with it (it would draw the NEW page's columns under the old page's
 *  name). A window opened by hand, or a pie the user already closed, is left alone. */
export function dropPagePie(): void {
  if (!ofPage) return;
  ofPage = false;
  pending = null;
  closeAuxFigure("pieOpen");
}

/** The user closed the Pie window: it is no page's any more, so one opened by hand later is left alone. */
export function releasePagePie(): void {
  ofPage = false;
}

/** The pending pie for `datasetId` (consumed), else null. */
export function takePie(datasetId: string | null | undefined): PendingPie | null {
  if (!pending || pending.datasetId !== datasetId) return null;
  const out = pending;
  pending = null;
  return out;
}
