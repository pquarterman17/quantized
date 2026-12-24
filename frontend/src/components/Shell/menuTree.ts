// Where every command sits in the menu bar, as data. Split from appMenuPlacement.ts
// (module size); the builder is menuTreeBuild.ts.
import { menuHome } from "./appMenuPlacement";

// ── The menu tree (GUI_REDESIGN_PLAN section 4) ──
// Each menu as the user reads it: command ids in order, separators, headers and
// flyouts. Structure is data: menuTree.test.ts pins the row caps and that every
// command is either here or listed as search-only.

export type MenuEntry =
  /** A command id. A trailing "*" lists every command whose id starts so. */
  | string
  /** A command under a shorter name, where the flyout or header supplies the rest. */
  | { id: string; as: string }
  /** The first of these commands that is enabled (else the last listed one). */
  | { any: readonly string[]; as: string }
  | { header: string }
  | { flyout: string; items: readonly MenuEntry[] }
  /** Rows the app generates: see menuTreeBuild.ts. */
  | { rows: "openRecent" | "history" | "analyzeRecent" };

export const MENU_TREE: Readonly<Record<string, readonly MenuEntry[]>> = {
  File: [
    {
      flyout: "New",
      items: [
        { id: "new-workbook", as: "Workbook" },
        { id: "window-new", as: "Graph window" },
        { id: "new-note", as: "Note" },
        { id: "new-folder", as: "Folder" },
      ],
    },
    "open-workspace",
    { rows: "openRecent" },
    "-",
    "save-workspace-quick",
    "save-workspace",
    "-",
    "import",
    {
      flyout: "Import",
      items: [
        { id: "import-wizard", as: "With options…" },
        { id: "import-sheets", as: "As sheets of one workbook…" },
        { id: "import-append", as: "Append as one dataset…" },
        "-",
        { id: "import-origin-template", as: "Origin template…" },
        { id: "sqlite-query", as: "From SQLite database…" },
        "-",
        "sample-gallery",
      ],
    },
    "-",
    "export-figure",
    {
      flyout: "Export data",
      items: [
        { id: "export-csv", as: "XRD CSV" },
        { id: "export-hdf5", as: "HDF5" },
        { id: "export-worksheet", as: "Worksheet…" },
        { id: "export-consolidated", as: "Consolidated CSV" },
        { id: "waterfall-export", as: "Waterfall data…" },
      ],
    },
    {
      flyout: "Export",
      items: [
        { header: "Figure" },
        "figure-page",
        { id: "export-animation", as: "Animation…" },
        "send-figure-to-report",
        "page-setup",
        { header: "Origin" },
        { id: "export-origin", as: "Origin script (.ogs)" },
        { id: "export-origin-project", as: "Origin project (.opj)" },
        "send-to-origin",
        { header: "Other" },
        { id: "export-page", as: "Imported Origin page…" },
        "quick-convert",
      ],
    },
    "-",
    {
      flyout: "Project",
      items: [
        { id: "project-properties", as: "Properties…" },
        "append-workspace",
        "open-workspace-safe",
        "relink-sources",
        "pack-project",
        "-",
        { header: "Recovery" },
        "clear-autosave",
        "trash",
        "take-over-editing",
        "open-as-copy",
      ],
    },
    "preferences",
    "-",
    "remove-all",
  ],
  Edit: [
    "history-undo",
    "history-redo",
    { rows: "history" },
    "-",
    "edit-cut",
    "edit-copy",
    {
      flyout: "Copy as",
      items: [{ id: "copy-figure", as: "Figure" }, { id: "copy-format", as: "Format" }],
    },
    "paste-data",
    {
      flyout: "Paste special",
      items: [
        { id: "paste-format", as: "Format" },
        { id: "paste-format-parts", as: "Format, choose parts…" },
        { id: "paste-format-many", as: "Format to other graphs…" },
        { id: "paste-workbook", as: "Workbook" },
      ],
    },
    "duplicate",
    "edit-delete",
    "-",
    "select-all-datasets",
    "rename-dataset",
    "find-in-project",
    "-",
    "repeat-last-action",
  ],
  Data: [
    "sort-worksheet",
    "data-filter",
    "-",
    {
      flyout: "Columns",
      items: [
        "add-column",
        "set-column-values",
        "standardize-columns",
        "mirror-column",
        "column-list",
        "insert-column-similar",
      ],
    },
    {
      flyout: "Rows",
      items: ["remove-duplicate-rows", { id: "fill-missing-values", as: "Missing values…" }],
    },
    {
      flyout: "Reshape",
      items: ["stack-columns", "unstack-columns", "time-series-pivot", "transpose", "split"],
    },
    {
      flyout: "Combine",
      items: ["merge", "join-by-key", "dataset-math", "resample", "combine-scans", "meta-factors"],
    },
    {
      flyout: "Summarize",
      items: ["tabulate", "row-statistics", "frequency-count"],
    },
    {
      flyout: "Worksheet",
      items: ["named-ranges", "show-formulas", "protect-sheet", "reimport", "insert-sheet-graph"],
    },
    {
      flyout: "Recalculate",
      items: ["recalc-now", "-", "recalc-mode", "-", "pipeline"],
    },
  ],
  Plot: [
    "autoscale",
    "grid",
    "legend",
    "-",
    {
      flyout: "New plot",
      items: [
        { header: "Basic" },
        { id: "new-plot-line", as: "Line" },
        { id: "new-plot-scatter", as: "Scatter" },
        { id: "new-plot-lineSymbol", as: "Line + symbol" },
        { id: "new-plot-column", as: "Column" },
        { id: "new-plot-area", as: "Area" },
        { id: "new-plot-doubleY", as: "Double Y" },
        "-",
        "graph-builder",
        "function-plot",
      ],
    },
    {
      flyout: "More plot types",
      items: [
        { header: "Surfaces and maps" },
        "waterfall",
        { id: "contour-scattered", as: "Contour from XYZ…" },
        { id: "plot-polar-map", as: "Polar map" },
        { id: "ternary-figure", as: "Ternary…" },
        "field-figure",
        { header: "Statistics and complex" },
        "plot-parallel",
        "plot-hexbin",
        "plot-kde2d",
        "plot-pareto",
        "plot-blandAltman",
        "argand-plot",
        "nyquist-plot",
      ],
    },
    {
      flyout: "Panels and overlays",
      items: [
        { header: "Selected datasets" },
        "plot-selected-together",
        "panel-row",
        "panel-column",
        "panel-grid",
        "panel-overlay",
        "-",
        "facet-by-column",
        "stack-curves",
        "-",
        "arrange-panels",
        "arrange-panels-grid",
        "label-panels",
        { header: "Panel fit" },
        "panel-fit",
      ],
    },
    "plot-type",
    "layer-contents",
    "plot-setup",
    "-",
    {
      flyout: "Axes",
      items: [
        { header: "X axis" },
        { id: "scale-x-linear", as: "Linear" },
        { id: "scale-x-log", as: "Log" },
        { header: "Y axis" },
        { id: "scale-y-linear", as: "Linear" },
        { id: "scale-y-log", as: "Log" },
        "-",
        "exchange-xy",
        "break-x-axis",
        "break-y-axis",
        "link-x-axis",
        "link-y-axis",
        "-",
        "axis-dialog",
        "y-axis-settings",
      ],
    },
    {
      flyout: "Format",
      items: ["format-curves", "legend-format", "color-gradient", "error-bars"],
    },
    {
      flyout: "View",
      items: [
        { header: "View as" },
        "stacked",
        "statMode",
        "inset-mode",
        { header: "History" },
        "view-back",
        "view-forward",
        { header: "Browse" },
        "browse-column-next",
        "browse-column-prev",
        "browse-sheet-next",
        "browse-sheet-prev",
        "column-switcher",
        "graph-browser",
      ],
    },
    {
      flyout: "Templates",
      items: [
        { id: "graph-template-apply", as: "Apply template…" },
        { id: "graph-template-apply-many", as: "Apply template to graphs…" },
        { id: "graph-template-save", as: "Save as template…" },
        { id: "graph-template-default", as: "Set as default for new graphs…" },
        "-",
        "figure-save",
        "figure-save-as",
        "figure-save-recipe",
        "plot-recipe-manager",
      ],
    },
    "-",
    {
      flyout: "Insert",
      items: [
        { header: "Annotations" },
        { id: "insert-textbox", as: "Text" },
        "insert-arrow",
        "insert-line",
        "insert-rect",
        "insert-ellipse",
        { header: "Graph elements" },
        "insert-title",
        "insert-refline",
        "insert-shade",
        "insert-scalebar",
        "insert-sig-bracket",
        { header: "Objects" },
        "insert-inset",
        "insert-image",
        "insert-table",
      ],
    },
    {
      flyout: "Plot tools",
      items: [
        { header: "Navigate" },
        "tool-pointer",
        "tool-pan",
        "tool-zoom",
        "tool-cursor",
        { header: "Measure" },
        "tool-measure",
        "insert-slope",
        "insert-angle",
        "tool-stats",
        "tool-integ",
        "tool-fwhm",
        "tool-qfit",
        { header: "Select" },
        "tool-select",
        "tool-lasso",
        { id: "pick-points", as: "Pick points" },
      ],
    },
  ],
  Analyze: [
    { rows: "analyzeRecent" },
    "analysis-center",
    "-",
    {
      flyout: "Fit",
      items: ["curvefit", "surface-fit", "ellipse-fit"],
    },
    {
      flyout: "Peaks and baseline",
      items: ["peaks", "baseline", "peak-wizard", "-", "curve-measure"],
    },
    {
      flyout: "Signal processing",
      items: [
        { id: "signal-smooth", as: "Smooth…" },
        { id: "signal-derivative", as: "Differentiate…" },
        { id: "signal-integrate", as: "Integrate…" },
        "signal-normalize",
        { id: "signal-filter", as: "FFT filter…" },
        { id: "signal-processing", as: "All operations…" },
        "-",
        "average-curves",
        "math-extras",
      ],
    },
    {
      flyout: "Statistics",
      items: [
        { header: "Describe" },
        "distribution",
        "multivar",
        "variability-chart",
        "outlier-screening",
        "time-series",
        { header: "Test and model" },
        "stats-chooser",
        "stats-tests",
        "fit-y-by-x",
        "fit-model",
        "profiler",
        { header: "Plan" },
        "stats-power",
        "prob-calc",
        "doe",
      ],
    },
    {
      flyout: "Quality",
      items: ["quality-control-chart", "quality-capability", "quality-life-distribution"],
    },
    "-",
    { header: "Techniques" },
    {
      flyout: "Magnetometry",
      items: ["hysteresis", "magtools"],
    },
    {
      flyout: "XRD",
      items: [{ id: "reductions-reference", as: "Reference pattern…" }, "reductions-wh", "reductions-pawley", "reductions-fft", "rsm"],
    },
    {
      flyout: "Reflectometry and SANS",
      items: ["reflectivity", "reflview", "spin-asymmetry", "reductions-reflfft", "refl-map", "sans"],
    },
    {
      flyout: "Spectroscopy, SIMS and AFM",
      items: ["optical-gap", "spectro-extras", "sims", "force-curve"],
    },
    {
      flyout: "Maps",
      items: ["map-ops", "map-grid", "map-analysis", "map-stack-fit", "roi-cuts"],
    },
    "-",
    {
      flyout: "Utilities",
      items: ["calculators", "digitizer", "macro-recorder"],
    },
  ],
  View: [
    { id: "left", as: "Library" },
    "right",
    "layout-toggle-data",
    "layout-toggle-analysis",
    "-",
    {
      flyout: "Layout",
      items: [
        { id: "window-layout-preview", as: "Docked windows" },
        { id: "window-layout-classic", as: "Classic single stage" },
        "-",
        "panels-auto",
        "layout-reset",
      ],
    },
    {
      flyout: "Appearance",
      items: [
        { header: "Theme" },
        { id: "theme-dark", as: "Dark" },
        { id: "theme-light", as: "Light" },
        { header: "Density" },
        "density",
        "-",
        "look-classic",
      ],
    },
    "-",
    "toolbar-labels",
    "toggle-excluded-rows",
    "recent-hints",
  ],
};

/** Ids the tree lists in two places on purpose (section 4 prints both). */
export const LISTED_TWICE: ReadonlySet<string> = new Set(["window-new", "sample-gallery"]);

function entryIds(entries: readonly MenuEntry[], path: string, out: [string, string][]): [string, string][] {
  for (const e of entries) {
    if (typeof e === "string") {
      if (e !== "-") out.push([e, path]);
    } else if ("id" in e) out.push([e.id, path]);
    else if ("any" in e) for (const id of e.any) out.push([id, path]);
    else if ("flyout" in e) entryIds(e.items, `${path} ▸ ${e.flyout}`, out);
  }
  return out;
}

/** Every id the tree lists, with where ("File ▸ Export"); the first listing wins. */
export const TREE_PATHS: ReadonlyMap<string, string> = new Map(
  Object.entries(MENU_TREE).flatMap(([menu, entries]) => entryIds(entries, menu, [])).reverse(),
);

/** Where a command is, for the palette and Help: its menu path, or its group when no menu lists it. */
export function menuPath(id: string, group: string): string {
  return TREE_PATHS.get(id) ?? (id.startsWith("recent-project-") ? "File ▸ Open recent" : menuHome(id, group));
}
