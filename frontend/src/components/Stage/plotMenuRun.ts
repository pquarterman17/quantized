// What the plot menu's rows run that needs its own modules: loaded on the pick,
// so opening the menu (and the startup preload lists) do not carry them.

import { captureAnalysisSelection } from "../../lib/analysisSelection";
import { axisDraft, type AxisDraft } from "../../lib/axisDialogModel";
import { commitAxisDrafts } from "../../lib/axisDraftsCommit";
import type { MenuAxis } from "../../lib/plotMenu";
import { pageSeededView } from "../../lib/statPageAxes";
import { useAnalysisSelection } from "../../store/analysisSelection";
import { useApp } from "../../store/useApp";

type Get = typeof useApp.getState;

export { insertShade, insertTitle } from "./plotInsert";

/** Reverse and tick format go through the Axis dialog's own draft and commit, so both edit the same fields. An
 *  edited right axis stops inheriting Y's format, or the edit would be written back as "inherit". */
export function editAxis(get: Get, axis: MenuAxis, change: (d: AxisDraft) => AxisDraft): void {
  const draft = axisDraft(pageSeededView(get()), axis);
  commitAxisDrafts({ [axis]: change(axis === "y2" ? { ...draft, inheritFmt: false } : draft) });
}

/** "Fit this curve": the fit window takes exactly `channel` of dataset `id`, whatever the Library selection holds. */
export function fitCurve(get: Get, id: string | undefined, channel: number): void {
  const s = get();
  if (id && s.activeId !== id) return; // another graph came to the front while this module loaded: `channel` would name one of its columns
  if (id) {
    const selection = captureAnalysisSelection(
      { datasets: s.datasets, activeId: id, selectedIds: [], xKey: s.xKey, yKeys: [channel], seriesOrder: null, errKeys: s.errKeys, selection: null, range: null }, // picked rows are offered by the fit window, never applied on their own
      "plot",
    );
    useAnalysisSelection.getState().setSelection("curvefit", selection);
  }
  s.setCurveFitOpen(true);
}

/** Take one curve off the graph, as one undo step, from whichever Y axis it is on. */
export function removeCurve(get: Get, channel: number, plotted: readonly number[]): void {
  const s = get();
  const yKeys = plotted.filter((c) => c !== channel);
  const onY2 = s.y2Keys?.includes(channel);
  const y2Keys = onY2 ? s.y2Keys!.filter((c) => c !== channel) : s.y2Keys;
  const yAxisOf = { ...s.yAxisOf };
  delete yAxisOf[channel];
  s.recordHistory("remove curve from graph");
  useApp.setState({
    yKeys,
    y2Keys: y2Keys?.length ? y2Keys : null,
    yAxisOf,
    ...(onY2 && !y2Keys?.length ? { y2Lim: null, y2Scale: null, y2Step: null, y2AxisLabel: "" } : {}),
  });
  s.recordMacro(`Y channels → ${yKeys.join(",")}`, `qz.setYKeys([${yKeys.join(", ")}])`);
  if (onY2) s.recordMacro(`Y2 channels → ${y2Keys?.join(",") || "none"}`, `qz.setY2Keys(${y2Keys?.length ? `[${y2Keys.join(", ")}]` : "None"})`);
}
