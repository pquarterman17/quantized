// Per-panel row windows follow row edits (ROW_RANGE_CONTRACT 3.6 P6, 3.2). A window is positions on its panel's sheet, so
// insert and delete remap it as they remap a plot's window (lib/rowRange), a re-import that changed the row count clears
// it, and sort leaves it. The focused window's live windows and every other window's saved view are walked, found by the
// sheet their key names (lib/panelRowRanges.keyIsOnSheet). The callers record their own undo step first.

import { keyIsOnSheet, type PanelRowRanges } from "../lib/panelRowRanges";
import { rowRangeLabel, type RowRange } from "../lib/rowRange";
import { plotWindowView, syncPlotWindow } from "./windowDocuments";
import { useApp } from "./useApp";

type Shift = (range: RowRange) => RowRange;

const onSheet = (ranges: PanelRowRanges | undefined, datasetId: string): string[] => Object.keys(ranges ?? {}).filter((k) => keyIsOnSheet(k, datasetId));
/** The windows by position: a named link is counted once, as the named range itself (rowRangeOrderNote). */
const byPosition = (ranges: PanelRowRanges | undefined, datasetId: string): string[] => onSheet(ranges, datasetId).filter((k) => !ranges![k].named);

/** `ranges` with the windows of `datasetId` shifted; a window whose rows are all gone is removed and listed in `lost`. */
function shifted(ranges: PanelRowRanges, datasetId: string, shift: Shift, lost: string[]): PanelRowRanges | undefined {
  const out: PanelRowRanges = {};
  for (const [key, range] of Object.entries(ranges)) {
    if (!keyIsOnSheet(key, datasetId) || range.named) out[key] = range; // a named link follows its named range (store/panelRangeLinkSync), which the same edit shifted
    else {
      const next = shift(range);
      if (next.was === undefined) out[key] = next;
      else lost.push(rowRangeLabel(range));
    }
  }
  return Object.keys(out).length ? out : undefined;
}

export function mapPanelRanges(datasetId: string, shift: Shift, said: (lost: string[]) => string): void {
  const app = useApp.getState();
  const lost: string[] = [];
  const live = onSheet(app.panelRowRanges, datasetId).length ? shifted(app.panelRowRanges!, datasetId, shift, lost) : app.panelRowRanges;
  let touched = live !== app.panelRowRanges;
  const windows = app.plotWindows.map((w) => {
    if (w.kind !== "plot" || w.id === app.focusedWindowId) return w;
    const view = plotWindowView(w);
    if (!onSheet(view.panelRowRanges, datasetId).length) return w;
    touched = true;
    return syncPlotWindow(w, { ...view, panelRowRanges: shifted(view.panelRowRanges!, datasetId, shift, lost) });
  });
  if (!touched) return;
  useApp.setState({ panelRowRanges: live, plotWindows: windows });
  if (lost.length) app.setStatus(said(lost));
}

/** How many panel windows sit on the sheet (sort and Move rows say they now cover different rows). */
export function panelRangeCount(datasetId: string): number {
  const app = useApp.getState();
  const others = app.plotWindows.filter((w) => w.kind === "plot" && w.id !== app.focusedWindowId).reduce((n, w) => n + byPosition(plotWindowView(w).panelRowRanges, datasetId).length, 0);
  return others + byPosition(app.panelRowRanges, datasetId).length;
}
