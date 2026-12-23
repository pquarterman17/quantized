# Scientific correctness and GUI follow-up plan for OriginPro and JMP replacement

**Status** Open for implementation · **Source reviewed** [c72efc4df](https://github.com/pquarterman17/quantized/commit/c72efc4df9e8bb15061fa79a9a0d3bc981e8fd62) · **Previous audit** [December 12 workbench audit](WORKBENCH_REPLACEMENT_GAP_AUDIT_2026-12-12.md)

Start with **SC1 and SC2**. Both can change results while leaving the output plausible. SC5 is an independent, small GUI fix. Coordinate SC2 and SC3 because both use the statistical test request builder. Check the current branch and active work before taking a task. Record the reproducer, fix PR, and observed outcome alongside each completed item.

This pass reviewed committed source, tests, and vendor documentation. The examples below are proposed tests. The audit did not execute the application, recalculate a workbook, or run a vendor comparison. A source observation describes the current implementation. A candidate requires reproduction before changing behavior.

| Work item | Priority | Evidence | Model tier |
| --- | --- | --- | --- |
| SC1 Excel formula fidelity | P0 | Export paths use different representations | Advanced design, standard implementation |
| SC2 Fixed-size SPC subgroup membership | P0 | Finite-row filtering precedes grouping | Advanced statistical review |
| SC3 Frozen control-limit compatibility | P1 | Measurement identity and unit checks missing from the freeze contract | Advanced design, standard UI |
| SC4 Figure export after asynchronous work | P1 | Race candidate | Standard |
| SC5 Text filter loses the chosen operator | P1 | Focus-transition candidate | Standard |
| SC6 Imported Origin fit source binding | P1 | Explicit restriction, specimen required | Advanced |
| UX1–UX5 Everyday workbench improvements | P2 | Usability proposals to validate | Standard plus visual verification |

## P0 — Protect numerical results

### [x] SC1. Keep Excel formulas equivalent to the worksheet

The formula translator checks finite source values and remapped addresses. The export table can turn category codes into labels and time values into Excel day fractions. Optional merges discard non-anchor values. A valid numeric input in memory can therefore have different meaning in the file. [Formula translator](../frontend/src/components/Stage/worksheet/worksheetFormulasWire.ts) · [Column conversion](../frontend/src/components/Stage/worksheet/worksheetTable.ts) · [Excel writer](../src/quantized/io/table_export.py)

1. Create an input in seconds formatted as time of day and a numeric output that doubles it. For 3,600 seconds, verify the worksheet result is 7,200. If Excel receives 1/24 as the input, doubling that number gives 1/12. Also try a categorical input, a reference to a merged-away cell, a range with a filtered row, and an ordinary numeric control.
2. Derive eligibility from the final column types, cell values, row mapping, and actual merge ranges. Check the destination and every referenced cell, including whole ranges. Retain the existing closed formula grammar. Where equivalence is uncertain, write the computed value and explain the fallback.
3. Show counts of live formulas and fixed values with reasons in the export summary. Keep the source worksheet intact. Preserve supported formulas with header offsets, absolute references and reordered columns.
4. Inspect the workbook structure, then recalculate in an independent spreadsheet engine. Compare each result with Quantized under a stated numeric tolerance. Check that unaffected controls remain editable formulas and unsupported references preserve their displayed value. A missing formula cache alone does not establish the recalculated result.

### [x] SC2. Preserve rational subgroups through missing data and filters

The UI describes fixed-size groups as consecutive rows. The request builder first removes nonfinite rows, then slices the remaining values into groups. A divisibility check catches only some cases. [SPC builder](../frontend/src/lib/statsTestsSpc.ts) · [Option labels](../frontend/src/lib/statsTestsOptions.ts) · [Variable-size calculations](../src/quantized/calc/spc_varying.py)

1. Use three production batches of three rows each. Enter values `10, missing, 12 | 20, missing, 22 | 30, missing, 32`. With size three, compacting first yields groups `10, 12, 20` and `22, 30, 32`. Preserving batch membership gives three means of 11, 21 and 31. Repeat with manual exclusions, filters, and explicit batch labels.
2. Trace source row IDs through upstream selection and preprocessing. Define which rows establish group boundaries and how the chosen analysis range anchors them. Carry the original group ID and usable count through calculation, chart, saved result and export. Expose a preview when gaps change the groups.
3. Use supported variable-size estimators where applicable. For empty or singleton groups and unsupported grouped capability methods, report the affected groups and available remedies. If grouping consecutive usable observations is needed, offer it explicitly and save that choice. Review backward compatibility for saved analyses before changing defaults.
4. Compare subgroup membership, centers, dispersion, limits, run-rule signals and baseline boundaries against an independently calculated fixture. Retain equal-size, named-group and P/U chart regressions. [JMP process information](https://www.jmp.com/support/help/en/19.2/jmp/process-information.shtml)

## P1 — Preserve context and recover from errors

### [x] SC3. Bind frozen limits to the measured quantity

The freeze action records the dataset and subgroup interval. The request guard checks chart type, and the calculation validates numerical parameters. The freeze path lacks a compatibility check for the selected measurement and units. [Freeze action](../frontend/src/components/workshops/statstests/SpcBaselineInputs.tsx) · [Baseline settings](../frontend/src/lib/statsTestsSpcBaseline.ts) · [JMP limits](https://www.jmp.com/support/help/en/19.2/jmp/saving-and-retrieving-limits.shtml)

- Record measurement identity, displayed name, units, source revision, grouping definition, estimator, baseline membership and limit-set revision. Version the record and handle older saved sets with missing provenance.
- Show the baseline and current measurement side by side. Allow a deliberate mapping to the same measurement in a later worksheet. Explain incompatible units and require a verified conversion or a new baseline. Keep historical values immutable.
- Freeze thickness in nm, apply to another nm run, then try thickness in µm and a different measurement in nm. Test rename, reorder, changed filtering, a legacy record, and save/reopen. Verify both chart and report identify which limits were applied and whether mapping occurred.

### [ ] SC4. Recheck figure identity across the entire export

The first dialog now checks window identity and the figure document. Later work can resolve a lazy dataset, upgrade overlays, request an excluded-row choice, and read live stack settings. Verify whether those operations can combine two different views. [Figure command](../frontend/src/lib/exportFigureCommand.ts) · [Async export](../frontend/src/lib/exportActive.ts) · [Target guard](../frontend/src/lib/exportTarget.ts)

- Hold each asynchronous boundary with a deferred promise. Switch between two differently styled figures sharing one sheet, change the data under a stable ID, or close the source. Resolve the promise and inspect the request, filename, page setup and user feedback.
- If reproduced, capture a consistent render specification or revalidate the relevant inputs immediately before each live read. Account for page setup deliberately changed by the dialog and legitimate full-resolution upgrades.
- Verify actual PDF and SVG traces, limits, labels and overlays. A stale operation should stop with a clear reopen action. Test cancellation and a normal large-data export. If the existing guards cover every path, close with the regression evidence.

### [ ] SC5. Keep a text-filter operator while focus moves to its value

The operator selector clears its local draft on blur. An empty operand cannot yet create a saved condition. Existing tests enter a value first. [Text filter](../frontend/src/components/workshops/datafilter/DataFilterTextColumns.tsx) · [Draft validation](../frontend/src/lib/filterDraft.ts) · [Panel tests](../frontend/src/components/workshops/datafilter/DataFilterPanel.textColumns.test.tsx)

- Start with a blank condition. Choose **Contains**, tab into the value field and type `S1`. A sheet with `S1`, `S10` and `S2` should keep the first two rows. Repeat by mouse and check the operator, filter chip, visible rows and downstream count.
- If the selector resets, retain its draft across the whole condition row. End editing when focus leaves that row or the user explicitly cancels. Keep zero-operand tests immediate. Exercise clearing, undo, switching sheets and external chip edits.
- Cover **Begins with**, **Is one of**, and **Is empty** using realistic focus events. Confirm one undo restores the previous condition.

### [x] SC6. Recover the exact Origin worksheet behind a saved fit

The imported fit-session resolver explicitly accepts `Sheet1` and checks book and column names. Other sheet names remain unresolved. Reliable source identity is needed to reopen an analysis for editing. [Fit-session reader](../src/quantized/io/origin_project/opju_fit_sessions.py) · [Origin NLFit workflow](https://docs.originlab.com/origin-help/nlfit-dialog-button/)

- Obtain a reference project with two sheets sharing column names and distinct values. Fit the second sheet, rename it, reorder the sheets, and save separate specimens. Record the vendor source range, parameters and expected residuals.
- Follow the existing [Origin decode plan](ORIGIN_FILE_DECODE_PLAN.md) and evidence rules. Resolve a unique book, worksheet, columns and range from proven metadata. Keep ambiguous cases unresolved and expose the reason and source-selection action in migration review.
- Reopen the imported fit, navigate to its exact rows, rerun, compare parameters and residuals, and repeat after a Quantized project round trip. Include deleted-sheet and ambiguous-name controls. Record corpus changes in the owning ledger.

## P2 — Make everyday workflows easier to follow

| Task | Implementation direction | Walkthrough to close |
| --- | --- | --- |
| [ ] UX1 Analysis scope | Reuse the analysis input resolver for a compact source, columns, units and usable-row summary. Expand to show exclusions, missing values and group membership. | Filter, mask and change a range. Verify counts against the submitted rows and saved result. |
| [ ] UX2 Export consequences | Show the named figure or sheets, output dimensions, row scope, formula fallback and omitted content before writing. Link each warning to its setting. | Resolve one warning, return to preview, export and compare the file with the preview. |
| [ ] UX3 Result provenance | Give saved results direct actions to inspect the source range, reopen parameters and rerun. Show which inputs changed. | Start from an old report, locate the source, rerun and compare both revisions. |
| [ ] UX4 Contextual recovery | Explain disabled actions beside the control and provide a keyboard-accessible route to correct the missing input. | Starting with an incompatible selection, reach a valid analysis without losing the intended method. |
| [ ] UX5 Workspace continuity | Preserve pinned data, plot selection, tool target, dock geometry and return focus while navigating between linked objects. | Move and resize a table beside a graph, open a result, return, undo, save and reopen at a smaller window size. |

Use the [design guide](design/DESIGN_GUIDE.md). Run the walkthroughs with mouse and keyboard on typical and narrow displays. Capture before/after screenshots, wrong turns, time to completion and any mismatch between visible and actual scope. Prioritize observed user failures.

## Workload-dependent replacement gaps

Use the [JMP gap plan](JMP_GAP_PLAN.md) to record the study that triggers each item. Keep existing implementations of unequal subgroup sizes and frozen baselines in scope for regression testing.

| Required workflow | First deliverable and acceptance evidence |
| --- | --- |
| Multiple process phases | Map a phase column, distinguish per-phase estimates from a frozen baseline, and verify rule resets and plotted boundaries. |
| Nonnormal capability | Qualify one skewed process with documented distribution, estimator, specification limits, quantiles and independent indices. |
| Gauge R&R | Select the required crossed or nested design and compare repeatability, reproducibility and variance components against a reference study. |
| Augment a measured DOE | Preserve measured runs and IDs, add constrained runs and compare rank, alias structure and design objective. |
| Joint response optimization | Record factor mappings, goals and weights. Verify per-response predictions and joint desirability on conflicting goals. |
| Native JMP migration | Trial CSV/XLSX plus a metadata manifest first. Record losses in levels, row states, formulas and specifications before designing a native bridge. |

## Model selection

These are suggested assignments. Use advanced reasoning for contracts and statistical choices, then hand scoped changes to a standard model. Independent reference data and artifact inspection determine acceptance.

| Tier | ChatGPT / Codex | Claude | Gemini |
| --- | --- | --- | --- |
| Advanced | Astra, high reasoning | Opus | Carbon |
| Standard | Sol, medium to high reasoning | Sonnet | Neon |
| Visual walkthrough | Terra or Sol with desktop tools | Sonnet with desktop tools | Neon with desktop tools |
| Mechanical checks | Luna | Haiku | Hydrogen |

## Completed

**SC1 (2026-12-23), reproduced and fixed.** Before: with "Formulas instead of values", LibreOffice recalculated `=A1*2` over a 3,600 s time of day to 0.0833 (worksheet: 7,200), over a category to `#VALUE!`, `sum` over a text-typed column to 0 and `sum` over a merged block to its first cell only. Also found: the writer shifted `1E5` in a formula as if it were a cell reference (`1E6` under one header row). After: a formula is judged on the final columns, rows and merged ranges, and stays live only when Excel's rules applied to those cells give the stored number within 1e-12 relative; otherwise the value is written and the export message counts it with its reason. The writer (`io/table_export_formulas.py`) refuses such a formula on its own as well. Evidence: `tests/fixtures/wire/excel_formulas.json`, checked by `worksheetFormulas.wire.test.ts` and `tests/test_excel_formula_fidelity.py` (structure with openpyxl, numbers recalculated by LibreOffice where it is installed; the recalculation is skipped on the Windows CI). Not checked in Excel itself.

**SC2 (2026-12-23), reproduced and fixed.** Before: `10, blank, 12 | 20, blank, 22 | 30, blank, 32` in threes was sent as `10, 12, 20` and `22, 30, 32`; the same with exclusions and with a filter. After: fixed-size subgroups are counted along the worksheet rows from the start of the tool's row range; blank, excluded, filtered and unselected rows leave a gap (sent as null) and the variable-size estimator takes the smaller n. The panel previews the gaps; tables, chart, export and saved result carry each point's subgroup number, worksheet rows and n. A last subgroup cut short by the sheet is refused, not trimmed; capability from unequal subgroups is refused with the subgroups named. The old grouping is an explicit, saved choice. Owner decision: analyses and presets saved without the choice switch to worksheet rows, with a note where the subgroups differ. A saved chart with such gaps is written with a grouping mode that releases up to 0.59.0 do not know, so they show it but do not rerun it differently; no file version step was needed. Evidence: `tests/fixtures/wire/spc_subgroups.json`, checked by `statsTestsSpcSubgroups.test.ts` (membership) and `tests/test_spc_subgroup_membership.py` (centres, sigma, limits, run rules and baseline edges against plain arithmetic).

**SC3 (2026-12-23), reproduced and fixed.** Before: limits frozen for thickness in nm were sent unchanged for thickness in µm and for roughness in nm. After: a frozen set (version 2) records the measured column and unit, the data fingerprint, row range and subgroup definition besides the estimator, baseline membership and revision it had. It applies on its own only to the same name and unit. Another name (a rename included), a default name such as `Col2` or a missing unit waits for a confirmation that is saved with the analysis; another unit is refused, or converted by `calc/unit_convert.py` on request, with the frozen numbers kept. Two columns of one name are refused. Owner decision: sets frozen before this ask once. Releases up to 0.59.0 read version 1 only, so they show such a result but do not rerun it; no file version step was needed. Evidence: `statsTestsSpcFrozenIdentity.test.ts` (nm, µm, other measurement, rename, reorder, old record, save and restore, chart and export caption), `StatsTestsSpcFrozenMatch.test.tsx` (panel) and `tests/test_calc_spc_varying.py` (converted limits flag the same points as converted data).

The [prior audit’s implementation log](WORKBENCH_REPLACEMENT_GAP_AUDIT_2026-12-12.md) records the initial figure guard, worksheet preflight, Profiler cancellation, cross-tab search, plot explanations, dockable migration review, report handoff, complex reshape and import work, and variable-size SPC with frozen limits. Keep those gains covered while closing the follow-ups above.

**SC6 (2026-12-23), reproduced and fixed ([#2016](https://github.com/pquarterman17/quantized/pull/2016)).** Before: a fit on a second or renamed sheet was not listed. Now the sheet, columns and rows come from Origin's data-range record, or, when a project saved none, from a sheet that gives Origin's own point count and residual sum. Checked on about 55 projects made in Origin 2026b (renamed, reordered, swapped, copied and deleted sheets; ranges, masks, weights): independent refits agree with Origin to 1e-8 or better. Unproven sheets are offered as a choice with the reason; a fit that failed in Origin is not listed. A fit with bounds can differ, because Origin may stop before the optimum. Ledger F-1520 to F-1522.
