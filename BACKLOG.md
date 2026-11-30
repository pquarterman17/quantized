# BACKLOG — quantized

The aggregated open-items dashboard, **derived from the plans in
`plans/`** (per the plan-hygiene rules: the code/git history is truth
#1, each plan's `## Completed` section is truth #2, this file is the
derived view — when they disagree, fix the plan first, then this file,
in the same commit). Every edit here must have a matching plan edit.

**Last reconciled:** 2026-10-04 (menu-system follow-up). The owner-reported
v0.29.0 dropdown-menu regression is implemented on
`feat/menu-system-polish` and awaiting PR review; the detailed, checkable scope
lives in `plans/GUI_INTERACTION_PLAN.md` and UX-008 in
`plans/BUGS_AND_ISSUES.md`. The current stable release is **v0.29.0**. The
historical twenty-sixth-pass narrative below is retained for provenance; its
v0.24.0 release sentence is historical, not current status.

**Previous reconciliation:** 2026-09-06 (twenty-sixth pass). What changed:
`PRIMARY_SOFTWARE_AUDIT_PLAN.md` §P1.7's "Pack Project stack" subsection is
reconciled against PR 1-5 (#305-#308 + a PR 5 adversarial-audit pass on
this same branch) into one coherent record — two stale "planned, not
shipped" placeholder bullets for PR 2/PR 3 removed, "PR # pending" replaced
with the actual PR numbers, and a new PR 5 entry documenting two real
defects found and fixed (a POSIX TOCTOU race in `publish_bundle`'s atomic
rename; a path-leaking uncaught `RuntimeError` in `pack_preview`) plus its
14-item audit checklist's full test mapping. The `portable` mode box is now
marked BACKEND COMPLETE (pack → move → reopen roundtrip-tested on both the
Python and TypeScript sides); the visual "Pack Project" workflow stays NOT
shipped, assigned to ChatGPT/Sol against PR 4 (#308)'s contract, and
`linked` mode remains NOT implemented. The plans-dashboard row for
`PRIMARY_SOFTWARE_AUDIT_PLAN.md` gained a matching clause. `RELEASE_BLOCKERS
.md`/`POST_SPRINT_INDEPENDENT_REVIEW.md` untouched (neither tracks P1.7 at
all); no `CHANGELOG.md` entry (no shipped user-facing surface yet). Full
narrative: the twenty-sixth pass in `plans/archive/BACKLOG_HISTORY.md`
(future passes append there, per the 2026-09-03 split, not here). Current
state carried forward at that time: **`v0.24.0` was the current stable release**;
Dependabot alert #24 (extract-zip) is open, upstream-blocked; alert #1
(glib) is dismissed as tolerable risk (re-evaluated 2026-09-02, decision
unchanged). `#293` (`91583f9`, 2026-09-04: API type drift detection,
error-adapter sweep, parser dedup, CI/gate speed, type-aware lint, docs)
and `#294` (`b5da222`, 2026-09-04: plan reconciliation + dead bug-report
deletion) are both on main.

---

## Actionable dev work (no blockers, no owner gate)

The table below is the immediate cross-plan queue. Detailed goals,
dependencies, acceptance criteria, and model routing for the new campaign live
in `PRIMARY_SOFTWARE_AUDIT_PLAN.md`.

The prior implementation campaign is complete. New work is organized by the
readiness plan and begins with evidence instead of another speculative feature
stack.

Historical: the 2026-07-24 reconciliation left this table empty. The 2026-07-25 plan-tree
consolidation first refilled it from the deleted Sol audit docs; the later
ChatGPT-Sol implementation audit then added eight current-code gaps that could
still make the owner switch back to Origin.

| Item | Plan / item |
|------|-------------|
| **Origin feature gaps, Tier 1 (booked 2026-11-25; main parts shipped 2026-11-26; item 2 complete 2026-11-27)** — ungated and independent: the acceptance pass over wave 7 (#47), the 23 ported functions Origin cannot fit headless and the other fit-library remainders (#9). Item 50 (one editor per plot object, OG23) shipped 2026-11-28 (#1187, #1188, #1189, #1194); items 7, 10, 11, 12, 13, 21, 22, 23, 24, 33, 34, 35, 40, 42 and 45 completed the same day. Items 39 and 44 completed 2026-11-28 (#1242, #1243). Item 51 (booked 2026-11-28) holds the residue of waves 16 to 18; wave 18 (#1246–#1253) closed its staleness, CSV time-of-day and pass 15 sub-tasks. Acceptance pass 16 found 2 wrong values (text symbols on a greyed facet grid, Sibson on the hull edge); wave 19 (#1256–#1263) fixed both and brought the plot tools to turned plots, text-column facets, four script filter functions and Stat-plot Y breaks. Acceptance pass 17 found 0 broken and 0 wrong; wave 20 (#1265–#1272) fixed its findings and closed most of item 51's remainder. Acceptance pass 18 found 1 broken (a text Split step the Pipeline cannot run); wave 21 (#1274–#1281) fixed it and closed more of items 9, 20, 31 and 51. Acceptance pass 19 found 0 broken and 5 wrong; wave 22 (#1283–#1291) fixed all five and built the per-panel row windows. Acceptance pass 20 found 0 broken and 0 wrong; wave 23 (#1294-#1305) built the owner's Curve Fit subset range's follow-ups and the subset range for every analysis, and wave 24 (#1306-#1313) closed items 6, 20, 31 and 49 with the Origin oracle fixtures, the installer extras and the fit-library starts. Acceptance pass 21 found 0 broken and 3 wrong (two range edge cases, fixed in #1314, and the Distribution kurtosis, fixed in #1312). Wave 25 (2026-11-29, #1314 and #1316-#1320, #1320 landing) closed the owner's wrap-up push: G2 kurtosis in residual diagnostics, the Stat plot inset, Origin stacked areas and bars, the multi-column histogram, step vertical and the exact violin match, local specimens for the 11 undecoded types; acceptance pass 22 found 0 broken, 2 wrong, 2 cosmetic and 4 usability, all fixed by #1320. The overnight loop (2026-11-30, rounds 1 to 7) then released v0.46.0-rc2 (#1322, which confirms item 49), ran waves 26 to 32 (#1323-#1354, #1340 and #1353 landing) and acceptance passes 23 (0 broken, 1 wrong, fixed in #1336), 24 (0 broken, 0 wrong, closed in wave 30) and 25 (1 broken, 1 wrong, fixed in #1352). What remains is classified in the plan's "What remains after the overnight loop". Each item names its model | `ORIGIN_FEATURE_GAP_PLAN.md` Tier 1 items, 51 |
| **Top application menu overhaul** — implementation complete on the feature branch; compact task flyouts, shared state metadata, full keyboard semantics, viewport-safe positioning, recent-file management, focused tests, and label/duplicate audit. Remaining gate is Claude PR review plus the owner's packaged-Windows feel-check at 100/125/150% scaling | GUI_INTERACTION 2026-10-04 follow-up / BUGS UX-008 |
| **Map ROI: one owner design call** (owner-reported 2026-08-12; every other part of that report — the drag, Delete, ✕, `x`/`y` labels and toolbar icons — is FIXED, see GUI_INTERACTION Completed). A near-miss on a resize handle (>7 px) does not fail to resize: it starts a NEW box at the click point, destroying the old one, and `mapRoi` is deliberately out of undo so it is unrecoverable. The real question is whether ONE gesture should keep both drawing and editing duty, with two sub-questions worth settling alongside it: should the box survive its tool being disarmed, and should `mapRoi` join the undo snapshot after all | GUI_INTERACTION (2026-08-12) |
| Figure-authoring campaign, residue — F2.1–F2.5 all COMPLETE except **F2.3i facet editing**, still BLOCKED (needs a multi-panel Publication Preview contract) and two owner-gated legacy-convergence decisions (see Owner actions); F4.1–F4.3 COMPLETE; **F4.4 is `[~]`** — live grouping/faceting parity and its export path both shipped (2026-08-23/24, PRs #222/#226/#227/#232/#234), leaving SPATIAL/BREAK composition rebuild as the one genuinely open item; A1–A10 acceptance journeys are the exit gate, all owner-run, none checked | FIGURE_AUTHORING F2.3i, F4.4, A1–A10 |
| **2026-09-06 perf-pass deferred follow-ups** (booked, not shipped, by `#295`–`#301`): eager tokenization in `io/import_preview.py::guess_settings`; a separately profiled model-scan/optimizer follow-up: Poly4, bi-exponential, and Bloch became the dominant scan cost only after `#297` sped Debye up, and their evaluators are already vectorized NumPy — `#297` attributes the time to optimizer behaviour and poor starting points, not to any per-point loop; identify the slow candidates and improve starts/bounds/selection only with measurements in hand; the still-eager `scipy.stats` import at startup (kept eager in `#300` because the always-on statistics routes already need it); a thread-based job queue for import/export (today only the DREAM/bumps fit uses `routes/jobs_api`); `response_model` on the routes that still lack one; the 33 `test_api_*.py` files still building their own `TestClient()` instead of the shared `app`/`client` fixtures `#293` added; and the seven ESLint rules `#293`'s type-aware sweep left off with dated counts (`require-await`, `no-unnecessary-type-assertion`, the four `no-unsafe-*` rules, `no-base-to-string`) | MAIN_PLAN Completed (2026-09-06 perf pass) |
| **`.opju` decode residues against the Origin oracle** (booked 2026-11-15 after #676; #64/#65/#66 fixed same day): `.opju` curves after the sheet re-binding: `.opju` curves still omitted after the 2026-11-15 zero-low id + sheet signal S slice: 40 sheet/X-sheet unproven (27 Text X on the right sheet, 8 case-folded book name, 5 zero-skip column records) + 2 plotted twice with row ranges, 73 whose token stores another X, 57 Text/report-X import gaps, 15 on filtered workbooks, 12 histogram/other plot types + 28 sheet-1 curves with an unimported Text X/book (#67), 6 Origin plots the decoder misses after the 2026-11-15 id-chunk slice: 4 function plots (no function-curve model), 1 plotted-twice column, 1 id with no column record (#68), residue of #69/#70 (shipped 2026-11-15): row-number X binding, unframed tokens, `30 61`/`.opj` token X, row masks (decoded, not applied) (#71), `windows_opju` binds labels/designations by marker POSITION and stray marker bytes shift them (COM-proven, #73; #72 designation codes shipped 2026-11-15) | ORIGIN_FILE_DECODE #67, #68, #71, #73 |

The plan's other two Gate A items, **P0.1** (run a real switch-trigger project)
and **P0.2** (review the Origin visual corpus), are NOT dev work — they are
owner actions, and both already existed as owner-gate rows before this plan was
written. They are annotated on those rows under Owner actions below rather than
duplicated here; P0.1 is GOTO gate Q9 and P0.2 is the ORIGIN #55/#56 screenshot
review.

After Gate A, the current dependency-ordered implementation candidates are
**unfinished engineering campaigns, not owner actions**. Gate A controls
their order and exact scope; it does not make them complete:

| Item | Plan / item |
|------|-------------|
| Native packaged-desktop file/project bridge and real paths | PRIMARY SOFTWARE P1.1 |
| First-class categorical/text/metadata channels | PRIMARY SOFTWARE P1.4 |
| Import Wizard multi-row metadata and complete error-role mapping | PRIMARY SOFTWARE P1.6 |
| Live Stage parity for Graph Builder grouping/faceting | PRIMARY SOFTWARE P1.5 |
| Full semantic plot-recipe templates with technique scope and opt-in application | PRIMARY SOFTWARE P1.3 |
| Portable projects and safe source relinking | PRIMARY SOFTWARE P1.7 |
| Continue contextual help after the first five Inspector `?` links, using real-use friction to select workshops and context actions | PRIMARY SOFTWARE P3.1 |

The table above is the first dependency chain, not the whole unfinished
engineering inventory. P2.1-P2.8 contain technique-workbench implementation,
P3.2-P3.7 contain usability/accessibility/recovery/export engineering, and
P4.1-P4.2 contain decomposition and regression-matrix engineering. Their
open boxes remain open. They are intentionally scheduled after evidence and
higher-impact gates; they are neither implemented nor automatically owner-gated.

Carried over from the prior campaign, one item is a judgment call its plan
explicitly parked for the owner rather than a task (the `clearShapes`
confirm call that stood beside it was DECIDED and SHIPPED 2026-08-13, see
the twenty-third pass above):

| Item | Plan / item |
|------|-------------|
| Owner-dependent Origin feature gaps — prioritize ONLY from real projects (#16); its one open sub-item is `.opju` migration edges (matrix books, some 2-D instrument data), which needs owner-supplied real files to prioritize | GUI_INTERACTION #16 |

(The two rows that stood here through 2026-07-21 — GUI #17's polish tail and
the ORIGIN #54 layout-generality residual — are CLOSED as of 2026-07-24 and
have been removed per the plan-hygiene archival rule. Their outcomes live in
the respective plans' Completed/struck entries; the header above summarizes
what landed. Do not re-add shipped work here.)

### Index-staleness follow-ups (booked 2026-07-19 by a class sweep)

A fourth instance of the row/column-index staleness class was found and fixed
(`5ac2674` — `removeFormula` remapped the dataset-scoped index-keyed fields but
not the parallel VIEW-scoped ones, so hiding a formula column and then removing
it silently hid a DIFFERENT column). The same sweep confirmed three more, each
with a concrete reproduction; **all three shipped 2026-07-21**, each with a
fail-before/pass-after regression test:

- ~~**Background windows keep a stale `PlotView`**~~ (2026-07-21) — `removeFormula`
  now walks every `PlotWindow.view` bound to the dataset via a new pure
  `remapWindowViews` (`lib/channelRemap.ts`), not just the live singleton that
  the `5ac2674` fix covered.
- ~~**Saved Graph Builder specs go stale and are re-applied blind**~~ (2026-07-21)
  — `buildDisplayBlock` now captures the plotted channels' labels
  (`DisplayBlock.labels`) and `applyDisplayBlock` re-keys `series`/`order` by
  label at apply time (identity-first + duplicate-safe; drop when the label is
  gone; by-index fallback for legacy specs).
- ~~**`alignOverlayY` assumes a TAIL trim; `xTrimMin` is a FRONT trim**~~
  (2026-07-21) — the four fit/peak/baseline/deriv overlays are now cleared at the
  source (`store/corrections.ts`) whenever a trim changes the row count, the same
  `rowsChanged` guard that already clears `excludedRows`.

- ~~**`reimportDataset` view-scoped clear on a shape change**~~ (2026-07-21) — a
  fourth instance of the same class, found while fixing the first: reimport
  cleared the dataset-scoped index-keyed state on a shape change but never the
  view-scoped state. Now resets the live view (if active) AND every bound window
  to the new shape's `datasetViewDefaults` (the derivation setActive/addDataset
  already use, re-seeding errKeys/hiddenChannels from the fresh columns); an
  unchanged shape still keeps the user's styles/hidden/keys.

### Frontend hardening rounds (standing — re-sweep as feature waves land)

**First round (2026-08-14).** Four parallel finders (state/gesture,
persistence round-trips, mechanical scan, live-GUI adversarial) over the 66
files shipped since v0.20.0. Eight real bugs found, ALL FIXED same session
(9 fixes counting the orchestrator's extension of the focus-guard class to
the x-axis-breaks rows): (1) library-target Publication Preview Apply could
silently clobber an unsaved live Stage edit — found independently by
code-trace AND live repro; the session UI's `targetBlocked` check was also
coincidentally short-circuiting for library sessions, so both layers now
guard (`store/liveWindowDocument.ts` extracted to break the import cycle).
(2) `.dwk` duplicate-document-id repair dropped `publication` on reopen.
(3) `openFigureDocInWindow` silently dropped a FigureDoc's error-bar
bindings; `figureDocPlotCompatibility`'s loss inventory was blind to the
field (now applied, with coupled regression tests). (4) Decor-card ✕ removal
let a follow-up Delete fall through to DATASET removal (focus fell to body)
— fixed as a class via `lib/focusGuard.ts` across 10 surfaces; container
focus alone measured insufficient, the preventDefault absorber is the
load-bearing half. (5) Inspector decor-card numeric fields corrupted
negative typing ("-5" became 15) — `BufferedNumberField` primitive extracted
from PropertyNumberField, adopted in RegionShades/Shapes cards.
(6) Library saved-figure rows clipped ALL action buttons at the default
210 px panel width (the new ⎙ was unreachable). (7) duplicate error-binding
Add is now a no-op (React key collision). (8) window-target preview session
showed a blank name for a never-renamed window. Negative evidence recorded:
PlotView↔sanitize is compile-time complete; promotion decomposition has no
double-apply; export field semantics match the Stage (incl. shade alpha);
zero console errors across the whole adversarial run; JSON.parse/floating-
promise/cleanup classes all clean. Follow-ups booked, NOT fixed:
~~`ErrorRolesCard`'s remove control is a `<span role="button">`, not
keyboard-reachable (a11y gap, pre-existing)~~ (FIXED 2026-11-03, together
with the same gap in its ✓ and in the home screen's recent ✕ / pin ☆; see
`BUGS_AND_ISSUES.md` Completed). ~~Booked by that fix: the ✕
`IconButton`s in the Inspector's Region shades, Shapes, Reference lines and
Annotations cards pass Delete/Backspace through to the global Delete
shortcut, which removes the active DATASET~~ (FIXED 2026-11-05: each of them,
and Reference lines' "Remove group", absorbs a Delete aimed at itself; their
Publication Preview panel equivalents were never affected, because that
window is a `ToolWindow`). The root-cause alternative, still open as a design
option, is to narrow the global Delete so that a focused control never
triggers it (only `<body>` or the Library would); that needs an audit of
every flow that relies on the current behaviour first. ~~`SavedFiguresSection`'s
delete button ~31 px past the panel edge at the 160 px MINIMUM width~~
(OBSOLETE, verified in the real app 2026-11-05: publication figures now render
as Library Tree rows, whose actions live in the context menu, and the flat
`SavedFiguresSection` mounts only when the hierarchy is empty, which a saved
figure itself prevents). ~~F2.1e's detached-session fallback branch in
`fileCommands.ts` may be dead code~~ (VERIFIED 2026-11-05, KEPT: in a
consistent store it is unreachable, because focus can only rest on a plot
window and every plot window carries a document, including legacy ones
migrated on load. It stays as the deliberate fallback it was written as; its
tests in `figureBuilderCommand.test.ts` reach it by mocking
`beginFigurePublicationEdit`).

### Backend hardening rounds (standing — re-sweep as routes land)

**Fourth round (2026-11-05).** A generated probe instead of a reading
audit: every POST `/api` route (241) received bodies built from its own
OpenAPI request schema in nine shapes (empty arrays, one row, all zeros,
negatives, 1e300, and malformed datasets: ragged rows, row/time length
mismatch, wrong-typed fields, duplicate labels and X). 2,133 requests, zero
HTTP 500s; malformed input came back 4xx everywhere. Coverage limit: only 133
routes ever returned a 200, so the other 108 rejected every generated body at
validation and their internals were not exercised by this round. The probe
is now `tools/route_probe.py` (one command; exits 1 on any 5xx; `--verbose`
lists the routes never exercised past validation). On 2026-11-06 it gained a
"plausible" shape (in-bounds numbers, 30-row non-constant arrays and
datasets, real names for free-text vocabularies), tuple sizes and real
dataset-field detection: coverage rose from 133 to 167 of 237 routes, still
zero 5xx. The remaining 70 need hand-written bodies (exactly-one-of field
pairs, files on disk, dataset handles, domain-specific values). The same day
fixed three messages the probe surfaced: a dataset missing `time`/`values`
said only `'time'`, ragged `values` rows said numpy's "setting an array
element with a sequence", and a zero-error-variance `anova2` said "float
division by zero". Booked, NOT fixed: for extreme inputs (1e300) several
calculators still show Python's overflow text, e.g. "(34, 'Numerical result
out of range')" or "complex division by zero". 127 route sites build their
422 with `detail=str(exc)`, so the clean fix is one shared message helper
used by all of them, not per-route patches.

**Third round (2026-08-12, `872a26f`).** Audited ~29 route/calc modules added
or substantially changed since the second round (RSM, outliers/varcomp,
dataset/upload caches, database/sqlite, multivar/statplot exports,
crystallography/electrical/xray, plot, parsers + the new SPC old-format
decoder, stats/design, fitting, diffusion, substrates, thin film, books,
import templates, reference, corrections, peaks, page/figure exports).
One confirmed live 500, fixed at the calc chokepoint: a unit expression that
decomposes to a literal zero scale (e.g. converting to `"0"` or `"m/0"`)
raised an uncaught ZeroDivisionError via both `/api/reference/convert` and
`/api/calc/call` — `calc/unit_convert.py`'s underflow guard generalized to
reject any zero-scale token, regression test in
`tests/test_calc_degenerate_inputs.py`. Everything else clean. Gate: 3943
passed / ruff / mypy green.

**Second round (2026-07-19, `4d61e56`).** A sweep of the "route catches a
narrow exception tuple, callee raises something else" class first named on
2026-07-05. Three live HTTP 500s on plausible user input, all confirmed
against the real app before fixing and all now 422: `DataStruct.from_dict`'s
TypeError on a non-numeric `dataset` (the class-wide one — ~17 handlers
across 7 route modules, fixed in the ONE shared constructor),
`semiconductor.fermi_level`'s ZeroDivisionError from an underflowed `ni`, and
`fitting.curve_fit`'s ZeroDivisionError on empty arrays. Backend 3000 + ruff
+ mypy green. The class recurs as new routes land — re-sweep periodically.

## Owner actions & owner-gated decisions

| Item | Plan / item |
|------|-------------|
| **R2: packaged-app + owner acceptance, against the now-stable `v0.23.0`/`v0.23.1`** — install Windows/macOS, run import→browse→Quick Plot/Quick Figure→edit→annotate→Office copy/paste→save/reopen→recovery; exercise real native dialogs; verify installer/Start-menu/Dock/taskbar icons; run the 60–90 min real-data session with Origin/JMP closed; judge Origin comparison images for visual fidelity. Promotion already happened 2026-08-28 ahead of this checklist (see `POST_SPRINT_INDEPENDENT_REVIEW.md`'s dated Stable-promotion-gate note) — this is retroactive/ongoing acceptance evidence, not a blocker to something already shipped. `RELEASE_BLOCKERS.md`'s "OWNER-ONLY VERIFICATION OUTSTANDING" list is the detailed inventory | `POST_SPRINT_INDEPENDENT_REVIEW` R2 / Stable-promotion gate |
| **Library/workbook L0.44 revisit** — after real cross-workbook use, confirm that folder-level placement of multi-workbook figures/analyses stays understandable (provisionally confirmed 2026-08-13; the interview's ONLY remaining owner item — everything else through L0.57 confirmed, spot-verified in the Claude session 2026-08-14) | LIBRARY_WORKBOOK_UX L0.44 |
| **First dated timed-workflow runs** — follow `docs/timed_workflow_baselines.md` (8 journey checklists, results template at the bottom); the gesture/confusion/discoverability fields need the owner's hands. Fixtures + protocol SHIPPED 2026-07-26 | PRIMARY SOFTWARE P0.3 residue |
| **Gate J: JMP usage census + JMP switch trial** — list the JMP platforms actually opened in the last ~6 months (ranks JMP Tier 2, decides census-gated clustering/SPC/MSA/DOE), then run one real JMP-shaped deliverable under the P0.1 protocol with JMP closed. Can share a session with P0.1/Q9 | JMP_GAP Gate J |
| **Real-GPU F1 interaction acceptance** — the automated headless run is 112 ms p95, 12 ms over target under software rendering; close only after a visible hardware-accelerated run on the owner workstation confirms or refutes it | PRIMARY SOFTWARE P0.4 acceptance |
| **PyPI fresh-machine acceptance run** — on a machine without dev tools: `pipx install quantized-lab` → import a CSV within 2 min; also verify the v0.8.1 installer's two Start Menu entries (#23). Registration + first publish DONE 2026-07-12 (`quantized-lab` 0.8.1 live) | MAIN gate (was ORIGIN_GAP #41) |
| **Corpus publish licensing sign-off** — `../test-data` repo is `git init`-ed; publish gated on the licensing pass + 6 flagged public files | MAIN gate (was ORIGIN_GAP #45) |
| **Defaults-audit eyeball** — rule on the taste calls in `plans/design/DEFAULTS_AUDIT.md` (aps preset height vs. log-decade label thinning; data-aware legend placement) | MAIN gate (was GAP_TIER3 #2) |
| **Legacy figures: auto-migrate on open, or explicit promotion forever?** — today saved legacy Publication Figures convert to editable copies ONLY via the explicit "Editable" button (deliberate, documented in three places: never rewritten on load, source never mutated). Auto-migrating would let the whole "Publication figures" Library section retire (and answer whether its thin ◉/◇ visual distinction needs fixing) but rewrites user data on open and breaks `.dwk` round-trip with older builds | FIGURE_AUTHORING convergence D-1/D-5 (2026-08-12) |
| **Do #15 user graph templates survive legacy-mode retirement?** — `useGraphTemplates` is structurally legacy-only (writes through legacy setters; UI is `!canonical`-gated), and Origin `.otp/.otpu` template imports write into the same `qz.graphTemplates` localStorage store, so this is not a one-user feature. Its own doc defers the canonical equivalent to F4's semantic recipes. Retiring legacy mode (F2.1g) kills it unless re-hosted — decide re-host vs. accept-loss vs. block F2.1g on F4 | FIGURE_AUTHORING convergence D-3 (2026-08-12) |
| **Delete legacy figure mode, or keep it as a read-only archive renderer?** — routing old saved figures through the canonical builder mostly ADDS fidelity (view decor, error bars, hidden/order), but "the figure I saved last year renders differently now" is a legitimate objection for a publication tool. A read-only "renders exactly as saved" mode with all AUTHORING canonical is a coherent third option nothing currently names | FIGURE_AUTHORING convergence D-4 (2026-08-12) |
| **Origin corpus screenshot review** — the #55 review dashboard exposes 62 paired Origin↔Quantized screenshots (Moke 8, PNR 50, RockingCurve 4); review state is 0/353 until the owner exports gallery marks. The campaign (#56) closes only on this visual sign-off; new mismatches get booked in the decode plan | ORIGIN_FILE_DECODE #55/#56 gate = PRIMARY SOFTWARE **P0.2** |
| **Pop-out books/plots into windows** — PLAN WITH OWNER FIRST (gesture, "pop out a BOOK" semantics, bulk "window everything" command) | MAIN gate (was MULTI_PLOT #19) |
| **Worksheet view-state persistence** — decide once, with usage evidence, whether sort/widths/selection persist per-dataset in `.dwk` (default: no) | MAIN gate (was WORKSHEET #14) |
| **Code-signing cert + auto-update E2E** (two consecutive signed releases to verify the updater) | MAIN gate (was PORT #47/#49 residue) |
| **Node version-manager standardization** — Volta (fermiviewer) vs `.nvmrc` (quantized); fix the machine-level cause first (fnm precedes `~/.volta/bin` in PATH, so neither pin takes effect). Comfort, not correctness — CI is already authoritative via `node-version-file` | MAIN gate (was ROBUSTNESS #8, folded 2026-08-01) |
| **GOTO owner gates** — 3-D (Q4), signal-processing non-goal (Q8), switch-trigger project pick + start timing (Q9; protocol in the plan's Context — Q9 is the same task as PRIMARY SOFTWARE **P0.1**, whose friction log gates that plan's Gate A). ~~Q6 worksheet reshape~~ and ~~Q7 date-time axes~~ were DECIDED YES and SHIPPED 2026-07-19 (Codex PRs #67/#68) — struck here 2026-07-24 | GOTO_PLAN Owner gates |
| **Shared AnalysisSelection contract timing** — when to generalize the #4 `lib/fitweights` seed into the full cross-workflow selection contract | GUI_INTERACTION gate |
| ~~**Undo scopes** (#1)~~ **RESOLVED 2026-07-19** — one flat current-session EDIT history (data + visual/layout + organization) with a SEPARATE Back/Forward view history for zoom/pan/autoscale; neither persists across restart. Owner-approved during the Codex-stack review; #1 shipped behind it | GUI_INTERACTION #1 gate |
| ~~**Baseline: frontend channel-bind vs. backend corrections-DAG** (#5)~~ **RESOLVED 2026-07-19** — the established DAG stays authoritative for its default time/value-0 channel; an arbitrary plotted X/Y baseline subtracts into a DERIVED dataset carrying explicit channel provenance, so the raw source and unrelated channels are never silently rewritten | GUI_INTERACTION #5 gate |
| ~~**Plot Objects tree scope** (#2)~~ **MOOT 2026-07-24** — the large bet was taken and delivered (PR #66) as a bounded Inspector extension, not a full Object Manager; every #2 sub-item is struck. The gate was simply never closed behind the shipped work | GUI_INTERACTION #2 gate |

### Dependency security — alert #24 OPEN, upstream-blocked (booked 2026-08-13)

**extract-zip <= 2.0.1, high, unvalidated symlink path traversal** (Dependabot
alert #24, created 2026-08-12). Chain: `puppeteer-core@23.11.1 →
@puppeteer/browsers@2.6.1 → extract-zip@2.0.1` in
`tools/visual/package-lock.json` — the dev-only screenshot harness, never
shipped. Triage 2026-08-13:

- **No patched version exists** — 2.0.1 IS the latest release, so no bump can
  close it; the alert is upstream-blocked, not negligence.
- **Reachability is low**: extract-zip only unpacks Chrome-for-Testing
  archives fetched from Google's CDN, not attacker-controlled zips.
- **Owner decision 2026-08-13: leave OPEN, do not dismiss.** Re-check on
  every reconcile pass: (a) a patched extract-zip ships (then the ordinary
  lockfile bump auto-resolves the alert), or (b) puppeteer replaces the dep.
  The structural fix — migrating `tools/visual` from puppeteer-core to the
  Playwright already used for e2e — was presented and not chosen; it remains
  the fallback if the upstream stall drags on.

### Dependency security (swept 2026-08-06 — 6 alerts closed)

`fd7c5d0` applied all 5 open Dependabot PR groups as ONE commit (same
mutually-conflicting-lockfile rationale as the 2026-07-24 sweep below):

- **aiohttp 3.14.1 → 3.14.3 closed 3 alerts** (1 high: OOB heap read in the
  C response parser; 2 moderate: WS request smuggling + unnegotiated
  compressed frames). Transitive RUNTIME dep via `bumps` (DREAM fit engine,
  reached through `routes/jobs_api`).
- **ip-address 10.2.0 → 10.4.0 closed 3 alerts** (1 high SSRF-class octal
  decode + 2 moderate misclassifications) in `tools/visual` — dev-only
  screenshot harness, low reachability, fix was free within semver range.
- Routine riders: fastapi 0.141.1 + ruff 0.16.1, frontend npm dev-tooling
  minors (vite 8.2.0, playwright 1.62.1, types), `codeql-action` pinned
  v4.37.4 at both call sites. TypeScript untouched at ~6.0.3 (deliberate).
- Full dual gate green: pytest 3745 passed / **3822 collected** (no
  shrinkage), ruff/mypy clean, frontend 5,639 tests + build, tools/visual
  audit now 0.
- **Left for owner:** `brace-expansion` shows as an npm-audit high
  (eslint→minimatch, frontend devDependency only) but has NO Dependabot
  alert and no PR — out of the sweep's scope, not yet fixed.

### Dependency security (swept 2026-07-24 — 13 of 14 alerts CLOSED)

`c63f7af` applied all ten open Dependabot PRs in one commit. They fell into
three mutually-conflicting groups (`uv.lock` ×3, frontend lock ×3, workflows
×4), so merging them serially would have meant nine rebase waits for no
added safety.

- **pillow 12.2.0 → 12.3.0 closed 13 alerts** (10 high, 3 medium): heap
  out-of-bounds writes in `ImageCmsTransform.apply()`, `Image.paste`/`crop`,
  `ImageFilter.RankFilter` and the mmap path, plus several
  decompression-bomb-check bypasses (`GdImageFile`, `BdfFontFile`,
  `FontFile.compile`, `PcfFontFile`) and an EPS infinite loop. Pillow is NOT
  a declared dependency — it arrives transitively via `matplotlib`, which
  `routes/export` renders user-supplied data through, so the exposure is
  real. This is also why the whole class was missing from this file: the
  repo enforces a dependency *policy* (Apache-2.0, no GPL) but has no
  standing check on transitive *vulnerability* surface. Re-sweep with
  `gh api repos/:owner/:repo/dependabot/alerts` periodically.
- **setuptools 82.0.1 → 83.0.0** closed the fourteenth (MANIFEST.in
  exclusion bypass via Unicode NFC/NFD collision on macOS).
- `npm audit` separately flagged a high-severity unbounded-expansion DoS in
  `brace-expansion`; fixed in the same pass. Frontend is at 0
  vulnerabilities.
- CI action versions had drifted to an inconsistent v4/v6/v7 mix across the
  five workflows; now uniform (checkout v7, setup-node v7, upload-artifact
  v7, download-artifact v8).
- **TypeScript 5.9.3 → 7.0.2** (`f398ac9`) was held back since 2026-07-13 as
  the one major bump deserving a deliberate call, because `npm run build` is
  `tsc -b && vite build` — TypeScript IS this repo's type-check gate. Adopted
  only after a forced full `tsc -b --force` came back clean, the emitted
  bundle hashes proved byte-identical, and a PLANTED type error confirmed the
  gate still fails (zero errors from a major bump is also what a silently
  disabled checker looks like).

### Dependabot alert #1 (dismissed 2026-07-25 as tolerable risk; REOPENED by GitHub by 2026-08-29 — re-dismiss, decision unchanged)

`glib` 0.18.5, `RUSTSEC` unsoundness in the `Iterator`/`DoubleEndedIterator`
impls for `glib::VariantStrIter`. Medium, runtime scope, `src-tauri/Cargo.lock`.

- **Not fixable here.** Patched upstream in glib 0.20.0, but the chain is
  `glib 0.18.5 <- gtk 0.18.2 <- tauri 2.11.5`. Tauri 2.11.5 IS the current
  latest and our `Cargo.toml` already floats on `tauri = "2"`, so we are on
  the newest release; Tauri v2's GTK stack has not moved to the glib 0.20
  ecosystem. `cargo update -p glib` locks 0 packages — 0.18.5 is already the
  latest COMPATIBLE version. Forcing it would mean patching Tauri.
- **Linux-only, but genuinely shipped.** gtk/webkit2gtk are Tauri's Linux
  backend and are not compiled on Windows/macOS — however `release.yml` does
  build a `.deb`, so the artifact exists. Exposure is not zero.
- **Not reachable from our code.** Quantized never calls `glib` directly, let
  alone `VariantStrIter`; it sits deep inside GTK bindings driven by Tauri.
  It is a soundness hole, not a directly exploitable RCE.
- **Owner decision:** the 2026-07-19 session deliberately did NOT dismiss
  autonomously (a visible security-posture change on a public repo) and parked
  it as an owner call. **Resolved 2026-07-25**: the owner delegated the
  standing-issues decisions ("you just figure this out"), and an independent
  re-investigation reproduced the identical chain and reachability analysis —
  dismissed as `tolerable_risk` with a dated rationale on the alert naming
  the re-eval condition (Tauri adopting the gtk-rs 0.20 line; the alert then
  auto-resolves via the ordinary lockfile bump).
- **Reopened without a lockfile change — re-evaluated 2026-09-02.** GitHub's
  push notice listed only alert #24 as open on 2026-08-16 and "1 moderate"
  at alert #1 on 2026-08-29; `src-tauri/Cargo.lock` had no glib/gtk change in
  between (only `quantized-shell` version bumps), so the reopen came from
  GitHub's side, not from a dependency change. Re-measured 2026-09-02:
  `cargo update -p glib|gtk|tauri --dry-run` each lock 0 packages; tauri
  2.11.5 (2026-07-01) is still the newest release and its `dev` branch still
  pins `gtk = 0.18`; the weekly OSV sweep (run #10, on `75f887b`) reports
  nothing beyond the registered ignores. Chain, reachability and shipping
  surface are unchanged, so the decision is unchanged: re-dismiss as
  `tolerable_risk` with the same dated rationale (an owner click in the
  Security tab — the agent session has no Dependabot-alerts API path). The
  re-eval trigger stays: Tauri adopting the gtk-rs 0.20 line.

## Blocked on external samples / specs

| Item | Unblocks when | Plan |
|------|---------------|------|
| `importOxford` (Oxford Instruments MagLab) — no published spec, not attempted | a real example file arrives | PORT_PLAN #15 / PORT_CHECKLIST W1 |
| Rigaku `.raw` 2-D RSM — reverse-engineered header has no ω field | a multi-range Rigaku RSM sample arrives | PORT_PLAN #10 / PORT_CHECKLIST W1 |
| Consolidated-CSV polarized-asymmetry path (shared-Q interp + ++/−− spin asymmetry) | files with ++/−− polarization metadata | PORT_PLAN #12 / PORT_CHECKLIST W1 |
| Origin graphic objects / rich annotations (#53) | controlled specimens plus Origin COM/LabTalk and rendered-output oracles establish each object record, with negative controls and a plausible corpus distribution | ORIGIN_FILE_DECODE #53 (subsumes #47) |
| Native >2-Y-axes rendering (#54's last open sub-item; moved here 2026-07-24 now that the page/layer MODEL is complete) | a corpus figure with a proven ≥3-coincident-axis composition exists AND the decoder can attribute a third axis — today `figure_text._TITLE_OBJECT_BUCKETS` buckets only YL/YR titles. Until then the ≥3 case fails closed with provenance + a toast (the Graph25 discipline: don't build unproven mechanisms) | ORIGIN_FILE_DECODE #54 |

## Deliberate deferrals (decision gates — revisit on demand, don't schedule)

- **Interactive WebGL 3-D** (MAIN deferral; gate UNIFIED with GOTO Q4) — revisit when users ask to rotate views the static 3-D export can't satisfy.
- **`.opju` writer** (MAIN deferral = ORIGIN_FILE_DECODE #27) — revisit only if a real Origin build refuses `.opj`.
- **`quantized-plugin-template` starter repo** (MAIN deferral, was ORIGIN_GAP #8) — a separate repo, out of scope for this codebase.
- **Plugin pipeline-step route + frontend palette wiring** (MAIN deferral, was GAP_ECOSYSTEM #2) — v1 registers steps server-side only.
- **Database connectors** (MAIN deferral, was ORIGIN_GAP #47) — paste/append shipped; connectors on user pull.
- **Worksheet designation editing** (MAIN deferral, was WORKSHEET D2) — read-only in v1, deferred unless requested.
- **Stat-stage residuals** (archived GAP_PLOTTYPES, accepted): horizontal bar orientation; in-canvas legend for the bar view; `payloadToTSV` exports ordinal positions, not category labels; `statRender.ts` (539) / `useStatStage.ts` (416) split candidates (non-`.tsx`, no guard fails).
- **PORT_CHECKLIST tails** (all noted inline there): crystal cache (stateful), crystal bond angles (needs CIF coords), BG-region 2-D y-box, per-dataset view-config promotion (x-key/styles/limits), reflectivity density↔SLD toggle, user-defined plot templates. (The reductions-frontend tail was refiled as actionable MAIN #11 by the 2026-07-11 audit.)
- **Golden parity: `sector_profile` vs MATLAB `extract2DArcIntegral.m`** (MAIN deferral, was RSM_CUTS_PLAN #11, folded up 2026-08-10 when the plan archived) — SKIPPED by owner decision, not a task; revisit only if a sector discrepancy ever surfaces.

## Plans dashboard

The plan TREE (per the global plan-consolidation rule): `MAIN_PLAN.md` is
the root; every active plan below is its declared sub-plan.

| Plan | Status | Open items |
|------|--------|-----------|
| `plans/MAIN_PLAN.md` | Active (ROOT) | MAIN #9–#41 are ALL shipped (#39 = `quantized.client` slice 1, its in-app-console sub-item moved to the owner gates below; #40 = the Origin/Host request guard; **#41 shipped 2026-08-10** `5ad96db` — sector ROI state moved into `store/rois.ts`, struck 2026-08-11 after the parallel-worktree race described in the twenty-second pass above); the Apache-2.0 copyright-holder owner gate was REMOVED 2026-08-10 — resolved since the first commit, never actually open; remaining work is owner gates, evidence-gated deferrals, and the active sub-plans |
| `plans/PORT_PLAN.md` (+ `PORT_CHECKLIST.md` appendix) | Active | #10+#15 (blocked), #12 (partial), #47 (owner cert), #48 (owner acceptance-run residual only — its Trusted Publisher claim was stale, corrected 2026-08-10), #49 (owner, gated on #47), #50 (continuous); **#1/#2/#5 (W0 repo scaffold/enforcement/CI) drift-fixed 2026-08-10** — shipped since 2026-06-21 with sub-boxes checked but never struck; **#54 SPC/JCAMP gaps CLOSED 2026-07-25 same-day booked** |
| `plans/GOTO_PLAN.md` | Active | ALL numbered items #1–#11 SHIPPED (2026-07-11); Tier 3 pending gates **Q4/Q8/Q9 only** — Q6 (worksheet reshape) and Q7 (date-time axes) were DECIDED YES and shipped 2026-07-19. **Considered for fold-up 2026-08-10, rejected**: reads as the standing mission doc for the whole initiative (the switch-trigger acceptance protocol IS the go/no-go test), Tier 3 is deliberately empty pending these very gates, and Q9 is duplicate-tracked as PRIMARY SOFTWARE's own Gate A item — not finished residue |
| `plans/PRIMARY_SOFTWARE_AUDIT_PLAN.md` | Active | Gate A: owner switch-trigger trial, Origin visual review, timed workflows, and the real-GPU performance check. **P3.4 is fully SHIPPED** — server-side payload decimation 2026-07-31 (147.5→3.49 MB @1M×7) and the zoom-refetch residual 2026-08-01 (`232cf4f`); P2.8's regrid defect-class and both export-dialog defects also landed 2026-07-31. **P3.5 core SHIPPED via `#271`–`#282`; its details/preview + library-level import boxes also SHIPPED via `#290` (2026-09-04)** — the two usage-gated boxes (search, revisit organization) are all that's left open. **P3.7 project trash fully SHIPPED via `#292` (2026-09-04)**. **P1.2 COMPLETE** — recovery hardening SHIPPED via `#291` (2026-09-04); its last conditional box (compressed/chunked containers) DECIDED NOT REQUIRED 2026-09-04 on P0.4's evidence, with the large-member parse stall already closed by P3.4 slice 3. **P0.4 gained three more booked follow-ups 2026-09-06** (`#295` upload/event-loop responsiveness, `#296` dataset-handle cache for `/api/plot/series`, `#298` bulk CSV parse) and closed the 1M-row-worksheet EDIT-path residual (`#299`) — the section stays open for exactly two owner/dependency-gated boxes: real-GPU zoom confirmation and P1.1-blocked offline transitions. **P1.7 Pack Project's `portable` mode is now BACKEND COMPLETE (2026-09-06, PRs #305-#308 + a PR 5 adversarial audit)** — bundle contract, staging/copy, atomic publish, and the bridge/frontend orchestration all shipped and pack→move→reopen roundtrip-tested; the audit found and fixed two real defects (a POSIX TOCTOU race in `publish_bundle`'s atomic rename, a path-leaking uncaught `RuntimeError` in `pack_preview`) and closed a write-site-scanner blind spot, with everything else on its 14-item checklist verified already holding. The VISUAL "Pack Project" workflow (destination-picker dialog, preview/progress UI) remains unshipped, assigned to ChatGPT/Sol against PR 4's contract; `linked` mode remains NOT implemented. **Sequencing-gated, incomplete engineering:** the remaining P1.1/P1.3-P1.6 native lifecycle/import/grouping/recipes plus P1.7's own visual layer and `linked` mode (P1.3 recipes will key on the technique tag), followed by evidence-ranked P2/P3/P4 work. **Considered for fold-up 2026-08-10, rejected**: 188 open `- [ ]` items across P0–P4 and five acceptance gates (A–E) as of that pass — nowhere near the fold-up threshold |
| `plans/TEST_DETERMINISM_PLAN.md` (+ `weak-waits-inventory.md` appendix) | Active | Created 2026-08-09; **worked-example backstop recalibrated 2026-08-11** (8→90 s — a five-for-five deterministic failure initially mistaken for a load flake; root cause was a mis-calibrated file-selection premise, verified NOT a product regression by timing the calibration commit; lesson recorded in the plan); **campaign essentially complete 2026-08-10** — #1 forced-race test (15/15 deterministic, red-on-revert verified), #2 Python wall-clock budgets (all four sites assert load-invariant properties; budgets never lowered after one corrected round), #3 GridViewport (time budgets dropped, DOM-node-count assertions kept), #4 triage (98-SUSPECT classification proved unreliable — its negative evidence redirected the campaign), and #6 the per-file weak-wait count ratchet in `architecture.test.ts` (33 files / 124 sites pinned) ALL shipped, plus the two 2026-08-09 worked examples. **#7 CLOSED 2026-08-12** — the substance already lived in `docs/testing.md`; what was missing was a contributor-facing home, so `CONTRIBUTING.md` was added (gate commands + flake-fix evidence + the wait-on-state and never-lower-a-budget corollaries) and linked from README. Open: **#5 only, and it is a STANDING RULE, never "done"** (fix weak waits opportunistically when editing an inventoried file; ratchet down in the same commit) |
| `plans/ORIGIN_REPLACEMENT_ONE_WEEK_SPRINT.md` (+ `POST_SPRINT_INDEPENDENT_REVIEW.md`, `RELEASE_BLOCKERS.md`, `RC_RELEASE_NOTES_DRAFT.md`, `CHATGPT_SOL_TO_CLAUDE_RELEASE_HANDOFF.md`) | Active | RC published and engineering sprint complete (Day 7 all three states tracked separately). R1/R3/R4/R6/R7/R9 fixed + independently reviewed (#207/#208/#210/#211/#212/#213); R5 (Apple-silicon-only) decided; R8 (bundle headroom) closed twice over (C2, then #218). **Stable promotion happened 2026-08-28** (`v0.23.0`/`v0.23.1`) ahead of R2's full owner-acceptance checklist — see the dated note under `POST_SPRINT_INDEPENDENT_REVIEW.md`'s Stable-promotion gate and the Owner actions row below. `RELEASE_BLOCKERS.md`: nothing at BLOCKER, owner-verification list unchanged. Next acceptance candidate: `v0.23.2-rc2` = `1264b2a4` (rc1/`cd68ad16` was published, then superseded by `#260`-`#264`) |
| `plans/SILENT_STATE_CORRUPTION_PLAN.md` | Active | ALL of tasks #1–#10 SHIPPED (`#253`/`#254`/`#255`/`#259`, #10 via `#262`), plus the Completed-table backend D1–D8 rows (`#256`/`#257`). Standing owner call in Notes: eager-bundle headroom is ~0 after #259 — the `ContextMenu` lazy-split decision is due before the next eager-path change |
| `plans/DIRACULATOR_AUDIT_PLAN.md` (Parent `PORT_PLAN.md` W4 / `PORT_CHECKLIST.md` W4) | Complete | Merged as `#143` (`ebe06c3`, 2026-08-16); MATLAB campaign frozen from `quantized_matlab@aee70d12`. Final follow-ups completed 2026-08-28: exact invocation-time history inputs, Scherrer Card 6 (campaign now 94 cases), and method-level MATLAB parity for `critical_thickness` using the two already-frozen cases. |
| `plans/FIGURE_AUTHORING_WORKFLOW_PLAN.md` | Active | **F0 + F1 COMPLETE** (honest transitions; versioned FigureDocument with lifecycle, reversible conversions, migration). F2 mid-campaign: seven bounded slices shipped 2026-08-02 (canonical Publication Preview session PR #111, F2.1a–d/F2.2a–c/F2.3a/F2.4a/F2.5a); **F2.5 COMPLETE 2026-08-11** (F2.5b routed Stage copy/export through the focused window's canonical document — the last reduced-path caller; grouping/X-breaks/publication overrides no longer silently dropped, grouped+y2 now fails visibly); **F2.4 COMPLETE 2026-08-12** (F2.4e shape drag closed the gesture set — legend, annotation, text, reference line, shape); F2.1–F2.3 stay open for legacy convergence only — the F2.3 panel set is EXHAUSTED 2026-08-12 (F2.3c–h all shipped; F2.3i facet editing is BLOCKED on a multi-panel preview contract; region shades DECIDED editable 2026-08-13 → **F2.3j SHIPPED 2026-08-14**), and **convergence round 1 SHIPPED 2026-08-12** (figdoc page panels through the canonical adapter, the F0.3 promotion compatibility report, and in-place library editing F2.1h/F2.2d); **convergence round 2 SHIPPED 2026-08-12** (F2.1e canonical unfocused-window fallback — Apply now available there; F2.1i promotion override decomposition — the rendered-but-uneditable class closed, seriesStyles left raw with documented evidence); **ALL unblocked convergence work is now done** — what remains of F2.1 is F2.1f/g, both owner-gated (see the D-1/D-3/D-4 rows under Owner actions). **F3 COMPLETE 2026-08-07** (F3.1–F3.6: versioned PageDocument + persistence, missing/frozen panel semantics, Save/Save As/dirty/reopen lifecycle, unified panel editing, complete layout controls, unified export — one `buildSpec` path for preview/file-export/clipboard-copy, a real window-panel fidelity fix (error bars/y2/groups/breaks/overrides now render from the window's own canonical document instead of a reduced ad-hoc spec), and Library "export a saved page without reopening it"); the plan's own F3 exit criterion is coded-and-tested (round-trip test proves save→close→reopen→export byte-identical) but NOT owner-verified in the live app — A6 stays an owner acceptance check, not ticked here. F4 open except F4.2a (plot type + error designations, with the Graph Builder error-bar wells + step/Line+Symbol marks, v0.16.0). A1–A10 acceptance journeys unchecked. Authored by ChatGPT-Sol, not Claude. **Update 2026-08-23/24 (P1.3 recipe waves #203/#204/#209 + F4.4 slices #222/#226/#227/#232/#234): F4.1–F4.3 now COMPLETE** (recipe apply is always explicit opt-in, ambiguous-match preview+confirm, ordinary application never touches an already-customized figure). **F4.4 is `[~]`**: GROUPING was already live; this closed the FACET half the same way (`facetKey` promoted to a bindings-owned `PlotView` field, survives focus switch/`.dwk` reopen/recipe rebuild) and then closed facet EXPORT (small-multiples grid on every export path, not a silently-flattened overlay). The one item F4.4 leaves genuinely open: SPATIAL/BREAK composition rebuild-on-apply, which needs per-panel placement/break-range inputs the recipe-resolve step doesn't produce. |
| `plans/LIBRARY_WORKBOOK_UX_PLAN.md` | Active (**milestone 1 implementing**) | Created 2026-08-12 by ChatGPT-Sol from an owner interview. **Interview COMPLETE through L0.57 (2026-08-14)** — recorded confirmations spot-verified by the owner in the Claude session (L0.2 one-file-one-workbook, L0.45 dependency-safe deletion, L0.54 sidecars, L0.57 three-milestone order all re-confirmed); the plan's technical boundary audit adversarially verified against the code, all claims exact. **Implementation AUTHORIZED**: three milestones as stacked PRs — (1) Library foundation A1–A4/B/C/D/D2/E/E2, (2) Quick Plot F/G/H + transfer I/I2, (3) advanced organization J–N. Routing: Fable orchestrates + designs contracts + adversarially reviews; Sonnet implements; ChatGPT-Sol owns E/G + UX acceptance (B implementation flipped to Claude 2026-08-14). **PR A1 SHIPPED 2026-08-14** (`914042e` — pure `lib/workbooks.ts` model + derivation + repair, 27 tests, one red-proven review fix); **PR A2 SHIPPED 2026-08-14** (`64af36c` — `.dwk` v4, one parse path for all versions, store/history/autosave/merge wiring, pins workspace.ts 633→609 + useApp.ts 2868→2835, 6,515-test gate). **PR A4 SHIPPED 2026-08-14** (`aa789bc` — append/merge workbook transfer, fresh-id policy, root placement); **PR A3 SHIPPED 2026-08-14** (`152c3d8` — import-time workbook creation delegated to `deriveWorkbooks` (consistency by construction), surrogate-folder retirement + legacy conversion, workspace.ts pin 609→592; L0.46 re-booked to PR C where folder selection first exists). **PR A COMPLETE — the whole workbook data layer is in.** **PR B SHIPPED 2026-08-14** (PR #138 merged `8239d21` — ChatGPT-Sol's pure `lib/libraryHierarchy.ts` canonical hierarchy + Fable's adversarial review with two red-proven fixes: byOrder parity for unkeyed items, workbook/artifact section separation; plan decision-history rewrite amended). **Standing debt: two view models coexist until PR C replaces `useLibraryTree` consumption — C's contract must include that replacement.** **PR C at VETTED-PR stage — PR #139 open + re-reviewed, NOT merged** (2026-08-15: tree renderer, useLibraryTree retired, workbook L0.5/L0.6 semantics, first workbook mutations, registry menus, L0.46. ChatGPT-Sol's blocking review posted 5 findings — ALL verified real by Fable: Delete-shortcut misfire, trash dangling workbookId, worksheet-drag folderId divergence, keyboard hijack of nested controls, folder-offer Origin fan-out gap — ALL fixed on the branch `6120240`..`93ec05c` with regression tests, incl. workbook→folder drag as the replacement gesture and store-chokepoint selection exclusivity (L0.25). Gate after fixes: 6,692 tests, lint 0, bundle 7.4 kB under. PR marked ready with a point-by-point reply; awaiting Sol re-review + owner merge decision). Then D–D2, E, E2 (M1). Owner residue: L0.44 revisit (see Owner actions). **Update 2026-08-19/23 (milestone 2, per the plan's own header):** PR C merged; H (Quick Plot templates) shipped and reviewed; **I + I2 SHIPPED** (`6cbfacc` + adversarial review round — cross-instance workbook transfer via clipboard-text copy/paste and a four-state single-writer project lock, filesystem-backed provider deferred as a named follow-up); J and L each landed slice 2 (`9b364583` combine/separate UI, Details-column persistence) on top of their slice-1 landings; M got slice 1 (transactional multi-source Reimport All, **L0.33 merged 2026-08-23 as `#221`**); N stays deferred with evidence (item 14). Owner residue unchanged: L0.44 revisit |
| `plans/JMP_GAP_PLAN.md` | Active | **Every census-independent register item is SHIPPED** — campaign 2026-07-28/29 (J3, J5, J6, J7, J9, J10, J11, J12, J17 + J8 backend) + the 2026-07-31 residual wave (J8 UI, J10 export parity, J3 mosaic/prediction band, J7 curve-fit By, Dixon table verified) + #14 module splits w/ `MODULE_PINS` ratchet (2026-07-29). **Tier-section duplicate copies of J3/J6/J7/J8/J9/J10/J11/J12/J17/#14 removed 2026-08-10** (already recorded in Completed, guard drift). **J2 recode and J4 live group split both SHIPPED 2026-08-18/19** (2026-08-19 header update) — J2's Recode workshop landed with PRIMARY P1.6b in the same slice; J4 was already satisfied by P1.5's 2026-08-18 acceptance criteria, just unflipped until then. Open: J1 string categoricals only, `[~]` partial (rides P1.4 — recode landing on top of it doesn't close J1's own remaining sub-item, user-settable level order); Tier 3 census-gated = J13 clustering, J14 control charts/capability, J15 MSA, J16 DOE. Owner gate: Gate J census + switch trial |
| `plans/GUI_INTERACTION_PLAN.md` | Active | **Tier 1 #1, #2, #5 ALL SHIPPED 2026-07-19** (Codex PRs #65/#66 + the two gate resolutions); **#17 CLOSED** (its last three items — split buttons, cross-menu ownership move, first-run hints — are struck); **#2/#5/#15/#17 struck and moved to Completed 2026-08-10** (guard drift — every sub-box was checked but the tier-section copies were never removed); the ONLY open box in the whole plan is #16's `.opju` migration edges (owner-dependent). Remaining gates: the AnalysisSelection contract timing. Historical: #8, #11, #12 CLOSED and #15 fully covered except the #1-gated folder-undo journey, ALL 2026-07-18 (#8: palette bridge + mini-toolbar + worksheet/window/annotation retrofits; #11: stat-mark faceting end-to-end; #12: PlotSpec v2 canonical spec (display/axes/decor blocks) across Stage/Graph Builder/Figure Builder/export — all 5 slices + parts A (y2Fmt)/B (grouped-series export)/C (decor: annotations/shapes/legend) shipped same day, `page` block deferred to ORIGIN_FILE_DECODE #54; #15: channel-drag + annotation/shape + window-arrange journeys, e2e 33/33 across the zoom matrix); #4 SHIPPED 2026-07-12, #6 SHIPPED 2026-07-16, #3+#7+#9+#10+#13+#14 SHIPPED 2026-07-17 (#10 docking deferred, #13 undo sub-item deferred to the #1 gate), #8 core SHIPPED 2026-07-17 (registry + keyboard-complete menu + resting cue + confirm; residual = Command Palette/Plot Objects tree/mini-toolbar reuse + remaining menu retrofits), #11 core SHIPPED 2026-07-17 (residual = stat-mark faceting; arbitrary multi-panel ordering belongs to #54), #15 core harness + 7 journeys SHIPPED 2026-07-17 and export round-trip SHIPPED 2026-07-18 (residual = folder undo, channel→axis drag, annotation/shape edit, window arrange); 4 owner gates (undo scopes, baseline framing, tree scope, selection contract) |
| `plans/ORIGIN_FILE_DECODE_PLAN.md` | Active | Plot Fidelity campaign: #48–#52 complete; #54 page-setup control + spatial-export residual + overlap/inset layout slice ALL SHIPPED 2026-07-17 (Codex PR #55); visual-import campaign #58–#63 ALL SHIPPED 2026-07-18 (Codex stack #56–#61 `854271c`: spatial legends, region bands, imported-view + spatial-page export parity, saved-preview window, presentation templates); **#54's generalized page/layer MODEL is COMPLETE — pass B shipped `50b4c9c` 2026-07-24**, joining A + C; **#21 (`.otp`/`.otpu` templates) struck 2026-08-10** — its deferred frontend half actually shipped 2026-07-11, recorded in MAIN_PLAN's Completed, but this item's own text was never updated; open = #53 graphic objects (evidence-gated; subsumes #47) and #54's specimen-gated >2-Y-axes rendering (now in the blocked table); #55 tooling is complete and #55/#56 close on owner screenshot review — **still 0/353 reviewed, confirmed still-open 2026-08-10**. #27 deferred; #42 reopens only on new corpus evidence. **2026-08-21 real-data + live-Origin verification campaign:** the "25 pre-existing renderer failures" every sweep since 2026-07-25 had carried were PHANTOM — a 2026-07-19 refactor (`5cdc7303`) removed the raw `spatialPanels` store field and the harness kept reading it, misclassifying every spatial multi-panel apply; fixed (`a8b3970a`), full 12-project corpus re-swept clean: 350 graphs, 332 fully-consistent, 18 known-unresolved (Hc2 register), 0 renderer/process failures. Same campaign added live Origin 2026b COM export oracles for the 9 projects that had none, made COM checkpoint manifests survive corpus relocation (`85e99d30`), and ran the long-pending DiraCulator W4 golden freeze (93 cases, 248/248 — see `DIRACULATOR_AUDIT_PLAN.md`). **2026-11-15 `.opju` graph-page recovery (#676)** verified against a live Origin 2026b COM oracle (103 files): per-layer axis matches 984→1,777, phantom layers 185→0, page enumeration exact; #64/#65 fixed same day (run-length-compressed axis record: elided-zero slot + specimen step tag; 1,784 match / 0 wrong / 0 phantom); same day `.opju` curves re-bound to the sheet they plot (`Book@N`; 495/498 COM-checked curves draw Origin's exact data); #66 separator flags admitted same day (23 layers recovered, 0 wrong / 0 phantom; their 367 curves match Origin incl. sheet); #69/#70 shipped same day (embedded report-graph headers; curves bind their token's own X: 380 wrong-X + 3 phantom curves → 0 on 22 COM-checked files); same day the #67/#68 slice (second sheet signal + u8 id records: 828 more curves drawn than #690, 816 COM-identical, 0 drawn differently, 0 vanished, 14 wrong curves on filtered workbooks now omitted, omissions 1,154→585 listed per curve in Recover); same day #67 slice 2 (zero-low-byte column ids + sheet signal S: 146 more curves drawn, 130 COM-identical, 0 drawn differently, 0 vanished, omissions 585→465); same day #72 (`.opju` designations from the record's code: 458 in 46 files, 250 wrong -> right, 183 wrong -> absent, 0 right -> wrong vs COM); open = #67, #68, #71, #73 (unknown-sheet curves, curves the decoder misses, #69/#70 residue, positional label binding) and the Send-to-Origin attach owner gate |
| `plans/ORIGIN_PLOT_TYPE_PARITY_PLAN.md` | Active | Created 2026-11-15 (owner-set scope: all 2D types, cloud builds missing creation types, field checks + PNG review, round trip later). **#8 shipped 2026-11-15** (corpus committed to private `test-data/origin/generated/`; realdata ratchet `tests/test_plot_corpus_import_floor.py` pins per-check match floors, 0 wrong / 0 phantom). 20 open: #5-#7 per-family import parity, #10-#19 creation gaps for the cloud (horizontal bar, stacked bar, floating column, stacked area, per-row columns, multi-column histogram, double-Y axis, ternary picks, bubble padding, polar width), #20-#26 round-trip exporter gaps (bugs: `.ogs` relative CSV path imports nothing, `.ogs` always scatter, `.opj` 161-row sheet cap, dates as Unix seconds, text categories as codes; gaps: no graph on `.opj`/COM, row masks). **#9 round trip shipped 2026-11-16** (`tools/plot_corpus/roundtrip_*` + `score_roundtrip.py`: 620 exports opened in Origin; fixed `.ogs` multi-curve `plotxy` join, log axis code, BOM, book title; `.opj` window title; COM designations). **#1 harness shipped 2026-11-15** (`tools/plot_corpus/`: 23 seeded families, Origin-menu recipes, plot type read back via Origin C `DataPlot::GetPlotType()`, 233 specimens built, 231 ok + 2 input refusals); **#2 import scorer shipped 2026-11-15** (`tools/plot_corpus/score_import.py`: values 808/808 exact, axes 804/0 wrong, curve bindings 0/484 on Origin 2026b `.opju`, 31 phantom books + 41 phantom/1 wrong drawn curves; gaps booked under #5-#7); **#4 combined scorecard shipped 2026-11-15** (`tools/plot_corpus/scorecard.py`; 233 specimens: import curves 116 match / 1 wrong / 114 omitted, 0 phantoms, plot type 14 wrong, from scratch 158 / 191 built match, 39 unbuildable); **#3 from-scratch scorer shipped 2026-11-15** (`tools/plot_corpus/scratch_*` + vitest recipe harness: 231 specimens, 191 built, 158 match, 40 unbuildable; gaps booked as #10-#19); **2026-11-15 #5-#7 slice** (Numeric-format column records read at fixed offsets + record labels, step style withheld, polar/offset layers omitted and bubble/colour noted by page template): curves 0 → 229 match / 0 wrong, column metadata 0 → 1,609 / 0 wrong, styles 0 → 412 / 0 wrong, error bars 0 → 12; error-bar plots no longer drawn as curves (6 specimen phantoms → 0, 2,738 real-corpus curves → 0, bars lost where designations do not decode: booked under #5); **2026-11-15 phantom books** (`opju_loose_books`: window-less loose datasets -- stacked `CS` helper, deleted-sheet leftovers -- are no Library books): scorer phantom sheets 31 → 0, real corpus 111 books dropped / 0 COM books vanished / 0 curves changed; sheet display names, plotted loose datasets and 184 `TableN` phantoms booked under #5/#6; **2026-11-15 #5 XY slice** (`fix/plot-xy-import`): double-Y right layers recovered (axis separator ending `09`; specimens 8/8, real corpus 709 layers in 28 files, COM axes 2,836/2,836, curves 720/720, 0 wrong), area / step drawn as fill-to-zero / post steps (plot type +30 match, 0 real files change), the only `wrong` cell (area/multi_x) was the scorer's mirror missing the overlay branch; the 4 omitted line families are packed multi-double axis tokens (booked under #5); **2026-11-15 #6 category slice** (category-axis end separator `02`, record byte 76 = plot type, box / violin / strip / 1-column histogram from Y alone on the Stat Stage, single-series column as bars): scorer axes 870 → 1,050, curves 229 → 301, plot type 50 → 85 match, 0 new wrong/phantom; real corpus 50 new layers + 547 curves + 67 column bars, all COM-equal; bins, grouped/stacked bars and the column-layer decode booked under #6; **2026-11-15 #7 specialised slice** (curve-token plot-modifier block = Origin `COLDESIG_*`, COM `GetModifiers`-proven: bubble size / colour-mapped colour column -> `sizeBy` / `colorBy`; `Polar` template + 0..360 theta -> polar view): scorer plot type 14 wrong -> 0 (138 match), 0 new wrong/phantom, 0 real files change (COM: all 7,536 real layers Cartesian); size scale / colormap, real colour-index modes, ternary / contour / heatmap / vector and waterfall booked under #7; **2026-11-15 #7 map slice** (`opju_map_plots`: a heatmap / contour / image token bound to its matrix object, an XYZ contour / ternary to its Z column's Y and X; Map tab / ternary workshop apply, lazy): scorer curves 310 -> 313, plot type 138 -> 141, 0 new wrong/phantom; real corpus 2 files / 5 matrix maps gained, all COM-equal (matrix, type, axes, linear scale); colour scale, the heatmap specimen's axis span, 8 reversed-Y `jiahehu2000` heatmaps and 41 virtual-matrix heatmaps booked under #7 |
| `plans/LARGE_PAYLOAD_PLAN.md` | Active | Created 2026-11-21 (lane P4): analysis-endpoint payloads measured at 200k / 1M rows. **Phase 1 SHIPPED** — lean `/fit` + `/equation/fit` (`return_residuals: false`: residuals rebuilt client-side bit for bit; 1M fit response 39.9 -> 21.4 MB) and `/diagnostics` by fit `result_id` with a thinned Q-Q (39 MB up / 38 MB down -> 0.1 kB / 40 kB). **Phase 2 SHIPPED** — display-curve fits (`display_points`: 1M fit response 21.4 MB -> 0.12 MB), the full curve and `obsVar` by id (`/curve`, `/bands` `result_id`, 409 -> bit-identical evaluate / weights fallback), display sections in saved figures; deferred: recompute callers, equation-fit opt-in, document-only exports. Open: phase 3 inputs by dataset handle, phase 4 baselines / peaks / sigop |
| `plans/ORIGIN_FEATURE_GAP_PLAN.md` (+ `ORIGIN_STUDENT_GAP_FINDINGS.md` appendix) | Active | Created 2026-11-25 from the Origin install / COM / online-docs / GUI audit. **12 items open** (2026-11-29, after pass 22 and wave 25, the wrap-up push complete; the plan's Cross-cutting priorities table is the start-here view). At booking: 33 open, 3 Tier 1, 17 Tier 2, 13 Tier 3. The owner answered gates OG1–OG13 on 2026-11-26: items 6, 9, 11, 31, 34 and 40 opened, item 25 narrowed to ternary vector and line, item 26 (EMF) closed, item 48 (3D bars and vectors) added; items 14, 15, 16, 27, 30, 36, 41 and 46 stay unscheduled by decision, and item 49 (desktop installer extras) is booked for the final product: the installer stays lean while the app is in development, then takes every analysis extra. #19 (EPS export) closed 2026-11-25: it already existed. Waves 1–3 (2026-11-26): 18 lane PRs merged (#1035, #1036, #1038-#1049, #1051-#1053, #1055); items 4, 5, 17 and 18 complete, and the rest of Tier 1 plus items 7, 10, 20, 21, 23 and 32 keep sub-tasks; item 47 (browser and export acceptance) booked. Wave 4 (2026-11-26): 8 more lane PRs merged (#1059–#1066); items 3, 28, 32 and 38 complete; the item 47 acceptance pass ran and its broken and wrong defects were fixed in #1067–#1072; OG14 (export line weight) resolved by the owner: widths stay points; the fields get "pt" labels. Wave 5 (2026-11-26): #1075–#1088 merged; items 29 and 37 complete; the second acceptance pass and 8 workbench-plan GUI findings fixed. Wave 6 (2026-11-26): #1089–#1101 merged (clustering, ternary line and vector, power and probability, a v9 forward-compat rung, row-wise and trend tests, Origin fixtures, wavelets, 140 Origin fit functions, the GUI residue, 3D bars and vectors, main's E2E, the Curve Fit range fix, acceptance cosmetics); item 25 complete; the row-range and preset-bar contracts accepted. Wave 7 (2026-11-27): #1102–#1113 and #1115–#1121 merged, #1114 closed as superseded (CI on Python 3.13 only for PRs; CSV dates with blanks; preset bar P1; confidence intervals, adjusted p and power; 3D scatter extras; row ranges R1; mirror columns R5; centroid, hull and ellipse; 117 Origin fits frozen; level-crossings gadget; Pick markers; front-window export; acceptance pass 4 and its fixes); item 2 complete. Waves 8 and 9 (2026-11-27): #1122–#1138 merged (#1138 on auto-merge): the row-range metadata gate, ranged statistics tools and the plot row window, mirror-column gaps and cell notes, Curve Fit preset bar P2, leading-blank X, 3-D vector and bar colour, domain bounds on every fit path, the Pulse and SchulzFlory fixtures, acceptance pass 5 and its fixes, and a lazy-proxy bundle slice; owner gates OG15–OG21 are open in the plan. Waves 23 and 24 (2026-11-29): #1294-#1313 merged (the Curve Fit and general subset range, stat-plot colours and fonts, row-window remainders, the installer extras, Origin oracle fixtures for wavelet denoise, proportion power, interp3 and the 23 headless functions, G2 kurtosis); items 6, 20, 31 and 49 complete, #1314 merged in wave 25, and the owner decided one selection sheet at a time and G2 kurtosis everywhere. The plan's "Running a lane wave" section holds the landing flow and the lessons. |
| `plans/SCIENTIFIC_WORKBENCH_REPLACEMENT_PLAN.md` | Active | Added 2026-11-26 (#1074) from a hands-on OriginPro 2026b run, vendor documentation and a browser GUI audit at `d64d1b779`. Holds cross-product journeys, acceptance criteria and the replacement gate; implementation status stays in the owning plans. Its GUI findings are being re-verified on current main (Origin plan item 47), and its acceptance criteria are booked on Origin items 31, 34, 43, 44 and 47. |
| `plans/archive/` | Complete | 16 plans incl. the 2026-07-10 fold-ups (MULTI_PLOT, WORKSHEET, PROJECT_ORGANIZATION, GAP_TIER3, GAP_ECOSYSTEM, ORIGIN_GAP), PLOT_WORKFLOW (Complete 2026-08-01 — all 4 owner design decisions shipped in ~24 h; #6 interface note folded into PRIMARY P1.3), ROBUSTNESS (Complete 2026-08-01 — Tiers 1+2 and #7/#9 shipped, #10 decided NO, owner-parked #8 folded to MAIN Owner gates), RSM_CUTS_PLAN (Complete, folded up 2026-08-10 — items #1–10, #16–23 SHIPPED, #11 skipped by owner decision (folded to MAIN Deferrals), #25 was its only genuinely open residue (folded to MAIN #41)), and **ERROR_LABEL_CLASSIFIER_PLAN (archived 2026-08-28 — its generate/rank/select rewrite shipped as `#238`, no open items, never had a BACKLOG row)** |
