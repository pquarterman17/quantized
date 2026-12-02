// "Open in tool" for the two outputs that can be read over an X window: Time series' "Add as worksheet" and Fit model's
// "Save as worksheet" (lane reopen-outputs). Lazy: reached from store/toolReopenOpen only.
//
// These two tools already take a recipe from a saved snapshot result (the Time series request, Fit model's `openWith`),
// so the output reopens through the SAME doors, with the recipe rebuilt from the settings the commit recorded
// (lib/outputReopenRecipes). The recorded X window (and Fit model's predictor) is put back by the caller, through
// `reopenSnapshotOnWindow`, which refuses before this runs when the source changed or the column moved.
//
// No editing session is started: a commit from the reopened tool ADDS an output (an identical one is "already added"). The
// in-place Replace path now records the window like an add (store/analysisOutputReplace), but these tools show no
// Replace / Add-as-new banner, so no session is started here.

import type { ReopenPlan } from "../lib/committedOutputReopen";
import { fitModelRecipeOfSettings, saveColumnsOfSettings, timeSeriesRecipeOfSettings } from "../lib/outputReopenRecipes";
import { FIT_MODEL_COLUMNS_ID } from "../lib/fitModelRecipe";
import { useAnalysisExtras } from "./analysisExtras";
import { useFitModelStore } from "./fitModel";
import { useToolResultRequest } from "./toolResultRequest";
import { useApp } from "./useApp";

/** Whether `tool` is one of the two X-window outputs' tools. */
export const isXWindowOutputTool = (tool: string): boolean => tool === "time-series" || tool === FIT_MODEL_COLUMNS_ID;

/** Whether the tool of an X-window output is open now (the window lands in its slot at once when it is). */
export const xWindowOutputToolOpen = (tool: string): boolean =>
  tool === FIT_MODEL_COLUMNS_ID ? useFitModelStore.getState().open : useAnalysisExtras.getState().open.includes("time-series");

/** True when the tool opened with the recorded settings. Fail closed: a missing source, or settings that do not parse
 *  against it, open nothing and say why. */
export function reopenXWindowOutput(plan: Extract<ReopenPlan, { ok: true }>, resultName: string, notice: string | null): boolean {
  const app = useApp.getState();
  const source = plan.sourceId ? app.datasets.find((dataset) => dataset.id === plan.sourceId) : undefined;
  const refuse = (why: string): boolean => {
    app.setStatus(`${plan.label}: ${why} ${plan.toolLabel} was not opened.`, "danger");
    return false;
  };
  if (!source) return refuse(notice ?? "the recorded source worksheet no longer exists.");
  if (plan.tool === FIT_MODEL_COLUMNS_ID) {
    const recipe = fitModelRecipeOfSettings(plan.seed, source);
    if (!recipe) return refuse("its recorded model cannot be restored on this worksheet (a column moved or is gone).");
    app.setActive(source.id);
    useFitModelStore.getState().openWith(recipe);
    // The residual / interval columns the output was saved with come back checked in Save columns.
    useFitModelStore.getState().setSaveColumns(saveColumnsOfSettings(plan.seed));
  } else {
    const recipe = timeSeriesRecipeOfSettings(plan.seed, source);
    if (!recipe) return refuse("its recorded settings cannot be restored on this worksheet (the channel moved or is gone).");
    app.setActive(source.id);
    useToolResultRequest.getState().request({ timeSeries: recipe });
    useAnalysisExtras.getState().show("time-series");
  }
  useApp.getState().setStatus(notice ?? `opened ${plan.toolLabel} with the settings of “${resultName}”; a commit adds a new output`, notice ? "warn" : "ok");
  return true;
}
