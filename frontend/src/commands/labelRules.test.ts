// The label rules of GUI_REDESIGN_PLAN (section 2 and 6), pinned over every
// command: sentence case, no parentheses or ticket ids, "…" if and only if the
// command opens something the user must answer, and no two commands that read
// the same. A new command either follows them or adds its id to OPENS_INPUT.
import { describe, expect, it } from "vitest";

import { buildAppActions } from "../appCommands";
import { buildHistoryActions } from "../components/history/useHistoryCommands";
import { useApp } from "../store/useApp";

const COMMANDS = [...buildAppActions(useApp.getState), ...buildHistoryActions(null, null)];

/** Commands that open a dialog, sheet or tool in which the user must give input
 *  or confirm before anything happens. Exactly these labels end in "…". */
const OPENS_INPUT: ReadonlySet<string> = new Set(`
  signal-normalize insert-title insert-refline insert-shade format-curves
  import import-sheets import-append import-wizard import-origin-template save-workspace pack-project
  project-properties quick-convert open-workspace open-workspace-safe append-workspace remove-all
  export-worksheet export-page send-to-origin send-figure-to-report figure-builder figure-page
  export-figure export-figure-quick export-animation export-pdf export-svg export-png preferences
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
  combine-scans refl-map dataset-math resample meta-factors transpose stack-columns unstack-columns
  remove-duplicate-rows fill-missing-values standardize-columns join-by-key tabulate row-statistics
  frequency-count sort-worksheet data-filter merge split set-column-values mirror-column named-ranges
  column-list time-series-pivot insert-column-similar rename-dataset reopen-last-dialog
`.trim().split(/\s+/));

/** Toggle and Cycle rows are restated as check and radio rows by the menu engine
 *  work (plan step 2.2), which rewrites their labels; they are left alone here. */
const STATE_ROWS: ReadonlySet<string> = new Set([
  "recalc-mode", "panel-fit", "yTickFormat", "xTickFormat", "window-bg-cycle", "window-link-cycle",
]);

/** Words that keep their capital inside a sentence-case label: proper nouns,
 *  acronyms, axis letters and feature names. */
const PROPER = new Set([
  "Origin", "SQLite", "CSV", "HDF5", "SVG", "PDF", "PNG", "XRD", "XYZ", "RSM", "ROI", "AFM", "SIMS", "FFT",
  "PLS", "Bland-Altman", "Pareto", "Argand", "Nyquist", "Williamson-Hall", "Pawley", "Tauc", "Curie-Weiss",
  "Dark", "Light", "X", "Y", "Z", "A", "PSD", "MAD", "dY/dX", "d²Y/dX²", "dlog(Y)/dlog(X)", "Z-score",
]);

/** Parentheses the redesign plan's own menu tree (section 4) prints. */
const ALLOWED_PARENS = ["(.ogs)", "(.opj)", "(Tauc)", "(AFM)", "(FFT)"];

const stateRow = (id: string, label: string) => STATE_ROWS.has(id) || /^(Toggle|Cycle) /.test(label);
const bare = (label: string) => label.replace(/…$/, "");
const ruled = COMMANDS.filter((c) => !stateRow(c.id, c.label));

describe("command label rules", () => {
  it("is sentence case", () => {
    const bad = ruled.flatMap((c) => {
      const words = bare(c.label).split(/[\s/–]+/).filter(Boolean);
      const caps = words.slice(1).map((w) => w.replace(/[:,()]/g, "")).filter((w) => /^[A-Z]/.test(w) && !PROPER.has(w));
      // "Fit Y by X" reads as JMP writes it; the first word of any label is free.
      return caps.length ? [`${c.id}: "${c.label}" (${caps.join(", ")})`] : [];
    });
    expect(bad).toEqual([]);
  });

  it("carries no parenthetical explanation and no ticket id", () => {
    const bad = ruled.flatMap((c) => {
      const rest = ALLOWED_PARENS.reduce((label, p) => label.replace(p, ""), c.label);
      return /[()]|#\d|\b[A-Z]{1,3}-\d{2,}\b/.test(rest) && !/d²?Y\/dX|dlog/.test(rest) ? [`${c.id}: ${c.label}`] : [];
    });
    expect(bad).toEqual([]);
  });

  it("ends in … exactly when the command opens something to answer", () => {
    const bad = ruled.flatMap((c) =>
      c.label.endsWith("…") === OPENS_INPUT.has(c.id) ? [] : [`${c.id}: ${c.label}`],
    );
    expect(bad).toEqual([]);
    expect(COMMANDS.filter((c) => c.label.includes("...")).map((c) => c.id)).toEqual([]);
  });

  it("never gives two commands the same label, or labels that differ only in case or punctuation", () => {
    const seen = new Map<string, string>();
    const bad: string[] = [];
    for (const c of COMMANDS) {
      // "²" and "Z-score" style marks carry meaning; only separators are folded.
      const key = c.label.toLowerCase().replace(/[\s.,:;·…|\-–—]/g, "");
      const other = seen.get(key);
      if (other) bad.push(`${other} and ${c.id}: ${c.label}`);
      else seen.set(key, c.id);
    }
    expect(bad).toEqual([]);
  });

  it("names a real command in every OPENS_INPUT entry", () => {
    const ids = new Set(COMMANDS.map((c) => c.id));
    expect([...OPENS_INPUT].filter((id) => !ids.has(id))).toEqual([]);
  });
});
