// Window help topics: analysis results, calculators, curve fit, DOE, figure builder and the other early windows. Assembled with the other topic files in
// windowHelp.ts; docs/window-notes.md carries the same text.

import type { WindowNote } from "./windowHelpTypes";

export const WINDOW_NOTES_A: readonly WindowNote[] = [
  {
    id: "analysis-result-figures",
    window: "analysis-result",
    windowTitle: "Analysis result",
    topic: "Result figures",
    detail:
      "Figures from statistical and result tables are frozen from the saved tables. They remain reproducible if the source changes, and open as ordinary editable Quantized figures. For a fit result, Open plot and Add to report regenerate the fitted curve from the saved model and parameters. Build source figure starts an editable draft from the recorded source curve, and the saved figure keeps the fitted curve on pages and in exports. For a peak-table result, the actions plot the recorded source curve only: the peak table and CSV preserve the fitted values, but a reusable fitted curve is not stored in the result. For other results, figures use the result's recorded output (or source) and channels; Build figure opens an editable draft, and Add to report captures the configured plot.",
  },
  {
    id: "analysis-result-fit-statistics",
    window: "analysis-result",
    windowTitle: "Analysis result",
    topic: "Fit statistics and recalculation",
    detail:
      "A fit saved before the 2026-11 statistics change keeps its original definitions when you Recalculate. Update statistics recomputes it with the current definitions: the fitted values stay the same, but the errors (and, for a weighted fit, RMSE and AIC) change meaning. Values are read live from the source worksheet's saved fit. Recalculate updates this result in place; Edit / Re-fit opens the recorded model and channels.",
  },
  {
    id: "analysis-result-linkage",
    window: "analysis-result",
    windowTitle: "Analysis result",
    topic: "Linked results",
    detail:
      "A fitted peak table result reads its values live from the source worksheet's fitted peak table. Editing or re-fitting updates this result, and deleting the Library item keeps the scientific table. Other results stay linked to their source: Recalculate updates the output in place, while Rerun as new preserves it and creates another result.",
  },
  {
    id: "analysis-result-row-limits",
    window: "analysis-result",
    windowTitle: "Analysis result",
    topic: "Long tables",
    detail:
      "Result tables show only the first rows on screen (100 for a snapshot table). Export and Export CSV always include every row, and the full result can be opened to inspect every table.",
  },
  {
    id: "animation-export-formats",
    window: "animation-export",
    windowTitle: "Export animation",
    topic: "Animation formats",
    detail:
      "Step a saved figure through its By levels, or through several datasets, and export the steps as an animated GIF or APNG, or as a ZIP of PNG frames. No ffmpeg is needed. The number of frames is limited to a fixed maximum shown in the window.",
  },
  {
    id: "batch-figure-builder-checks",
    window: "batch-figure-builder",
    windowTitle: "Batch figure builder",
    topic: "Mapping checks and names",
    detail:
      "Repeat one Plot Recipe across several datasets. Quantized checks every mapping first, and incompatible datasets are never silently dropped. Figure names use {dataset} and {recipe}; existing names are numbered and never overwritten.",
  },
  {
    id: "calculators-bond-angle",
    window: "calculators",
    windowTitle: "Calculators",
    topic: "Bond angle inputs",
    detail:
      "Enter fractional coordinates as x y z, as decimals or simple fractions like 1/3. Nearest-image mode applies lattice translations; the result reports those image shifts and flags a genuinely ambiguous (equidistant) image.",
  },
  {
    id: "calculators-composition-ratios",
    window: "calculators",
    windowTitle: "Calculators",
    topic: "Composition flux ratios",
    detail:
      "Molar flux ratios are scaled so the smallest is 1. Each source is matched to its first non-oxygen element found in the target.",
  },
  {
    id: "calculators-critical-thickness-models",
    window: "calculators",
    windowTitle: "Calculators",
    topic: "Critical thickness models",
    detail:
      "A blank Burgers vector b uses a_film/√2, which is the assumption of the parity card; enter the Burgers vector of your slip system instead. This is an extension to the parity model above, which is unchanged.",
  },
  {
    id: "calculators-oriented-mismatch",
    window: "calculators",
    windowTitle: "Calculators",
    topic: "Oriented mismatch",
    detail:
      "Compare uses the two reduced in-plane lattices, centering included, with their axes aligned. A rotated or supercell match (for example GaN on c-plane sapphire, √3×√3 R30°) needs the supercell search below. When |mismatch| is above the coherent-growth limit, coherent (fully strained) growth is not physical at that mismatch: the film is likely domain-matched or relaxed, and the strain numbers do not describe it. Try Search supercells for a rotated or multiple-cell match.",
  },
  {
    id: "calculators-plane-spacing",
    window: "calculators",
    windowTitle: "Calculators",
    topic: "Plane spacing table",
    detail:
      "The table uses the lattice above. Max hkl is 1 to 10. The 2θ column shows a dash when λ/2d is greater than 1, because that reflection is out of reach at the chosen wavelength.",
  },
  {
    id: "calculators-film-stack",
    window: "calculators",
    windowTitle: "Calculators",
    topic: "Film stack assumptions",
    detail:
      "The first row sits on the substrate. A blank c means c = a. Each layer matches the in-plane lattice of the one below as grown (cube-on-cube, scalar a); a layer thicker than its Matthews–Blakeslee h_c is shown fully relaxed, a simple limit. h_c uses 60° dislocations with b = a/√2 (FCC-type slip), so for perovskites read it as an order of magnitude. Elasticity is isotropic (ν). CTE is in 10⁻⁶/K; the thermal strain is the clamped film's on cooling to 300 K (a higher-CTE layer ends up tensile). The Reflectivity button opens a new Parratt model (substrate last, nm to Å): an SLD is computed only from a layer's formula and density (X-ray at λ); with either blank it is left unset and flagged there. Interface roughness is not planned here, so it starts at the reflectivity workshop's 3 Å and is marked to fit.",
  },
  {
    id: "calculators-stack-results",
    window: "calculators",
    windowTitle: "Calculators",
    topic: "Stack reciprocal-space positions",
    detail:
      "Q = 2π/d, as in the RSM workshop. A coherent layer shares the substrate's Qx; a relaxed one sits at its own. A dash means out of reach at this λ or not reachable in that geometry.",
  },
  {
    id: "calculators-substrates-mismatch",
    window: "calculators",
    windowTitle: "Calculators",
    topic: "Non-cubic film phases",
    detail:
      "For a non-cubic film phase, the listed a is its conventional cell's a, which may not be the in-plane repeat the film matches on (orthorhombic and rhombohedral perovskites, for example, match on a pseudocubic ≈ a/√2). The scalar mismatch assumes a cube-on-cube match; check the epitaxial relationship before trusting it.",
  },
  {
    id: "calculators-bauer-criterion",
    window: "calculators",
    windowTitle: "Calculators",
    topic: "Bauer growth-mode criterion",
    detail:
      "Enter all energies in one unit (for example J/m²); nothing is looked up. Δ = γ_film + γ_int − γ_sub. The ± value is the combined uncertainty on Δ: points within it of a boundary are reported indeterminate. A strain term greater than 0 (a rise of Δ at large thickness) is needed for Stranski-Krastanov growth; a strain term of 0 never shows it.",
  },
  {
    id: "calculators-home",
    window: "calculators",
    windowTitle: "Calculators",
    topic: "History and Favorites",
    detail:
      "Every calculator result is saved to History, and you can pin the ones you reuse to Favorites.",
  },
  {
    id: "curvefit-annotation",
    window: "curvefit",
    windowTitle: "Curve fit",
    topic: "Fit annotation",
    detail:
      "The fit annotation is a text box placed over the emptiest corner of the data. Drag, resize or edit it like any annotation; it follows re-fits while this panel is open.",
  },
  {
    id: "curvefit-initial-guess-preview",
    window: "curvefit",
    windowTitle: "Curve fit",
    topic: "Initial guess preview",
    detail:
      "The dotted initial guess curve is a preview of the model at the start values, not a fit. The nudge buttons move a start value by a fine step (‹ ›) or a coarse step (« »), given as a percentage of the value.",
  },
  {
    id: "curvefit-york-weighting",
    window: "curvefit",
    windowTitle: "Curve fit",
    topic: "York line fit",
    detail:
      "York et al. (2004): every point is weighted by its own X and Y error. An MSWD near 1 means the errors explain the scatter.",
  },
  {
    id: "curvefit-standard-curve",
    window: "curvefit",
    windowTitle: "Curve fit",
    topic: "Standard curve",
    detail:
      "The plotted X and Y values are the standards. Type the responses of your unknowns to read their concentrations.",
  },
  {
    id: "curvefit-dream-convergence",
    window: "curvefit",
    windowTitle: "Curve fit",
    topic: "DREAM convergence",
    detail:
      "When DREAM does not converge (R-hat of 1.1 or more), the posterior medians and intervals may be unreliable. Increase the sample and burn budget, widen the parameter bounds, or reconsider the model.",
  },
  {
    id: "sqlite-query-limits",
    window: "sqlite-query",
    windowTitle: "SQLite query",
    topic: "Connection limits",
    detail:
      "The connection is read-only and accepts SELECT and CTE statements only. There is a 5-second hard timeout, and the path is confined to allowed roots. The database's contents are never modified (a WAL-mode database may gain -wal and -shm sidecar files, which SQLite needs even to read it).",
  },
  {
    id: "doe-effects-aliases",
    window: "doe",
    windowTitle: "Design of experiments",
    topic: "Effects in a fractional design",
    detail:
      "In a fractional design an effect is the sum of its aliases.",
  },
  {
    id: "doe-blocks",
    window: "doe",
    windowTitle: "Design of experiments",
    topic: "Blocked designs",
    detail:
      "The generators (and their products) are confounded with blocks and cannot be estimated. The worksheet gets a Block column, and Analyze design fits Block as a fixed effect.",
  },
  {
    id: "doe-optimal-designs",
    window: "doe",
    windowTitle: "Design of experiments",
    topic: "Optimal designs",
    detail:
      "An optimal design picks the runs that maximize det(X'X) for the model, from random starts with a fixed seed (also used to shuffle the run order), and reports the D-efficiency. Give a factor a comma-separated list of levels (for example air, N2, Ar) to make it categorical.",
  },
  {
    id: "doe-center-points-and-order",
    window: "doe",
    windowTitle: "Design of experiments",
    topic: "Center points and run order",
    detail:
      "Response-surface designs start with the published number of center points (NIST e-Handbook Table 3.28) and two-level designs with none. The run order is randomized, with the seed recorded so a design can be regenerated.",
  },
  {
    id: "figurebuilder-axis-overrides",
    window: "figurebuilder",
    windowTitle: "Figure builder",
    topic: "Axis overrides",
    detail:
      "An axis with its own line, tick or opposite-side look (axis popup, Line & ticks) keeps it over the tick direction, tick length and spines set in this panel.",
  },
  {
    id: "figurebuilder-publication-preview",
    window: "figurebuilder",
    windowTitle: "Figure builder",
    topic: "Apply and Cancel",
    detail:
      "When editing a saved figure, Apply updates it (or creates and saves a new editable figure for a detached draft). Cancel closes the window; with unpublished changes it first asks whether to keep them (Apply, then close) or discard them. Exporting does not apply them.",
  },
  {
    id: "figurebuilder-reference-line-patterns",
    window: "figurebuilder",
    windowTitle: "Figure builder",
    topic: "Grouped reference lines",
    detail:
      "A grouped stick pattern is edited in the graph's Format panel, not in this panel.",
  },
  {
    id: "figurepage-save-and-draft",
    window: "figurepage",
    windowTitle: "Multi-panel figure",
    topic: "Saving a page",
    detail:
      "Export works now. To save this page, first save its unsaved plots as editable figures (the title-bar Save button; hover for which). A page that was never saved is kept in the project file as a draft while this window is open; closing the window asks first, then discards it.",
  },
  {
    id: "figurepage-sources",
    window: "figurepage",
    windowTitle: "Multi-panel figure",
    topic: "Filling the page",
    detail:
      "Click sources in order to fill the page. Library › Panel: side by side only arranges windows on screen; this dialog builds the labelled (a)/(b) export page.",
  },
];
