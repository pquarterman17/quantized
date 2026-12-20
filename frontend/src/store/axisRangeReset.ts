// "Reset to autoscale" for a plot whose fixed axis ranges leave no point visible (components/Stage/RangeHiddenNotice). One
// undoable step: Back view for the live plot, Undo for a background window (its view is patched with a history label).

import { patchBackgroundView } from "./windowViewEdit";
import { useApp } from "./useApp";

/** Clear the fixed X / Y / right-Y ranges of a plot window (`windowId`), or of the live plot. Never run by itself. */
export function resetAxisRanges(windowId?: string): void {
  if (windowId) {
    patchBackgroundView(windowId, { xLim: null, yLim: null, y2Lim: null, xStep: null, yStep: null, y2Step: null }, "reset axis ranges to autoscale");
    return;
  }
  const s = useApp.getState();
  const before = { xLim: s.xLim, yLim: s.yLim, ...(s.y2Lim ? { y2Lim: s.y2Lim } : {}) };
  s.recordView(before, { xLim: null, yLim: null, ...(s.y2Lim ? { y2Lim: null } : {}) });
  s.setStatus("axis ranges reset to autoscale (Back view brings them back)");
}
