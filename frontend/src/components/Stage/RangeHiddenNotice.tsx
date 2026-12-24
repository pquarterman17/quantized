// A notice on the plot when its FIXED axis range leaves not one point visible (a blank canvas that says nothing). It names the
// range and offers "Reset to autoscale": one undoable step (Back view for the live plot, Undo for a background window). It
// never changes a range by itself, and it goes away when a point is visible again. Lazy: loaded with the first plot, drawn
// only in this state. `view` + `windowId` = a background window (its own range); without them, the live plot.

import { useMemo } from "react";

import { anyRangeFixed, fixedRangesHideEverything, type FixedRanges } from "../../lib/rangeHidesAll";
import type { PlotPayload } from "../../lib/plotdata";
import type { PlotView } from "../../lib/plotview";
import type { DefaultTrace, SeriesStyle } from "../../lib/types";
import { resetAxisRanges } from "../../store/axisRangeReset";
import { useApp } from "../../store/useApp";
import { Button } from "../primitives/ButtonSelect";

const lim = (l: readonly [number | null, number | null]) => `${l[0] ?? "auto"} to ${l[1] ?? "auto"}`;

/** Say which fixed ranges the plot holds, e.g. "X 1000 to 2000; Y 0 to 1". */
export function describeRanges(r: FixedRanges): string {
  const parts: string[] = [];
  if (r.xLim) parts.push(`X ${lim(r.xLim)}`);
  if (r.yLim) parts.push(`Y ${lim(r.yLim)}`);
  if (r.y2Lim) parts.push(`right Y ${lim(r.y2Lim)}`);
  return parts.join("; ");
}

interface Props {
  payload: PlotPayload;
  /** How the curves are drawn (see `InkContext`): the notice is silent whenever ink may reach the view some other way. */
  styles?: readonly (SeriesStyle | undefined)[];
  defaultTrace?: DefaultTrace;
  /** Error bars, error spans or graph layers are on the plot. */
  moreInk?: boolean;
  view?: PlotView;
  windowId?: string;
}

export default function RangeHiddenNotice({ payload, styles, defaultTrace, moreInk, view, windowId }: Props) {
  const layers = useApp((s) => (view ? view.layers.length : s.layers.length)); // a graph layer is ink that is not a curve
  const live = [useApp((s) => s.xLim), useApp((s) => s.yLim), useApp((s) => s.y2Lim), useApp((s) => s.xScale), useApp((s) => s.yScale), useApp((s) => s.y2Scale)] as const;
  const [xLim, yLim, y2Lim, xScale, yScale, y2Scale] = view ? [view.xLim, view.yLim, view.y2Lim, view.xScale, view.yScale, view.y2Scale] : live;
  const hides = useMemo(
    () => fixedRangesHideEverything(payload, { xLim, yLim, y2Lim }, { styles, defaultTrace, moreInk: moreInk || layers > 0, xScale, yScale, y2Scale }),
    [payload, xLim, yLim, y2Lim, styles, defaultTrace, moreInk, layers, xScale, yScale, y2Scale],
  );
  if (!hides || !anyRangeFixed({ xLim, yLim, y2Lim })) return null;
  return (
    <div
      role="status"
      data-range-hidden-notice=""
      className="qzk-glass"
      style={{ position: "absolute", top: "45%", left: "50%", transform: "translate(-50%, -50%)", zIndex: 5, maxWidth: "80%", display: "flex", alignItems: "center", gap: 8, padding: "4px 8px", fontSize: 12 }}
    >
      <span>No curve of this graph is inside the fixed axis range ({describeRanges({ xLim, yLim, y2Lim })}).</span>
      <Button type="button" onClick={() => resetAxisRanges(windowId)}>Reset to autoscale</Button>
    </div>
  );
}
