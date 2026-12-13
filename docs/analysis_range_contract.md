# The subset range of every analysis: contract

Owner request, 2026-11-29: Curve Fit's subset range (#1292) "to apply to other analysis, let's make it general".
This file is the spec the family lanes are briefed from. Paths are under `frontend/src/`.

## The owner's decisions (not to be reinterpreted)

1. **Which analyses:** all four families. Peaks, the peak wizard, curve measure (integration, FWHM) and baseline; the
   signal transforms (smoothing, derivative, FFT, filters, resampling, interpolation); hysteresis, optical gap (Tauc),
   Williamson-Hall and SIMS regions; statistics (descriptive, distributions, tests, outlier screening).
2. **Each analysis keeps its own range.** A range set in Peaks stays with Peaks; Baseline starts on the whole data
   until one is set there.
3. **Rows outside the range are blank** in an analysis that writes a new column (smoothing, derivative, baseline
   subtraction).
4. **The controls and rules are identical to Curve Fit's**, through one component: a collapsed section whose header
   always states the range; an X values / Rows switch and a drag on the main plot that fills the X boxes; "Use visible
   range" and earlier picks (Live-fit band, integration region, selected rows) offered as buttons, never applied on their
   own; the range's two edge lines on the main plot, on screen only; one refusal predicate.
5. **A tool with no X role** (a column's distribution, a t-test) offers Rows only; the X switch is hidden.
6. **The range lasts only while the tool is open.** Reopening starts on the whole data. A saved result records the
   range it used; its "Edit / rerun..." and any replay (a Pipeline step, a recalculation) use the recorded range and
   refuse, with the reason, when it no longer fits.
7. **Edge lines show the focused tool's range only:** the analysis window last clicked or typed in.

## The API a family lane calls

| Piece | File | Use |
|---|---|---|
| Section | `components/workshops/analysisselection/AnalysisRangeSection.tsx` | `<AnalysisRangeSection toolId="baseline" active={ds} noun="Baseline range" />`. Props: `rowsOnly` (decision 5), `xOnly`, `extras`, `footer`, `testId`. `toolId` MUST equal the tool window's id (`data-tool-window`): the section listens for mouse-down and focus in that window. |
| Hook | `.../analysisselection/useAnalysisRange.ts` | `useAnalysisRange(toolId, active, { noun, rowsOnly })`: the state the section drives (`range`, `rowRange`, `label`, `problem`, `offers`, `setX`, `setRows`, `clear`, `patch`, `arm`). Use it only to build your own section; never mount it twice for one tool. |
| Registration | `store/analysisRangeSeed.ts` `RANGE_TOOLS` | Add the tool id. A listed tool's fresh capture carries NO range and no selected rows (they are offered); a re-seed keeps what the user set. |
| Reading the rows | `useToolAnalysisSelection(toolId)`, then `resolveAnalysisInputs` / `analysisSelectionData` / `resolveFitInputs` | The range is `range` (X) and `rowRange` (source rows) on the tool's selection item. Read rows through these so excluded rows stay excluded; never read `ds.data` directly. |
| Refusal | `lib/analysisRangeRule.ts` | `fitRangeRefusal(item, sheetRows, { points, free, need }, noun)`: From below To, rows on the sheet, enough points (`need: "points"` for a finder's minimum, default "parameters"). Called by the screen AND every replay. Also `fitRangeRecord`, `fitRangeText`, `tooFewPoints`. (Function names kept from Curve Fit.) |
| New column | `lib/rangeColumnWrite.ts` | `analysisSubsetRows(ds, item)` gives the source rows the subset keeps; compute the transform on those rows; `placeOnSourceRows(rowCount, rows, values)` returns the full-length column, NaN (blank) on every other row, placed by SOURCE row. It throws if the transform returned the wrong number of values. |
| Recording | a result stores `fitRangeRecord(item)` (`{ x?: [lo, hi], rows?: [from, to] }`, rows 0-based) beside the exact rows it used. Peaks: `PeakTable.provenance.fitRange` (+ `rowIds`). Curve Fit: `FitSpec.fitRange`. |
| Replay | the result's own module calls the predicate over the recorded range and refuses with the reason (Peaks: `lib/peakRangeReplay.ts`, `store/peakRerun.ts`; Curve Fit: `lib/fitReplayRefusal.ts`). "Edit / rerun..." seeds the tool as a `result-rerun` handoff: `seedAnalysisSelection(toolId, "result-rerun")`, then `updateItem(datasetId, patch, toolId)`. |

## How it works (so a lane does not rebuild it)

- **One selection model.** The range is on `AnalysisSelectionItem` (`range`, `rowRange`), as before. The store
  (`store/analysisSelection.ts`) keeps a tool that is open but not the owner in `parked`; `focusTool(toolId)` swaps it
  in; `toolSelectionOf(state, toolId)` reads either; `updateItem(datasetId, patch, toolId)` edits a parked one.
  `useToolAnalysisSelection(toolId)` returns the tool's own slot, so an unfocused window keeps its selection and range
  (Peaks does not re-find when you click Curve Fit).
- **Fresh open = whole data.** The hook's mount clears the tool's slot before seeding. A handoff (`result-rerun`,
  Analysis Center, worksheet) survives the mount that consumes it. The title-bar close also clears the slot.
- **Edge lines:** `store/rangeEdges.ts` holds every open range tool's lines and the focused tool; the plot draws the
  focused tool's (`useDrawnRefLines`). Screen only: never in an export or a saved project.
- **Drag:** `lib/regionPickOwner.ts` owner is the tool id; a pick lands only in the tool that armed it.

## Rules for a family lane

- A tool that writes a column uses `placeOnSourceRows`; test it against scipy/numpy on exactly the subset.
- A tool with no X role passes `rowsOnly`.
- A saved result records the range and its replay calls the predicate. A replay never widens to the whole data.
- A new persisted field is classified in `lib/workspaceForwardCompat.ts`; `PeakTable.provenance.fitRange` is a
  safe-drop nested key (v0.45.0 keeps `rowIds`).
- Test through the tool's window: a drag, a typed X range, a typed row range; assert the numbers sent equal the subset.

## Known limits

Whole-data by design (decided, not pending):

- **Reshape and combine, and the formula-free transform commands.** The preview workshop (`transformPreview`: transpose,
  stack, unstack, join, merge, dedupe, fill missing, standardize) and the other worksheet-level ops `runTransform` runs
  (split, dataset algebra, the SIMS process / compare / align ops, average curves) take whole worksheets and have no range
  UI. They read the analysis view (excluded and filtered rows out) and nothing else: a join, a transpose or a stack of a
  subset would change what the result means, and the owner asked for ranges in analyses. A range set in any analysis window
  does not touch them (`lib/transformWholeData.test.ts`). Add no range UI to them without a new owner decision.
- **Batch results (hysteresis comparison, the SIMS region summary) have no replay.** A batch result records the selection it
  ran over (each worksheet's window, X or rows) but reopens in no tool: a batch is a run over a worksheet selection, not
  one tool state a window can be put back into. `planReopen` refuses them with the reason (`lib/batchResultsNoReplay.test.ts`).
  A later lane could build a batch reopen for every batch tool at once; it is not specific to the range.
- **A batch of worksheets (and Global fit) reads one window on EVERY worksheet.** An X range is in X units, the same on each
  sheet. A row range is by position, "rows 11 to 40 of the sheet it runs on", as a library recipe or a recorded step reads it
  (decided 2026-12-13 with the range leftovers, replacing the earlier refusal). The batch shell copies the window onto every
  item before it resolves, runs and records (`lib/batchRowWindow.ts`, used by `AnalysisBatchControls` and the review), so the
  preflight counts it, each tool reads it through its own item, and the saved selection (`rowRuns`) names the rows each sheet
  gave. A sheet too short for it is refused by name (nothing is clamped); a named range is a block of ONE sheet and the others
  are refused; picked rows are never shared; two different windows on different items refuse the items without their own.
  Baseline's "Apply to N selected" and Curve Fit's Global fit (shared range; a series' own override still wins) follow the same rule.

How the replay paths behave:

- **A recipe carries the range** (Peak analyzer: `PeakRecipe.subset`, X values and / or source rows, absent = whole data).
  Save records the window (picked rows are refused: a recipe cannot carry them). Applying puts it back through the shared
  predicate and is refused whole, with the reason, when it no longer fits. A recipe from before has none. An older release
  reads the recipe and ignores the field (recipes are local storage, not the `.dwk`).
- **Reopen into a tool without its own range** (Surface fit, Ellipse fit) is driven by state: a tool already open takes the
  window at once, one that is opening takes it the moment it seeds its slot (however long its chunk takes), one that closes
  first gives up and says so. No timer (`store/recordedRangeNav.ts`). A range tool that is CLOSED when its result is
  reopened gets its slot seeded as a `result-rerun` handoff first (the recorded window in it, the plot's own range and
  picked rows cleared), so a tool that computes on mount (Fit Y by X, Variability) never sends a request on other rows.
- **Fit Y by X, Fit Model, Variability, Tabulate and Time series each have their own range** (ids `fit-y-by-x`,
  `fit-model`, `variability`, `tabulate`, `time-series`). The first four read worksheet rows only: the factor of Fit Y
  by X, the several predictors of Fit Model, the factors of Variability and the groups of Tabulate are no single numeric
  X. Time series reads X values (its worksheet X column) or rows. A Time series or Fit Model result read over an X range records the window (`parameters.xRange`, plus the predictor's column for Fit Model) on the snapshot result AND on the "Add as worksheet" / "Save as worksheet" output's result (`store/savedRowRange.ts` `outputSaveXRange`, the one predicate with the snapshot save). An output cannot reopen in its tool; its replay is "Go to source rows" on the result panel, judged by `lib/recordedXRangeReplay.ts` (`planRecordedXRows`), refused with the reason when the source changed or its X column moved. A key without a recorded column is never read on another one. `X_RANGE_REFUSAL` still applies to every other producer.
- **A signal op or Resample under a range records the rows it read** in its inputs (`includedRows`, `xRange`), not the
  whole analysis view (`store/commitTransformOutput.ts` passes the subset as the record's `views`).
- **A refused reopen is answered by the user**: another range, or "Whole data", which is enabled while a refusal stands
  (`store/rangeReplayBlock.ts`).
- **Closing a range tool by any path clears its slot** (the last mounted user of the tool unmounting; one microtask later,
  so a StrictMode or re-parenting remount keeps it): `useClearSlotOnClose`.
- Exchange X-Y: the section disables the plot-driven controls and draws no edge lines for every tool.

- **A two-source signal recipe (cross-worksheet correlation) holds one row window per sheet** (owner, 2026-12-13): the first
  sheet's is `recipe.fitRange`, the second's `recipe.secondarySource.fitRange`, each in rows of its own sheet and never read
  on the other. Each follows its own sheet's row edits (`store/recipeRowShift`; a recorded step keeps the moved second-sheet
  rows in `params.secondaryInput`), the Signal Processing panel sets the second in "Row window of each worksheet" and names
  each sheet's rows in its status line, and a window that does not fit refuses by sheet name. Gated at v11
  (`SpectralSecondary.fitRange`): an older release would correlate the whole second sheet. The reads are
  `lib/spectralSecondaryWindow.ts` (second sheet) and `signalRecipeRanged` (first). Full rules: ROW_RANGE_CONTRACT 3.7.
- **Williamson-Hall has a 2θ window over its loaded peaks** (owner, 2026-12-13): its input is a list of peaks, not worksheet
  rows, so the window is 2θ From / To (either end may be blank = no end), not a row range. Only loaded peaks inside it enter
  the fit; the saved result records the window AND every loaded peak (`parameters.recipe.twoThetaWindow`, `rows`), its panel
  and Summary say "peaks with 2θ in [a, b]: n of m", and a reopen restores both. A window that leaves fewer than 2 peaks is
  refused with the reason; a malformed recorded window makes the result not reopenable, never "every peak". Gated at v11
  (`WilliamsonHallRecipe.twoThetaWindow`): an older release would fit every loaded peak. `lib/williamsonHallWindow.ts`.

Still open:

- Curve Fit's non-range readers (`useEquationFit`, `useGlobalFit`, `CurveFitHeader`, `AnalysisInputReview`) still read the
  shared slot by owner, so they blank while another window owns it and recover on focus. Migrate them to `toolSelectionOf`.
- Peaks has no Pipeline step or recalculation graph node, so its only replay is "Edit / Re-fit...".
