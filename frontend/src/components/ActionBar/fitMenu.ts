// The bar's Fit menu: the fitting tools, the analyses used last, and what the dataset's technique suggests. Every row is
// the Analyze command itself (its requirement check, its recents entry), so nothing here can drift from the menu.

import { TECHNIQUE_WORKFLOWS } from "../../lib/techniqueWorkflow";
import { techniqueOf } from "../../lib/techniqueDefaults";
import { useAnalysisCenter } from "../../store/analysisCenter";
import type { Dataset } from "../../lib/types";
import type { ContextMenuItem } from "../overlays/contextMenuTypes";
import type { BarCommands } from "./useBarCommands";

const FITS = ["curvefit", "surface-fit", "ellipse-fit"];
/** Workflow steps that are not analyses: they have their own controls on the bar or in the Library. */
const NOT_ANALYSES = new Set(["quick-plot", "configure-figure", "graph-builder", "pipeline", "plot-recipe-manager", "data-filter"]);

export function fitItems(cmd: BarCommands, dataset: Dataset | undefined): ContextMenuItem[] {
  const seen = new Set(FITS);
  const take = (ids: readonly string[], n: number) => {
    const fresh = [...new Set(ids)].filter((id) => !seen.has(id) && !NOT_ANALYSES.has(id) && cmd.find(id)?.group === "Analyze").slice(0, n);
    fresh.forEach((id) => seen.add(id));
    return fresh;
  };
  const flow = TECHNIQUE_WORKFLOWS[techniqueOf(dataset)];
  const recent = take(useAnalysisCenter.getState().recent, 3);
  const suggested = take(flow.stages.flatMap((stage) => stage.actions), 4);
  return [
    ...cmd.items(FITS),
    ...(recent.length ? [{ header: "Recent" } as const, ...cmd.items(recent)] : []),
    ...(suggested.length ? [{ header: `For ${flow.label}` } as const, ...cmd.items(suggested)] : []),
  ];
}
