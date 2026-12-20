// A notice on the plot when its FIXED axis range leaves not one point visible (a blank canvas that says nothing). It names the
// range and offers "Reset to autoscale": one undoable step (Back view for the live plot, Undo for a background window). It
// never changes a range by itself, and it goes away when a point is visible again. Lazy: loaded with the first plot, drawn
// only in this state. `view` + `windowId` = a background window (its own range); without them, the live plot.

import { useMemo } from "react";

import { anyRangeFixed, fixedRangesHideEverything, type FixedRanges } from "../../lib/rangeHidesAll";
import type { PlotPayload } from "../../lib/plotdata";
import type { PlotView } from "../../lib/plotview";
import { patchBackgroundView } from "../../store/windowViewEdit";
import { useApp } from "../../store/useApp";

const lim = (l: readonly [number | null, number | null]) => `${l[0] ?? "auto"} to ${l[1] ?? "auto"}`;

/** Say which fixed ranges the plot holds, e.g. "X 1000 to 2000; Y 0 to 1". */
function describe(r: FixedRanges): string {
  const parts: string[] = [];
  if (r.xLim) parts.push(`X ${lim(r.xLim)}`);
  if (r.yLim) parts.push(`Y ${lim(r.yLim)}`);
  if (r.y2Lim) parts.push(`right Y ${lim(r.y2Lim)}`);
  return parts.join("; ");
}

export default function RangeHiddenNotice({ payload, view, windowId }: { payload: PlotPayload; view?: PlotView; windowId?: string }) {
  const [lx, ly, l2] = [useApp((s) => s.xLim), useApp((s) => s.yLim), useApp((s) => s.y2Lim)];
  const [xLim, yLim, y2Lim] = view ? [view.xLim, view.yLim, view.y2Lim] : [lx, ly, l2];
  const hides = useMemo(() => fixedRangesHideEverything(payload, { xLim, yLim, y2Lim }), [payload, xLim, yLim, y2Lim]);
  if (!hides || !anyRangeFixed({ xLim, yLim, y2Lim })) return null;
  const reset = (): void => {
    if (windowId) return patchBackgroundView(windowId, { xLim: null, yLim: null, y2Lim: null, xStep: null, yStep: null, y2Step: null }, "reset axis ranges to autoscale");
    const s = useApp.getState();
    const before = { xLim: s.xLim, yLim: s.yLim, ...(s.y2Lim ? { y2Lim: s.y2Lim } : {}) };
    s.recordView(before, { xLim: null, yLim: null, ...(s.y2Lim ? { y2Lim: null } : {}) });
    s.setStatus("axis ranges reset to autoscale (Back view brings them back)");
  };
  return (
    <div
      role="status"
      data-range-hidden-notice=""
      className="qzk-glass"
      style={{ position: "absolute", top: "45%", left: "50%", transform: "translate(-50%, -50%)", zIndex: 5, maxWidth: "80%", display: "flex", alignItems: "center", gap: 8, padding: "4px 8px", fontSize: 12 }}
    >
      <span>No point is inside the fixed axis range ({describe({ xLim, yLim, y2Lim })}), so the plot is blank.</span>
      <button type="button" className="qz-btn" onClick={reset}>Reset to autoscale</button>
    </div>
  );
}
