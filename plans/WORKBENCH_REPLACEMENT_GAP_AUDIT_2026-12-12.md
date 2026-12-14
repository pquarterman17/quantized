# Quantized replacement gap audit — OriginPro, JMP, and the workbench

- **Audit date** December 12, 2026
- **Source baseline** [`997fe11aa98a85d24903f5b00282dbc1e3bf637a`][baseline] on `main`
- **Parent plan** [Scientific Workbench Replacement Plan][parent]

The goal is to run the lab’s required work in Quantized from data intake through analysis, editing, verification, and delivery. An OriginPro or JMP specimen can establish the expected result during qualification. Routine operation, reopening, and rerunning the qualified work must be possible in Quantized.

This is a read-only review of committed source and plan documents, cross-checked with official OriginLab and JMP documentation. The audit checked the latest source change through the baseline above. It used neither a live GUI session nor a fresh vendor run. A **source gap** is directly visible in source, a **race candidate** needs a controlled reproduction, and a **qualification gap** needs a representative project. Coverage claims below apply to the cited workflows. Evidence links point to the pinned source so the findings can be reproduced after `main` advances.

## Order of work

| Order | Deliverable | Evidence | Assignment |
| --- | --- | --- | --- |
| 1 | Pin the figure and revision for quick export | Source gap. Wrong output still needs a live reproduction. | Standard implementation, advanced only if export target contracts must change |
| 1 | Preflight worksheet scope and fit-report freshness | Source gap | Standard implementation and verification |
| 1 | Bind Profiler optimization to the request it was made for | Race candidate | Standard implementation with a deterministic async test |
| 2 | Make Analysis Center search useful from its first screen | Source gap | Standard implementation and visual verification |
| 2 | Explain and edit inferred plot roles where users see the plot | Partial implementation | Standard implementation and visual verification |
| 2 | Keep Origin migration review in the dockable workspace | Source gap | Standard implementation, advanced for a shared workspace identity change |
| 2 | Qualify and shorten the path from analysis to an editable publication | Source and qualification gaps | Standard handoff, advanced for a common report or page schema |
| 3 | Preserve complex values through reshape and qualify complex OPJU intake | Source gap and a specimen-gated decode gap | Advanced design, standard seams and fixtures once agreed |
| 3 | Finish SPC for the required variable-size and baseline-monitoring workflows | Source gap | Advanced statistical design, standard UI and adapters |
| Gate J | Gauge R&R, DOE augmentation, joint desirability, native JMP intake | Source gaps, each workload-gated | Advanced for statistical or data fidelity contracts |
| As needed | Qualify repeated publication and URL-backed intake | Qualification gap | Standard pilot, advanced only for new persisted or connector contracts |

Start the three order-1 items as separate changes. Follow with search and first-plot transparency in parallel. Coordinate migration review and report publishing with the workspace and authoring owners where their changes share a host or target contract. Before dispatching any item, check current `main`, open work, and the linked owning plan. Use the owning row for implementation progress and update its exit evidence there. This audit records priorities and adds concrete acceptance criteria.

### Status (2026-12-12, local session)

Owner decisions of 2026-12-12: work this whole audit before more Origin decodes (order 1, then 2, then 3, then Gate J only if triggered); the complex `.opju` decode of 3.1 runs as the one Origin COM lane.

| Item | State | PR | Left open |
| --- | --- | --- | --- |
| 1.1 Quick export pins the figure | Done. Reproduced first: the target held only the dataset id. Export names the figure, refuses with the reason if it was closed, edited or another came to the front, and offers Reopen export; Send to report uses the same figure stem | #1676 | A real exported PDF was not opened; tests check the request body |
| 1.2 Worksheet export scope | Done. An unresolved sheet is never silently dropped (#1675). A stale fit report asks Update report (re-fit, rewrite, then export) / Export saved revision (marked, no cell changed) / Cancel, rechecked at dispatch (#1685); the choices are radios with their consequence, and the dialog states a filter's row scope with an opt-in Leave out filtered rows (#1689) | #1675, #1685, #1689 | Update is refused at run time, not greyed beforehand, for an edited report (the check would break the eager budget) |
| 1.3 Profiler maximize | Done: per-request abort, identity check, cancel on model, source, goal or settings change and on unmount | #1674 | |
| 2.1 Analysis Center search | Done. Reproduced first. A query searches every tool and saved result, grouped, ranked by compatibility, keyboard-complete | #1677, #1711 | Synonyms done (follow-up): the center reads the palette's one table (`lib/paletteSynonyms.ts`, no imports), ranked below direct hits; eager +~46 B, 5.5 kB under the pin |
| 2.2 First-plot explanation | Done: an ⓘ "How this was plotted" button in the plot window's title bar opens the decisions that still hold and Review column roles. A first version on the plot frame was rejected on the visual check | #1678 | |
| 2.3 Origin review in the window layout | Done: one dockable `origin-review` tool window (retargets per project), resume from the Library's Review import… | #1679, #1714 | Walked 2026-12-13 in the built app (Figure4 and ExtFig4 `.opju`): dock left/right/bottom/center, float, drag, resize, close by mouse and by F6 + Tab + Enter (focus returns to Review import), reopen (float geometry kept), retarget between projects, Open editable graph, reload + Restore (dock slot kept; the open review is session state by design). One blocking defect fixed (#1714; the docked review now wraps its actions): at a 320 px dock (and in a bottom dock) the per-graph buttons and source-issue buttons ran past the window edge, clipped (`origin-review-docked-fit` e2e). Booked: the title truncates to "Origin import revi…" at 320 px; ~60 px of empty space above Close review |
| 2.4 Add to report | Done. Steps 1–2: map (labelled 300-DPI snapshot) and every saved-result chart, with a source identity and revision, refusal on change (#1683). Step 3: a mixed-content Figure Page (live graph, map snapshot, values table as text; spans; captions with date and revision; table Refresh when changed), `block` GATED at v11 (#1686; review fixed the table rules drawing 4x thick at 300 DPI) | #1683, #1686, #1711, #1715, #1716 | Done since: map snapshots on a Figure Page read changed / gone against their worksheet's content fingerprint (slot badge and note; older snapshots read unchecked; #1711); per-edit undo inside a Figure Page session, free placement as an option (persisted `layout.placement` and per-panel `rect`, gated, numeric fields and a to-scale canvas) and gap fields that never show `undefined` (#1715); result charts show their picture in the report, go on a Figure Page and link back to their source (#1716). Remaining: a vector or live map block; per-panel free placement mixed with grid cells; axis-linked groups on a free page; page captions for result-chart blocks; a preview for plain Send figure to report blocks |
| 2.5 Usability walkthroughs | Done. The three workflows run in the real app at 1500x950 and 1000x700: 0 broken, 3 wrong, 10 usability, 5 cosmetic. Fixed: W1 the global search reached only the Classic layout (#1688); W2 report sheets and fits without a saved result not findable by name (#1688); W3 Dock all docked only the focused plot (#1687); U1/U2 a newcomer crushed to 30 px in the right column and Style covering the plot on a narrow desk (#1690); U3/U8/C2/C3 focus ring, Apply keeps Export figure open (Library-figure sessions now follow undo), report table nowrap, local time (#1691); U4/U10 double-click renamed, held toasts never left (#1692); U5/U7 (#1689); U6 text columns (CSV string columns are `metadata.text_columns` sidecars) filterable by name, U9 sheet exports named `<workbook>_<sheet>` (#1693; review fixed Filter to view deleting a text condition, both on `col: -1`); minor a11y: one unnamed select, menu bar first in tab order, error columns labelled as error bars, plus a whole-app accessible-name test (#1694); C1/C4/C5 (#1695) | #1687 to #1696 | Walked 2026-12-13: Add to report for a map (RSM: picture, caption, source record, .dwk round trip, HTML/LaTeX/Word/PPT exports, Figure Page block) and for a Fit Y by X result chart (same, but see Booked). Booked and fixed in #1716: a result-chart block showed a placeholder in the report panel, could not go on a Figure Page and had no way back to its source. Still unwalked: a saved-result search with a hit and the exported PDF are still unwalked. Booked and fixed in #1696: a title bar dragged into a column skips the minimum-height fit, shrinking the browser does not re-fit a column, the Data filter side panel does not list text columns |
| 3.1 Complex values | Done. Items 1–2: join, stack, unstack and transpose keep both components, with a contract (`docs/complex_reshape_contract.md`) and complex literals exempt from CSV formula neutralizing (#1684). Item 3: complex `.opju` worksheet columns keep their imaginary part (F-998 to F-1000) (#1681) | #1681, #1684 | 63 of the 67 corpus complex columns rest on the layout proof alone |
| 3.2 SPC | Items 1–2 done: unequal-size X-bar/R and X-bar/S, Phase I baseline frozen and applied to Phase II, `/api/export/spc-chart-figure` | #1680 | Item 3, non-normal capability, waits for a skewed study; per-phase limits from a phase column are not built |
| 3.3, 3.4, Gate J | Not started; workload-gated | | |

Next: orders 1 and 2 and items 3.1–3.2 are done. 3.3, 3.4 and Gate J stay workload-gated (start one only when a real study needs it). The open ends in the table's last column, the palette synonyms in search (2.1) and the booked flake below are the follow-ups; none blocks returning to the Origin decode work.

Update 2026-12-14: item 2.4's follow-ups landed after the table above was written. Result charts on a Figure Page print their caption under the X title and plain "Send figure to report" blocks keep a 150-dpi preview (#1721); a Figure Page mixes free and grid panels (per-panel Pin free), links X / Y on groups A to D and labels panels in reading order, saved as `.dwk` v13 (#1724). Stacked Origin pages now export through the page route from every export opener (#1720). Still open on 2.4: the dialog offers link groups A to D only (the format accepts A to Z), and a pinned panel on a mixed page lacks the all-panels band polish. No other item here changed.

Also booked: `lib/pageOpenSign.ts` throws `requestAnimationFrame is not defined` when a test (seen in `LibraryTree.aria.test.tsx`) tears its page down mid-open, an intermittent CI failure; the fix needs bytes in an eager bundle that has none to spare.

## 1. Protect the identity and freshness of published work

### 1.1 Quick export uses the selected figure window and revision

The quick-export target currently captures the active dataset ID and its display name. The invocation checks that dataset context, which protects a switch between datasets. Two named figures over the same worksheet can share that identifier even when their axis limits, traces, styles, or pages differ. The older replacement plan already calls for a figure or page ID and revision. [Target capture][export-target], [export command][export-command], [existing action][parent-publish]

1. Start at the existing figure-target resolver. On invocation, capture the concrete figure or report page identity, source identity, effective source revision, and either the effective export specification or a revision that can reconstruct it. Use names for display and stable identities for dispatch. Treat a focused result, map, figure page, or unsupported surface according to the existing target support.
2. Use that target in the title, suggested filename, preview, and dispatch. Show the actual figure name with its source as secondary context. If the target is incompatible, unresolved, closed, or changes beyond a supported snapshot while the dialog is open, explain what changed and offer to reopen export for the current target. A deliberate snapshot export should use the spec the dialog identifies.
3. Bind any existing Page Setup side effect to the captured target. If exporting should keep a settings change, make that choice explicit and record it as one undoable command. Cancel leaves both figures and their settings intact.

**Acceptance** Open two figures called “Raw” and “Fit” against the same data, with different axis limits, traces, and colors. Invoke export from each, switch focus during one dialog, and change a style or source revision during another. Inspect the actual PDF and SVG for axis labels, trace count and limits as well as the filename. Exercise supported focused stat, auxiliary, and Figure Page routes and retain the different-dataset guard. Cover cancellation and reopen after an identity failure.

### 1.2 Worksheet export resolves every selection and identifies saved fit reports

A generated fit-report sheet is intentionally saved and exportable. Its worksheet banner can identify stale values. Export currently bypasses this freshness information and skips any selected sheet whose resolver returns `undefined`. One unresolved sheet can therefore disappear from an otherwise successful multi-sheet export. PDF is an existing format. [Report provenance][fit-sheet], [freshness banner][banner], [worksheet export][worksheet-export], [existing freshness decision][origin-linked]

1. Preflight the pinned selection through the existing dataset resolver before starting file generation. List each requested sheet, its revision or state, and the relevant row and column scope. Show ordinary data sheets, deliberately frozen snapshots, and fresh, stale, or unavailable linked reports distinctly where that affects export.
2. For a stale linked fit report, offer **Update report** when its source and recalculation route are available, **Export saved revision**, or cancel. The retry path should keep the user’s chosen sheets and format. If any selected sheet is missing or unresolved, give the user its name and reason. Make partial export a separate confirmation that explicitly lists included and omitted sheets.
3. Recheck the preflight at dispatch, including any export preparation that resolves lazy data. Carry a snapshot or revisions into the writer and prevent silently shrinking the selection. Show what was written and where the format exposes scope or provenance, identify a deliberately exported saved revision without modifying scientific cells.

**Acceptance** Use a workbook with a fresh sheet, a stale generated fit report, and a selected unresolved lazy sheet. Test cancel, update followed by export, deliberate export of the saved results, explicit partial export, and removal after opening the dialog. Confirm file contents and sheet names for XLSX and the equivalent scope for CSV and PDF, including row masks, category labels, and intentionally exported frozen sheets. Confirm cancellation performs no writes and that export leaves report data unchanged unless the user chose to update it.

### 1.3 Profiler optimization is safe to repeat and abandon

The Profiler’s profile-fetch path guards stale requests. The maximize handler applies a completed optimization to current settings without a corresponding identity check. The source suggests a late response or error could land after the model, goal, or settings changed. [Profiler hook][profiler], [desirability controls][desirability]

1. Write a deferred-promise test before altering the handler. Give every optimization a stable request identity and snapshot the factors, model/source revision, goal and other settings used by the optimizer.
2. Invalidate the request on changes to that scientific input, on a newer request, and on close or unmount. Use the existing cancellation mechanism where the API supports it and check identity again before applying data or reporting errors.
3. Scope the pending state to the applicable request. Make repeated clicks predictable and display an action label such as “Maximizing…” while its request is running. Apply and persist only matching settings.

**Acceptance** Start A, change a goal or switch to B, run B, then resolve A last. Repeat with an obsolete error and with a closed/reopened Profiler. B’s settings, pending indicator, error state, and saved result must survive. A same-source successful run still applies the expected settings.

## 2. Make the workbench easy to learn, recover, and finish in

The default path should answer four questions through its controls and status text. What can I do here? What will it act on? What did it decide or change? Where do I go next? Apply this to routine worksheet-to-plot, analysis-to-result, and result-to-publication flows. Use the current workspace and menu conventions and the [Quantized design guide][design-guide].

### 2.1 Search Analysis Center by task, method, or result name

When data is loaded, Recommended can remain the logical filter even after a query. Available tools and named saved results can be hidden by the current tab or category. Existing exact command-palette targets should stay available. [Analysis Center][analysis-center], [existing recommendation test][analysis-test], [analysis roadmap][analysis-plan]

1. Keep Recommended as the empty-query landing view. For a nonempty query, show matches from **Tools** and **Saved Results** in clear groups, or show the scope beside the field and give users a single action to broaden it with their query intact. Use existing tool identifiers, exact terminology, result names, and established synonyms.
2. Show a compatible exact match first and explain an unavailable tool in terms of required inputs. A search result should open the existing tool or saved result with its current target. Show source and type in result metadata where names can collide.
3. Keep keyboard focus predictable when results reorder, give groups accessible names, and restore the prior tab/filters on clearing a query. Make the empty state tell users how to recover in one action.

**Acceptance** From the default Recommended view on a SIMS worksheet, search for “Curve fit,” a named saved result, and DOE or PLS on a compatible sheet. Exercise a known method on incompatible data and an empty result. Use only the keyboard once, including clear and return focus. Check that results in pinned and docked layouts open in the correct source context.

### 2.2 Provide a durable first-plot explanation and edit path

The import explanation covers parser notes, generated X, categories, and error columns. First-plot inference already records Y1/Y2 choices, omitted series, and automatically applied display modes. Expose those choices near the plot after the transient notification expires. [First-plot metadata][firstplot], [existing notice][plot-notice], [import explanation][import-explanation], [existing action][parent-publish]

1. Reuse the existing recorded inference and column-role editor. Show a short, contextual summary such as “Temperature on the right axis” or “Monitor channel omitted.” Put secondary rationale in an expandable detail view.
2. Offer **Review column roles** from the relevant plot. Preserve selection and focus on return. Clearly distinguish the initial inference from the user’s later edits and make active settings legible. Reuse the existing manual choice and undo paths.
3. Give built-in examples labels that describe the outcome, such as **Plot a curve**, **Compare groups**, and **Inspect a map**. Use the existing example-loading path. Show failure recovery next to import or plot status, with the action available from the keyboard.

**Acceptance** Import data with mixed units, a scalar monitor channel, derived error roles, and an applicable auto-log decision. Find all decisions after the notice has expired and again after reopening the project. Change a role, verify the plotted result, and undo. Repeat with the Library collapsed and at a narrow supported window size. The first plot still uses the existing inference policy.

### 2.3 Keep Origin migration review in the dockable workspace

The toolbar and stage adapter still route the Origin migration review into Classic. Existing tests explicitly expect this fallback. Users opening an imported project should be able to inspect and resolve its issues while seeing their data and figures in the same workspace. [Stage adapter][stage-adapter], [toolbar][layout-toolbar], [existing fallback test][layout-test], [workspace owner][workspace-plan]

1. Host the existing migration review in an appropriate dockable or stage-backed surface with a stable migration request identity. Reuse the existing issue resolution actions and original issue state.
2. Carry the selected project or issue and its pending or lazy source through open, focus, and return. Keep the pinned worksheet, plot, tool target, and window geometry intact. Provide an obvious route to resume the review from project status or the import action.
3. Make missing or still-loading bindings visible in the review, including a recovery action. When empty, show that review is complete and provide a predictable way back with focus restored.

**Acceptance** With an existing plot, pinned Data window, and active analysis target, import a project with one fixable and one unresolved issue. Open the review, resolve an issue, select the next, save/reopen and resume, then close with the keyboard. Confirm the same project and issue are addressed, focus returns appropriately, and other window geometry and scientific bindings survive.

### 2.4 Publish editable maps, result charts, and mixed-content pages

Quantized already has an editable multi-panel Figure Page and batch templates. Map export exists. For that target, Copy figure and Send to report are deferred. Saved-result charts can take four visible actions before they arrive in a report. Origin’s Layout Page supports graph and worksheet objects, and linked analyses and batch processing support recurrent reporting. [Figure target routing][figure-target], [result book][result-book], [current open items][open-items], [page document][page-doc], [Origin Layout Page][origin-layout], [Origin repeat workflows][origin-repeat]

1. Start with one reciprocal-space map and one grouped analysis chart. Prototype **Add to report** in their visible action menus. Use explicit target identity, source revision, and rendering settings. Reuse an editable figure where it is already visible or present an explicit create/select step with a predictable return. Clearly label a static snapshot if that path is needed.
2. For maps, decide whether the page holds an editable reference or a labeled static snapshot based on existing figure and report contracts. Preserve extent, units, color range, colorbar, overlays, and aspect. For a result chart, preserve group labels, fit annotations where applicable, scope, and recorded settings.
3. Build one asymmetric mixed-content publication page using the existing editor and export route. Include a graph, a map, and a compact values table. Add spanning, free placement, data-backed table regions, or axis-link groups only when the specimen shows a concrete need. Specify edit, undo, save/reopen, and vector export behavior before extending the page schema.

**Acceptance** From each result view, get to an editable destination using a guided action or deliberate snapshot path. Verify report contents after save/reopen and visually inspect PDF and SVG. Confirm actual values, ranges, legends, panel alignment and typography in the publication. Use asymmetric layout and a later source revision to verify link versus snapshot semantics. Retain explicit Copy/Send capabilities for existing targets.

### 2.5 Usability acceptance for the first three workflows

Use this checklist across the items above. These are walkthrough criteria for the new work and a starting point for measuring usability with project users.

| Walkthrough | What a user should be able to do | Evidence to capture |
| --- | --- | --- |
| Import a mixed workbook and move between table and plot | Find the sheet and first plot, inspect or fix inferred roles, rearrange or restore windows, and return to the same data context | Before/after screenshot, clicks and wrong turns, source and focus after reopen |
| Find and rerun a method on a filtered worksheet | Discover the method by name or task, see input and row scope, adjust and run, then find the saved result by name | Trace from menu or search to inputs, selected rows and result revision, keyboard path |
| Prepare a figure and a table for handoff | Select the intended figure, resolve stale or missing content, undo a settings edit and export a verified artifact | PDF/SVG inspection, selected sheets and row scope, saved versus recalculated report state |

At a typical lab display and a smaller supported window, check sensible tab order, visible focus, accessible names, readable status at zoom, discoverable shortcuts, sensible disabled states, and local recovery when an action fails or is unavailable. Use current menu and toolbar entry points with shared command routing. Record any repeated wrong turn as a concrete UI task with an intended outcome. Compare time, unnecessary switches, and errors to the initial Quantized walkthrough. Screenshots should show workflow evidence, including source labels and any recovery state.

## 3. Close scientific workflow gaps on the appropriate evidence

### 3.1 Keep complex values across worksheet operations

Formula support already represents complex values. Reshape currently warns that join, stack, unstack, and transpose can keep only the real component. Mixed text has separate loss behavior. Complex OPJU worksheet decoding has its own limitation around the imaginary component. [Reshape notes][transform-notes], [complex formula contract][complex-plan], [OPJU worksheet reader][opju-reader], [Origin feature register][origin-complex]

1. Establish the shared contract for value and imaginary sidecar, column identity, units, missingness, and row mapping. Carry both components through supported shape transforms, including row duplication and column movement. Define the lossless behavior or fail closed with a specific explanation where a transform is ambiguous. Agree separately how mixed text is preserved.
2. Build a specimen with nonzero phase, repeated join keys, missing values, and mixed units. Verify affected worksheet views, analysis inputs and masks, and row provenance. Exercise output formats and document how each supported format carries real and imaginary values, for example paired columns when appropriate.
3. Keep native OPJU decoding in the existing Origin import lane. Obtain a legitimate phase-sensitive specimen and a reference export with both components. Add a decode method only after the byte layout, order, scaling, and missingness are proven. Follow the Origin workflow for ledger and corpus evidence.

**Acceptance** Compare both components and phase after each supported operation, project save/reopen, XLSX handoff and reimport within explicitly documented tolerances. Cite independent reference values. Confirm an unsupported transform presents its reason before creating a lossy result. Establish whether any current report or analysis depended on the previous real-only behavior.

### 3.2 Extend SPC for variable subgroup sizes and monitoring against a baseline

X-bar/R and X-bar/S currently reject unequal subgroup sizes. P and U already account for sample size. Grouped capability has its own equal-size check and the shipped estimates state their normal, stable-process assumptions. EWMA/CUSUM accept target and sigma. The residual for monitoring is explicit phase fitting and reusable historical Shewhart limits. The owner already lifted the blanket SPC deferral in the existing tracker. [Control charts][spc-charts], [capability][spc-capability], [route][spc-route], [tracker decision][spc-owner], [JMP process information][jmp-process], [JMP historical limits][jmp-limits]

1. **Unequal-size X-bar subgrouping.** Select and document the estimator and limit convention with a reference fixture. Propagate subgroup identity, chronological order, sample count, and center and limits through the pure calculation, route, plotted chart, and exports. Define handling of missing observations, singleton subgroups, and rule evaluation against varying limits.
2. **Phase I and Phase II.** Introduce explicit baseline selection and the ability to store and reuse a frozen limit set with method, source scope/revision and estimator parameters. Visibly distinguish recalculated per-phase limits from applying a frozen baseline to later points. Preserve gap handling and the existing rule conventions at phase boundaries.
3. **Nonnormal capability.** If a required skewed process justifies it, start with one documented distribution and estimator, such as Weibull or lognormal. Report model, parameter estimates, quantile and index conventions, diagnostics, fit failure, spec limits and units. Make distribution choice explicit and retain the normal calculation. Address grouped capability assumptions separately from the control-chart calculation.

**Acceptance** Reproduce the applicable JMP Coating example or an equivalent disclosable uneven-`n` fixture with hand-checked limit values. Pair it with an equal-size regression, cases for missing observations and ordering, and a shifted follow-up evaluated against frozen baseline limits. Test expected run-rule signals and verify tables, figures and exported reports agree. For nonnormal capability, qualify a skewed reference with independent quantiles and index values. Record formulas, settings and tolerances beside the specimen. [JMP distribution options][jmp-distributions]

### 3.3 Keep remaining JMP work tied to required studies

The [JMP gap plan][jmp-plan] owns the census, representative switch trial, and sign-off. Clustering with dendrograms, core DOE and SPC, and single-response desirability are available. When a required study proves a residual, use the same plan to record its model choices, fixtures and scope.

| Residual | Implementation and acceptance when triggered | Evidence needed to start |
| --- | --- | --- |
| **J15 full Gauge R&R** | Build a pure crossed or nested measurement-system estimator for the evidenced design. Report repeatability, reproducibility, applicable interaction or variance components, assumptions and uncertainty. Expose part, operator, replicate, and study design explicitly. Check known components, units, missing or unbalanced cases, and a fully reported specimen. [JMP Measurement Systems Analysis][jmp-gauge] | A required measurement-system study and an independent reference report with design and estimator settings |
| **J16 augment a measured DOE** | Extend the existing design engine with locked measured rows and explicit new-run constraints. Preserve original row IDs, measurements, factor encodings, blocks and order. Show added runs, rank/alias changes, and the chosen objective, and verify the combined design with a fixed seed and reference. [JMP design augmentation][jmp-augment] | An actual experiment with measured runs that must be preserved and an intended augmentation |
| **J16 optimize several responses together** | Align shared factors and levels across the selected models. State goal transforms and weights, feasible settings, and the combined desirability convention. Report each response at the solution with model revisions and reproducible settings. Test conflicting goals, tied optima, and unavailable responses. Reuse the Profiler guard from section 1.3. [JMP Fit Group][jmp-fit-group] | A multi-response decision with documented bounds, goals, weights, settings, and a vendor or independent reference |
| **Native JMP project intake** | First qualify the current CSV or XLSX handoff with a migration manifest. Audit table and column identities, categorical ordering and labels, row states, spec limits, formulas, missingness and needed JSL workflow mappings. Add a parser or a narrower bridge only for the evidenced recurring need, and keep imported formulas and scripts inert until a deliberate mapping. Compare imported values, metadata, and resulting analysis on a real specimen. [Intake registry][io-registry] | Recurring native files whose required semantics cannot be captured by the qualified bridge |

### 3.4 Qualify repeat publication before expanding the template engine

Use the current Pipeline template path with three inputs and one calculation/report definition. Validate per-input values, fit reports and final artifacts, plus the comparison summary. One bad input should be visible by name, with a useful recovery path that preserves completed outputs and records the exact recipe and parameters used. If a missing link prevents repeat publication, extend that step with the smallest reusable template contract. [Template UI][template-ui], [recipe execution][template-run], [Origin batch processing][origin-batch]

Treat URL-backed worksheet refresh as a separate intake requirement. The existing local watch and SQLite intake deserve a real trial first. When a required web source warrants a connector, specify manual versus scheduled refresh, stable column mapping, source address and retrieval provenance, recoverable schema drift, and preservation of the last good local data. Test with a representative source and reproducible payloads. [Source watch][source-watch], [Origin Connect to Web][origin-web]

## Model and reasoning recommendations

Choose the lowest sufficient tier in the provider you are using. The examples below refer to published model families as of the audit. Account and coding environment availability vary. “High” describes the relative reasoning budget where the selected interface exposes one. These are routing suggestions for this work, with statistical and lab acceptance governed by the specimens.

| Tier | ChatGPT / Codex | Claude | Gemini | Use |
| --- | --- | --- | --- | --- |
| Mechanical | GPT‑6 Luna | Claude Haiku 5.5 | Gemini 4 Hydrogen | Link checks, fixture inventory, check logs, running known commands, collecting artifact measurements |
| Standard | GPT‑6.2 Sol, medium or high for async state | Claude Sonnet 5.5 | Gemini 4 Neon or Hydrogen for small fixes | Scoped UI and routing, export preflight, Profiler guard, worksheet explanations, deterministic tests, docs |
| Advanced | GPT‑6.3 Astra, high | Claude Opus 5.5 | Gemini 4 Carbon, high thinking | Shared state and persisted schemas, complex data fidelity, SPC methodology, DOE and R&R design, high-impact review |
| Visual verification | GPT‑6.1 Terra, or Sol with browser tools | Sonnet 5.5 with browser or desktop tools | Gemini 4 Neon with screenshots and browser tools | Guided walkthrough, focus and layout checks, artifact comparison, reporting where context was lost |

Use one strong design pass for the shared complex representation, variable-size SPC, and any expanded publication schema. Hand off well-defined frontend, route, and fixture tasks to the standard tier, with a named owner for the contract. For export identity, worksheet freshness, and the Profiler race, start with standard and escalate if the first test exposes a cross-surface contract. Use a separate verification pass on the reproduced issue and exported artifacts. Model and tool availability can be checked in the [OpenAI model guide][openai-models], [Claude model catalog][claude-models], and [Google DeepMind model cards][gemini-models].

## Replacement sign-off

| Required trial | End-to-end steps | Evidence for sign-off |
| --- | --- | --- |
| OriginPro scientific analysis and publication | Open a representative legacy project or equivalent lab data, apply worksheet scope, fit or analyze, edit the figure or map, compose a mixed figure/report, save/reopen, and publish | Compare row and column counts, labels, units, key fit values and range, visible figure details, and final PDF/SVG against a recorded reference |
| JMP statistical decision | Take a real grouped/categorical, SPC or DOE study through intake, analysis, interpretation, saved result, and one rerun with a changed input | Compare settings, category and row roles, point estimates and intervals, limits or design diagnostics, and the recorded decision against the documented reference |
| Repeated handoff and migration | Transfer one recurring vendor project or report definition, run subsequent inputs in Quantized, resolve one failed input, and reopen the saved work | Compare scope, stored recipe and source revision, produced artifacts, and fidelity of re-runs. Record remaining manual work and which required task still depends on vendor software |

Record reference application/version, input checksum or specimen ID, settings, tolerance and observed result for each trial. Use vendor tools to capture reference evidence during qualification. Have the workflow owner complete the Quantized trial and sign off once the normal run and rerun succeed with Quantized and its published artifacts. If a required workflow fails a trial, tie the residual to the exact data or interaction that failed and its owning plan. Core wavelets, clustering, PDF worksheet export, named ranges, mirrors, per-fit recalculation, and existing DOE/SPC paths are available to use in these trials. Existing Origin decode lanes for axes, FitLine, fills, contours and imported style continue under the [Origin feature register][origin-plan] and [decode plan][origin-decode].

[baseline]: https://github.com/pquarterman17/quantized/commit/997fe11aa98a85d24903f5b00282dbc1e3bf637a
[parent]: SCIENTIFIC_WORKBENCH_REPLACEMENT_PLAN.md
[parent-publish]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/plans/SCIENTIFIC_WORKBENCH_REPLACEMENT_PLAN.md#L227-L238
[design-guide]: design/DESIGN_GUIDE.md
[analysis-plan]: ANALYSIS_CAPABILITY_ROADMAP.md
[workspace-plan]: WORKSPACE_LAYOUT_PLAN.md
[complex-plan]: COMPLEX_FORMULA_CONTRACT.md
[origin-plan]: ORIGIN_FEATURE_GAP_PLAN.md
[origin-decode]: ORIGIN_FILE_DECODE_PLAN.md
[jmp-plan]: JMP_GAP_PLAN.md
[open-items]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/plans/OPEN_ITEMS.md#L499
[origin-linked]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/plans/ORIGIN_FEATURE_GAP_PLAN.md#L529
[origin-complex]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/plans/ORIGIN_FEATURE_GAP_PLAN.md#L904-L905
[spc-owner]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/plans/GAP_AUDIT_9.md#L398
[export-target]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/lib/exportTarget.ts#L12-L33
[export-command]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/lib/exportFigureCommand.ts#L124-L153
[fit-sheet]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/components/workshops/curvefit/FitReportSheetAction.tsx#L43-L52
[banner]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/components/Stage/worksheet/ReportSheetBanner.tsx#L11-L21
[worksheet-export]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/commands/worksheetExport.ts#L61-L123
[profiler]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/components/workshops/profiler/useProfiler.ts#L129-L165
[desirability]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/components/workshops/profiler/DesirabilityControls.tsx#L42
[analysis-center]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/components/workshops/analysiscenter/AnalysisCenter.tsx#L54-L164
[analysis-test]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/lib/analysisCenter.test.ts#L39-L43
[firstplot]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/lib/firstPlot.ts#L1-L27
[plot-notice]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/store/firstPlotNotice.ts#L43-L134
[import-explanation]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/lib/importExplanation.ts#L25-L49
[stage-adapter]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/components/workshops/windowlayout/stageTabAdapter.ts#L35-L66
[layout-toolbar]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/components/workshops/windowlayout/LayoutToolbar.tsx#L63-L75
[layout-test]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/components/workshops/windowlayout/AnalysisWindow.test.tsx#L254-L263
[figure-target]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/lib/figureTarget.ts#L101-L112
[result-book]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/components/workshops/analysisresults/resultbook/ResultBookSection.tsx#L14-L42
[page-doc]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/lib/pageDocument.ts#L62-L106
[transform-notes]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/lib/transformTypeNotes.ts#L15-L30
[opju-reader]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/src/quantized/io/origin_project/opju_worksheet.py#L291
[spc-charts]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/src/quantized/calc/spc_charts.py#L75-L133
[spc-capability]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/src/quantized/calc/spc_capability.py#L115-L175
[spc-route]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/src/quantized/routes/stats_spc.py#L22-L48
[io-registry]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/src/quantized/io/registry.py
[template-ui]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/components/workshops/pipeline/TemplatesSection.tsx#L1-L6
[template-run]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/frontend/src/components/workshops/pipeline/runTemplate.ts#L1-L29
[source-watch]: https://github.com/pquarterman17/quantized/blob/997fe11aa98a85d24903f5b00282dbc1e3bf637a/src/quantized/routes/source_watch.py#L1-L16
[origin-layout]: https://docs.originlab.com/origin-help/expgraph-layout-window/
[origin-repeat]: https://docs.originlab.com/user-guide/handling-repetitive-tasks/
[origin-batch]: https://docs.originlab.com/origin-help/batch-processing/
[origin-web]: https://docs.originlab.com/origin-help/connect-to-web/
[jmp-process]: https://www.jmp.com/support/help/en/19.2/jmp/process-information.shtml
[jmp-limits]: https://www.jmp.com/support/help/en/19.2/jmp/saving-and-retrieving-limits.shtml
[jmp-distributions]: https://www.jmp.com/support/help/en/19.2/jmp/distribution-options.shtml
[jmp-gauge]: https://www.jmp.com/support/help/en/19.2/jmp/launch-the-measurement-systems-analysis-platform.shtml
[jmp-augment]: https://www.jmp.com/support/help/en/19.2/jmp/example-of-augmenting-a-nonlinear-design.shtml
[jmp-fit-group]: https://www.jmp.com/support/help/en/19.2/jmp/fit-group-options.shtml
[openai-models]: https://developers.openai.com/api/docs/guides/model-selection
[claude-models]: https://platform.claude.com/docs/en/models/overview
[gemini-models]: https://deepmind.google/models/model-cards/
