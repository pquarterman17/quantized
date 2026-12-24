// Findability after a menu relabel (UX audit 10, P1-3 / P1-8): a command whose
// label changed stays reachable in the palette under its OLD name, as a
// synonym. The old text is appended to the command's `keywords`, which the
// palette ranks as a synonym match (lib/paletteRank.ts). Nothing is removed.
//
// Applied in `mergeCommands` (store/commands.ts), the one place the menubar, the
// palette and Help build their list from: commandDocs.ts owns the core commands'
// keywords, so the synonym cannot live on the command itself. Commands published by hooks (windows, history,
// relink, project lock) carry their old names in their own `keywords`.

import type { Action } from "../store/commands";

/** command id -> the label(s) it used to have (and old spellings people still type). */
export const LEGACY_LABELS: Readonly<Record<string, string>> = {
  // Label pass 1 (GUI_REDESIGN_PLAN 1.7): one spelling and one name per action.
  "import-origin-template": "Import Origin template otp otpu",
  "load-sample": "Load sample dataset bundled",
  "open-workspace": "Open workspace dwk session",
  "append-workspace": "Append workspace dwk session",
  "export-origin": "Export Origin ogs",
  "export-origin-project": "Export Origin project opj",
  "send-to-origin": "Send to Origin COM",
  "export-figure-quick": "Export figure quick dialog",
  "analysis-center": "Analysis Center",
  "surface-fit": "Surface fit z = f(x, y)",
  "map-stack-fit": "Map stack fit per pixel",
  "optical-gap": "Optical gap Tauc plot",
  "ellipse-fit": "Ellipse fit implicit curve",
  rsm: "RSM analysis strain relaxation",
  "roi-cuts": "ROI cuts box sector",
  "plot-kde2d": "2-D density KDE",
  "fit-model": "Fit model least squares",
  "method-pls": "PLS partial least squares",
  "method-lda": "LDA linear discriminant analysis",
  "method-cluster": "Clustering k-means hierarchical",
  "waterfall-export": "Waterfall data export CSV 3-D",
  autoscale: "Autoscale / reset view zoom reset auto-scale",
  "function-plot": "Function plot y = f(x)",
  "panel-overlay": "Panel: overlay separate scales Panel overlay separate scales",
  "send-figure-to-report": "Send figure to report",
  "meta-factors": "Metadata → factors",
  "time-series-pivot": "Pivot by time and key long to wide",
  trash: "Trash restore deleted datasets",
  "paste-format-parts": "Paste format choose parts",
  "argand-plot": "Argand plot imaginary vs real",
  "nyquist-plot": "Nyquist plot −imaginary vs real",
  // Vocabulary pass 2 (GUI_REDESIGN_PLAN 3.1): project, Format <object>…, graph.
  "save-workspace-quick": "Save project Save workspace",
  "clear-autosave": "Clear autosaved workspace project",
  "axis-dialog": "X axis settings",
  "legend-format": "Legend…",
  "import-wizard": "Import wizard",
  "figure-page": "Multi-panel export",
  "export-page": "Export page",
  "open-workspace-safe": "Open without layout",
  "sample-gallery": "Sample gallery",
  "figure-save": "Save editable figure",
  "figure-save-as": "Save editable figure as",
  "paste-data": "Paste data",
  "duplicate": "Duplicate active dataset",
  "select-all-datasets": "Select all datasets",
  "rename-dataset": "Rename dataset",
  "sort-worksheet": "Sort worksheet",
  "data-filter": "Data filter",
  "standardize-columns": "Z-score / min-max / rank columns",
  "stack-columns": "Stack columns to long form",
  "unstack-columns": "Unstack by category to wide form",
  "transpose": "Transpose worksheet",
  "join-by-key": "Join datasets by key",
  "resample": "Resample / align to a common grid",
  "reimport": "Re-import active dataset",
  "insert-sheet-graph": "Graph into sheet",
  "plot-type": "Plot type",
  "exchange-xy": "Exchange X–Y axes",
  "view-back": "Back to previous view",
  "view-forward": "Forward to next view",
  "label-panels": "Label all panels",
  "panel-row": "Panel side by side",
  "panel-column": "Panel stacked",
  "panel-grid": "Panel grid",
  "plot-selected-together": "Overlay in one plot",
  "stack-curves": "Stack curves",
  "insert-distance": "Distance",
  "pack-project": "Pack Project",
  "save-workspace": "Save project as Save workspace as (.dwk) session",
  "recalc-mode": "Recalc mode None cycle auto manual",
  "set-column-values": "Set Column Values",
  "y-axis-settings": "Y axis settings",
  "layer-contents": "Layer Contents Layer contents",
  "plot-setup": "Plot Setup",
  "plot-recipe-manager": "Recipe Library",
  "graph-template-save": "Save Graph Template",
  "graph-template-apply": "Apply Graph Template",
  "graph-template-default": "Set as Default for New Graphs",
  "copy-format": "Copy Format",
  "paste-format": "Paste Format",
  "graph-template-apply-many": "Apply Graph Template to Graphs",
  "paste-format-many": "Paste Format to Graphs",
  "color-gradient": "Colour gradient colour",
  "signal-processing": "Signal Processing",
  "theme": "Toggle theme",
  "toggle-excluded-rows": "Toggle greyed excluded rows",
  "left": "Toggle library panel",
  "right": "Toggle inspector panel Inspector",
  "preferences": "Settings Preferences",
  "quick-convert": "Quick Convert quick convert",
};

export function withLegacyLabels(actions: Action[]): Action[] {
  return actions.map((a) => {
    const old = LEGACY_LABELS[a.id];
    return old ? { ...a, keywords: a.keywords ? `${a.keywords} ${old}` : old } : a;
  });
}
