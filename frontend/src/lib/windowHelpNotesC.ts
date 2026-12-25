// Window help topics: multivariate, relink, quick figure builder, time series and other windows. Assembled with the other topic files in
// windowHelp.ts; docs/window-notes.md carries the same text.

import type { WindowNote } from "./windowHelpTypes";

export const WINDOW_NOTES_C: readonly WindowNote[] = [
  {
    id: "multivar-cluster-dendrogram",
    window: "multivar",
    windowTitle: "Multivariate",
    topic: "Dendrogram",
    detail:
      "Leaves are the variables; links inside a group are coloured, links above the dashed cut are grey. A correlation does not depend on scaling.",
  },
  {
    id: "multivar-spectra-grid",
    window: "multivar",
    windowTitle: "Multivariate",
    topic: "Spectra on one X grid",
    detail:
      "Each selected column is one spectrum on this worksheet's X grid, so the grids match by construction. The server refuses spectra on different grids unless resampling is requested explicitly.",
  },
  {
    id: "multivar-pls-component-count",
    window: "multivar",
    windowTitle: "Multivariate",
    topic: "PLS component count",
    detail:
      "The bold row is the component count with the smallest cross-validated PRESS. Q² = 1 − PRESS/SST.",
  },
  {
    id: "multivar-lda-summary",
    window: "multivar",
    windowTitle: "Multivariate",
    topic: "LDA summary",
    detail:
      "The summary lists the number of classes, the number of variables and the number of rows, then the resubstitution accuracy (the accuracy on the same rows the model was trained on), the cross-validated accuracy when cross-validation was requested, and the class priors used.",
  },
  {
    id: "named-ranges-use",
    window: "named-ranges",
    windowTitle: "Named ranges",
    topic: "Using a named range",
    detail:
      "Select cells in a worksheet and type a name in the Name box. Then use the name in a formula, for example mean(rng(\"Name\")), or plot or analyze it from this manager.",
  },
  {
    id: "pipeline-transform-step",
    window: "pipeline",
    windowTitle: "Pipeline studio",
    topic: "Transform steps",
    detail:
      "A transform step derives a new dataset from the current one, and later steps continue on it. A second input is the recorded dataset, matched by id: the step fails if that dataset is no longer in this project.",
  },
  {
    id: "quick-convert-output-names",
    window: "quick-convert",
    windowTitle: "Convert files",
    topic: "Output file names",
    detail:
      "The output keeps the input's full name plus the new extension (for example data.dat gives data.dat.csv), so an input and a same-named file of another type never share an output. This naming is provisional and awaits the owner's confirmation.",
  },
  {
    id: "quick-figure-builder-roles",
    window: "quick-figure-builder",
    windowTitle: "Quick Figure Builder",
    topic: "Column roles",
    detail:
      "Drag columns into X, Y, Group by, Point labels or Ignore, or use each column’s role menu. Error roles always name their target.",
  },
  {
    id: "quick-figure-builder-series-x",
    window: "quick-figure-builder",
    windowTitle: "Quick Figure Builder",
    topic: "Per-series X",
    detail:
      "Each series plots against its own X in acquisition order. An X error column pairs with the shared X, or with the one series it belongs to.",
  },
  {
    id: "relink-sources-collisions",
    window: "relink-sources",
    windowTitle: "Relink sources",
    topic: "Sources claimed twice",
    detail:
      "A source that would relink onto a file another dataset also claims is excluded from Relink until you choose which dataset keeps each file. The other datasets stay as recorded.",
  },
  {
    id: "relink-sources-changed",
    window: "relink-sources",
    windowTitle: "Relink sources",
    topic: "Sources changed since import",
    detail:
      "A source whose content changed since import is excluded from Relink. Import it as a new version instead; the original is left untouched.",
  },
  {
    id: "relink-sources-unverified",
    window: "relink-sources",
    windowTitle: "Relink sources",
    topic: "Sources not checksum-verified",
    detail:
      "A source that could not be checksum-verified since the app started is excluded from Relink. Use \"Use anyway\" on a row to include it, or reopen with content-read consent granted.",
  },
  {
    id: "relink-sources-typed-folder",
    window: "relink-sources",
    windowTitle: "Relink sources",
    topic: "Typed new folder",
    detail:
      "When the new folder was typed rather than chosen with Browse…, the matches shown are unverified: they compare size and date only, with no content check. Use Browse… and Preview again to verify content.",
  },
  {
    id: "spectro-extras-fsd",
    window: "spectro-extras",
    windowTitle: "Band deconvolution and 2-D correlation",
    topic: "Self-deconvolution",
    detail:
      "Fourier self-deconvolution needs an evenly spaced X and no blanks. Narrower lines keep their position and area; apodization limits the noise gain.",
  },
  {
    id: "spectro-extras-corr2d",
    window: "spectro-extras",
    windowTitle: "Band deconvolution and 2-D correlation",
    topic: "2-D correlation",
    detail:
      "Each ticked column is one spectrum, in perturbation order (left to right). The spectra are mean-centred (dynamic spectra), and equally spaced perturbation is assumed. The result is a pair of maps (synchronous and asynchronous); \"Add as worksheet\" writes both as map datasets, which you plot with the map plot. In Φ·Ψ terms, the same sign means the change at X1 comes before X2 (Noda's rule).",
  },
  {
    id: "stats-tests-seasonal-years",
    window: "stats-tests",
    windowTitle: "Statistical tests",
    topic: "Seasonal trend",
    detail:
      "Each season needs at least 2 years; thinner seasons are left out and listed. The seasons are treated as independent: there is no covariance correction for serial correlation between seasons.",
  },
  {
    id: "time-series-stationarity",
    window: "time-series",
    windowTitle: "Time series",
    topic: "Stationarity tests",
    detail:
      "ADF: the null hypothesis is a unit root. KPSS: the null hypothesis is stationarity. A p-value beyond the printed table range is shown as a bound.",
  },
  {
    id: "time-series-seasonal",
    window: "time-series",
    windowTitle: "Time series",
    topic: "Seasonal decomposition",
    detail:
      "Seasonal strength is the share of the detrended variation that the cycle explains. The first and last half-period of trend values are undefined because the trend is a centered average; they are not extrapolated.",
  },
  {
    id: "technique-workspace-workflow",
    window: "technique-workspace",
    windowTitle: "Technique workspace",
    topic: "Where the workflow comes from",
    detail:
      "The workflow follows the technique recorded when the worksheet was imported. A worksheet with no recorded technique shows general-purpose tools instead of a guess. Every action stays optional and editable, and Browse analysis tools lists everything else.",
  },
  {
    id: "combine-shared-scale",
    window: "combinescans",
    windowTitle: "Combine scans",
    topic: "One scale for all cross sections",
    detail:
      "Beam, slits, attenuator and monitor of a scan are the same for all its cross sections (++ and --), so one factor per scan is fitted on all of them together: separate factors differ only by noise and put a false step into the spin asymmetry. It is on for cross sections of one measurement; untick it to fit each column on its own.",
  },
];
