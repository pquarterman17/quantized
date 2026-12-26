// Menu enablement (UX audit 10, P1-1): a command with nothing to act on is
// DISABLED with a reason in its tooltip, the way every Analyze item already is,
// instead of enabled and then either doing nothing or posting a red toast.
//
// One table keyed by command id, applied once over the built registry
// (`withMenuAvailability`, appCommands.ts). Keeping it out of the ~25 command
// modules means the rule set is reviewable in one place and the modules that
// sit at their line ceilings do not grow. A command that already declares its
// own `disabled` keeps it: the two combine, and its own reason wins.
//
// Lazy-only, like commands/analysisCommands.ts: appCommands.ts is the one
// importer. Menus and the palette evaluate `disabled` when they open, never at
// build time, so the predicates read live state.

import { AUX_VIEW_HAS_OWN_EXPORT, AUX_VIEW_IS_NOT_XY, auxFigureViewShown } from "../lib/auxFigureView";
import { planBrowse, type BrowseBy } from "../lib/browseGraph";
import type { StoreGet } from "../lib/exportActive";
import { loadGraphTemplates } from "../lib/figuredoc";
import { formatCopied } from "../lib/formatCopied";
import { canRepeat, lastDialogCommand, lastOpenedDialog } from "../lib/lastAction";
import { panelCellCount } from "../lib/panelChannelCells";
import { NEEDS_DATASET } from "../lib/menuReasons";
import { formulaView, resolveWorksheetTarget } from "../lib/worksheetTarget";
import type { Action } from "../store/commands";
import { ownStep } from "../store/viewHistory";

export { NEEDS_DATASET };
const NEEDS_TWO_SELECTED = "Select 2 or more datasets in the Library first";
const NEEDS_TWO_DATASETS = "Needs 2 or more datasets";

interface Rule {
  off: (s: StoreGet) => boolean;
  why: string | ((s: StoreGet) => string);
}

const noActive: Rule = { off: (s) => !s().activeId, why: NEEDS_DATASET };
// a row/column/grid panel is one cell per plotted Y channel: one dataset with 2+ channels is enough
const fewCells: Rule = { off: (s) => panelCellCount(s().selectedIds, s().datasets, "grid") < 2, why: NEEDS_TWO_SELECTED };
const fewSelected: Rule = { off: (s) => s().selectedIds.length < 2, why: NEEDS_TWO_SELECTED };
const fewDatasets: Rule = { off: (s) => s().datasets.length < 2, why: NEEDS_TWO_DATASETS };
// Same condition, same words as "noActive" (UX menus audit N2): one phrase for "nothing to act on".
const noDatasets: Rule = { off: (s) => s().datasets.length === 0, why: NEEDS_DATASET };

/** Nothing a .dwk would hold. Reports, saved figures, folders and a cleared project are all worth saving with
 *  no dataset loaded (Ctrl+S saves them), so "no datasets" alone does not turn Save off. */
const nothingToSave = (s: StoreGet): boolean => {
  const a = s();
  if (a.projectDirty || a.currentProject) return false;
  const held = [a.datasets, a.folders, a.workbooks, a.smartFolders, a.reports, a.analysisResults, a.originFigures, a.editableFigures, a.figureDocs, a.pages, a.macroSteps];
  return held.every((list) => list.length === 0) && !a.plotWindows.some((w) => w.kind === "snapshot");
};
const emptyProject: Rule = { off: nothingToSave, why: NEEDS_DATASET };

const NO_PAGE = "Needs an imported multi-panel page";
const noPage: Rule = { off: (s) => s().composition?.kind !== "spatial", why: NO_PAGE };

/** Stepping the graph's curve: off with the reason the step itself would give (lib/browseGraph). */
const browse = (by: BrowseBy, delta: 1 | -1): Rule => {
  const plan = (s: StoreGet) => (s().activeId ? planBrowse(s(), by, delta) : null);
  return {
    off: (s) => plan(s)?.ok !== true,
    why: (s) => {
      const p = plan(s);
      return p && !p.ok ? p.why : NEEDS_DATASET;
    },
  };
};

/** Why the front worksheet cannot show formulas (null: it can). */
const formulasBlocked = (s: StoreGet): string | null => {
  const t = resolveWorksheetTarget(s());
  return t.kind === "none" ? t.reason : (formulaView(t.key)?.why ?? null);
};

const noCopiedFormat: Rule = { off: () => !formatCopied.current, why: "Copy a graph's format first" };
const noTemplates: Rule = { off: () => loadGraphTemplates().length === 0, why: "Save a graph template first" };
const nothingToRepeat: Rule = { off: () => !canRepeat(), why: "Nothing to repeat yet: run a data transform first" };

/** Ids that act on the active dataset or its plot. */
const NEEDS_ACTIVE: readonly string[] = [
  // Data
  "duplicate", "reimport", "split", "transpose", "stack-columns", "unstack-columns", "remove-duplicate-rows",
  "fill-missing-values", "standardize-columns", "sort-worksheet", "add-column", "tabulate", "row-statistics", "frequency-count", "data-filter",
  // File: export and figure document
  "export-csv", "export-hdf5", "export-origin", "send-to-origin", "export-worksheet", "export-page", "figure-save",
  "figure-save-as", "figure-save-recipe",
  // Plot: axes, display, layout, build and export
  "autoscale", "smart-autoscale", "axis-dialog", "xLog", "yLog", "xTickFormat", "yTickFormat", "y-axis-settings", "grid", "legend",
  "stacked", "panel-fit", "arrange-panels", "label-panels", "page-setup", "statMode", "facet-by-column", "break-x-axis", "break-y-axis",
  "plot-in-new-window", "plot-setup", "layer-contents", "add-curve-from", "color-gradient", "stack-curves", "legend-format", "link-x-axis",
  "link-y-axis", "plot-type", "graph-template-save", "graph-template-apply", "graph-template-default",
  "graph-template-apply-many", "copy-format", "paste-format", "paste-format-parts", "paste-format-many", "send-figure-to-report",
  "waterfall", "waterfall-export", "quick-export", "export-figure-again", "export-figure", "export-figure-quick", "figure-builder", "figure-page",
  "graph-builder", "ternary-figure", "field-figure", "contour-scattered",
  "plot-parallel", "plot-hexbin", "plot-kde2d", "plot-pareto", "plot-blandAltman",
  // Insert: a drawing tool or layer needs a plot to draw on
  "insert-arrow", "insert-line", "insert-rect", "insert-ellipse", "insert-textbox", "insert-slope", "insert-distance", "insert-angle", "insert-scalebar", "insert-sig-bracket", "insert-inset", "insert-image",
  "insert-table",
  // Plot menu rows (plotMenuCommands.ts)
  "tool-pointer", "tool-pan", "tool-zoom", "tool-cursor", "tool-measure", "tool-stats", "tool-integ", "tool-fwhm", "tool-qfit", "tool-select", "tool-lasso", "new-plot-line", "new-plot-scatter", "new-plot-lineSymbol", "new-plot-column", "new-plot-area", "new-plot-doubleY", "insert-title", "insert-refline", "insert-shade", "format-curves",
  // Edit
  "rename-dataset",
  "signal-normalize-peak", "signal-normalize-range", "signal-normalize-zscore", "signal-normalize-area", "signal-normalize-reference",
  "graph-browser", "pick-points",
  // Analyze: the direct SPC / life launchers open a test that reads columns
  "quality-control-chart", "quality-capability", "quality-life-distribution",
];

const RULES: Record<string, Rule> = {
  ...Object.fromEntries(NEEDS_ACTIVE.map((id) => [id, noActive])),
  "exchange-xy": noActive,
  "inset-mode": noActive,
  "recalc-now": noDatasets,
  resample: noDatasets,
  "combine-scans": noDatasets,
  "meta-factors": noDatasets,
  "named-ranges": noDatasets,
  "export-animation": noDatasets,
  "save-workspace": emptyProject,
  "close-project": { off: (s) => emptyProject.off(s) && !s().currentProject && !s().browserFileName, why: NEEDS_DATASET },
  "save-workspace-quick": emptyProject,
  "insert-sheet-graph": {
    off: (s) => !s().activeId || !(s().editableFigures.length > 0 || s().plotWindows.some((w) => w.kind === "plot")),
    why: (s) => (s().activeId ? "Open or save a graph first" : NEEDS_DATASET),
  },
  "browse-column-next": browse("column", 1),
  "browse-column-prev": browse("column", -1),
  "browse-sheet-next": browse("sheet", 1),
  "browse-sheet-prev": browse("sheet", -1),
  "arrange-panels": { off: (s) => !s().activeId || noPage.off(s), why: (s) => (s().activeId ? NO_PAGE : NEEDS_DATASET) },
  "arrange-panels-grid": noPage,
  "show-formulas": { off: (s) => formulasBlocked(s) !== null, why: (s) => formulasBlocked(s) ?? "" },
  "repeat-last-action": nothingToRepeat,
  "repeat-last-reversed": nothingToRepeat,
  "reopen-last-dialog": { off: () => !lastOpenedDialog() && !lastDialogCommand(), why: "No dialog has been opened yet" },
  "paste-format": noCopiedFormat,
  "paste-format-parts": noCopiedFormat,
  "paste-format-many": noCopiedFormat,
  "graph-template-apply": noTemplates,
  "graph-template-apply-many": noTemplates,
  merge: fewSelected,
  "plot-selected-together": fewSelected,
  "panel-row": fewCells,
  "panel-column": fewCells,
  "panel-grid": fewCells,
  "panel-overlay": fewSelected,
  "dataset-math": fewDatasets,
  "join-by-key": fewDatasets,
  "export-consolidated": noDatasets,
  "export-data": noDatasets,
  "export-origin-project": noDatasets,
  // The format shortcuts (File > Export PDF / SVG / PNG) take the same dataset gate as Export figure….
  "export-pdf": noActive,
  "export-svg": noActive,
  "export-png": noActive,
  "scale-x-log": noActive,
  "scale-x-linear": noActive,
  "scale-y-log": noActive,
  "scale-y-linear": noActive,
  "remove-all": { off: (s) => s().datasets.length === 0, why: "Nothing to remove" },
  "view-back": { off: (s) => !ownStep(s()), why: "No earlier view to go back to" },
  "view-forward": { off: (s) => !ownStep(s(), true), why: "No later view to go forward to" },
};

/** UX menus audit M1: while a Plots2 or polar-map view is the stage, these act on the HIDDEN XY
 *  plot, so they are disabled with a reason. First, the exports: each of those views has its own
 *  Export (the button above its preview), and the File > Export figure entries would export the
 *  wrong figure. Plot type… stays enabled: it is the way back. */
const AUX_OWN_EXPORT: readonly string[] = [
  "quick-export", "export-figure-again", "export-figure", "export-figure-quick", "export-pdf", "export-svg", "export-png", "copy-figure", "figure-page",
  "figure-builder", "export-page", "page-setup", "send-figure-to-report",
];
/** Second, everything that draws on or restyles the XY canvas: axes, legend, curves, layout, Insert tools. */
const AUX_XY_ONLY: readonly string[] = [
  "tool-pointer", "tool-pan", "tool-zoom", "tool-cursor", "tool-measure", "tool-stats", "tool-integ", "tool-fwhm", "tool-qfit", "tool-select", "tool-lasso", "new-plot-line", "new-plot-scatter", "new-plot-lineSymbol", "new-plot-column", "new-plot-area", "new-plot-doubleY", "insert-title", "insert-refline", "insert-shade", "format-curves",
  "autoscale", "smart-autoscale", "axis-dialog", "y-axis-settings", "xLog", "yLog", "xTickFormat", "yTickFormat", "exchange-xy", "link-x-axis",
  "link-y-axis", "scale-x-log", "scale-x-linear", "scale-y-log", "scale-y-linear", "view-back", "view-forward", "grid",
  "legend", "legend-format", "statMode", "inset-mode", "color-gradient", "stack-curves", "layer-contents", "add-curve-from", "copy-format",
  "paste-format", "paste-format-parts", "paste-format-many", "graph-template-save", "graph-template-apply", "graph-template-default",
  "graph-template-apply-many", "stacked", "panel-fit", "arrange-panels", "label-panels", "facet-by-column", "break-x-axis", "break-y-axis", "waterfall",
  "waterfall-export", "error-bars", "insert-arrow", "insert-line", "insert-rect", "insert-ellipse", "insert-textbox",
  "insert-slope", "insert-distance", "insert-angle", "insert-scalebar",
  "insert-inset", "insert-image", "insert-table",
];
const AUX_REASON: ReadonlyMap<string, string> = new Map([
  ...AUX_OWN_EXPORT.map((id): [string, string] => [id, AUX_VIEW_HAS_OWN_EXPORT]),
  ...AUX_XY_ONLY.map((id): [string, string] => [id, AUX_VIEW_IS_NOT_XY]),
]);

const text = (why: Rule["why"], s: StoreGet): string => (typeof why === "function" ? why(s) : why);
const own = <T,>(v: T | (() => T) | undefined): T | undefined => (typeof v === "function" ? (v as () => T)() : v);

/** `actions` with the nothing-to-act-on rules above merged into each command's
 *  `disabled` / `disabledReason`. */
export function withMenuAvailability(actions: Action[], s: StoreGet): Action[] {
  return actions.map((action) => {
    const rule = RULES[action.id];
    const needsData = NEEDS_ACTIVE.includes(action.id);
    const aux = AUX_REASON.get(action.id);
    if (!rule && !aux) return action;
    // Order of reasons: the command's own, then "this view is not XY" (it is on screen, so the
    // user can see why), then the nothing-to-act-on rule.
    const auxOff = () => aux !== undefined && auxFigureViewShown(s());
    return {
      ...action,
      disabled: () => own(action.disabled) === true || auxOff() || (needsData && !s().activeId) || (rule?.off(s) ?? false),
      disabledReason: () =>
        own(action.disabled) === true ? own(action.disabledReason) : auxOff() ? aux : needsData && !s().activeId ? NEEDS_DATASET : rule ? text(rule.why, s) : undefined,
    };
  });
}

/** The rule ids, for the test that every one names a real command. */
export const AVAILABILITY_RULE_IDS: readonly string[] = [...Object.keys(RULES), ...AUX_REASON.keys()];
