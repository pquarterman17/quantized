// Which commands open a dialog, sheet, tool or view, so "Reopen last dialog"
// (lib/lastAction.ts) can bring it back. This is a property of the command
// (`Action.opensDialog`), stamped here for the curated registry; commands a
// hook publishes set it where they are defined. The label does not decide it.

import type { Action } from "../store/commands";

const ids = (text: string): ReadonlySet<string> => new Set(text.trim().split(/\s+/));

/** Commands that open something in which the user must give input or confirm
 *  before anything happens. Exactly these labels end in "…"
 *  (commands/labelRules.test.ts). */
export const OPENS_INPUT = ids(`
  signal-normalize insert-title insert-refline insert-shade format-curves
  import import-sheets import-append import-wizard import-origin-template save-workspace pack-project
  project-properties quick-convert open-workspace open-workspace-safe append-workspace remove-all
  export-data export-worksheet export-csv export-hdf5 export-consolidated export-page send-to-origin send-figure-to-report figure-builder figure-page
  clear-autosave export-figure export-figure-quick export-animation export-pdf export-svg export-png preferences
  column-switcher palette sample-gallery sqlite-query find-in-project trash pipeline history-list
  curvefit surface-fit map-ops map-grid math-extras map-analysis map-stack-fit optical-gap force-curve
  sans curve-measure ellipse-fit hysteresis magtools spectro-extras peaks reflectivity spin-asymmetry
  reflview baseline calculators rsm roi-cuts digitizer reductions-wh reductions-pawley
  reductions-reference reductions-fft reductions-reflfft signal-processing average-curves sims
  distribution multivar variability-chart stats-chooser stats-tests stats-power prob-calc
  outlier-screening time-series fit-y-by-x fit-model profiler doe quality-control-chart
  quality-capability quality-life-distribution method-fit-life-by-x method-response-screening
  method-pls method-lda method-cluster peak-wizard
  signal-normalize-peak signal-normalize-range signal-normalize-zscore signal-normalize-area
  signal-normalize-reference signal-derivative signal-derivative-2 signal-derivative-log
  signal-integrate signal-smooth signal-detrend signal-fft signal-filter signal-correlation
  signal-despike signal-median
  graph-builder ternary-figure field-figure function-plot contour-scattered waterfall-export
  plot-recipe-manager arrange-panels-grid label-panels page-setup facet-by-column break-x-axis
  break-y-axis plot-setup layer-contents add-curve-from color-gradient stack-curves legend-format
  link-x-axis link-y-axis axis-dialog y-axis-settings plot-type graph-template-save
  graph-template-apply graph-template-default graph-template-apply-many paste-format-parts
  paste-format-many error-bars insert-inset insert-image insert-table insert-sheet-graph
  copy-as combine-scans refl-map dataset-math resample meta-factors transpose stack-columns unstack-columns
  remove-duplicate-rows fill-missing-values standardize-columns join-by-key tabulate row-statistics
  frequency-count sort-worksheet data-filter merge split set-column-values mirror-column named-ranges
  column-list time-series-pivot insert-column-similar rename-dataset reopen-last-dialog  reductions-identify peak-track relaxation error-propagation
`);

/** Commands that open a panel or view with nothing to answer first. */
export const OPENS_VIEW = ids(`
  analysis-center graph-browser help recent-hints tip-of-the-day waterfall plot-polar-map
  plot-parallel plot-hexbin plot-kde2d plot-pareto plot-blandAltman
`);

export function withDialogFlag(actions: Action[]): Action[] {
  return actions.map((a) => (OPENS_INPUT.has(a.id) || OPENS_VIEW.has(a.id) ? { ...a, opensDialog: true } : a));
}
