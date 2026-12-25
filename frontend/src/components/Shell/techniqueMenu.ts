// The status-bar technique chip's menu: the tools for the dataset's technique,
// the general tools (always listed), and the correction. Loaded on first use.

import { TECHNIQUE_WORKFLOWS, type TechniqueActionId } from "../../lib/techniqueWorkflow";
import { SHORT_LABEL } from "../../lib/techniqueGuidance";
import { effectiveTechnique } from "../../lib/windowLayout/analysisGuide";
import type { Dataset } from "../../lib/types";
import { runCommandById, runTechniqueWorkspaceAction, techniqueActionDefinition } from "../../store/techniqueWorkspaceRun";
import type { ContextMenuItem } from "../overlays/ContextMenu";
import { techniqueRows } from "./techniqueRows";

/** Tools that work on any data: listed whatever the technique. */
export const GENERAL_TOOLS: readonly TechniqueActionId[] = [
  "configure-figure", "graph-builder", "signal-processing", "data-filter", "curvefit", "stats-chooser",
];

/** Rows that keep the menu within the context-menu cap of 14. */
const SPECIFIC_MAX = 6;

/** `activeId`: the plotted dataset, the one tools act on. */
export function techniqueMenuItems(ds: Dataset, activeId: string | null): ContextMenuItem[] {
  const { technique } = effectiveTechnique(ds);
  const elsewhere = activeId === ds.id ? null : `Tools run on the plotted dataset; select ${ds.name} in the Library to run them on it.`;
  const rows = (ids: readonly TechniqueActionId[]): ContextMenuItem[] =>
    ids.flatMap((id) => {
      const action = techniqueActionDefinition(id);
      if (!action) return [];
      const run = () => void runTechniqueWorkspaceAction(id, ds.id);
      return [{ label: action.label, run, disabled: elsewhere !== null, title: elsewhere ?? action.description }];
    });
  const specific = technique === "generic"
    ? []
    : [...new Set(TECHNIQUE_WORKFLOWS[technique].stages.flatMap((s) => s.actions))]
        .filter((id) => !GENERAL_TOOLS.includes(id) && !["quick-plot", "pipeline", "plot-recipe-manager"].includes(id))
        .slice(0, SPECIFIC_MAX);
  return [
    ...(specific.length ? [{ header: `Tools for ${SHORT_LABEL[technique]}` }, ...rows(specific)] : []),
    { header: "General tools" },
    ...rows(GENERAL_TOOLS),
    { separator: true },
    { label: "All analysis tools…", run: () => runCommandById("analysis-center") },
    { label: "Set technique", submenu: techniqueRows(ds) },
  ];
}
