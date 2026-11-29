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

## Known limits (range-core)

- Only Peaks is migrated; the other tools are the family lanes'.
- Curve Fit's non-range readers (`useEquationFit`, `useGlobalFit`, `CurveFitHeader`, `AnalysisInputReview`) still read
  the shared slot by owner, so they blank while another window owns it and recover on focus. Migrate them to `toolSelectionOf`.
- Peaks has no Pipeline step or recalculation graph node, so its only replay is "Edit / Re-fit...".
