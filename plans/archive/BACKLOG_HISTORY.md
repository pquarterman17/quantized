# BACKLOG history — reconciliation-pass narrative

This file is the **append-only history** of `BACKLOG.md`'s reconciliation
passes (pass 1 through the twenty-fourth pass, 2026-08-28), moved out of
`BACKLOG.md` on 2026-09-03 to stop every session from paying to read ~540
lines of narrative before reaching the actionable tables. The text below is
verbatim from `BACKLOG.md` as it stood before the split — nothing summarized
or edited; it is a record, not a living document. New reconciliation passes
are appended here going forward (newest first, matching the existing
convention); `BACKLOG.md` itself keeps only a short "Last reconciled" summary
plus the current dashboard tables (`## Actionable dev work` onward) — it
remains the live derived view described in that file's own opening
paragraph.

---

Prior (2026-12-23 reconciliation pass, v0.59.0). What changed:

1. Archived: `CHATGPT_SOL_TO_CLAUDE_RELEASE_HANDOFF.md`,
   `RC_RELEASE_NOTES_DRAFT.md`, `ORIGIN_REPLACEMENT_ONE_WEEK_SPRINT.md`,
   `POST_SPRINT_INDEPENDENT_REVIEW.md`, `DIRACULATOR_AUDIT_PLAN.md`,
   `SILENT_STATE_CORRUPTION_PLAN.md`, `GOTO_PLAN.md`. Open owner rows moved to
   PRIMARY_SOFTWARE_AUDIT_PLAN P0.5.
2. Booked UX-010 to UX-021, BUG-036 to BUG-043 and FEATURE-001.
3. Removed or rewritten rows: menu overhaul (merged, #543), GOTO gates (3-D
   view shipped; signal-processing workbench shipped), WebGL 3-D deferral,
   figure F2.3i/F4.4 (done), `.opju` #73 (done). Extract-zip left the lockfile.
4. The previous header and the replaced table rows follow verbatim.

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

Replaced rows:

| Item | Plan / item |
|------|-------------|
| **Origin feature gaps, Tier 1 (booked 2026-11-25; main parts shipped 2026-11-26; item 2 complete 2026-11-27)** — ungated and independent: the acceptance pass over wave 7 (#47), the 23 ported functions Origin cannot fit headless and the other fit-library remainders (#9). Item 50 (one editor per plot object, OG23) shipped 2026-11-28 (#1187, #1188, #1189, #1194); items 7, 10, 11, 12, 13, 21, 22, 23, 24, 33, 34, 35, 40, 42 and 45 completed the same day. Items 39 and 44 completed 2026-11-28 (#1242, #1243). Item 51 (booked 2026-11-28) holds the residue of waves 16 to 18; wave 18 (#1246–#1253) closed its staleness, CSV time-of-day and pass 15 sub-tasks. Acceptance pass 16 found 2 wrong values (text symbols on a greyed facet grid, Sibson on the hull edge); wave 19 (#1256–#1263) fixed both and brought the plot tools to turned plots, text-column facets, four script filter functions and Stat-plot Y breaks. Acceptance pass 17 found 0 broken and 0 wrong; wave 20 (#1265–#1272) fixed its findings and closed most of item 51's remainder. Acceptance pass 18 found 1 broken (a text Split step the Pipeline cannot run); wave 21 (#1274–#1281) fixed it and closed more of items 9, 20, 31 and 51. Acceptance pass 19 found 0 broken and 5 wrong; wave 22 (#1283–#1291) fixed all five and built the per-panel row windows. Acceptance pass 20 found 0 broken and 0 wrong; wave 23 (#1294-#1305) built the owner's Curve Fit subset range's follow-ups and the subset range for every analysis, and wave 24 (#1306-#1313) closed items 6, 20, 31 and 49 with the Origin oracle fixtures, the installer extras and the fit-library starts. Acceptance pass 21 found 0 broken and 3 wrong (two range edge cases, fixed in #1314, and the Distribution kurtosis, fixed in #1312). Wave 25 (2026-11-29, #1314 and #1316-#1320, #1320 landing) closed the owner's wrap-up push: G2 kurtosis in residual diagnostics, the Stat plot inset, Origin stacked areas and bars, the multi-column histogram, step vertical and the exact violin match, local specimens for the 11 undecoded types; acceptance pass 22 found 0 broken, 2 wrong, 2 cosmetic and 4 usability, all fixed by #1320. The overnight loop (2026-11-30, rounds 1 to 7) then released v0.46.0-rc2 (#1322, which confirms item 49), ran waves 26 to 32 (#1323-#1354, #1340 and #1353 landing) and acceptance passes 23 (0 broken, 1 wrong, fixed in #1336), 24 (0 broken, 0 wrong, closed in wave 30) and 25 (1 broken, 1 wrong, fixed in #1352). What remains is classified in the plan's "What remains after the overnight loop". Each item names its model | `ORIGIN_FEATURE_GAP_PLAN.md` Tier 1 items, 51 |
| **Top application menu overhaul** — implementation complete on the feature branch; compact task flyouts, shared state metadata, full keyboard semantics, viewport-safe positioning, recent-file management, focused tests, and label/duplicate audit. Remaining gate is Claude PR review plus the owner's packaged-Windows feel-check at 100/125/150% scaling | GUI_INTERACTION 2026-10-04 follow-up / BUGS UX-008 |
| Figure-authoring campaign, residue — F2.1–F2.5 all COMPLETE except **F2.3i facet editing**, still BLOCKED (needs a multi-panel Publication Preview contract) and two owner-gated legacy-convergence decisions (see Owner actions); F4.1–F4.3 COMPLETE; **F4.4 is `[~]`** — live grouping/faceting parity and its export path both shipped (2026-08-23/24, PRs #222/#226/#227/#232/#234), leaving SPATIAL/BREAK composition rebuild as the one genuinely open item; A1–A10 acceptance journeys are the exit gate, all owner-run, none checked | FIGURE_AUTHORING F2.3i, F4.4, A1–A10 |
| **2026-09-06 perf-pass deferred follow-ups** (booked, not shipped, by `#295`–`#301`): eager tokenization in `io/import_preview.py::guess_settings`; a separately profiled model-scan/optimizer follow-up: Poly4, bi-exponential, and Bloch became the dominant scan cost only after `#297` sped Debye up, and their evaluators are already vectorized NumPy — `#297` attributes the time to optimizer behaviour and poor starting points, not to any per-point loop; identify the slow candidates and improve starts/bounds/selection only with measurements in hand; the still-eager `scipy.stats` import at startup (kept eager in `#300` because the always-on statistics routes already need it); a thread-based job queue for import/export (today only the DREAM/bumps fit uses `routes/jobs_api`); `response_model` on the routes that still lack one; the 33 `test_api_*.py` files still building their own `TestClient()` instead of the shared `app`/`client` fixtures `#293` added; and the seven ESLint rules `#293`'s type-aware sweep left off with dated counts (`require-await`, `no-unnecessary-type-assertion`, the four `no-unsafe-*` rules, `no-base-to-string`) | MAIN_PLAN Completed (2026-09-06 perf pass) |
| **`.opju` decode residues against the Origin oracle** (booked 2026-11-15 after #676; #64/#65/#66 fixed same day): `.opju` curves after the sheet re-binding: `.opju` curves still omitted after the 2026-11-15 zero-low id + sheet signal S slice: 40 sheet/X-sheet unproven (27 Text X on the right sheet, 8 case-folded book name, 5 zero-skip column records) + 2 plotted twice with row ranges, 73 whose token stores another X, 57 Text/report-X import gaps, 15 on filtered workbooks, 12 histogram/other plot types + 28 sheet-1 curves with an unimported Text X/book (#67), 6 Origin plots the decoder misses after the 2026-11-15 id-chunk slice: 4 function plots (no function-curve model), 1 plotted-twice column, 1 id with no column record (#68), residue of #69/#70 (shipped 2026-11-15): row-number X binding, unframed tokens, `30 61`/`.opj` token X, row masks (decoded, not applied) (#71), `windows_opju` binds labels/designations by marker POSITION and stray marker bytes shift them (COM-proven, #73; #72 designation codes shipped 2026-11-15) | ORIGIN_FILE_DECODE #67, #68, #71, #73 |
| **GOTO owner gates** — 3-D (Q4), signal-processing non-goal (Q8), switch-trigger project pick + start timing (Q9; protocol in the plan's Context — Q9 is the same task as PRIMARY SOFTWARE **P0.1**, whose friction log gates that plan's Gate A). ~~Q6 worksheet reshape~~ and ~~Q7 date-time axes~~ were DECIDED YES and SHIPPED 2026-07-19 (Codex PRs #67/#68) — struck here 2026-07-24 | GOTO_PLAN Owner gates |

Removed or replaced plan-dashboard rows:

| Plan | Status | Open items |
|------|--------|-----------|
| `plans/ORIGIN_FEATURE_GAP_PLAN.md` (+ `ORIGIN_STUDENT_GAP_FINDINGS.md` appendix) | Active | Created 2026-11-25 from the Origin install / COM / online-docs / GUI audit. **12 items open** (2026-11-29, after pass 22 and wave 25, the wrap-up push complete; the plan's Cross-cutting priorities table is the start-here view). At booking: 33 open, 3 Tier 1, 17 Tier 2, 13 Tier 3. The owner answered gates OG1–OG13 on 2026-11-26: items 6, 9, 11, 31, 34 and 40 opened, item 25 narrowed to ternary vector and line, item 26 (EMF) closed, item 48 (3D bars and vectors) added; items 14, 15, 16, 27, 30, 36, 41 and 46 stay unscheduled by decision, and item 49 (desktop installer extras) is booked for the final product: the installer stays lean while the app is in development, then takes every analysis extra. #19 (EPS export) closed 2026-11-25: it already existed. Waves 1–3 (2026-11-26): 18 lane PRs merged (#1035, #1036, #1038-#1049, #1051-#1053, #1055); items 4, 5, 17 and 18 complete, and the rest of Tier 1 plus items 7, 10, 20, 21, 23 and 32 keep sub-tasks; item 47 (browser and export acceptance) booked. Wave 4 (2026-11-26): 8 more lane PRs merged (#1059–#1066); items 3, 28, 32 and 38 complete; the item 47 acceptance pass ran and its broken and wrong defects were fixed in #1067–#1072; OG14 (export line weight) resolved by the owner: widths stay points; the fields get "pt" labels. Wave 5 (2026-11-26): #1075–#1088 merged; items 29 and 37 complete; the second acceptance pass and 8 workbench-plan GUI findings fixed. Wave 6 (2026-11-26): #1089–#1101 merged (clustering, ternary line and vector, power and probability, a v9 forward-compat rung, row-wise and trend tests, Origin fixtures, wavelets, 140 Origin fit functions, the GUI residue, 3D bars and vectors, main's E2E, the Curve Fit range fix, acceptance cosmetics); item 25 complete; the row-range and preset-bar contracts accepted. Wave 7 (2026-11-27): #1102–#1113 and #1115–#1121 merged, #1114 closed as superseded (CI on Python 3.13 only for PRs; CSV dates with blanks; preset bar P1; confidence intervals, adjusted p and power; 3D scatter extras; row ranges R1; mirror columns R5; centroid, hull and ellipse; 117 Origin fits frozen; level-crossings gadget; Pick markers; front-window export; acceptance pass 4 and its fixes); item 2 complete. Waves 8 and 9 (2026-11-27): #1122–#1138 merged (#1138 on auto-merge): the row-range metadata gate, ranged statistics tools and the plot row window, mirror-column gaps and cell notes, Curve Fit preset bar P2, leading-blank X, 3-D vector and bar colour, domain bounds on every fit path, the Pulse and SchulzFlory fixtures, acceptance pass 5 and its fixes, and a lazy-proxy bundle slice; owner gates OG15–OG21 are open in the plan. Waves 23 and 24 (2026-11-29): #1294-#1313 merged (the Curve Fit and general subset range, stat-plot colours and fonts, row-window remainders, the installer extras, Origin oracle fixtures for wavelet denoise, proportion power, interp3 and the 23 headless functions, G2 kurtosis); items 6, 20, 31 and 49 complete, #1314 merged in wave 25, and the owner decided one selection sheet at a time and G2 kurtosis everywhere. The plan's "Running a lane wave" section holds the landing flow and the lessons. |
| `plans/GOTO_PLAN.md` | Active | ALL numbered items #1–#11 SHIPPED (2026-07-11); Tier 3 pending gates **Q4/Q8/Q9 only** — Q6 (worksheet reshape) and Q7 (date-time axes) were DECIDED YES and shipped 2026-07-19. **Considered for fold-up 2026-08-10, rejected**: reads as the standing mission doc for the whole initiative (the switch-trigger acceptance protocol IS the go/no-go test), Tier 3 is deliberately empty pending these very gates, and Q9 is duplicate-tracked as PRIMARY SOFTWARE's own Gate A item — not finished residue |
| `plans/ORIGIN_REPLACEMENT_ONE_WEEK_SPRINT.md` (+ `POST_SPRINT_INDEPENDENT_REVIEW.md`, `RELEASE_BLOCKERS.md`, `RC_RELEASE_NOTES_DRAFT.md`, `CHATGPT_SOL_TO_CLAUDE_RELEASE_HANDOFF.md`) | Active | RC published and engineering sprint complete (Day 7 all three states tracked separately). R1/R3/R4/R6/R7/R9 fixed + independently reviewed (#207/#208/#210/#211/#212/#213); R5 (Apple-silicon-only) decided; R8 (bundle headroom) closed twice over (C2, then #218). **Stable promotion happened 2026-08-28** (`v0.23.0`/`v0.23.1`) ahead of R2's full owner-acceptance checklist — see the dated note under `POST_SPRINT_INDEPENDENT_REVIEW.md`'s Stable-promotion gate and the Owner actions row below. `RELEASE_BLOCKERS.md`: nothing at BLOCKER, owner-verification list unchanged. Next acceptance candidate: `v0.23.2-rc2` = `1264b2a4` (rc1/`cd68ad16` was published, then superseded by `#260`-`#264`) |
| `plans/SILENT_STATE_CORRUPTION_PLAN.md` | Active | ALL of tasks #1–#10 SHIPPED (`#253`/`#254`/`#255`/`#259`, #10 via `#262`), plus the Completed-table backend D1–D8 rows (`#256`/`#257`). Standing owner call in Notes: eager-bundle headroom is ~0 after #259 — the `ContextMenu` lazy-split decision is due before the next eager-path change |
| `plans/DIRACULATOR_AUDIT_PLAN.md` (Parent `PORT_PLAN.md` W4 / `PORT_CHECKLIST.md` W4) | Complete | Merged as `#143` (`ebe06c3`, 2026-08-16); MATLAB campaign frozen from `quantized_matlab@aee70d12`. Final follow-ups completed 2026-08-28: exact invocation-time history inputs, Scherrer Card 6 (campaign now 94 cases), and method-level MATLAB parity for `critical_thickness` using the two already-frozen cases. |

---

Prior (twenty-sixth pass, 2026-09-06 — the P1.7 Pack Project PR 5 audit
reconciliation). What changed:

1. **`PRIMARY_SOFTWARE_AUDIT_PLAN.md` §P1.7's "Pack Project stack"
   subsection consolidated into one coherent record for PR 1-5
   (#305-#308 + this PR 5 audit).** Two stale leftover "PR 2 (planned,
   not shipped)"/"PR 3 (planned, not shipped)" placeholder bullets —
   drift from when PR 3's frontend half shipped ahead of its backend —
   were removed/re-homed now that both PRs are fully written up above
   them; "PR # pending" placeholders were replaced with the actual PR
   numbers throughout. The new PR 5 entry documents the adversarial
   audit's two real defects (a POSIX TOCTOU race letting
   `publish_bundle`'s atomic rename silently absorb an empty directory
   created in its own check-then-act window; `pack_preview` propagating
   a raw, path-carrying `RuntimeError` from its own internal
   duplicate-bundle-path assertion instead of a structured refusal) and
   the full per-item mapping of its 14-item checklist to the test that
   proves each item, plus a ratchet audit (no bundle-size/architecture
   pin raised; the write-site allowlist gained
   `portable/{copying,copy_stream,publish,staging}.py`, justified, and
   legitimately dropped `desktop_bridge.py` once its own write moved into
   the now-covered `atomic_replace_file`). The `portable` mode box is
   marked BACKEND COMPLETE (the pack → move → reopen roundtrip in
   `tests/test_portable_pack_roundtrip.py` plus the frontend's parse-side
   proof in `lib/workspace.test.ts`); the visual "Pack Project" workflow
   (destination-picker dialog, preview/progress UI) is stated plainly as
   NOT shipped, assigned to ChatGPT/Sol against PR 4 (#308)'s
   already-shipped bridge/frontend contract. `linked` mode remains NOT
   implemented.
2. **`BACKLOG.md`'s plans-dashboard row for `PRIMARY_SOFTWARE_AUDIT_PLAN.md`**
   gained a clause naming P1.7's now-backend-complete `portable` mode and
   the still-open visual layer, and the "Sequencing-gated, incomplete
   engineering" sentence was narrowed from "P1.3-P1.7" to "P1.3-P1.6...
   plus P1.7's own visual layer and `linked` mode" to reflect that P1.7's
   backend is no longer part of that open set.
3. **No `RELEASE_BLOCKERS.md`/`POST_SPRINT_INDEPENDENT_REVIEW.md` rows
   changed** — grepped both for "P1.7"/"Pack Project"/"portab"; neither
   file tracks this item at all (P1.7 predates the RC sprint both files
   are scoped to).
4. **No `CHANGELOG.md` entry** — the audit's two fixes (the publish
   TOCTOU race, the pack_preview exception leak) are both defense-in-depth
   hardening of a backend-only stack with no shipped user-facing surface
   yet (the visual Pack Project workflow is still unbuilt), so there is no
   user-visible behavior to changelog.
5. Carried forward unchanged: `v0.24.0` is still the current stable
   release; Dependabot alert #24 (extract-zip) stays open, upstream-
   blocked; alert #1 (glib) stays a dismissed, tolerable risk.

Prior (twenty-fifth pass, 2026-09-06 — the perf-PR reconciliation). What
changed:

1. **Seven performance PRs (`#295`–`#301`) reconciled against
   `PRIMARY_SOFTWARE_AUDIT_PLAN.md` §P0.4 and `docs/performance_envelope.md`.**
   `#298` (bulk CSV `np.loadtxt` parse), `#295` (moved the upload parse off
   the event loop; chunked response encoding so a concurrent `GET
   /api/health` no longer stalls), and `#296` (extended the existing
   dataset-handle cache to `/api/plot/series`) are booked as new
   evidence-backed P0.4 follow-ups, each citing its PR's own measured
   before/after numbers. `#299` (incremental worksheet formula recompute,
   ~4.2 s → ~18 ms per edit at 1M rows) closes the single-cell EDIT half of
   the 1M-row-worksheet residual that bullet has carried since 2026-07-26 —
   scroll/mount were already in-budget per that run; only the edit path was
   untested at that scale. The import-profile-attribution acceptance box's
   text is updated to name `#298` as the mechanism that closed the
   post-`_detect_layout` residual. `#297` (Debye lattice Gauss-Legendre
   vectorization) and `#300` (startup import deferral: `openpyxl`/
   `periodictable` moved out of `create_app()`) are recorded in
   `docs/performance_envelope.md`'s new 2026-09-06 section for one dated
   record but are not P0.4 fixture-list items. `#301` is a test-determinism
   fix (forces the health/upload race via an `Event` instead of a wall-clock
   sleep) with no performance number to report.
2. **`MAIN_PLAN.md` gets a new `## Completed` entry** for the whole
   2026-09-06 pass, naming the follow-ups NOT shipped this pass:
   `io/import_preview.py::guess_settings` eager tokenization; a
   separately profiled model-scan/optimizer follow-up (Poly4, bi-exponential,
   and Bloch became the dominant scan cost only after `#297` sped Debye up;
   their evaluators are already vectorized NumPy, and `#297` attributes the
   time to optimizer behaviour and poor starting points, not a per-point
   loop — improve starts/bounds/selection only with measurements); the
   still-eager `scipy.stats` import at startup (kept eager deliberately —
   the always-on statistics routes already import it, so deferring it here
   would only move the cost to first request); a thread-based job queue for
   import/export (today only the DREAM/bumps fit uses `routes/jobs_api`);
   `response_model` on the routes that still lack one; the 33
   `test_api_*.py` files still building their own `TestClient()` instead of
   the shared `app`/`client` fixtures `#293` added; and the seven ESLint
   rules `#293`'s type-aware lint sweep left off with dated counts.
3. **The dead `errlog.ts`/`/api/debug/report` row stays removed** —
   re-verified this pass by grepping the tree for `debug/report`: the only
   hits are `CHANGELOG.md` and this file's own text describing the
   2026-09-04 (`#294`) deletion, no live reference remains.
4. **A new Actionable dev work row books the deferred follow-ups from
   item 2** for a future pass, pointing at `MAIN_PLAN.md`'s new Completed
   entry as the source of truth.

Verified: `tests/test_repo_integrity.py`'s plan-drift guard
(`test_plan_items_claiming_completion_are_moved_to_completed`) passes on the
reconciled tree; `ruff check src tests tools` clean. Docs-only change, no
code touched.

---

**Last reconciled:** 2026-08-28 (twenty-fourth pass). What changed:

1. **`v0.23.0` and `v0.23.1` released 2026-08-28** (both stable; `v0.23.1`
   is Latest) — the RC4 fix tree was promoted early because it closes the
   `v0.22.0` reimport data-loss exposure (see item 2). `v0.23.1` is
   release-plumbing only (#249 gates real PyPI publish to a tag-only
   dispatch, #250 the version bump). Dependabot #230/#251/#252 merged the
   same window (superseding #229/#231).
2. **New sub-plan `SILENT_STATE_CORRUPTION_PLAN.md` registered** (Parent
   `MAIN_PLAN.md`, added to its plan tree) — tasks #1/#3/#5 shipped
   (`#253`/`#254`), plus its Completed table's F2/F5/F6 (`#255`) and
   backend D1–D8 (`#256`/`#257`) rows. Tasks #2/#4/#6–#9 shipped later the
   same pass as `#259` (2026-08-29); one new task #10 booked in Actionable
   dev work below.
3. **The release-tracking docs were reconciled without ticking owner
   boxes.** `POST_SPRINT_INDEPENDENT_REVIEW.md`'s R2 and Stable-promotion
   gate remain unticked but now carry a dated note recording the early
   promotion. `CHATGPT_SOL_TO_CLAUDE_RELEASE_HANDOFF.md`'s "Current truth"
   and `RC_RELEASE_NOTES_DRAFT.md`'s header (both still named rc4 as the
   live candidate) got matching dated superseded notes — the
   candidate was `v0.23.2-rc1` = `cd68ad16` (main after `#259`, 2026-08-29) — **superseded 2026-08-29**: it WAS cut and published as a prerelease (all nine assets), but `#260`-`#264` landed after it, so the candidate is `v0.23.2-rc2` = `1264b2a4`. `RELEASE_BLOCKERS.md` checked: nothing rises to BLOCKER, its
   owner-verification list is unchanged and accurate.
4. **`ERROR_LABEL_CLASSIFIER_PLAN.md` archived** — its generate/rank/select
   rewrite shipped as `#238` (verified: `errorLabelCandidates.ts` exists in
   the tree); no open items, never had a BACKLOG row.
5. **`DIRACULATOR_AUDIT_PLAN.md` registered for the first time** — merged
   `#143` (2026-08-16), MATLAB golden campaign frozen 2026-08-21 (248/248).
   Three follow-ups booked below (two dev, one owner decision).
6. **Two stale dashboard cells fixed against the plans' own current
   state:** `JMP_GAP_PLAN.md`'s row still listed J2/J4 as open — both
   shipped 2026-08-18/19, only J1 (partial) remains. `ORIGIN_FILE_DECODE_PLAN.md`'s
   row predated its own 2026-08-21 update (a harness bug had been
   misreporting "25 pre-existing renderer failures" since 2026-07-25;
   fixed, corpus re-swept clean at 350/332/18/0).
7. **Two drift fixes in the plans themselves** (not just BACKLOG):
   `LIBRARY_WORKBOOK_UX_PLAN.md`'s L0.33 entry said "not yet merged" — it
   merged 2026-08-23 as `#221`. `ORIGIN_REPLACEMENT_ONE_WEEK_SPRINT.md` had
   no declared `**Parent:**` (a plan-consolidation violation since it has
   its own sub-plans) — added `Parent: MAIN_PLAN.md` and a plan-tree row.

Prior (twenty-third pass, 2026-08-13 — the quick-deliverables
session). What changed:

1. **The v0.20.0 release was found HALF-FINISHED and completed.** The
   2026-08-12 overnight session merged the eight-file version bump (PR
   #131, `4bea713`) but never pushed the tag, so main self-identified as
   0.20.0 for a day while tags/releases/PyPI stopped at v0.19.0. Tagged
   `4bea713` (annotated, v0.19.0-style message); the tag push ran
   release.yml + pypi.yml — both green, GitHub release published as Latest
   with the full asset set (installers, server bundles, updater
   latest.json). Debris cleaned in the same sweep: the two fully-merged
   remote branches (`claude/github-security-fixes-fn9ajn`,
   `claude/quantized-repo-overnight-idqp5q` — both verified
   patch-equivalent via `git cherry` before deletion) and the stray
   v0.19.0 DRAFT release duplicate.
2. **Dependabot #24 booked open** (dependency-security section below) —
   extract-zip high, upstream-blocked, owner decided not to dismiss.
3. **`LIBRARY_WORKBOOK_UX_PLAN.md` committed + registered** (`6fe1b2f`) —
   it had been left untracked at its interview pause point; LQ.1 (Quick
   Plot template contract) CONFIRMED as recommended = L0.14. NOTE: a
   parallel session advanced the interview further (L0.15 tile placement,
   L0.16 child ordering — uncommitted at this writing); that session owns
   booking those.
4. **GUI #17's `clearShapes` judgment call CLOSED — confirm shipped
   `77bc718`** (owner decision 2026-08-13; row removed from the
   carried-over table below). Its "un-undoable" premise had gone stale —
   `clearShapes` records a history entry since GUI #1's edit history
   landed — corrected in the plan's Completed entry and the dialog copy.
5. **The region-shades owner gate is DECIDED: editable** — row removed
   from Owner actions, booked as unblocked FIGURE_AUTHORING slice F2.3j
   (Stage card + Publication Preview panel in ONE slice, per F2.3d's
   consistency argument).

Prior (twenty-second pass, 2026-08-11 — closing the
parallel-worktree race the twenty-first pass itself lost). Four findings:

1. **MAIN #41 was already SHIPPED when the twenty-first pass recorded it
   open.** `5ad96db` (sector ROI fields → `store/rois.ts`, 21:04) merged
   five minutes before the reconcile commit (`a8357a3`, 21:09) was
   authored — in a *different worktree*, merged 21:13. Neither session
   could see the other; the drift existed only on the merged tree.
   Struck in MAIN_PLAN, actionable row removed, dashboard row updated.
2. **The TEST_DETERMINISM dashboard row predated its own plan's
   completions** — it still listed items 1/2/3/4/6 as open although the
   plan's Completed section records all five shipped 2026-08-10. Row
   rewritten; #7 (the docs note) promoted to the actionable table; #5 is
   a standing opportunistic rule, not a schedulable item.
3. **The twenty-first pass's "#55 correct-red" note is superseded**:
   `610e299` widened the guard's `PARTIAL_QUALIFIERS` to treat
   "GATE OPEN" as a partial qualifier, so
   `tests/test_repo_integrity.py` is now fully green with #55 correctly
   left open.
4. **Unbooked ships since the last pass** (no rows needed, recorded here
   for the narrative): v0.19.0 released 2026-08-10 (all 8 version files
   bumped, lockfiles included); PR #127 closed the open high/medium
   GitHub security alerts (SECURITY.md added, hardening across
   `desktop_consent`/`io.delimited`/`io.sqlite_query` + 6 route
   modules); PR #128 closed the last 5 CodeQL alerts via a fenced query
   exclusion in `.github/codeql/codeql-config.yml` with a new
   integrity-test guard on the exclusion list. Alert count: 0 open.
   Also: `weak-waits-inventory.md` re-headed as a standing
   TEST_DETERMINISM appendix (its "delete when task 5 completes" note
   contradicted the 2026-08-10 owner decision that task 5 is never
   done) and given a `**Parent:**` declaration per plan-consolidation.

Prior (twenty-first pass, 2026-08-10 — `docs/plan-drift-guard`
guard follow-through). The new `test_plan_items_claiming_completion_are_moved_to_completed`
guard (tests/test_repo_integrity.py) was RED on real drift in three plans;
fixed per-plan, one commit each:

1. **`GUI_INTERACTION_PLAN.md` #2/#5/#15/#17 struck.** All four had every
   sub-box checked in their tier sections (Plot Objects tree closing slice,
   baseline X/Y binding, the Playwright e2e harness, buttons/menus/tooltips
   polish) but were never moved to Completed — verified against the plan's
   own owner-gate resolutions, PR references, and dated progress notes, then
   moved with their real completion dates (2026-07-18 through 2026-07-24).
2. **`JMP_GAP_PLAN.md` tier-section duplicates removed.** Items 3/6/7/8/9/
   10/11/12/13/14 (J3, J6, J7, J8, J9, J10, J11, J12, J17, module-size
   follow-ups) were marked SHIPPED/COMPLETE and — as most of them say in
   their own text — "(see Completed)": the work was already recorded there.
   Deleted the stale tier-section copies rather than double-logging.
3. **`ORIGIN_FILE_DECODE_PLAN.md` #4/#21/#55 triaged individually**, not
   uniformly: #4 was a guard false positive (a prose goal statement with no
   sub-items of its own inherited #48–#52's checked boxes because the
   guard's item-boundary regex didn't recognize the "`N. ~~**Title**~~
   **STATUS**`" already-struck format as a boundary — fixed in the guard,
   see below). #21 (`.otp`/`.otpu` template import) was genuinely complete:
   its deferred frontend half shipped `07e9d4fa` (2026-07-11) and is
   recorded in `MAIN_PLAN.md`'s own Completed section, but #21's text was
   never updated — struck and moved. **#55 was left OPEN, deliberately** —
   "TOOLING COMPLETE; OWNER VISUAL-REVIEW GATE OPEN" is a real, unfinished
   owner-review gate (0/353 reviewed), not drift; laundering it into
   Completed would have been a false claim. The guard's `PARTIAL_QUALIFIERS`
   list doesn't contain the literal substring "owner-gated" that #55's
   phrasing would need to auto-pass — flagged here rather than widened
   unilaterally, since the corpus only has this one instance to judge a
   general rule from.
4. **One narrow guard fix** (`tests/test_repo_integrity.py`): the
   "stop scanning sub-items at the next top-level item" boundary regex only
   matched `^\d+\.\s+\*\*`, so an already-struck item formatted
   `N. ~~**Title**~~ **STATUS**` (very common in this repo's Completed
   entries) was invisible as a boundary — the scan for whatever open item
   preceded it ran straight through and could vacuum up unrelated checked
   boxes from items further down. Widened to `^\d+\.\s+(?:~~)?\*\*`, which
   only makes scan windows *smaller/more accurate* (a boundary recognized
   earlier can never hide real drift, only stop false-positive over-collection).
   `tests/test_repo_integrity.py -q` is green except the deliberate #55 case
   above, which is correct-red, not guard-red.

Prior (twentieth pass — plan-hygiene
reconciliation sweep). Three-part pass, one commit each:

1. **`PORT_PLAN.md` drift fixed.** W0 #1/#2/#5 (repo scaffold, enforcement
   tests, CI workflow) shipped 2026-06-21 with every sub-box checked but
   were never struck or moved to the plan's Completed section — verified
   against git history (`8a017e62`/`84cbd519`/`b26d1d00`/`a700c44c`, plus
   the frontend enforcement half `f41180af` 2026-07-08) and fixed. #48's
   claim that PyPI Trusted Publisher registration + first tagged publish
   were still open was stale — both were done 2026-07-12; only the
   fresh-machine acceptance run remains. Both "still to decide" items (CI
   golden-test host, Apache-2.0 copyright line) were already resolved in
   practice — the copyright line has been in `NOTICE` since the first
   commit, never a placeholder — moved to Resolved decisions. #10/#12/#15/
   #47/#49/#50 verified still genuinely open/blocked/owner-gated.
2. **`RSM_CUTS_PLAN.md` folded up and archived.** Its build phase completed
   2026-08-09 but the header was never refreshed after items #11–14 closed
   same day, leaving only item #25 (component-local sector ROI state) open
   — ≤3 open items on a finished campaign, so #25 folded up into
   `MAIN_PLAN.md` Tier 3 #41 with provenance, #11 (owner-skipped) folded
   into MAIN_PLAN's Deferrals, and the plan archived. `GOTO_PLAN.md` and
   `PRIMARY_SOFTWARE_AUDIT_PLAN.md` were also evaluated and **rejected**
   for fold-up: GOTO_PLAN reads as the initiative's standing mission doc
   (its Tier 3 is deliberately empty pending the Q4/Q8/Q9 gates, and Q9 is
   duplicate-tracked as PRIMARY's own Gate A item); PRIMARY_SOFTWARE_AUDIT
   has 188 open checklist items across five acceptance gates — nowhere
   near residue.
3. **This file reconciled against both plan edits** (below) plus a stray
   pre-existing drift catch: `RSM_CUTS_PLAN #11`'s Owner-actions row and
   the `PORT_PLAN #1` Apache-2.0 owner-gate row (also stale in MAIN_PLAN's
   own owner-gates table, fixed there too) both removed as resolved/moot
   rather than pending. `TEST_DETERMINISM_PLAN.md` (created 2026-08-09,
   absorbed two items from RSM_CUTS_PLAN) added to the dashboard — it was
   never added when created.

Prior (nineteenth pass, 2026-08-09). `plans/RSM_CUTS_PLAN.md`
(sector/annulus, azimuthal-chi, and box-ROI cuts for 3-axis XRD reciprocal-
space maps) is registered in the plan tree below for the first time — it
was built and merged item-by-item across several sessions without ever
being added to the dashboard. Items 1–9, 16–21, 23 are ALL shipped; item 10
(realdata HTTP smoke test against the real corpus + physics docs + this
bookkeeping pass) is the plan's last build-phase item and is CLOSED this
pass, struck in the plan's own Completed section. Three rows added below:
**#11** (owner-gated MATLAB golden-parity freeze for `sector_profile` vs
`extract2DArcIntegral.m`, needs a local MATLAB run) joins Owner actions;
**#12–14** (Tier 3: draggable sector wedge, named-ROI `.dwk` persistence,
`lib/api.ts` wrapper migration — none scheduled, each has its own revisit
condition) joins Deliberate deferrals; **#22** (an intermittent
`useFigureBuilder` F2.4b vitest flake the plan's own post-merge gate
surfaced — NOT caused by this plan's work, still unbooked anywhere) joins
Actionable dev work. A second MATLAB defect was found while closing item
10: `+fitting/rsmStrain.m` (see `PORT_CHECKLIST.md`'s RSM row, "MATLAB bug
#6") has the same unguarded-near-degenerate-Qx defect the Python port's
item 23 already fixed on its own side; reported only, per sibling-repo-
first — `Quantized_matlab` was not touched. (Note, 2026-08-10: #11 and
#12–14 both closed the same day this paragraph describes and are now
folded up/archived per the twentieth-pass note above — this paragraph is
kept for history, not current state.)

Prior (eighteenth pass, 2026-08-05). Two stale cells fixed
against the plans and git: the PRIMARY row still listed the P3.4
zoom-refetch residual as "actionable now" although it shipped 2026-08-01
(`232cf4f`, booked `cb8e9d2` — the 17th-pass header already said so; the
row cell was missed), and the FIGURE row still read "F0 first" although
**F0 and F1 are fully complete** and 2026-08-02 shipped seven bounded F2
slices (PRs #110–#115 line: canonical Publication Preview session,
legacy-figure promotion, Graph Builder detached preview, property/context-
menu/readiness slices) plus F4.2a. The actionable table below is refilled
with the figure campaign — F2 broader parity, F3 PageDocument, F4
recipes — which has been the live dev queue since it was booked.
`git branch --no-merged main` is clean. Also this pass (unbooked drive-by,
owner report 2026-08-05): the **launch identity fix** `d37ac38` — both
quantized and fermiviewer answered /api/health with identical
`{"status": "ok"}` payloads on the shared default port 8000, so every
reuse-if-healthy launcher probe (Tauri shell, `qz --desktop`) could adopt
a running fermiviewer and render the EM app inside a Quantized window
(the owner saw fermiviewer's "Open a microscopy dataset" screen as
quantized's opening screen). Health now carries `app: quantized` and all
probes require it; mirror fix landed in fermiviewer (`9db61cf`). A
graceful-coexistence follow-up (Tauri shell falls back to an ephemeral
port instead of a 60 s timeout dialog when the sibling holds 8000) is in
flight this session. Same day, a scripting/API design pass shipped two
MAIN items: **#40 the Origin/Host CSRF+DNS-rebinding request guard**
(`4016ed5` — quantized had CORS but no Host/Origin check, unlike sibling
fermiviewer; a pre-existing gap the scoping surfaced and closed same-day,
ahead of being booked) and **#39 `quantized.client` slice 1** (a network
client — `pip install quantized[client]` — for driving an already-running
`qz` server the way the SPA does: import/corrections/fit/DREAM-via-job-
queue, with a mandatory identity handshake so a script can't silently
adopt the sibling fermiviewer the way #40 closes for browser requests).
Neither needed an actionable-table row (shipped same session); the one
residual — deciding the in-app scripting console's design (DSL vs. a real
Python kernel) — is the new owner-gate row below.

Prior (seventeenth pass, 2026-08-01). ChatGPT-Sol's v0.14.0
figure-authoring audit is booked as active child plan
`FIGURE_AUTHORING_WORKFLOW_PLAN.md`: Stage is the rich internal editor, while
Figure Builder is currently a detached/reduced publication surface and Figure
Page is ephemeral. F0 terminology/create-vs-apply/loss warnings are the first
bounded slices; the FigureDocument/PageDocument migrations remain open. Prior
same day: **PLOT_WORKFLOW is
COMPLETE and ARCHIVED** — #4 batch overlay offer (`f367eb6`, first
generic toast action button) and #5 per-technique view memory
(`97e3a3b`, label-rekeyed, `.dwk`-persisted) shipped; #6's interface
contract folded up into PRIMARY P1.3. All four of the owner's
2026-07-31 import→plot design decisions are live within ~24 h of the
design session. Also this pass: ROBUSTNESS #4/#5 shipped (Haiku agent +
orchestrator hardening), #7 census done (one real gap → `tools/` size
guard `c70b895`; seven recorded LEAVEs), P3.4 zoom-refetch shipped
(decimation ship complete). Final-tree gate: backend 3,471 / frontend
5,209 across 361 files / build 904.2 kB (15.0 kB headroom) / lint 0
errors. Later the same day, **ROBUSTNESS
completed and ARCHIVED**: #6 recurring vuln sweep SHIPPED (`9b7e91d` —
weekly tokenless OSV scan of all three lockfiles, red/green
plant-verified in live Actions runs), #9 SHIPPED (`a56a726` — the
malformed-dataset sweep enumerates routes from the OpenAPI schema, 3→18
swept), #10 pre-commit hooks DECIDED NO (reopen condition recorded),
and owner-parked #8 folded up to MAIN Owner gates. **Remaining
actionable dev work: NONE** — everything open is owner-, sequencing-,
or evidence-gated.

Prior (fifteenth pass, 2026-07-31). **The four-agent queue
sweep SHIPPED and the plot-workflow design is SET.** Four parallel worktree
agents, zero merge conflicts, one merged-tree gate (backend 3,422 / frontend
suite + build + lint green, eager 898.4 kB): P3.4 server-side payload
decimation (147.5→3.49 MB @1M×7, ~93×; overlay/error-bar paths stay
full-res; zoom-refetch residual booked as a new row), P2.8 regrid
gridded-input fast path (37→1.24 s @1M, scattered path byte-identical),
ROBUSTNESS Tier 1 (#1 second Node CI lane, #2 `node-version-file` single
source + engines ≥22, #3 streamed uploads with a 512 MiB evidence-based cap
→ 413), and the JMP residual wave (J8 UI → J8/J10/J3/J7 ALL fully closed;
Dixon table verified correct, unchanged). Every census-independent JMP
register item is now shipped. Same session, the owner set the import→plot
workflow design (4 structured decisions): new sub-plan
`plans/PLOT_WORKFLOW_PLAN.md` — technique tags, silent standard-plot
defaults, batch overlay offer, per-technique view memory; explicitly NOT
Gate-A-sequenced. Its Tier 1 refills the actionable table below.

Prior (fourteenth pass, same day). **Both export-dialog
defects CLOSED** — a `git branch --no-merged main` check found their fix
COMPLETE but UNMERGED on an orphaned worktree branch (`29ad044`, authored
2026-07-26, the night the defects were booked; the spawning session ended
before merging). Adversarially re-verified against current main, gated
(lint / 5,076 vitest / build + ratchet), merged. Row removed below;
outcome in the PRIMARY plan's Completed section. The no-merged check is
now part of every reconcile pass.

Prior (thirteenth pass, 2026-07-29). **JMP #14's
module-size follow-ups SHIPPED** — `routes/export_figures.py` 493→323
(new `export_statplots.py` sibling), `lib/api.ts` 2,282→1,895
(`lib/api/http.ts` + `lib/api/stats.ts`, re-exported so no consumer
moved), `useDistribution.ts` 583→492 (`useDistributionByLevels.ts`).
The row is removed below per the archival rule. The real finding was
the missing guard, not the three files: non-store `.ts` had neither a
ceiling nor pins, so a new `MODULE_PINS` ratchet in
`architecture.test.ts` now covers it (both branches verified by
planting violations). Same pass, a second defect found and FIXED: the
frontend suite failed **176 tests on a clean checkout** under Homebrew's
Node 26 — Node 20+ ships its own `localStorage` global whose accessor
shadows jsdom's and returns undefined without `--localstorage-file`, so
every persistence test died on a message naming neither Node nor the
flag. CI runs Node 22 and could not see it. `src/test/setup.ts` now
installs a real jsdom Storage when the global is missing (suite:
**348 files / 5,055 tests green on Node 26**); PR #93's `.nvmrc` Node-22
pin was merged alongside it as belt-and-braces, not as the fix. Open
question for the owner, from #93's own description: `fermiviewer` pins
Node with **Volta** — standardizing both repos on one mechanism would
drop the second.

Prior (twelfth pass, 2026-07-28). **The mission now
includes JMP** (owner directive): `plans/JMP_GAP_PLAN.md` is a new
MAIN sub-plan holding the code-grounded JMP gap register (J1–J17).
New actionable rows below (census-independent Tier 1 backend/UI halves);
new owner row (Gate J usage census + JMP switch trial); GOTO's
stats-platform non-goal superseded and PRIMARY P2.6's demand clause
satisfied, both annotated in place.

Prior (eleventh pass, 2026-07-27). **The final measurement
wave is DONE** (`2ea1f9a`) — every locally-measurable P0.4 case is now
measured; the TTFP anomaly is resolved (harness pins the focused window;
4–13 ms deterministic). It surfaced two defects (export-dialog SVG hang;
missing vector-copy menu item) and the map-regrid mechanism (full-input
Delaunay per regrid, 37 s @1M — P2.8's profile requirement satisfied),
all booked as actionable rows below alongside the payload-decimation
queue head. Earlier same pass: the window-mount "divergence" fix
(`89499cc` — render-phase memoization; window open 6.1→3.8 s).

Prior (tenth pass, same day). **The feedback/cancel tails
SHIPPED** (`9e2e476`: job-queued model scan with progress + cooperative
cancel — the queue's second producer; per-peak `fitEach` progress +
cancel; ReportPanel format labels) — the P0.4 ">500 ms feedback/cancel"
acceptance box is CLOSED. The window-mount divergence fix is in flight
(its agent is A/B-measuring); it remains the one actionable row until its
result lands.

Prior (ninth pass, 2026-07-26). **Slice 4 + the P4.1 lazy
boundary SHIPPED in parallel** (`65e3670` staged window hydration:
time-to-first-paint on a 188 MB restore 906→106 ms, freeze −24 %;
`95bf0b2` CalcOnlyApp dynamic import: eager 948.4→881.2 kB, budget
ratcheted DOWN to 919.2 kB, 38 kB headroom restored). The freeze target
was missed for a NAMED reason now at the queue head: a window on the 1M
dataset mounts in ~6 s while the same data's stage frame takes 874 ms —
that divergence is the one actionable row. PR #90 (tray icon + README
branding, ChatGPT) was adversarially reviewed, PyPI-image defect fixed,
and squash-merged (`c76cdee`).

Prior same day (eighth pass). **P3.4 slices 1–3 ALL
SHIPPED** (`3c3ccee` pendingOps + universal async-command signal;
`08c6a5b` cancellable import + double-import guard, live-verified at 1M
rows; `481e0ea` workspace-open busy state + worker parse). Slice 3's
instrumentation CORRECTED the freeze attribution — parse is ~0.5 s, the
real ~5–6 s is React render/window-mount, now booked as **slice 4** (the
one actionable row). The owner's branding drop (icons/favicon/brand
source) was adversarially reviewed and merged (`8fad871`). Eager-bundle
headroom is down to **0.8 kB** — P4.1's lazy-boundary item is imminent
and gates any new eager UI.

Prior same day (seventh pass). **The large
derived-`.dwk`/1M-worksheet measurement is DONE** (`be40a69`): worksheet
virtualization and autosave hold at 1M-row scale (bounded DOM, 51 ms
scroll p95, a 188 MB IndexedDB write succeeds), and the reopen path
freezes the renderer **5.8 s** in synchronous `JSON.parse` — P3.4 slice 3
is upgraded from conditional to confirmed. Every locally-measurable P0.4
case is now measured; P0.4's remaining opens are browser-side big maps,
UI copy/export at 1M, P1.1-blocked offline transitions, and the owner's
real-GPU zoom check. The actionable queue is P3.4 slices 1–3.

Prior same day (sixth pass — executing the fifth pass's
queue). **`_detect_layout` SHIPPED** (`9f12216`: lazy + chunk-vectorized
scoring, 1M-row import ~7→4.72 s, 36 differential tests). **The >500 ms
feedback/cancel audit is DONE and the criterion is NOT met** — the job
queue has one producer (DREAM fit, the only op with progress + cancel),
zero `AbortController` anywhere; ranked gaps are now P3.4 slices 1–3 in
the actionable table (the audit satisfies P3.4's Gate E evidence rule).
The large derived-`.dwk`/1M-worksheet measurement is in flight. CLAUDE.md's
"WebSocket job queue" description was corrected (poll-based; single
producer).

Prior same day (fifth pass, ChatGPT-Sol status audit after
v0.12.0). The performance sprint is real and green, but "all work that does
not require the owner is implemented" is false. The immediate owner-free P0.4
queue has three rows: `_detect_layout` scoring, a large derived-workspace
measurement, and the >500 ms progress/cancel audit. P1.1-P1.7 and later
P2/P3/P4 engineering are incomplete but sequencing-gated; they are not owner
actions and must not be described as shipped. This dashboard now distinguishes
**actionable now**, **sequencing-gated**, and **owner/evidence-gated** work.

Prior same day (fourth pass). **The viewport-rebuild fix SHIPPED**
(`bcbfb2e`: committed view limits apply via `u.setScale`/no-op instead of
tearing down the uPlot instance; autoscale transitions still rebuild by
design). Zoom p95: F3 **86 ms — meets the 100 ms target**; F1
238→**112 ms** under headless software rendering, with the last 12 ms
deliberately NOT booked pending a real-GPU re-measure.

Prior same day (third pass). **Both P0.4
follow-ups SHIPPED** (`244551c` window-aware plot decimation, default-on,
7M→~82k points fed to uPlot; `51af22d` bounded sniffer reads 63→0.5 ms +
vectorized column conversion, import peak 1,117→869 MB). The <100 ms zoom
target is NOT yet met (259→238 ms): each fix exposed and root-caused the
next term, both code-verified and re-booked below — the PlotViewport
teardown on committed zoom, and `_detect_layout`'s per-cell scoring.
Numbers in `docs/performance_envelope.md` §Follow-up run.

Prior same day: **P0.4's core envelope SHIPPED** (`5a2ce6e` backend + `5c938b9` frontend harnesses + first
dated run; synthesis in `docs/performance_envelope.md`). The measurement row
below is replaced by the two evidence-backed follow-ups it produced: the
interactive plot path has NO point reduction (78 MB JSON payload and zoom
p95 259 ms at 1M×7 — pan meets <100 ms everywhere), and CSV import costs 16×
file size in peak memory with whole-file sniffer reads in front. Persistence
measured cheap at 50-dataset scale (P1.2's container question: not required
there). P0.4 stays open only for named residuals (worksheet grid @1M, big
`.dwk`, browser maps, offline transitions — last one blocked on P1.1).

Prior same day: P0.3's dev half SHIPPED (`9d4ce6d`:
`tools/baselines/` deterministic generator, 9 matrix-validated fixtures,
`docs/timed_workflow_baselines.md` protocol + results template); its residue —
the first dated timed runs — needs the owner's hands and moved to Owner
actions. **P0.4 is now unblocked** (its P0.3-fixtures dependency shipped; the
`--large` generator produces the 1M-row/large-map/dense-multiseries set on
demand). The grouped-factors fixture probe produced concrete P1.4 evidence
(text columns cannot enter as import data: silent all-NaN time axis or a hard
`ValueError`, depending on column order) — recorded under P1.4 in the plan.

Prior: 2026-07-25 (late — standing-issues sweep). P4.1 (lint
restore) and P4.2's npm-ci reproducibility item SHIPPED (PRs #88/#87);
PORT_PLAN #54's four SPC/JCAMP defects ALL fixed same-day they were booked
(PR #89) — including the silent m_xyxy data loss; the glib Dependabot alert
was DISMISSED as tolerable risk (Linux-only transitive dep, fix blocked on
Tauri adopting gtk-rs 0.20; dated rationale on the alert). Rows removed per
the archival rule; outcomes live in the plans' Completed/struck entries.

Prior: 2026-07-25 (fresh primary-software readiness audit) —
`plans/PRIMARY_SOFTWARE_AUDIT_PLAN.md` owns the new evidence-led,
multi-session campaign. Its Gate A acceptance work comes first; implementation
priorities are conditional on the resulting friction log. The prior MAIN
#30–#38 campaign is complete and is not being reopened.

Prior: 2026-07-25 — a ChatGPT-Sol follow-up audit added MAIN
#31–#38 after checking the current implementation against the owner's
OriginPro daily-driver workflows. Summarized in Actionable dev work below;
MAIN_PLAN holds the problem, goal, completion criteria and dependencies for
each. **All eight problem statements were verified against the code before
booking** — several are quoted from the implementation's own docstrings
(`recentFiles.ts` on picker-only reopen, `autosave.ts` on the ~5 MB quota,
`plotExport.plotPngBlob` on the screen-resolution grab). Two corrections were
applied during that review: #32's quota failure is NOT silent
(`useWorkspaceAutosave.ts` sets a status message — the real gap is that a
transient line is weaker than a persistent error, plus no durable generations),
and the audit's per-item Claude-model routing was dropped from both files as
stale process detail that does not belong in a plan. Earlier the same day, a
plan-TREE consolidation audited the set of plan FILES and found two that no
dashboard derived from:

- **The two orphan ChatGPT-"Sol" audit docs were absorbed and DELETED**
  (`SOL_FEATURE_GUI_INTERACTION_AUDIT.md`, 924 lines / 257 permanently-unchecked
  boxes; `SOL_ORIGINPRO_REPLACEMENT_AUDIT.md`, 261 lines). Neither declared a
  `**Parent:**`, neither appeared in the plans dashboard below, and
  `GUI_INTERACTION_PLAN.md` had to carry a standing disclaimer that the raw
  audit's unchecked boxes were *not* current status. That is the
  plan-consolidation rule's warning sign verbatim. Full text stays in git
  history @ `e4f6590`.
- **Absorption was verified against the code before deleting, not assumed.** Of
  the findings the audit itself still listed as open: the pipeline
  `executeSteps` fit-step channel residual is **shipped** (it replays a typed
  per-step spec via `fitSpecFromStepParams`/`fitDataForSpec` with a legacy
  fallback — exactly the prescribed fix), and the baseline residual is **shipped**
  behind the GUI #5 gate resolution. The Origin-migration and owner-decision
  findings were already tracked as gates or blocked rows below.
- **Two findings were booked NOWHERE and became MAIN #29 and #30** — the
  frontend bundle (measured today at **1,120.96 kB** in one chunk, up from ~969 kB
  at audit time) and the fit-recipe residual fields.
- **#29 SHIPPED the same day** — eager JS **1,120,960 → 932,219 B (−16.8%)** by
  lazy-loading the 25 flag-gated workshop panels out of `AppOverlays.tsx`, plus a
  `check-bundle-size.mjs` ratchet wired into `npm run build` that budgets *eager*
  JS (entry + modulepreloads = what the browser fetches before first paint) and
  fails BOTH over budget and well under it. Both branches were verified by
  planting violations. #30 remains the one open dev row.

Prior: 2026-07-24 — a FULL reconciliation pass, prompted by
finding that several rows below had gone stale against the plans they derive
from. What changed:

- **ORIGIN #54's generalized page/layer MODEL is COMPLETE.** Pass B (the y2
  singleton) shipped `50b4c9c`, joining A + C. One pure `lib/axisspec.ts`
  now owns the y2 representation and derivation; the pass surfaced a real
  screen-vs-export divergence (the spatial page export omitted `y2_fmt`
  entirely, so a non-default Y tick format formatted the primary axis only).
  Corpus swept both ways: identical, zero regressions. #54's only remaining
  sub-item is the specimen-gated >2-Y-axes rendering, which is evidence-
  blocked, not actionable — it has moved to the blocked table.
- **Security: 13 of 14 Dependabot alerts CLOSED** (`c63f7af`) — pillow
  12.2.0→12.3.0 (10 high + 3 medium) and setuptools 82.0.1→83.0.0. Only the
  upstream-blocked `glib` alert remains. All ten open Dependabot PRs were
  applied in that one commit, plus TypeScript 5.9.3→7.0.2 (`f398ac9`).
- **Four owner gates were already answered and are struck below** — GOTO Q6
  (worksheet reshape) and Q7 (date-time axes) were DECIDED YES and SHIPPED
  on 2026-07-19; GUI #1 (undo scopes) and #5 (baseline framing) were RESOLVED
  the same day during the Codex-stack review; GUI #2 (Plot Objects tree
  scope) was delivered by PR #66, so its gate is moot.
- **GUI #17 is fully complete** — the three items this file still listed as
  remaining (split buttons, the cross-menu ownership move, first-run
  interaction hints) are all struck in the plan.
- **v0.11.1 is the version in `pyproject.toml`** (v0.10.0 in the old note
  below was two releases stale).

Prior: 2026-07-21, after the three index-staleness follow-ups
booked 2026-07-19 ALL shipped (background-window view remap, spec re-key by
label, corrections overlay-clear — see the section below), plus a fourth
`reimportDataset` view-scoped clear found and fixed while working the first.
Prior: 2026-07-19, after ORIGIN_FILE_DECODE #54's page/layer
model passes A + C shipped (composition discriminated union replacing the three
parallel panel arrays, then PlotSpec's reserved `page` block filled). Prior context:
2026-07-18, after the six-PR Origin visual-import stack
merged and received an independent tip verification (frontend 3,759 + build,
18/18 Playwright, full corpus baseline-identical). The last full regeneration
was 2026-07-17, at the end of the autonomous GUI_INTERACTION campaign (11
merges; CI + CodeQL + live E2E all green): the
entire no-blocker actionable list was worked — #3, #7, #9, #10, #13, #14
CLOSED in full; #8, #11, #15 CORE shipped with residuals re-dashboarded
below; plus the ORIGIN_FILE_DECODE #54 spatial page-coordinate export
residual and an `appCommands.ts` decomposition (684→36, per-domain
`commands/*` modules, pin 684→56). Verified on the final merged tree:
frontend 3736 unit + 18 Playwright e2e + build green; backend 2906 + ruff +
mypy green. What remains actionable = the #8/#11/#15 residual rows
(#12 CLOSED 2026-07-18, see the plan's Completed section),
Tier 3 larger bets, and #54's explicit page/layer architecture residual.
Origin graphic objects (#53) are evidence-gated, not routine implementation.
The #55 owner screenshot-review
gate is unchanged (62 paired screenshots, 0/353 reviewed). v0.10.0 is the
current release. Prior context: GUI_INTERACTION adopted 2026-07-12 from the
ChatGPT-Sol audit; MAIN holds only owner gates + deferrals; the
fresh-machine PyPI acceptance run is still open.)
