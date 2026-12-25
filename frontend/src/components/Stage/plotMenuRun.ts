// What the plot menu's rows run that needs its own modules: loaded on the pick,
// so opening the menu (and the startup preload lists) do not carry them.

import { axisDraft, type AxisDraft } from "../../lib/axisDialogModel";
import { commitAxisDrafts } from "../../lib/axisDraftsCommit";
import type { MenuAxis } from "../../lib/plotMenu";
import { pageSeededView } from "../../lib/statPageAxes";
import { seedAnalysisSelection, useAnalysisSelection } from "../../store/analysisSelection";
import { useApp } from "../../store/useApp";

export { insertShade, insertTitle } from "./plotInsert";

/** Reverse and tick format go through the Axis dialog's own draft and commit, so both edit the same fields. */
export function editAxis(axis: MenuAxis, change: (d: AxisDraft) => AxisDraft): void {
  commitAxisDrafts({ [axis]: change(axisDraft(pageSeededView(useApp.getState()), axis)) });
}

/** "Fit this curve": the fit window takes `channel` of dataset `id` as its Y, not the first one drawn. */
export function fitCurve(id: string | undefined, channel: number): void {
  if (id) {
    seedAnalysisSelection("curvefit", "plot");
    useAnalysisSelection.getState().updateItem(id, { yKeys: [channel] }, "curvefit");
  }
  useApp.getState().setCurveFitOpen(true);
}
