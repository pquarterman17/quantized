// Writes a plot-setup plan (lib/plotSetup.ts) through the store actions the
// plot already uses -- setXKey, setYKeys, setErrorRoles, setPointLabels -- as
// ONE undo step. Lazy (the role grid's only caller).

import { DEFAULT_TOP_N } from "../../../lib/pointLabels";
import { OWN_X, planPlotSetup, withRole, type PlotRole, type PlotSetupPlan } from "../../../lib/plotSetup";
import type { PointLabels } from "../../../lib/pointLabels";
import { ensureRowNumberChannel } from "../../../store/rowNumberX";
import { confirmErrorBindings } from "../../../lib/errorRoleConfirm";
import { commitErrorRoles } from "../../workshops/graphbuilder/errorRolesCommit";
import { asOneEditStep } from "../../../store/undoStep";
import { plotIntentStageTab, useApp } from "../../../store/useApp";

/** Apply the roles of a plot setup whose X is the sheet's row number: the "Row number" column is added first (the same undo step), then
 *  it is the X of a plan made over the sheet as it is then. `roles` has the sheet's own X where the row number was picked. */
export function pickRowNumberAndApply(id: string, roles: Record<number, PlotRole>, pointLabels: PointLabels | null): void {
  const get = useApp.getState;
  asOneEditStep(get, "plot setup", () => {
    const channel = ensureRowNumberChannel(id);
    const ds = get().datasets.find((d) => d.id === id);
    if (channel === null || !ds) return;
    const next = withRole(Object.fromEntries(Object.entries(roles).filter(([c]) => Number(c) !== OWN_X)), channel, "x");
    const { plan } = planPlotSetup(ds, next, pointLabels);
    if (plan) applyPlotSetup(id, plan);
  });
}

/** Apply `plan` to dataset `id`: rebinds the plot to it first when another
 *  dataset is focused (the explicit plot intent), then sets the roles. */
export function applyPlotSetup(id: string, plan: PlotSetupPlan): void {
  const get = useApp.getState;
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return;
  if (get().activeId !== id) get().setActive(id);
  const tab = plotIntentStageTab(ds);
  if (get().stageTab !== tab) useApp.setState({ stageTab: tab });
  asOneEditStep(get, "plot setup", () => {
    const s = get();
    s.setXKey(plan.xKey);
    s.setYKeys(plan.yKeys);
    if (plan.errorRoles) {
      commitErrorRoles(get(), id, plan.errorRoles);
      confirmErrorBindings(id, plan.decided);
    }
    if (plan.label !== "keep") {
      const was = get().pointLabels;
      s.setPointLabels(plan.label === null ? null : { mode: "all", topN: DEFAULT_TOP_N, ...(was && !was.text ? was : {}), key: plan.label });
    }
  });
  get().setStatus(`plot setup: ${plan.yKeys.length} Y column${plan.yKeys.length === 1 ? "" : "s"}`);
}
