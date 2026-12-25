// Bundle size ratchet (MAIN_PLAN #29) — the frontend arm of the repo's
// size-ratchet discipline, applied to build output instead of source lines.
//
// WHAT IT MEASURES: the *eager* JavaScript — the entry module plus every
// `modulepreload` chunk Vite emits for it. That is exactly what the browser
// must download and parse before it can paint, so it is the number a user
// feels on launch. It is a better budget than Vite's built-in warning, which
// only looks at the single largest chunk and therefore says nothing about how
// many chunks load eagerly.
//
// WHY A RATCHET, NOT A CAP: the pin only ever moves DOWN. Going over fails the
// build; dropping well under ALSO fails, demanding the pin be lowered, because
// an unlocked gain is one feature away from being spent. That is the same rule
// the MATLAB GUI line-count ratchets and the Python 500-line ceiling enforce —
// if you find yourself raising the pin to go green, that is the ratchet working.
//
// Runs as part of `npm run build`, so CI enforces it with no extra wiring.
//
// THE ALLOWED REVIEW PROCESS FOR CHANGING THE PIN (both directions), made
// explicit here per R8's own review comment — every history entry below
// already follows it, this just states the rule the entries demonstrate:
//   1. MEASURE first. Run `npm run build` and read this script's own
//      per-chunk printout before touching the pin — never guess a delta.
//   2. A pin RAISE is the last resort, only for measured, irreducible eager
//      logic (new store/session-lifecycle code with no lazy-able panel or
//      module behind it), and is capped at the MINIMAL honest margin:
//      `measured + 1,024` (roughly a kB of rounding room), never the 40 kB
//      `SLACK` constant below — that constant guards the LOWER bound only.
//      Write the justification inline in the history entry (what grew, why
//      it can't be deferred) before raising.
//   3. A pin LOWER happens two ways: this script's own `total <
//      EAGER_JS_BUDGET - SLACK` check FAILS the build once a real reduction
//      opens more than 40 kB of headroom (forcing the lock-in), or a
//      deliberate diet pass lowers it directly to `measured + 1,024` right
//      after landing the reduction, so the gain is never left sitting as
//      spendable slack for the next unrelated feature.
//   4. Either direction: leave a dated entry below naming what moved (or
//      was added) and the exact measured before/after byte counts — never
//      a bare number change with no comment, and never a raise "to make CI
//      green" without having tried a lazy split first.

import { readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Eager JS budget in bytes: entry + modulepreloads.
 *
 *  2026-12-24 (bundle diet slice 44, `plans/BUNDLE_HEADROOM.md`) - pin
 *  LOWERED 820,862 -> 816,042. Six modules that nothing at startup reads were
 *  written into the startup chunk; `vite.config.ts` now says they are
 *  side-effect free. Measured 818,580 -> 811,087 B (`npm ci`-fresh), and
 *  812,401 B with the Action bar merged (its raise is taken back). The pin
 *  is the earlier value, not `measured + 1,024`: the room is for the branches
 *  waiting to merge.
 *
 *  2026-12-24 (bundle diet slice 43, `plans/BUNDLE_HEADROOM.md`) - pin LOWERED
 *  817,905 -> 816,042, back to where it stood before the raise below. The
 *  reader of stored axis formats (`lib/axisFormatRead.ts`) and the page-label
 *  mover load on demand now: menu engine + quick wins + desktop-save repair
 *  measure 813,578 B, 2,464 B under the pin.
 *
 *  2026-12-24 (stacked merge of the GUI menu engine and the quick-wins batch) -
 *  pin RAISED 816,042 -> 817,905 (`measured + 1,024`). Each branch fit alone;
 *  together they measure 816,881 B (menu engine alone: 815,974 B, +907 B for
 *  the quick wins). The 907 B is many small synchronous pieces, none with a
 *  panel or module behind it to defer: the delete-with-Undo notices in four
 *  store slices (`store/deleteNotice.ts` already loads the toast code on
 *  demand), the "Downloaded <file>" and export-failure toasts in
 *  `lib/download.ts` / `lib/plotExport.ts`, and the About command and its
 *  open flag. The dialog, diagnostics and paste bodies are already lazy.
 *
 *  2026-10-02 (bundle diet slice 20, `plans/BUNDLE_HEADROOM.md`) - pin
 *  LOWERED 847,002 -> 844,997 (`measured + 1,000`). Batches 22-25 had taken
 *  the tree 221 B OVER the pin. Five halves of eager modules that only lazy
 *  modules call moved out, each imported by its own path; no `import()` was
 *  added. Exact bytes, `npm ci`-fresh, `.vite` wiped before each build:
 *    `7554f4c1` (parent)                                847,223
 *    + facet/break panel domains -> `lib/facetDomains`  846,759  (-464)
 *    + bar matrix + geometry -> `lib/barMatrix`         846,031  (-728)
 *    + page geometry -> `lib/pageGeometry`              845,455  (-576)
 *    + saved-ROI `.dwk` codec -> `store/roisCodec`      844,396  (-1,059)
 *    + gadget chip text -> `lib/quickfitChip`           843,997  (-399)
 *  Net: -3,226 B, leaving 1,000 B of headroom.
 *
 *  2026-10-01 (bundle diet slice 19, `plans/BUNDLE_HEADROOM.md`) - pin
 *  LOWERED 848,245 -> 847,002 (`measured + 1,000`). Batch 24 had taken the
 *  tree 559 B OVER the pin. The five ROI-gadget region computes
 *  (`store/gadgetRun.ts`) now load on the first debounced compute, taking
 *  `lib/differentiate.ts` and `lib/api/statsDescriptive.ts` with them.
 *  Exact bytes, `npm ci`-fresh, `.vite` wiped before each build:
 *    `1d88745f` (parent)                                848,804
 *    + ROI-gadget computes behind `import()`            846,002  (-2,802)
 *  Net: -2,802 B, leaving 1,000 B of headroom.
 *
 *  2026-10-01 (bundle diet slice 18, `plans/BUNDLE_HEADROOM.md`) - pin
 *  LOWERED 854,029 -> 848,245, by exactly the measured saving, so the
 *  headroom left on this tree (931 B) is unchanged. The Origin-figure apply
 *  body (`store/originApplyRun.ts`) now arrives with the apply libraries
 *  the action already loaded on demand, taking two lazy-only halves with
 *  it (`lib/originOverlayFigure.ts`, `lib/originCurveText.ts`).
 *  Exact bytes, `npm ci`-fresh, `.vite` wiped before each build:
 *    `26110411` (parent)                                853,098
 *    + apply body rides the apply-libs load             849,838  (-3,260)
 *    + figure overlay half of `lib/originOverlay.ts`    848,113  (-1,725)
 *    + curve style/legend half of `lib/originFigures`   847,314  (-799)
 *  Net: -5,784 B.
 *
 *  2026-10-01 (bundle diet slice 17, `plans/BUNDLE_HEADROOM.md`) - pin
 *  LOWERED 858,608 -> 854,029, by exactly the measured saving, so the
 *  headroom left on this tree (1,724 B) is unchanged. Three async load
 *  seams, all behind user actions: the open-workspace replace half
 *  (`lib/openWorkspaceReplace.ts`), the workbook Paste/Duplicate bodies
 *  (`store/workbookTransferRun.ts`) and the project-lock command bodies
 *  (`commands/projectLockRun.ts`).
 *  Exact bytes, `npm ci`-fresh, `.vite` wiped before each build:
 *    `482f4569` (parent)                                856,884
 *    + open-workspace replace half                      854,621  (-2,263)
 *    + Paste/Duplicate bodies                           852,954  (-1,667)
 *    + Take Over Editing / Open as Copy bodies          852,305  (-649)
 *  Net: -4,579 B.
 *
 *  2026-10-01 (bundle diet slice 16, `plans/BUNDLE_HEADROOM.md`) - pin
 *  LOWERED 863,207 -> 858,608, by exactly the measured saving, so the
 *  headroom left on this tree (3,954 B) is unchanged. Two async load seams
 *  (the append-import body, the Separate plan builder) and three more
 *  re-exported lazy halves (`lib/recodeMappings.ts`,
 *  `lib/rowSidecarsConcat.ts`, `lib/datafilterSanitize.ts`).
 *  Exact bytes, `npm ci`-fresh, `.vite` wiped before each build:
 *    `97932150` (parent)                                859,253
 *    + append-import body seam                          858,283  (-970)
 *    + Separate plan-builder seam                       856,870  (-1,413)
 *    + recode and row-sidecar lazy halves               855,209  (-1,661)
 *    + datafilter sanitize half                         854,654  (-555)
 *  Net: -4,599 B.
 *
 *  2026-10-01 (bundle diet slice 15, `plans/BUNDLE_HEADROOM.md`) - pin
 *  LOWERED 866,358 -> 863,207, by exactly the measured saving, so the
 *  headroom slices 10-14 banked is unchanged (9,932 B on this tree). Three
 *  lazy-only halves moved verbatim behind `export *` re-exports
 *  (`lib/foldertreeQueries.ts`, `lib/desktopSaveBridge.ts`,
 *  `lib/clipboardExtras.ts`); no importer, call or timing changed.
 *  Exact bytes, `npm ci`-fresh, `.vite` wiped before each build:
 *    `06a1a9ca` (parent)                                856,426
 *    + foldertree lazy half                             854,602  (-1,824)
 *    + desktopBridge save half, clipboard extras        853,275  (-1,327)
 *  Net: -3,151 B.
 *
 *  2026-09-25 (bundle diet slice 9, `plans/BUNDLE_HEADROOM.md`) - react and
 *  react-dom 19.2.8 -> 19.3.0 taken, FUNDED rather than raised; pin then
 *  LOWERED 868,308 -> 866,358 (`measured + 1,024`, rule 3's diet-pass path).
 *  Exact bytes, `npm ci`-fresh, `.vite` wiped, each reproduced twice:
 *    main `69e0741a` (react 19.2.8)                      867,524
 *    + react/react-dom 19.3.0 alone                      896,801  (+29,277)
 *    + five lazy seams (the .dwk codec, Save/Save As,
 *      re-import, Origin fallbacks, parse fallback)      865,334  (-31,467)
 *  Net against main: -2,190 B. WHY 19.3 costs 29 kB: its one production
 *  client build (`cjs/react-dom-client.production.js`, 536,016 -> 625,168 B
 *  unminified) now compiles in the features 19.3 made stable -
 *  <ViewTransition> (~35 kB of new top-level functions), Fragment refs
 *  (~29 kB), Suspense-y images (~5 kB) - behind build-time flags. There is
 *  no alternate entry, export condition or `define` that drops them (the
 *  exports map differs from 19.2.8 only in its `deno` server condition), so
 *  no supported config recovers it; see the slice's section for the diff.
 *
 *  2026-09-25, slice 8 rebased onto Group F (`55f0cac9`, PR #409) - pin
 *  868,330 -> 868,308 (`measured + 1,024`). Group F's own tree measures
 *  881,369 B (22 B under 3ccf4972's 881,391); slice 8 on top of it measures
 *  867,284 B, both reproduced after `npm ci` with `.vite` wiped. Slice 8's
 *  net is unchanged by the rebase: -14,085 B.
 *
 *  2026-09-25, slice 8 review round - pin 868,037 -> 868,330, i.e. still
 *  `measured + 1,024` on the fixed tree (867,306 B, reproduced; +293 B over
 *  867,013). The +293 B is the review's should-fix, not new scope: the
 *  first-ask key guard (`usePendingDialogGuard`) and the stores settling a
 *  replaced ask instead of dropping its promise. Net for the slice against
 *  `3ccf4972`'s 881,391 B: -14,085 B.
 *
 *  2026-09-25 (bundle diet slice 8, `plans/BUNDLE_HEADROOM.md`) - pin LOWERED
 *  881,442 -> 868,037 (`measured + 1,024`, rule 3's diet-pass path; the
 *  forced `SLACK` floor did not fire). Parent `3ccf4972` measured 881,391 B,
 *  51 B under its pin. Exact bytes out of `dist/index.html`, `npm ci`-fresh
 *  node_modules, `node_modules/.vite` wiped before EVERY build, every figure
 *  reproduced by a second identical build:
 *    3ccf4972 (parent)                                   881,391
 *    + preload-list pruning (scripts/preloadPrune.mjs)   870,673  (-10,718)
 *    + lazy ConfirmDialog/ParamDialog bodies             867,013  ( -3,660)
 *  Measured alone against the parent the dialog seam is only -370 B (881,021):
 *  without the pruning, each new `import()` carried a ~50-entry preload list
 *  naming chunks that were already loaded -- the "chunk-boundary tax" this
 *  file's history and slices 3-5 kept paying (18.4 kB of the entry chunk on
 *  the parent was such lists). The pruning is not a seam: it removes, at
 *  build time, preload hints for chunks certainly loaded before the
 *  importing code can run (the host chunk's own static closure and the HTML
 *  entry's), which the preload helper already skipped at runtime, so no
 *  fetch, order or error path changes. The dialog seam includes +300 B for
 *  mounting each body only once its chunk has loaded (`useRegionLoaded`):
 *  mounted straight into a suspending boundary it measured 300 B smaller but
 *  opened 250-280 ms late the first time (React's retry throttle). The
 *  1,024 B margin is the headroom the queued bounded-clipboard-transfer work
 *  is expected to spend.
 *
 *  2026-09-20 - pin RAISED 876,469 -> 878,182 for batch 9. This is rule 2's
 *  last resort and the try-a-lazy-split-first requirement was met the hard
 *  way: bundle diet slice 7 was built to fund this batch, recovered 3,603 B
 *  by deferring window chrome, and was then REVERTED because CI proved the
 *  premise wrong - e2e's group-facet-journey right-clicks a window titlebar
 *  and timed out waiting for "Close Window", because windowMenu.ts had gone
 *  lazy with WindowTitleButtons. A titlebar menu is immediately interactive,
 *  not furniture. An earlier cut of the same slice deferred PlotWindowFrame's
 *  children including <PlotStage/> and would have blanked the plot on every
 *  multi-window path. Both granularities failed, so there is no lazy split
 *  left to try here.
 *
 *  Measured after `npm ci` with the vite cache cleared: 877,158 B, so the
 *  capped margin is 877,158 + 1,024 = 878,182. Never the 40 kB SLACK.
 *
 *  WHAT GREW, and why none of it can be deferred:
 *    UX-003 boundaries   +682 B - an error boundary for the 30 lazy() seams.
 *                                 Making it lazy is incoherent: it would have
 *                                 to load before it could catch a load
 *                                 failure.
 *    BUG-019 projection  +263 B - a store-layer capture projection. Store
 *                                 code runs on every dataset switch and
 *                                 every save; there is no panel behind it.
 *    UX-004 node icons   +439 B - one shared kind->glyph map read by every
 *                                 Library row on first paint.
 *
 *  All three are the "measured, irreducible eager logic with no lazy-able
 *  panel behind it" this rule reserves a raise for. The ratchet still only
 *  moves down from here: the next diet slice should take it back, and
 *  plans/BUNDLE_HEADROOM.md records what slice 7 established about which
 *  seams are NOT available (the window-frame family is disqualified; and
 *  lib/plotRecipeIO.ts is measured-rejected at a 474 B ceiling).
 *  [Corrected 2026-09-25, slice 8: when this was written that record existed
 *  only on slice 7's unmerged branch (`b51f0c53`), not on main; slice 8
 *  added a "Slice 7" section to the plan so the pointer above now resolves.]
 *
 *   *  2026-09-19 (bundle diet slice 6, `plans/BUNDLE_HEADROOM.md`) — pin LOWERED
 *  920,400 -> 876,469. The PRIOR PIN was 920,400; 888,562 below is the
 *  PARENT COMMIT's measured eager bytes, a different quantity (an earlier
 *  draft of this entry wrongly wrote 888,562 as "the pin" — corrected after
 *  adversarial review). This was not a discretionary "diet pass" lower under
 *  rule 3's minimal-margin path: rule 2's own forced check
 *  (`total < EAGER_JS_BUDGET - SLACK`) ALREADY FAILED against the unmoved
 *  920,400 pin before this entry touched it — re-run unmodified against
 *  this commit's `dist/`: `FAIL — eager JS is 854.9 kB, well under the
 *  898.8 kB budget. Lower EAGER_JS_BUDGET … to 915428 to lock the gain in.`
 *  This slice's own chosen 876,469 is lower than that forced-check floor
 *  of 915,428 — stricter than the script's own minimum demand, per the
 *  `measured + 1,024` convention applied on top of THIS slice's own
 *  reduction rather than the floor the unmoved pin alone would have forced.
 *
 *  Ranked ahead of bytes, per the `PlotLegend` ruling slice 5 left behind (a
 *  seam is disqualified by a perceptible artifact on a surface the user is
 *  looking at, BEFORE bytes are considered): the two seams this slice
 *  inherited banked — `PlotToolbar` (−3,644 B, `displayPayload`-gated plot
 *  chrome — a first-paint artifact on the plot itself) and `CommandPalette`
 *  (−2,935 B, spends its fetch on the first ⌘K of a session, the same
 *  latency-sensitive class slice 4 already flagged for the right-click menu)
 *  — are both suspect under that ruling and were NOT landed. The third,
 *  `DatasetRow.tsx` behind a `LibraryFlatRows.tsx` wrapper, was not suspect:
 *  its one static edge (Library.tsx's OWN flat-list fallback body) is
 *  reached only when `query.trim() === "" && rows.length === 0` AND
 *  `shown.length > 0`, and PR C's own invariant (every dataset
 *  unconditionally yields a hierarchy worksheet node —
 *  `lib/libraryHierarchy.ts`) means `rows.length === 0` implies
 *  `datasets.length === 0`, so `shown.length > 0` can never hold at the same
 *  time — this branch is unreachable through real state today (adversarially
 *  probed, not merely traced — see the plan), so deferring it costs nothing
 *  perceptible on any path a user can actually reach.
 *
 *  Measured, `npm ci`-fresh node_modules, `.vite` wiped before each build,
 *  exact bytes out of `dist/index.html` (not this script's own rounded kB):
 *    8f79207d (real parent, `git rev-parse HEAD~1`)             888,562
 *    this commit, before the `shown.length > 0` gate (below)    875,428   (−13,134 B)
 *    this commit, as landed (with the gate)                     875,445   (+17 B over
 *                                                                          the pre-gate figure)
 *  875,445 + 1,024 = 876,469, the same minimal-raise-margin convention
 *  applied to a lower. Full vitest (682 files / 11,547 tests), `tsc -b
 *  --force`, and eslint all green post-move. See the plan for the full
 *  ranking, the per-seam rejections, and the guard verification.
 *
 *  2026-09-19 (same slice, adversarial-review round 2) — the render gate
 *  (`Library.tsx`) was `rows.length === 0` alone, so the ONE state that
 *  actually reaches it — a fresh/empty library, i.e. cold start — fetched
 *  `LibraryFlatRows`'s chunk (plus `DatasetRow`/`datasetRowMenu`/
 *  `Sparkline`) to render zero rows: a real, avoidable round trip on
 *  exactly the surface this pin's cost argument called free. Fixed by
 *  gating on `shown.length > 0` too (the same condition `HomeScreen`,
 *  one line below, already computes for free). Re-measured after the fix
 *  rather than assumed unchanged, `npm ci`-fresh, `.vite` wiped: 875,445 B
 *  (+17 B over the pre-fix 875,428 — the new check and branch are real,
 *  tiny, eager code, not a wash). Folded into the table and pin above
 *  rather than left as a separate, disagreeing entry.
 *
 *  2026-09-10 — pin RAISED 914,015 -> 915,421 for Group O-2b (the categorical
 *  level REORDER UI, JMP_GAP J1). The raise is the documented last resort and
 *  a lazy split was tried FIRST, as required; all four numbers below were
 *  measured on one `npm ci`'d node_modules, in this file's own printout:
 *    main (f5209c19)          913,951
 *    O-2b, no split           916,377   (+2,426 — over the old pin by 2,362)
 *    O-2b, panel-flag split   914,397   (+446 — over the old pin by 382)
 *    O-2b as landed           914,353   (+402 — the review round dropped a
 *                                        dead `openLabel` field from the flag
 *                                        store, worth 44 bytes, and added the
 *                                        DEFECT-B read-side resolution)
 *    new pin                  915,377   (= 914,353 + 1,024, the capped margin)
 *  THE SPLIT (recovered 1,980 bytes, the bulk of the feature's eager weight):
 *  `store/levelOrder.ts` holds the whole feature — `lib/recode.ts`'s
 *  `resolveRecodeChannel`, the draft/permutation/commit logic — and was being
 *  pulled into the ENTRY chunk by two eager importers, `AppOverlays.tsx`'s
 *  open-flag subscription and `WorksheetPane.tsx`'s context-menu entry. It now
 *  loads only from the already-lazy `LevelOrderPanel` chunk, because both of
 *  those read the new `store/levelOrderPanel.ts` instead — the
 *  `store/packProjectPanel.ts` precedent from the 2026-09-07 entry below,
 *  applied verbatim.
 *  WHAT THE REMAINING 402 BYTES ARE, and why they cannot be deferred: they are
 *  that flag store's own definition. The
 *  flag is the thing that DECIDES whether to fetch the lazy chunk, so it is
 *  eager by construction — making it lazy would require something eager to
 *  decide when to load it, which is the same byte in a different file. This is
 *  the "measured, irreducible eager logic ... with no lazy-able panel or module
 *  behind it" case rule 2 above names, and the panel behind it IS already lazy.
 *  Note the old pin sat only 64 bytes above main, so ANY new eager byte failed
 *  the gate — the ratchet did its job by forcing this measurement instead of
 *  letting a 2.4 kB version through.
 *
 *  2026-09-07 — pin UNCHANGED at 910,711; one split funds the Pack Project
 *  UI (P1.7 PR 6, sol/pack-project-ui-1). Giving the "pack-project" command
 *  its required `description` (every registered command needs one — CI's
 *  helpContent.test.ts/workshopHelp.test.ts) plus the store-owned
 *  `store/packProjectPanel.ts` open flag (replacing the earlier
 *  `globalThis.qP` runtime callback so AppOverlays.tsx never has to import
 *  `store/packProject.ts` eagerly) measured 889.8 kB locally, 0.4 kB over
 *  the pin. FIRST SPLIT ATTEMPT (measured, then discarded): moving the
 *  "Send to Origin (COM)"/"Export Origin (.ogs)"/"Export consolidated CSV"
 *  command bodies to a new lazily-`import()`ed `commands/fileCommandsLazy.ts`
 *  while ALSO re-importing their `lib/api.ts` calls from that lazy module
 *  measured as a net INCREASE (889.8 -> 890.0 kB local before the second
 *  origin/consolidated body moved, one wash short of even) — api.ts is
 *  already reachable synchronously elsewhere (store/useApp.ts's
 *  `fftSpectral`/`fitModel`/`peaksIntegrate`/`uploadFile`), so adding an
 *  async edge into a few of its OTHER exports forced Rollup to extract
 *  api.ts + its lib/http.ts dependency into a new shared chunk that — being
 *  STILL reachable synchronously — got modulepreloaded (counted eager)
 *  anyway, on top of real chunk-boundary overhead. THE SPLIT THAT WORKED
 *  (-0.8 kB local, 889.8 -> 889.0 kB): keep those three `lib/api.ts` calls
 *  imported EAGERLY in fileCommands.ts exactly as before (byte-identical
 *  reachability graph — no new async edge into api.ts) and pass them into
 *  fileCommandsLazy.ts's runners as plain function arguments; only the
 *  actual body logic (try/catch, the Origin-graph object literal, the
 *  resolveDatasets/toast calls) leaves the entry chunk. Verified in the
 *  build output: no new `api-*.js`/`http-*.js` chunk in either the entry
 *  script or the modulepreload list, only the entry chunk itself shrinking.
 *  Full vitest, tsc --noEmit, and eslint all green post-split.
 *
 *  2026-09-06 — pin UNCHANGED at 910,711; one split funds P1.7 slice 2's
 *  eager growth. Collision-safe relinking (lib/relink.ts's `pathKey`/
 *  `findCandidateCollisions`, store/relink.ts's `resolveCollision` + the
 *  commit-time collision guard) measured +1,127 B locally (889.0 -> 890.1 kB
 *  as a same-environment delta), 0.8 kB over the pin. THE SPLIT (-3.8 kB
 *  local, 890.1 -> 886.3 kB after): store/relink.ts is eager only for its
 *  `open` flag and `openPanel`/`closePanel` (store/reimport.ts,
 *  lib/openWorkspaceReplace.ts, AppOverlays), yet it statically pulled the
 *  whole relink core — lib/relink.ts, whose ONLY importers were the store
 *  and the preview builder — into the entry. The `commit()` body now lives
 *  in store/relinkCommit.ts and the row builder in store/relinkPreview.ts,
 *  both `import()`ed on the click (the folderOps precedent), which lands
 *  lib/relink.ts in a lazy chunk with them (relink / relinkPreview /
 *  relinkCommit chunks: 1.7 + 1.1 + 2.3 kB; 886.4 kB after the self-review pass). The R3 identity snapshot is
 *  still taken synchronously at the click, before the chunk is awaited.
 *
 *  2026-09-04 — pin UNCHANGED at 910,711; one split funds P3.7's eager
 *  growth. The trash capture paths (store/trash.ts estimates + dedupe,
 *  removeDatasets' permanent scrub, folderDelete's capture) are store code
 *  with no lazy-able panel behind them and measured +2,953 B locally
 *  (904,718 -> 907,671 as a same-environment delta), which took the build
 *  over the pin by ~0.5 kB. THE SPLIT (-3.5 kB local, 889.9 -> 886.4 kB,
 *  907,689 B after): `components/Library/folderOps.ts` was eager through
 *  two static edges — lib/contextActions.ts's folder actions and
 *  MultiSelectBar's Export — although every use is inside a click handler.
 *  Both now `import()` it on the click, which also drops the pipeline
 *  runner chunk (`runTemplate`) that only folderOps reached eagerly.
 *
 *  2026-08-29 — pin UNCHANGED at 910,711 after one split plus a full
 *  per-module profiling pass. CI at e276d56 measured 889.3 kB eager and
 *  printed "0.0 kB under budget" — 68 bytes of real headroom, i.e. the next
 *  byte of eager growth reds the build. This split takes that to ~2.9 kB.
 *  (Measure on CI, not locally: a drifted local node_modules built the same
 *  tree 0.7 kB larger here, enough to invert the pass/fail verdict. Local
 *  builds are only trustworthy as a DELTA between two builds in the same
 *  environment, which is how the -2,849 B below was obtained.)
 *
 *  THE SPLIT (-2,849 B, local 911,374 -> 908,525 on one environment).
 *  `SqliteQueryDialog` was the last dialog in the eager graph, held there by
 *  TWO edges, both the 2026-08-18 `askAnnotationText` pattern: (a) it
 *  self-gated on a `SHOW_SQLITE_QUERY` window listener registered in its own
 *  `useEffect`, so it had to stay mounted to hear the event; (b) less
 *  obviously, `commands/dataCommands.ts` (always eager) imported the
 *  `SHOW_SQLITE_QUERY` *constant* from the component file, which handed the
 *  whole dialog the command registry's reachability no matter how AppOverlays
 *  mounted it. Both now live in `store/sqliteQueryDialog.ts` (the
 *  `store/annotationTextDialog.ts` shape): the store owns the flag and the
 *  listener, AppOverlays registers the listener eagerly and gates a
 *  `lazyPanel()` on the flag, and the command dispatches the event without
 *  touching the render tree. The event is still heard while the chunk is
 *  unloaded — two new tests dispatch it with nothing mounted.
 *
 *  WHY THERE IS NO BIGGER SPLIT LEFT (measured, not assumed). Per-module
 *  attribution over all 36 eager chunks via their sourcemaps, 869.4 kB
 *  attributed across 391 modules:
 *    236.0 kB  VENDOR — react-dom 170.5, uPlot 49.9, react 7.3. Irreducible:
 *              React is the framework and uPlot draws the default first paint.
 *    298.6 kB  lib/ — pure logic on the store + plot-render path.
 *    140.9 kB  store/ — useApp 35.6 kB and friends; session restore is sync.
 *     31.9 kB  commands/ — the registry; keyboard shortcuts need handlers.
 *    143.3 kB  components/ — the ONLY lazy-able surface, and it is now flat:
 *              the largest eager component file is 5.1 kB (PlotStage), and
 *              every file above 3 kB is first-paint (PlotStage, Library,
 *              PlotWindowFrame, ContextMenu, PlotLegend, DatasetRow,
 *              PlotResultChips, MenuBar, PlotToolbar).
 *  The fat panels are already lazy — Inspector, MapStage, CalculatorsContent,
 *  FigureBuilderView, WorksheetPane, StatStage, BackgroundPlotWindow,
 *  AnnotationTextDialog, the primitives barrel. Two candidates were measured
 *  and REJECTED: `lib/originFigures.ts` (6.9 kB) is imported by `useApp.ts`
 *  for 7 symbols spread the length of the file — not the thin eager surface
 *  the annotation dialog had; and deferring the ~26 kB of command handlers
 *  would put a dynamic import in front of the FIRST PRESS of every keyboard
 *  shortcut, which is exactly the frequent-interaction latency this budget
 *  exists to protect.
 *
 *  SO: splitting is spent as a lever. ~2.9 kB is what is available, not the
 *  25-40 kB band this file calls healthy. The next lane that needs real room
 *  should expect a justified RAISE under rule 2 above — measured, minimal
 *  (`measured + 1,024`), with the growth named — not another diet pass. The
 *  pin is NOT lowered to `measured + 1,024` here (rule 3): rule 3 locks in a
 *  real diet, and 2.8 kB pinned tight would leave ~1 kB and red the next lane
 *  on contact.
 *
 *  2026-08-18 — pinned at 905,104 after the bundle-diet pass that followed
 *  four feature lanes (P1.6 import wizard, L metadata/collections, K derived
 *  worksheets, J combine/split) landing the same day and leaving the eager
 *  gate at 853.9 kB against the 854.0 kB pin — effectively zero headroom
 *  with more frontend lanes already queued. Two real reductions, both
 *  behavior-preserving (no new Suspense fallback becomes visible on any hot
 *  path — plot rendering, the worksheet grid, and keyboard shortcuts stay
 *  fully eager):
 *  (1) `askAnnotationText()` and its store moved out of
 *  `components/overlays/AnnotationTextDialog.tsx` into
 *  `store/annotationTextDialog.ts` (the `store/quickPlotWithDialog.ts`
 *  shape) — `components/Stage/useShapeDraw.ts` and `annotationShapeActions.ts`
 *  (the always-eager Stage tree) only ever CALLED `askAnnotationText()`, never
 *  rendered the dialog, but importing it from the component file dragged the
 *  whole dialog — RichLabelInput -> SymbolPalette, the Omega symbol grid —
 *  into the eager graph. The dialog itself is now a `lazyPanel()` in
 *  AppOverlays.tsx, same as SplitDatasetDialog/QuickPlotWithDialog.
 *  (2) `components/primitives/index.tsx`'s barrel re-exported `Card`,
 *  `RichLabelInput`, `SymbolPalette`, `RangeSlider`, and
 *  `BufferedNumberField` as STATIC re-exports alongside `Button`/`Select`/
 *  `StatusDot`/etc. (which genuinely are eager — ConfirmDialog, ParamDialog,
 *  Shell chrome, PlotLegend, PlotResultChips). Every actual consumer of
 *  those five is a lazy Inspector card or workshop panel, but the static
 *  re-export gave them the SAME reachability as `Button`, so Rollup bundled
 *  all five into the eager `primitives` chunk regardless. They now import
 *  straight from their own file (`"../primitives/Card"`, not `"../primitives"`)
 *  and `index.tsx` no longer re-exports them — 21 call sites updated, 0
 *  behavior change (same components, same props, just a different import
 *  path). `RichText` stays barrel-exported: `PlotLegend.tsx` needs it via
 *  that exact barrel and it IS eager.
 *  Measured 865,104 B eager (was 874,393 B on main, 853.9 kB against the old
 *  854.0 kB pin), down ~9.4 kB — real, but under the ~20 kB bar for relying
 *  on found reductions alone with more lanes already queued behind this one.
 *  Per this pass's explicit scope, the remaining gap to a healthy 25-40 kB
 *  cushion is a deliberate, reviewed pin raise (not a silent bump): the four
 *  lanes that exhausted the previous 40 kB slack band were legitimate
 *  feature growth, not accidental bloat, and this ratchet exists to catch
 *  the latter. New pin follows the file's own convention (measured + the
 *  full 40 kB `SLACK`): 865,104 + 40,000 = 905,104, i.e. 883.9 kB — 39.1 kB
 *  of headroom for the lanes already in flight. NEVER raise this again
 *  without the same measure-first discipline — split a panel out or defer a
 *  module instead.
 *
 *  2026-08-21 — 907,264 (886.0 kB) after the Sol Day-6 audit wave
 *  (#194-#199) landed six correctness fixes whose logic is legitimately
 *  EAGER store/lib code: the formula-reference rewrite on column removal,
 *  atomic LockProvider verbs + token-bound saves, relink unknown-verdict
 *  handling, import-wizard multi-X validation, cancellation guards, and
 *  phantom-undo checks. The one lazy-able piece (the desktop lock
 *  wire+adapter, lib/desktopLockBridge.ts + lib/desktopLockProvider.ts) WAS
 *  deferred first via dynamic import in App.tsx (-1.4 kB); the remaining
 *  overage after that split measured 884.0 kB vs the old 883.9 kB budget —
 *  0.1 kB of irreducible synchronous store logic, not a deferrable panel.
 *  Raised by the minimal honest margin (+2.1 kB incl. small headroom)
 *  rather than degrading store code to dodge a tripwire. The next raise
 *  still requires this same written-justification treatment: lazy-chunk
 *  FIRST, raise only for measured, irreducible eager logic.
 *
 *  2026-08-16 — pinned at 874,461 after the E-c1 extraction pass, booked by
 *  the owner's E-c split ("address the eager bundle budget first" — the
 *  0.2 kB of remaining headroom was one feature away from red). Three
 *  runtime-conditional subtrees left the eager graph, each following the
 *  2026-08-02 MapStage/DocumentWindow precedent: (1) `Inspector` (App.tsx)
 *  — ~45 kB of cards behind a same-class `<aside>` fallback so the grid
 *  column never shifts; (2) `StatStage` + `MultiPanelStage` (PlotStage.tsx)
 *  — alternate stage modes, never the default-plot first paint; (3)
 *  `BackgroundPlotWindow` (WindowCanvas.tsx) — a fresh session has exactly
 *  one focused window, and this renderer drags in the whole
 *  BackgroundAltModes/useStatStage/statRender cluster. Measured 834,461 B
 *  eager, down from 924,777 B — recovers ~88 kB and re-opens the full
 *  40 kB slack band for E-c2 (tile previews) and E-c3 (virtualization).
 *  NEVER raise this — split a panel out or defer a module instead.
 *
 *  2026-08-02 — pinned at 924,977 after moving the Stage cell's Map/
 *  Worksheet tabs and the MDI `MapWindow`/`WorksheetWindow` document-window
 *  content (`components/windows/DocumentWindow.tsx`) to dynamic imports, plus
 *  flag-gating `WhatIsThis` the same way MAIN #29 already gated the workshop
 *  panels. `Stage.tsx` and `DocumentWindow.tsx` each held their own static
 *  `import MapStage ...` / `import WorksheetPane ...`, so both were in the
 *  eager graph even though `stageTab` defaults to `"plot"` and most
 *  workspaces have zero map/worksheet document windows — `MapStage` alone
 *  pulls in `d3-contour` (mapRender.ts -> lib/contour.ts), a real external
 *  dependency with no business loading before first paint. Both call sites
 *  now lazy-import the identical specifiers, so Vite serves them from ONE
 *  shared chunk regardless of which path (tab or document window) is hit
 *  first. `AnnotationTextDialog` and `InteractionHints` were evaluated for
 *  the same treatment and stay eager — see AppOverlays.tsx's header comment
 *  for why. Measured 884,977 B eager (543,714 entry + 244,592 shared store
 *  chunk + ~96,671 B across smaller shared/preload chunks: primitives,
 *  uplotOpts, the split-out `help` store chunk, ParamDialog, ToolWindow,
 *  etc.), down from 917,401 B before this pass — recovers ~53 kB of
 *  headroom for future feature slices. Slack is 40 kB. NEVER raise this —
 *  split a panel out or defer a module instead.
 *
 *  2026-07-26 — pinned at 941,260 after P4.1 made `CalcOnlyApp` (the
 *  `?view=calc` standalone DiraCulator launcher) a dynamic import in
 *  `main.tsx`. It was the last static importer of `CalculatorsContent`'s
 *  whole tab tree (SuperconductorTab, SldTab, VacuumTab, …) outside the
 *  already-lazy in-app `CalculatorsPanel`, so that ~69 kB chunk was riding
 *  the eager entry for every default-view user despite never rendering
 *  there. Measured 901,260 B eager (659,048 entry + 242,212 shared store
 *  chunk), down from 948,378 B (948.4 kB) before the split. Slack is 40 kB
 *  so routine feature work does not churn the pin. NEVER raise this — split
 *  a panel out or defer a module instead.
 *
 *  2026-07-25 — was 972,000 after MAIN #29 split the 25 flag-gated
 *  workshop panels out of `AppOverlays.tsx`. Measured 932,219 B eager
 *  (702,285 entry + 229,934 shared store chunk), down from a single
 *  1,120,960 B chunk before the split: -16.8% of what the browser fetches
 *  before first paint.
 *
 *  2026-08-22 — 911,872 (890.5 kB) after P1.3 wave 2 Lane C wired
 *  `plotRecipes` into `lib/workspace.ts`'s `parseWorkspace` (the mandated
 *  "run `sanitizeRecipes` on load, drop-malformed-never-throw" contract —
 *  the same validator `plotRecipeMatch.ts`/import-recipe already rely on,
 *  not a second lighter one). `workspace.ts` is a core, synchronous entry
 *  point (both the autosave-restore-on-startup path and the explicit
 *  File > Open path need the full parsed doc before either can proceed), so
 *  the validator it now calls — `lib/plotRecipeIO.ts`'s `sanitizeRecipes`,
 *  ~250 lines of genuinely new per-field structural checks (signature/
 *  mapping/visual), previously reachable only from tests and the
 *  not-yet-wired `plotRecipeMatch.ts` — has no lazy path available within
 *  this lane's scope (deferring `parseWorkspace` itself behind a dynamic
 *  import would mean restructuring every store/App.tsx call site that
 *  awaits it today, which is exactly the store<->workspace integration
 *  slice this lane deliberately does NOT own). Measured 910,848 B eager
 *  (was 907,264 B/886.0 kB the prior pin, itself only 1.9 kB of headroom —
 *  wave 1's new files added zero eager cost since nothing imported them
 *  yet; wiring them in, as this wave was explicitly asked to do, is what
 *  spends it), 3,584 B (3.5 kB) over. `plotRecipeIO.ts`'s OTHER imports
 *  (plotview's `sanitizeAnnotations`/`sanitizeShapes`/`sanitizeRegionShades`/
 *  `isAxisScale`/`LEGEND_POS`/`legendXYOrNull`) cost nothing extra — they're
 *  already eager via `lib/figuredoc.ts`/`lib/techniqueViewMemory.ts`, both
 *  existing `workspace.ts` imports; the delta is genuinely new validation
 *  logic, not duplicated already-shipped code. Raised by the MINIMAL honest
 *  margin, per the 2026-08-21 entry's precedent above (not the 40 kB `SLACK`
 *  constant — that guards the LOWER bound only, forcing a pin-down after a
 *  real win, and is not a sizing convention for a raise): 910,848 + 1,024 =
 *  911,872, ~1 kB of rounding room, nothing banked for future growth. NEVER
 *  raise this again without the same measure-first discipline — split a
 *  panel out or defer a module instead.
 *
 *  2026-08-22 (same day, wave-2 integration) — 919,795 after Lane B's
 *  store/plotRecipes.ts (CRUD + apply orchestration, composed eagerly into
 *  useApp like every other slice) landed on top of the entry above.
 *  Lazy-chunked first, per protocol: only `lib/plotRecipeMatch.ts`
 *  (resolveRecipe) stays behind a dynamic import — `lib/plotRecipe.ts` is
 *  unavoidably eager via the entry above's parseWorkspace wiring, and
 *  converting the slice's dual eager+lazy import of it to a plain static
 *  import at integration measured 0.4 kB SMALLER (the dual shape made
 *  Rollup carve shared deps into their own always-preloaded chunks). The
 *  remaining delta is the slice itself — synchronous store logic of the
 *  same class the 2026-08-21 entry declined to degrade to dodge this
 *  tripwire. Measured 918,771 B; budget = measured + 1,024. Same rule
 *  stands: never raise without measuring, defer panels/modules first.
 *
 *  2026-08-22 (same day, R4 code-review follow-up, findings F1/F3/F5) —
 *  921,068 after two BLOCKING two-writer/fail-open fixes in
 *  store/projectLock.ts's `heartbeat()` (F1: re-validate the LIVE store's
 *  path + record identity — token AND instanceId — immediately after the
 *  CAS await and before ANY set(), or a straggler tick resolving after a
 *  project switch, or CAS-succeeding on ANOTHER holder's own
 *  currently-valid token, could silently promote this session onto a lock
 *  it does not own) plus two correctness gaps the same review found (F3:
 *  `openProject`/`takeOverEditing` must reset `unverifiableHeartbeats` on
 *  success, or a carried streak demotes a brand-new session after one
 *  blip; F5: `openAsCopy` must clear path/record/the streak, or a
 *  recovering bridge could silently re-acquire a lock the user explicitly
 *  relinquished). None of the four is a deferrable panel or user-action-
 *  gated module — this is the SAME session-lifecycle store logic the
 *  2026-08-21/22 entries above already established as the irreducible-
 *  eager class; `createInMemoryLockProvider` was extracted to its own
 *  sibling module (store/inMemoryLockProvider.ts) first for the SEPARATE
 *  500-line god-module ceiling, which does not change eager byte count
 *  (same code, still statically imported). Local-variable trims (removed
 *  redundant `startPath`/`startToken` snapshots in favor of the
 *  already-destructured `path`/`token`) recovered only ~4 B — minification
 *  already collapses identifier names, confirming the remaining delta is
 *  real new branching, not naming. Measured 920,044 B; budget = measured +
 *  1,024, same 1 kB rounding-room convention as the two entries above.
 *  NEVER raise this again without the same measure-first discipline —
 *  split a panel out or defer a module instead.
 *
 *  2026-08-22 (same day, R4 round-3 code review, findings F1/F2/F4/F5) —
 *  921,226 after a further BLOCKING two-writer/fail-open fix (F1: a
 *  provider reporting `acquired: true` with `record: null` — a wire
 *  record that failed to parse — was NOT normalized into `unverifiable`
 *  at THREE call sites in store/projectLock.ts, so it could be stored as
 *  `held-by-me`/`record: null`, poisoning `heartbeat()` — stuck forever,
 *  never demoting — and `runSaveWorkspace` — an empty token skips its own
 *  backend check, an ungated write) plus three more correctness gaps (F2:
 *  a third fresh-acquisition site, store/workspaceIO.ts's Save-As success
 *  path, also needed the F3-round-2 `unverifiableHeartbeats` reset; F4: an
 *  ownership pre-check in `heartbeat()` BEFORE calling `provider.refresh`
 *  at all, so a foreign-instanceId record's token is never sent to a real
 *  backend CAS in the first place — closing a remote side-effect the
 *  round-2 post-await re-validation could only ever half-close locally;
 *  F5: `openAsCopy` must also reset `status` to `"unlocked"`, not just
 *  clear path/record, or a phantom "held-by-other-*" status keeps the
 *  Take Over Editing gate acting on a lock this session no longer tracks).
 *  Same irreducible session-lifecycle-store class as every prior entry.
 *  F6 of the SAME review (deduplicating `lib/desktopLockBridge.ts`'s
 *  triplicated acquire/refresh/takeover parsing into one
 *  `parseCasOutcome` helper) was expected to recoup eager bytes but did
 *  NOT move this number at all — `desktopLockBridge.ts`/
 *  `desktopLockProvider.ts` are reached only through `App.tsx`'s dynamic
 *  `import("./lib/desktopLockProvider")` (verified: no static importer
 *  exists anywhere in `src/`), so that file was never part of the EAGER
 *  graph this script measures; the dedup is a real, worthwhile
 *  simplification of a LAZY chunk, just not a lever on this number. The
 *  net effect this round is genuinely a small further RAISE, not the
 *  lowering the review anticipated: measured 920,202 B (up from the prior
 *  920,044 B entry — real new eager branching, not measurement noise);
 *  920,202 + 1,024 = 921,226. Still comfortably inside `SLACK` of the
 *  prior pin, so no forced ratchet-down applies here either direction.
 *  NEVER raise this again without the same measure-first discipline —
 *  split a panel out or defer a module instead.
 *  2026-08-22 (same day, wave-3 Lane D integration) — 924,338 after the
 *  recipe UI (Recipe Manager panel, apply preview+confirm dialog, the
 *  "apply anyway, drop unmatched" opt-in, a global recipe scope, and a
 *  post-import suggestion toast) landed on top of the entry above.
 *  Lazy-chunked first, per protocol, with FOUR variants actually measured
 *  (not assumed) rather than two: (1) KEPT — the global-scope store's boot
 *  hydration (store/globalPlotRecipes.ts) as a dynamic `import()` in
 *  App.tsx measured smaller than a plain static import; (2) KEPT — the
 *  "Save as Plot Recipe…" command's implementation
 *  (components/windows/saveFigureAsRecipe.ts) as a dynamic `import()` from
 *  useWindowCommands.ts measured smaller than inlining it in the
 *  already-eager figureLifecycleUi.ts; (3) REVERTED — routing the Recipe
 *  Manager panel's import/export through new eager wrapper functions (so
 *  the lazy panel itself never touched `lib/plotRecipeIO.ts`/
 *  `lib/plotRecipe.ts` directly) measured 902.5 kB, WORSE than leaving the
 *  panel's lazy module import them directly (901.7 kB) — the wrapper
 *  functions' own home module inherited the same dual-reachability tax one
 *  hop removed; (4) REVERTED — splitting the post-import recipe-suggestion
 *  toast branch into its own dynamically-imported module measured
 *  902.1 kB, WORSE than inlining it in the already-eager
 *  store/importBatchOffers.ts — a small, already-store-only branch does
 *  not clear the fixed per-dynamic-import chunk-boundary cost. Root cause
 *  of the remaining delta, confirmed by diffing exact per-chunk bytes
 *  against the pre-wave build: the Recipe Manager's import/export feature
 *  is the FIRST lazy consumer of `lib/plotRecipeIO.ts`'s `parseRecipe`/
 *  `sanitizeRecipes`, already eager via `lib/workspace.ts`'s synchronous
 *  `parseWorkspace` (2026-08-21 entry) — that new divergent (eager +
 *  lazy) reachability makes Rollup carve `plotRecipeIO.ts` into its own
 *  extra always-preloaded chunk instead of leaving it inlined where it
 *  already lived: `useApp`'s chunk dropped ~4.0 kB while a new
 *  `plotRecipeIO` chunk of ~5.9 kB appeared, a ~1.9 kB net extraction tax
 *  that no further lazy-splitting recovered (see (3)/(4) above). The other
 *  ~1.7 kB is genuinely new, irreducible eager wiring: the "Plot Recipe
 *  Manager…" palette command, the two new `lazyPanel()` entries + their
 *  open-flag store reads in AppOverlays.tsx, and the three new
 *  store/plotRecipes.ts actions (`confirmPendingRecipeApplicationPartial`,
 *  `applyPlotRecipeObject`, `cleanMatchingPlotRecipe`) — synchronous store
 *  logic of the same class the 2026-08-21/22 entries above also declined
 *  to degrade to dodge this tripwire. Measured 923,314 B; budget =
 *  measured + 1,024 = 924,338, ~1 kB of rounding room, nothing banked for
 *  future growth. Same rule stands: never raise without measuring, defer
 *  panels/modules first.
 *
 *  2026-08-22 (same day, wave-3 Lane D code-review round) — 925,527 after
 *  fixing 8 code-review findings on top of the entry above (two orchestrator
 *  rulings replacing the apply-dialog Confirm action and cross-scope Move
 *  with Copy-with-fresh-id; global-scope candidates folded into
 *  matching/suggestion; a hydrate-before-mutate guard on every global-store
 *  mutation; an empty-both-scopes early return before the recipe-suggestion
 *  toast; a broadened toast string; a rejected-file-read `.catch`). Findings
 *  4+6 (global-scope candidates + a single-resolve-per-candidate pass) added
 *  real logic to store/plotRecipes.ts, pushing it back over the 500-line
 *  ceiling — `recipeLibs`/`resolvedCandidates` moved into the ALREADY
 *  eager `store/plotRecipeApply.ts` sibling rather than a new file, and
 *  BOTH placements were actually measured (not assumed): a brand-new sibling
 *  module and merging into the existing one produced the IDENTICAL total,
 *  924,503 B — ruling out a Rollup chunk-boundary "extraction tax" (the
 *  2026-08-22 wave-3 entry's cause) as this round's driver. The +165 B over
 *  the prior 924,338 pin is genuinely new, irreducible eager logic across
 *  the 8 fixes (the global-store merge/hydrate-guard/copy-in additions,
 *  mainly) — no further lazy-split measured smaller; see this file's own
 *  git history for the two variants actually tried. Measured 924,503 B;
 *  budget = measured + 1,024 = 925,527, ~1 kB of rounding room, nothing
 *  banked for future growth. Same rule stands: never raise without
 *  measuring, defer panels/modules first.
 *
 *  2026-08-22 (merge of #208 R4 + the wave-3 recipe-UI branch) — the two
 *  branches above each moved this constant independently (R4: 921,226;
 *  wave 3: 925,527). Both raises were individually measured, approved,
 *  and documented in their entries above; this entry records the single
 *  INTEGRATED re-measurement of the merged tree: 925,435 B eager, so
 *  925,435 + 1,024 = 926,459 per the same minimal-raise convention.
 *
 *  2026-08-23 (R8, POST_SPRINT_INDEPENDENT_REVIEW) — restored real headroom
 *  by measured reduction, not a raise: the pin had drifted to 0.3 kB of
 *  slack (897.9 kB measured against the 898.2 kB pin per R8's problem
 *  statement; re-measured at session start as 926,154 B against this same
 *  926,459 pin — 305 B). Root cause, found by tracing which chunk actually
 *  carried each moved symbol rather than assuming: `lib/api.ts` (the typed
 *  fetch client) had ONE static eager edge — useApp.ts's `fftSpectral`/
 *  `fitModel`/`peaksIntegrate`/`uploadFile` imports — and Rollup ships a
 *  module's code to whichever chunk needs ANY of its exports eagerly, so
 *  ~1,400 lines of lazy-workshop-only calculator/stats/baseline/curvefit/
 *  export-figure/magnetometry/peaks/reflectivity/import-filter/reductions
 *  wrappers, all co-located in that ONE file, were riding along into the
 *  eager `useApp` chunk purely by file co-location — the exact same
 *  mechanism as the 2026-08-18 primitives-barrel finding, just via a
 *  same-file eager/lazy split instead of a re-export barrel. Four
 *  measured, independently-verified moves (each rebuilt and re-measured
 *  before the next):
 *  (1) `components/primitives/index.tsx` barrel: `IconButton`/`MetaRow`/
 *  `SegmentedControl`/`SegOption`/`NumberField`/`Checkbox`/`Switch`/
 *  `SliderRow`/`Pill`/`DataTable` had crept back into the eager barrel
 *  since the 2026-08-18 pass — verified each had ZERO eager consumer (real
 *  grep for an import, not a text match) before moving; each got its own
 *  file, matching Card/RichLabelInput/SymbolPalette's existing convention.
 *  `NumberField` turned out to have exactly one eager consumer
 *  (SqliteQueryDialog.tsx, itself eager per AppOverlays.tsx's own
 *  self-gating-window-event exception) — its own extraction still nets
 *  positive despite a small Rollup chunk-boundary tax. 926,154 -> 924,675 B
 *  (-1,479 B).
 *  (2) Twelve calculator domains still defined directly in lib/api.ts
 *  (reference/units, sld, electrical, optics, vacuum, thermal, diffusion,
 *  electrochemistry, semiconductor, thin-film, superconductor, magnetic —
 *  every DiraCulator Calculators tab) moved to their own `api/<domain>.ts`
 *  siblings (merged into the existing electrical.ts/diffusion.ts/
 *  thinFilm.ts/magnetic.ts where a later addition had already started one,
 *  per that convention). Verified lazy-only per domain (every consumer is
 *  a Calculators tab, itself behind AppOverlays.tsx's lazy
 *  `CalculatorsPanel`) before moving. 924,675 -> 918,760 B (-5,915 B).
 *  (3) `api/stats.ts`'s `statsDescriptive` — the ONE function useApp.ts
 *  needs eagerly out of that file's ~23 — split to its own
 *  `api/statsDescriptive.ts` sibling so the other ~22 (statschooser/
 *  distribution/multivar/variability workshops) lose their eager
 *  reachability; `statsRecommend`/`statsRunTest` (statschooser's "test
 *  chooser", still directly in lib/api.ts) joined stats.ts in the same
 *  move. 918,760 -> 916,811 B (-1,949 B).
 *  (4) The remaining lazy-only lib/api.ts sections: baseline (8 fns),
 *  curvefit (`autoGuess`/`listFitModels`/`bootstrapFit`/`validateEquation`/
 *  `fitEquation`/`findXY`/`scanFitModels` — `fitModel` itself stays, it's
 *  eager), figures (`FigureSpec` + six export/render wrappers —
 *  `exportFigure` turned out to ALSO be eager via
 *  lib/exportFigureCommand.ts's File-menu "Export Figure..." command, but
 *  every function here is a one-line postJSON/postDownload/postBlob
 *  wrapper so the whole file's Rollup chunk measures ~0.5 kB regardless —
 *  negligible, and the other five stay lazy-only), datasetAlgebra,
 *  magnetometry (4 fns), peaks (`findPeaks`/`fitPeak`/`fitMultiPeak` —
 *  `peaksIntegrate` stays, it's eager), reflectivity (3 fns), import
 *  filters (6 fns), and reductions (3 fns) — each verified lazy-only by
 *  real-consumer grep first. `reportEmit`/`reportExport` were ALSO
 *  evaluated and moved to `api/report.ts`, but stay re-exported (unlike
 *  every other move here): `folderOps.ts` (eager, part of the always-
 *  mounted Library) statically imports `pipeline/runTemplate.ts`, which
 *  calls `reportEmit` for real, so that one file is genuinely eager — but
 *  since it holds only those two tiny wrappers with nothing else to drag
 *  along, re-exporting it costs nothing extra, unlike lib/api.ts's old
 *  sprawl. 916,811 -> 915,000 B (-1,811 B).
 *  `lib/api.ts` itself: 1,725 -> 299 lines (architecture.test.ts's
 *  MODULE_PINS, JMP_GAP #14 ratchet, lowered to match).
 *  Net: 926,154 -> 915,000 B, an 11,154 B (10.9 kB) real, measured
 *  recovery — under the file's own 40 kB `SLACK` forced-lower threshold,
 *  so this is a deliberate lock-in, not one the ratchet's under-slack
 *  check would have demanded on its own. Full vitest suite, tsc, and
 *  eslint all green post-move (every relocated symbol's consumers —
 *  including `vi.mock` factories using the `importOriginal` spread
 *  pattern, which silently stop covering a moved export if left pointed
 *  at the old facade path — updated to import from the real new path).
 *  915,000 + 1,024 = 916,024 per the same minimal-raise-margin convention,
 *  applied here to a LOWER. Same rule stands going forward: any new
 *  lib/api.ts wrapper for one of these now-split domains belongs in its
 *  sibling file, never back in lib/api.ts itself — see that file's own
 *  header comment.
 *
 *  2026-08-23 (integrated re-measure, #215 + R8) — R8 above (branch
 *  `claude/r8-bundle-diet`) and #215 (`lib/plotRecipeSchema.ts`: split the
 *  Plot Recipe schema types + version constant out of `lib/plotRecipe.ts`
 *  so `lib/workspace.ts`'s synchronous `parseWorkspace` no longer pulls
 *  the capture implementation eager, letting `store/plotRecipeApply.ts`'s
 *  `recipeLibs()` lazy-load capture+matching together) were developed in
 *  parallel on top of the same pre-#215 `main` and merged independently —
 *  #215 landed first (926,459 budget UNCHANGED, ~1.9 kB recovered but left
 *  under the existing pin rather than locked in, since its own R8 was
 *  explicitly left open for this branch to finish). Rebasing R8 onto
 *  post-#215 `main` was a clean auto-merge everywhere except this file's
 *  own history block and `plans/archive/POST_SPRINT_INDEPENDENT_REVIEW.md`'s
 *  closure log (both additive) — R8's `lib/api.ts` split and #215's
 *  `plotRecipe.ts` split touch disjoint files. Re-measured the INTEGRATED
 *  tree per the same rule this file has followed all along (never reuse a
 *  pre-merge number once the base moved): 913,023 B, a further 1,977 B
 *  below R8's own pre-integration 915,000 B — matching #215's claimed
 *  ~1.9 kB independently. 913,023 + 1,024 = 914,047. Full gates re-run
 *  green on the integrated tree (tsc, eslint, full vitest, this build).
 *  Same rule stands: never raise without measuring, defer panels/modules
 *  first.
 *
 *  2026-08-23 (C2, finishing R8's own re-opened headroom target) — profiled
 *  the integrated eager graph with real sourcemaps (`vite build
 *  --sourcemap`, per-chunk `sources`/`sourcesContent` cross-referenced
 *  against a from-`main.tsx` static-import reachability BFS — never assumed
 *  from file names) rather than guessing from chunk names. The known
 *  flagged candidate (App.tsx's `globalPlotRecipes` dynamic-import comment)
 *  turned out ALREADY RESOLVED by #215/R8: `lib/plotRecipeStorage.ts`,
 *  `store/globalPlotRecipes.ts`, `lib/plotRecipe.ts`/`lib/plotRecipeMatch.ts`,
 *  and the Recipe Manager panel all confirmed as separate, small, genuinely
 *  LAZY chunks (1.5-4.6 kB each, none modulepreloaded) — no further gain
 *  there. The real remaining lever, found by the same reachability method
 *  that caught the `lib/api.ts`/primitives-barrel pattern before: six more
 *  files where ONE small eager-reachable export (directly required by
 *  `lib/workspace.ts`'s synchronous `parseWorkspace`, or called INTERNALLY
 *  by another eager function in the same file — checked explicitly, since a
 *  same-file internal call is invisible to a plain cross-file-importer grep
 *  and produced two false positives ruled out before moving anything:
 *  `lib/foldertree.ts`'s `isSelfOrDescendant`, called by its own eager
 *  `moveFolder`; `lib/quickFigureMapping.ts`'s `roleFilteredYKeys`/
 *  `incompleteErrorNotices`/`axisDisplayName`, called by its own eager
 *  `canCreateQuickFigure`) was dragging a much larger sibling of
 *  edit-only/session-only/fetch-only logic into the eager graph purely by
 *  file co-location — the exact `lib/api.ts` mechanism, just five more
 *  instances of it. Each pure module-boundary move (no behavior change,
 *  verified zero eager consumer for what moved before touching it), each
 *  rebuilt and re-measured before the next:
 *  (1) `lib/pageDocument.ts`: `sanitizePageDocuments`/`sanitizePageDocument`
 *  (needed by `parseWorkspace`) stay; `createPageDocument`/`resolvePagePanel`/
 *  `pagePanelLabels`/`pagePanelLifecycle`/`pagesReferencingFigure`/
 *  `pageDocumentDirty`/`pageDocumentHasUnsavedEdits`/`serializePageDocument`/
 *  `deserializePageDocument` (Figure Page workshop + Library delete-guard
 *  only) moved to new sibling `lib/pageDocumentActions.ts`.
 *  913,023 -> 912,010 B (-1,013 B).
 *  (2) `lib/figurepage.ts`: `PAGE_LABEL_FORMATS`/`PAGE_LABEL_POSITIONS`/
 *  `PAGE_MAX_GRID` (needed by `pageDocument.ts`'s `sanitizeOutput`) stay;
 *  the entire ephemeral editing-session slot model (`emptySlots` through
 *  `resolvePanelSource`, ~190 lines, plus its own `lib/figuredoc.ts`
 *  dependency) moved to new sibling `lib/figurepageActions.ts` — the
 *  Figure Page workshop's only real consumer. 912,010 -> 910,071 B
 *  (-1,939 B).
 *  (3) `lib/mapdata.ts`: `is2DMap`/`canRenderMap` (needed eagerly by
 *  `lib/quickPlot.ts`/`lib/plotSelectedTogether.ts`/`lib/stagetab.ts`/
 *  `components/Stage/Stage.tsx` for import-time Map-tab routing/gating)
 *  stay; the actual heatmap fetch/regrid + RSM axis-key helpers
 *  (`fetchMap`/`buildMapColumns`/`regridNearest`/`hasQSpace`/`rsmAxisKeys`/
 *  `MapPayload`, MapStage-only) moved to new sibling `lib/mapdataFetch.ts`.
 *  910,071 -> 907,721 B (-2,350 B).
 *  (4) `lib/quickFigureMapping.ts`: the `QuickFigureMapping` shape + the
 *  create-gate predicates (`mappingReady`/`canCreateQuickFigure` and their
 *  internally-called helpers) stay; the mapping-EDIT actions
 *  (`initialQuickFigureMapping`/`assignmentFor`/`assignQuickFigureColumn`/
 *  `useAcquisitionAxis`, Quick Figure Builder workshop only) moved to new
 *  sibling `lib/quickFigureMappingActions.ts`. 907,721 -> 906,163 B
 *  (-1,558 B).
 *  (5) `lib/datasetsplit.ts`: `pickDefaultSplitColumn` (+ its private
 *  `setpointScore`) — the ONE export here with no consumer in
 *  `store/split.ts`'s eager `splitColumn`/`tooManyGroups`/`sliceDataStruct`
 *  chain, only the lazy SplitDatasetDialog's initial-column suggestion —
 *  moved to new sibling `lib/datasetsplitDefault.ts`. 906,163 -> 905,994 B
 *  (-169 B, the smallest of the five: confirms even a tiny verified move is
 *  never negative here, unlike a fresh dynamic-import boundary's fixed
 *  chunk-overhead tax).
 *  (6) `lib/fitselection.ts`: `FitSelection` + `selectedFitData`/
 *  `fitStepParams`/`fitSpecFromStepParams`/`fitDataForSpec`/`stampRecompute`
 *  (needed by `store/useApp.ts`/`store/recalcFits.ts`/
 *  `components/workshops/pipeline/executeSteps.ts`; `selectedFitData` stays
 *  because `fitDataForSpec` calls it internally) stay; the plotted-channel
 *  helpers + fit-recipe builder (`fullPlottedX`/`plottedYKey`/`fitSpecFrom`/
 *  `finiteRange`/`activeCorrectionNames`, interactive fit workshops only)
 *  moved to new sibling `lib/fitselectionActions.ts`. 906,163 was already
 *  spent by (5); this one measured 905,994 -> 904,976 B (-1,018 B).
 *  Net this pass: 913,023 -> 904,976 B, an 8,047 B (7.9 kB) further real,
 *  measured recovery on top of R8/#215's integrated 913,023 B — 21,178 B
 *  (20.7 kB) below the 926,154 B figure the two parallel branches both
 *  started from, clearing R8's own re-opened "at least 15 kB, ideally
 *  20 kB+" target. `lib/workspace.ts`'s synchronous `parseWorkspace` and
 *  every recipe/template behavior are UNCHANGED — every move above is a
 *  pure module-boundary split with the same exports, same signatures, same
 *  call sites (just a different import path); no new Suspense fallback
 *  becomes visible on any hot path (initial plot, Library, workspace
 *  restore all still resolve through the SAME already-eager entry points).
 *  Full vitest (551 files / 8,261 tests), tsc --noEmit, and eslint all green
 *  post-move. 904,976 + 1,024 = 906,000 per the same minimal-raise-margin
 *  convention, applied here to a LOWER. Same rule stands going forward:
 *  never raise without measuring, defer panels/modules first — and check
 *  for an internal same-file caller before trusting a "no eager importer"
 *  grep, the two false positives above (`isSelfOrDescendant`,
 *  `roleFilteredYKeys`/`incompleteErrorNotices`/`axisDisplayName`) would
 *  have cost a wasted move otherwise.
 *
 *  2026-08-23 (integrated re-measure, C1 #217 + C2) — C2's branch measure
 *  (904,976, budget 906,000) predated C1's relink-consent merge, whose
 *  irreducible eager store/bridge wiring (store/relink.ts consent state,
 *  desktopBridge picker calls, the replaceWorkspace panel-close hook)
 *  added a measured +894 B. Integrated tree: 905,870 B; budget re-set to
 *  measured + 1,024 = 906,894 — still 19.3 kB below the 926,154 B the R8
 *  campaign started from, C2's ">= 15 kB, preferably 20 kB+" verdict
 *  unchanged at 20,284 B recovered.
 *
 *  2026-08-23 (L0.33 Reimport All, coordinator review round 2, G4/G1) — two
 *  UI-race fixes both landed genuinely irreducible eager weight after
 *  measuring, not padding: (1) F4's restored `|| reimportAllBusy` mount
 *  gate in AppOverlays.tsx (a saved-bytes trim had made the dialog's
 *  "staging…" state unreachable in the real app); (2) G1's `cancelReimportAll`
 *  action (store/reimportAll.ts) plus G2's `reimportAllCommitted` field,
 *  both required so closing the report mid-stage genuinely cancels it
 *  (bumps the generation cell) instead of letting a superseded stage
 *  silently reopen and chain a commit the user already dismissed, and so
 *  the dialog can tell a partial success apart from an outright refusal.
 *  Neither is a panel or a lazy-import candidate — both are tiny, always-
 *  needed store surface, same class as the generation cell they extend.
 *  Measured 907,043 B; budget re-set to measured + 1,024 = 908,067 per the
 *  same minimal-raise-margin convention — still 18.1 kB below the 926,154 B
 *  the R8 campaign started from. Full vitest, tsc --noEmit, and eslint all
 *  green post-raise.
 *
 *  2026-08-23 (browser multi-tab lock, `claude/browser-tab-lock`) — the new
 *  `lib/browserLockProvider.ts` module itself is NOT eager (dynamic
 *  `import()` in App.tsx's non-desktop branch, same lazy shape as the
 *  existing `lib/desktopLockProvider.ts` install — verified in the build
 *  output: no `browserLockProvider` chunk appears in either the entry script
 *  or the modulepreload list). The one genuinely eager addition is the
 *  install-site wiring itself: a second `useEffect` in the always-eager
 *  `App.tsx` root component (the `hasDesktopShell()` check plus the
 *  `import()`/`.then()`/`setProvider()` call). This is irreducible per this
 *  file's own rule — it IS the lazy-import boundary, so it cannot itself be
 *  deferred behind another one, and it is a few lines of always-needed
 *  session-lifecycle glue, the same class of unavoidable eager cost the
 *  2026-08-21/22/23 entries above already established (atomic LockProvider
 *  verbs, the Reimport All cancellation guard) rather than a deferrable
 *  panel. Measured 908,253 B (was 907,043 B); budget re-set to measured +
 *  1,024 = 909,277 per the same minimal-raise-margin convention — still
 *  17.1 kB below the 926,154 B the R8 campaign started from. Full vitest
 *  (554 files / 8,414 tests), tsc --noEmit, and eslint all green post-raise.
 *
 *  2026-08-23 (browser multi-tab lock, coordinator review round 3, N1-N6,
 *  `claude/browser-tab-lock`) — N2's event-driven re-engage
 *  (`installBrowserAutosaveReengage()`, three triggers: a definite-loss
 *  store watcher, `pageshow`, `visibilitychange`), N3's belt-and-braces
 *  Open-as-Copy refusal, N4's immediate post-recovery flush, and N6's
 *  once-per-transition health reporting all landed in the ALREADY-eager
 *  `useWorkspaceAutosave.ts`/`App.tsx`/`commands/projectLockCommands.ts` —
 *  none is a deferrable panel or user-action-gated module (the whole point
 *  is that they fire on browser lifecycle events with no user gesture),
 *  same irreducible session-lifecycle-store class the 2026-08-21/22/23
 *  entries above already established. `lib/browserLockProvider.ts` itself
 *  is UNCHANGED in reachability (still the same dynamic `import()` in
 *  App.tsx's non-desktop branch; verified: no `browserLockProvider` chunk
 *  in the build's entry script or modulepreload list). Measured 909,687 B
 *  (was 908,253 B the prior integrated measurement); budget re-set to
 *  measured + 1,024 = 910,711 per the same minimal-raise-margin convention
 *  — still 15.4 kB below the 926,154 B the R8 campaign started from. Full
 *  vitest (554 files / 8,434 tests), tsc --noEmit, and eslint all green
 *  post-raise.
 *
 *  2026-08-29 (#268 follow-up review: diagnostics storage allowlist + build
 *  identity, `claude/quantized-origin-jmp-gaps-vbtfnm`) — PIN UNCHANGED.
 *  Recorded because the measurement method matters more than the number
 *  here. Everything the review asked for (lib/storageKeys.ts's allowlist,
 *  the unrecognised-slot aggregate, the schema stamp) lives in the LAZY
 *  diagnostics chunk and measured +0 B eager, byte-identical to the base.
 *  The only eager cost was retiring plotRecipes.ts's `appVersion = "0"`
 *  placeholder, and the two ways of spending it were measured rather than
 *  guessed: importing lib/buildInfo.ts from that eager module costs 43 B
 *  (it drags BUILD_SHA, which only the lazy chunk wants), while reading
 *  the define'd `__APP_VERSION__` global in place costs 5 B. Took the 5 B.
 *  Base 911,101 -> 911,106 B measured LOCALLY, both of which EXCEED this
 *  pin while CI passes comfortably -- the same branch measured 888.9 kB on
 *  CI, 0.5 kB under. That ~0.9 kB spread (a differently-sized uPlot chunk
 *  among others) is the whole reason the "measure on CI, never locally"
 *  note above exists: a local absolute number here is not merely noisy, it
 *  is on the wrong side of the pin, and reading it as a failure would have
 *  argued for a pin raise that CI shows is not needed. Only the DELTA
 *  between two builds in ONE environment is evidence. Calibrating that
 *  spread from memory is also unsafe -- it was first estimated at ~450 B
 *  for this entry and corrected to ~900 B once the CI number was actually
 *  read, so re-measure the base rather than trusting this figure. Full
 *  vitest (578 files / 8,866 tests), tsc --noEmit and eslint green. *
 *  2026-09-09 (BUGS_AND_ISSUES BUG-001, NCNR `.refl` uncertainty roles) —
 *  910,531 -> 910,748 (+217). Raised to measured + 1,024 = 911,772. The whole
 *  arc, because the middle of it is the reusable lesson:
 *    1. The new eager code (`store/importErrorRoles.ts`, carrying the
 *       `parserErrorRoles` reader for `DataStruct.metadata["error_roles"]`)
 *       first measured 911,000 — 289 over. A lazy split was rejected on
 *       evidence: its only consumer, `addFromPayload`, is synchronous, so
 *       deferring means making dataset construction async and adding a
 *       chunk-fetch failure mode to the core import path. A size-only rewrite
 *       recovered ~100 bytes and, in its shortest form, leaked raw metadata
 *       objects into stored bindings, so it was reverted.
 *    2. What actually paid for it was a code-review finding: the new reader had
 *       grown its OWN copy of `lib/errorRoles.sanitizeBindings`. Deleting the
 *       duplicate and delegating to the shared validator landed at 910,700 —
 *       11 bytes UNDER the then-current pin, needing no raise at all. LESSON
 *       WORTH KEEPING: an over-budget measurement is often duplicated logic;
 *       look for the duplicate before reaching for the pin.
 *    3. The same review then found a real defect that had to be fixed:
 *       clearing error roles in the Inspector never reached an already-open
 *       plot, because a parser-declared X binding makes a window's document
 *       "rich" and only the dataset was being written. Routing that write
 *       through `syncDatasetWindowDocuments` costs the remaining 37 bytes.
 *       That is irreducible store logic on a correctness path with no lazy-able
 *       panel behind it — the case rule 2 permits a raise for.
 *  Full frontend suite (610 files / 9,578 tests), backend 4,639, tsc --noEmit
 *  and eslint green.
 *
 *  2026-09-09 (BUGS_AND_ISSUES UX-001, Library Tree compact worksheet row) —
 *  910,748 -> 912,503 (+1,755). Raised to measured + 1,024 = 913,527.
 *    1. The feature (DatasetRow.tsx's `treeMode` branch gains an explicit
 *       type glyph, concise meta text, and DatasetRowPreview.tsx's opt-in
 *       Sparkline-expand toggle, backed by lib/libraryPreviewPrefs.ts) first
 *       measured 912,918 — 1,146 over. TRIED AND REJECTED: `React.lazy()`-
 *       splitting DatasetRowPreview (the one piece used only in Tree, not
 *       the pre-existing flat-list/Smart-Folders full card) measured as a
 *       net INCREASE (891.5 -> 892.2 kB local) — its own ~0.9 kB left the
 *       eager graph, but Sparkline (still eagerly reachable from the
 *       unmodified full card) is ALSO its dependency, so Rollup extracted
 *       Sparkline's OWN deps (lib/plotdata.ts, lib/columnmeta.ts — 10.4 kB +
 *       0.9 kB) into new shared chunks that, being still eagerly reachable,
 *       got modulepreloaded anyway, on top of real chunk-boundary overhead.
 *       Same lesson as 2026-08-29's api.ts case, different module. Reverted.
 *    2. What actually paid for some of it was the 2026-09-09 (BUG-001) lesson
 *       applied again: duplicated logic, not new logic. The two layouts
 *       (`treeMode` compact row vs. the full card) each independently
 *       computed the same `pts`/`ch`/pending-title ternaries and rendered
 *       identical `<DatasetRowControls>`/`<DatasetRowName>`/folder-caption
 *       JSX. Hoisting all five into one set of shared locals/elements used by
 *       both branches (one wrapping `<div>` instead of two, `treeMode`
 *       switching only the inner content) recovered 415 bytes — 912,918 ->
 *       912,503 — with no behavior change (DatasetRow.test.tsx/
 *       LibraryTree.test.tsx pass unmodified). Merging the two extraction
 *       siblings (DatasetRowControls.tsx + DatasetRowName.tsx) into one
 *       DatasetRowParts.tsx file measured a WASH (esbuild already elides
 *       per-module wrapper overhead within a single chunk) — kept anyway for
 *       one fewer file, not for bytes.
 *    3. The remaining 731 bytes is the toggle button + persisted-expansion
 *       state itself — irreducible new interactive logic reachable from the
 *       Library's default view (Tree) at first paint, with no lazy-able
 *       boundary per step 1's measurement. The case rule 2 permits a raise
 *       for.
 *  Full frontend suite (613 files / 9,604 tests + the new
 *  DatasetRowCompact.test.tsx/libraryPreviewPrefs.test.ts), tsc --noEmit and
 *  eslint green.
 *
 *  2026-09-09 (#331, recalc determinism/auditability) — 913,527 -> 914,589.
 *  Measured 913,565, i.e. 38 bytes over, raised to measured + 1,024.
 *    1. The cost is ONE user-facing status string. A `bgRef` whose background
 *       dataset was deleted used to re-run the correction WITHOUT the
 *       background subtraction, wipe the reference, and return success in total
 *       silence (`store/corrections.ts`) — the user's numbers changed and their
 *       reference vanished with no indication. That is precisely the "never
 *       hide an automatic correction" case the PR closes, so the fix is to say
 *       it out loud, in the store layer that owns the decision.
 *    2. NO LAZY BOUNDARY EXISTS. `corrections.ts` is core store logic reachable
 *       at first paint; there is no panel behind it to defer. Rule 2's case.
 *    3. REDUCTIONS TRIED FIRST, and they worked, twice: the status started as a
 *       second `if/else` branch with its own `setStatus` call (0.1 kB over),
 *       folded into the ONE existing status call; then the single-use
 *       `bgDropped` const was inlined at its only use site; and the review
 *       round's `upstreamFailed` helper lost a parameter it never read.
 *       Together ~150 bytes. The last 38 are the message text itself.
 *  Measured by bisecting this script's own budget (it prints kB, not bytes):
 *  913,560 FAIL / 913,565 OK. Full frontend suite 613 files, tsc and eslint
 *  green.
 *
 *  2026-09-09 — 914,589 -> 914,634. Marker-shape export parity.
 *  `calc/figure.py` hardcoded matplotlib's `"o"`, so all EIGHT on-screen
 *  `MarkerShape` glyphs exported as filled circles while the canvas drew them
 *  correctly (`uplotOpts.ts`'s `markerPaths`). Sending the shape costs 39
 *  eager bytes: one line in `lib/exportStyles.ts`'s shared `buildExportStyles`
 *  (`a.markerShape&&(o.marker_shape=a.markerShape)` minified).
 *    1. IT IS A REAL BUG, not a feature. A publication figure disagreed with
 *       the screen it was exported from, silently.
 *    2. NO LAZY BOUNDARY EXISTS. `buildExportStyles` is a pure builder called
 *       from `lib/figureSpec.ts`, which Stage's eagerly-registered copy/export
 *       commands reach synchronously. Deferring it would mean making
 *       `buildFigureSpecForView` async — an API change to a pure function for
 *       39 bytes, which is worse than this raise.
 *    3. REDUCTIONS TRIED FIRST, and one worked: six remaining eager
 *       `x === 1 ? "" : "s"` ternaries in `lib/` went through `lib/plural.ts`
 *       (datasetRemoval, workbookTransfer, openWorkspaceReplace,
 *       libraryTileSummary, selectionplot) — 18 bytes, measured. Extending the
 *       same conversion to LAZY modules was tried and REVERSED: it made the
 *       eager total WORSE (914,610 -> 914,667) by pulling `plural.ts` across
 *       more chunk boundaries. No eager ternaries remain; the earlier sweep
 *       (2026-09-09, `lib/plural.ts`'s own header) had already taken the rest.
 *  So 39 needed, 18 reclaimed, 18 of headroom existed, 21 genuinely short.
 *  Raised per the rule (measured 914,610 + 1,024 = 915,634)? NO — deliberately
 *  set to measured + 24 = 914,634 instead. A full kB of new headroom is an
 *  invitation to spend it; this keeps the ratchet as tight as it has been all
 *  session, and the next author still has to do real reduction work.
 *
 *  2026-09-09 (later, same day) — 914,634 -> 914,283. BOTH of today's raises
 *  are REPAID: the pin ends the day 306 bytes TIGHTER than it started (914,589).
 *
 *  BUG-006 (row-indexed metadata sidecars must be sliced with the rows, or an
 *  Extract/Split/filter attributes every text cell to the wrong measurement)
 *  was fixed at FOUR call sites, not one — `lib/datasetsplit.sliceDataStruct`,
 *  `lib/rowstate.pruneExcluded`, `lib/facet.facetSlices`, and via those the
 *  worksheet Extract and Split — plus a third sidecar key
 *  (`origin_report_sheets`) the first attempt missed. That is more code, and it
 *  still comes out BELOW the starting pin, because the reduction paid for it:
 *
 *  `store/split.ts` was the ONLY eager consumer of `lib/datasetsplit.ts`
 *  (~3.5 kB of pure splitting math) — SplitDatasetDialog, the worksheet's
 *  `extractRows` and the workshops' `byPartition` all already sit behind lazy
 *  panels — and splitting is strictly post-user-action, so the already-`async`
 *  action now `await import(...)`s it. The shared `lib/rowSidecars.ts` helper
 *  exists as its own module for the same reason: two of its callers are eager,
 *  and reaching into `datasetsplit` for it would drag the big module back in.
 *
 *  WORTH READING BEFORE THE NEXT RAISE. That deferral was first measured, then
 *  WITHHELD, because it appeared to break `store/selectionInvariant.test.ts`
 *  ("restoreFromTrash ... " -> `expected 'ds-<generated>-3' to be 'd1'`). It was
 *  filed as BUG-007 and diagnosed as store module-init order. WRONG. A review
 *  found the real cause in one pass: a sibling test did `void
 *  useApp.getState().splitDatasetByColumn("d1", 0)` — fire-and-forget in a
 *  SYNCHRONOUS test — so its assertion was vacuous AND the action's `set()`
 *  landed during a later test. One `await import()` shifted that leak by a
 *  microtask tick and exposed it. Awaiting the call fixes both, and the
 *  reduction lands with nothing else changed. A withheld optimization deserves
 *  re-examination before it is paid for with a pin raise: this one was blocked
 *  by a phantom, and the raise it justified turned out to be unnecessary.
 *
 *  Pinned at measured + 24 = 914,283, the same tight convention.
 *
 *  2026-09-09 (last, same day) — 914,283 -> 914,642. BUG-006's FIFTH and final
 *  call site: `store/cellEdit.ts`'s `insertRows`/`deleteRows`, the worst of
 *  them, because a slice makes a NEW dataset while a row edit is PERSISTED into
 *  the existing one — every text cell past the edit permanently describing a
 *  different measurement than the one beside it.
 *
 *  Reduction tried first, and it worked: the bespoke
 *  `insertBlankRowsInSidecars` helper (~35 lines) is GONE. An insert is just a
 *  slice with blank slots — `insertRowIndexes` returns `[0..at-1, -1 × count,
 *  at..n-1]`, `-1` never indexes a real cell, and the slicer already yields
 *  `""` for a miss. One code path instead of two, which is also why they can no
 *  longer drift. That took the overage from 473 to 335.
 *
 *  The last 335 are a raise. The justification is the work, NOT a day's
 *  accounting — and the accounting first written here was FALSE, which is the
 *  more useful thing to record. It read "914,589 at the start, 914,642 now,
 *  +53 bytes for the whole day ... three raises and two repayments net out to
 *  approximately flat". It picked the start of the day's LAST raise as the
 *  start of the day. The real pin history for 2026-09-09 is 910,711 ->
 *  911,772 -> 913,527 -> 914,589 -> 914,634 -> 914,283 -> 914,642: **+3,931
 *  for the day**, and this is the FIFTH raise, not the third. A ratchet
 *  narrated by the number that flatters it is not a ratchet, so: pick the
 *  window's true start, and count every entry in it.
 *
 *  What the 335 buy is a data-integrity bug fixed at five call sites
 *  (sliceDataStruct, pruneExcluded, facetSlices, insertRows, deleteRows), plus
 *  a third sidecar key. No lazy boundary exists for this one:
 *  `insertRows`/`deleteRows` are SYNCHRONOUS store actions called from UI
 *  handlers, and making them async to defer a helper would be an API change
 *  for 335 bytes. The +3,931 is a debt on the next extraction, and the next
 *  entry here should be a LOWER.
 *
 *  2026-09-09 (the LOWER that entry asked for) — 914,642 -> 911,600.
 *
 *  The Group N review round of BUG-006 needed 384 more eager bytes
 *  (`sidecarRowCount` and a trailing-trim in `lib/rowSidecars.ts`, fixing a
 *  sidecar longer than `time` being TRUNCATED by a row edit — data loss, not
 *  misattribution). Per rule 2 above a raise is the last resort, so the
 *  reduction came first and it more than paid for itself:
 *  `lib/worksheetTransforms.ts` (~200 lines of transpose/stack/unstack/join
 *  math with its own cell-count guards) was sitting in the EAGER `index`
 *  chunk, reachable only from four Data-menu commands that already `await` a
 *  `ParamDialog` before touching it. One `const transforms = () =>
 *  import("./worksheetTransforms")` in `lib/worksheetTransformCommands.ts`
 *  defers all of it with no API change — the commands were already async
 *  inside.
 *
 *  A second review round then added ~280 more eager bytes (the ragged-grid
 *  `padRows` fix and the empty-column prune). NO further reduction was needed
 *  or taken, and the attempt to take one is worth recording: deferring
 *  `lib/merge.ts` out of the eager `useApp` chunk worked on bytes but added
 *  four lines to `store/useApp.ts`, which sits AT its `architecture.test.ts`
 *  store-size pin with zero headroom — so it bought bundle bytes with store
 *  lines and reddened a different ratchet. Two ratchets, one budget: check
 *  both before calling something a reduction. Reverted.
 *
 *  QUOTE PIN DELTAS AGAINST PIN, AND MEASURE LAST. The first version of this
 *  entry said "net -2,435 against the old pin", mixing units: -2,435 is new
 *  MEASURED vs old PIN, while every other number in this block is pin-to-pin.
 *  It also claimed "measured + 24" from a measurement taken BEFORE the last
 *  edit, leaving a real margin of 21; re-measure after the final edit or the
 *  stated margin is fiction.
 *
 *  Pinned at measured (912,490) + 64 = 912,554: pin-to-pin **-2,088** from
 *  914,642, and the day (from 910,711) **+1,843**. The +64 is wider than the
 *  +24 used above on purpose — `__BUILD_SHA__` is baked into the bundle
 *  (vite.config.ts), so a short SHA git extends by a character or two would
 *  otherwise redden CI with no code change at all. 64 covers that, no more.
 *
 *  2026-09-09 (Group P) — 912,554 -> 912,453, a LOWER of 101.
 *
 *  This entry was first written as a RAISE to 913,130, justified at length by two
 *  reductions "tried and rejected". A review round then made the raise
 *  unnecessary, and the reason is the useful part: **rejected-reduction claim #1
 *  was simply false.** It said deferring `lib/merge.ts` "adds four lines to
 *  store/useApp.ts, which sits AT its store-size pin" — true only of the shape I
 *  happened to write,
 *
 *      const { mergeDatasets } = await import("../lib/merge");   // +1 line
 *      const merged = mergeDatasets(...)                          // each site
 *
 *  when the inlined form costs ZERO lines, and −1 once the static top-level
 *  import goes away:
 *
 *      const merged = (await import("../lib/merge")).mergeDatasets(...)
 *
 *  So the ratchet-vs-ratchet conflict I documented as a hard constraint was an
 *  artifact of one formatting choice. `useApp.ts` went 2,448 -> 2,447 lines and
 *  `lib/merge.ts` (127 lines of row-concatenation math, reachable only from two
 *  already-async user actions) left the eager chunk. Check whether a constraint
 *  is real before writing it down as one.
 *
 *  Rejected reduction #2 still stands as written: making `mergeDatasets` async
 *  to defer a helper would turn a pure synchronous library function async for
 *  bytes, and `lib/` is a pure library layer. It is also now moot.
 *
 *  Net: the round's ~400 new eager bytes (BUG-006's `withoutRowSidecars`,
 *  per-part spans, and the pending row-edit guard) are more than paid for.
 *  Pinned at measured (912,389) + 64; the day (from 910,711) is **+1,742**.
 *
 *  2026-09-09 (Group P, review round 3) — 912,453 -> 912,611, a raise of 158.
 *
 *  Against the pin currently on `main` (912,554) this is +57; the intermediate
 *  912,453 was this branch's own lower, so quoting the raise against it is the
 *  honest comparison and both numbers are given rather than the flattering one.
 *
 *  Buys the fix for two HIGH round-3 findings: a shared `rowsAreSampled`
 *  predicate (the rule had been copied into three files and two copies were
 *  wrong), plus the `preview_sampled` wire field it reads — the backend is the
 *  only side that can distinguish a padding-TRIMMED preview, which is a strict
 *  prefix and safe to index, from a SAMPLED one, which is not. The row-count
 *  proxy it replaces blanked the text columns of ordinary corpus books.
 *
 *  Reduction taken first, as the rule requires: the predicate started as its own
 *  `lib/pendingRows.ts` and moved into `lib/rowSidecars.ts`, which already owns
 *  the row-indexed-sidecar contract and is already eager — a separate module was
 *  an extra chunk for one function. What remains is the function body and the
 *  field plumbing, which have no lazy boundary: both readers are a synchronous
 *  store slice and a render path.
 *
 *  Pinned at measured (912,547) + 64, measured AFTER the final edit.
 *
 *  2026-09-10 (Group P, review round 4) — 912,611 -> 912,681, a raise of 70.
 *  (+127 against `main`'s 912,554.)
 *
 *  Round 4 found that round 3 had LOOSENED `store/cellEdit.ts`'s edit guard from
 *  `pending != null` to `rowsAreSampled`, re-opening a silent data-loss path: the
 *  two answer different questions (may a SIDECAR be indexed, versus is `d.data`
 *  about to be thrown away by `installBookData`). Restoring the correct condition
 *  and extending it to the three CELL writes — which were equally destructive and
 *  unguarded — is what these bytes are: three more guard call sites in a
 *  synchronous store slice, plus the `preview_sampled` plumbing tests' production
 *  counterparts. No lazy boundary exists for a store slice's own guards.
 *
 *  Pinned at measured (912,617) + 64, measured after the final edit — which for
 *  once means after the LINE-ceiling fix too, since trimming a comment moves no
 *  bytes but re-running the build is the only way to know that rather than assume
 *  it.
 *
 *  2026-09-10 (Group P, review round 5) — 912,681 -> 912,838, a raise of 157.
 *  (+284 against `main`'s 912,554.)
 *
 *  Round 5 found two MORE unguarded mutation sites, and these CORRUPT data rather
 *  than lose an edit: `computedColumns.addFormula`/`updateFormula`/`removeFormula`
 *  and `recode` wrote `formulas` onto a pending dataset, where the formula survives
 *  the resolve but the preview's labels do not — so `baseCount = labels.length -
 *  formulas.length` then treats a REAL measured channel as the computed one and
 *  overwrites its imported values under its own label.
 *
 *  These bytes are the fix: `store/pendingEdit.ts` (the guard's own module, because
 *  four earlier rounds each added a COPY of the rule instead of a home and three of
 *  those copies were wrong at some point) plus four call sites. No reduction is
 *  available — a store slice's own guard cannot be lazy, and the module is imported
 *  by three eager slices.
 *
 *  WORTH NOTING WHERE THIS SERIES OF RAISES CAME FROM: the eager cost of this whole
 *  feature is guards and one shared predicate, spread over five rounds because
 *  nothing detected a MISSING guard. That detector now exists
 *  (`architecture.test.ts`'s pending-edit ratchet), so the next site should cost a
 *  test failure rather than another review round and another raise.
 *
 *  Pinned at measured (912,774) + 64, measured after the final edit.
 *
 *  2026-09-10 (Group O-1, JMP_GAP J1) — NO pin change; recorded because the
 *  measurement came within 4 bytes of it and the next slice has almost no room.
 *  Unifying the five private copies of "a column's category levels" behind
 *  `lib/categorical.ts` measured 912,842 — FOUR BYTES OVER, so the ratchet
 *  failed the build on a refactor that is near-neutral by construction. Rather
 *  than raise for 4 bytes, the fix was a real reduction in the same spirit:
 *  `barlayout.ts` carried its own private `colValues` implementing the same
 *  `-1 = x/time` column-read convention as the new accessor's `columnOf`, so
 *  that duplicate was removed too. 912,842 -> 912,784, i.e. 54 UNDER the pin.
 *  Not lowered to `measured + 1,024`: that would RAISE this pin, and 54 bytes
 *  is a refactor netting out slightly negative, not a diet pass. The 54 bytes
 *  are the whole headroom O-2 (the user-settable order itself) has to work in.
 *
 *  CORRECTED after the review round, because the paragraph above measures the
 *  wrong thing: 912,842 -> 912,784 is an INTRA-DEVELOPMENT delta (before and
 *  after deleting `colValues`), not this change's cost. Measured commit to
 *  commit with a lock-matched node_modules, the parent was 912,775, so the
 *  refactor was +9 bytes, NOT "netting out slightly negative". Headroom went
 *  63 -> 54, i.e. the refactor spent 14% of it. The review round's own fixes
 *  (migrating the sixth levels copy in variability.ts, dropping a single-caller
 *  wrapper in plotGroupSplit.ts) then measured 912,758 — 80 under the pin and
 *  17 under the parent, so the WHOLE of Group O-1 is finally a small net
 *  reduction. Pin unchanged at 912,838: still not a diet pass, and lowering it
 *  to `measured + 1,024` would raise it.
 */
/*  2026-09-10 (Group O-2a, JMP_GAP J1) — 912,838 -> 913,579, a RAISE of 741.
 *  Measured 913,515 (677 over the old pin), pinned at measured + 64 to match
 *  the tight margin the recent entries use rather than the +1,024 cap.
 *
 *  WHAT GREW, and why none of it can be deferred: the user-settable categorical
 *  level DISPLAY order. Its eager cost is (a) the ordering branch inside
 *  `lib/categorical.ts`'s `categoryLevels`, which is called INLINE IN RENDER
 *  from ~15 surfaces (bar/box axis, categorical x, group split, Tabulate, the
 *  stat stage, facets, Fit Y by X, variability, By) and so is eager by
 *  definition; (b) `sanitizeLevelOrder`, reached from `parseWorkspace`, which
 *  `store/workspaceIO.ts` imports STATICALLY — workspace parsing is already in
 *  the eager graph, so relocating the sanitizer buys nothing and making
 *  workspace lazy is a far larger change than this feature; (c) the
 *  channel-index-keyed family that a new DataStruct field obliges — the column
 *  strip, the deep copy, the merge carry — all of which sit in eager core
 *  modules. `lib/merge.ts` is ALREADY dynamically imported, so its share costs
 *  nothing here.
 *
 *  A lazy split was looked for first, as this header requires, and there is no
 *  panel or user-action-gated module behind any of it.
 *
 *  TWO REDUCTIONS WERE TAKEN BEFORE RAISING, recovering 109 bytes (786 -> 677
 *  over): `levelOrderFor` stopped filtering its codes on every call — the
 *  accessor matches with `Set.delete`, and a `Set<number>` never contains a
 *  string/null/NaN, so junk fails to match anyway and the filter was an
 *  allocation on a render-path function for an identical result — and
 *  `stripCatLevels` collapsed into the generic `stripChannelKeyed` it had
 *  become a one-line wrapper around.
 *
 *  A THIRD REDUCTION WAS REJECTED, deliberately: dropping the parse-time
 *  `sanitizeLevelOrder` would have saved ~20 lines, and the accessor is
 *  structurally robust without it. But that sanitizer stops junk being written
 *  back out on save and keeps the store clean, and byte pressure is the wrong
 *  reason to remove a safety net. Recorded so the next person does not
 *  "rediscover" it as free savings.
 */
/*  2026-09-10 (Group O-2a, CORRECTED after CI) — 913,579 -> 914,015. The
 *  RAISE ITSELF was already justified above and that reasoning is unchanged;
 *  what was wrong was every NUMBER in it, because the builds they came from
 *  were stale.
 *
 *  CI failed this check at 892.5 kB over a 892.2 kB budget while the same
 *  commit measured 892.1 kB locally and reported BUILD exit=0. Reproduced by
 *  running `npm ci` first, exactly as the workflow does: the local build then
 *  matched CI byte for byte. The cause is vite's transform cache under
 *  `node_modules` — it served cached output for the very files being edited,
 *  so a local rebuild silently under-reported this change by 436 bytes.
 *  `main` measures 912,758 either way, which is what proves it was the EDITED
 *  files' cache and not a dependency-version drift.
 *
 *  TRUE numbers, all from clean `npm ci` builds:
 *      main            912,758
 *      this change     913,951   (+1,193, not the +741 claimed above)
 *  Pinned at 913,951 + 64. The lazy-split search and the two reductions
 *  recorded above all still stand; only the arithmetic was fiction.
 */
/*  2026-09-11 (BUG-009, PR #349) — 915,377 -> 915,646.
 *
 *  Measured, both builds from the SAME `node_modules` after one `npm ci`, and
 *  the branch figure reproduces CI byte for byte (CI: 894.2 kB over a 893.9 kB
 *  budget; local, cached: the same 894.2 kB — so the transform cache was not
 *  lying this time, and the overage is real):
 *      main                     914,761
 *      first attempt            915,684   (+923, 307 over)
 *      after two reductions     915,582   (+821, 205 over)
 *      after the lazy split     915,393   (+632,  16 over — reverted, see below)
 *      after review round 2     915,671   (+910)
 *  Pinned at 915,671 + 64, the same "+64" convention as the entry above.
 *
 *  Round 2 of review cost 89 bytes on top of the 821, and each is a correctness
 *  fix rather than a feature: `lastBookError` compares `token` too (an upload
 *  `BookSource` has no `path`, so without it the identity check degenerated to
 *  `bookId` alone for exactly the expired-upload-token case this bug names);
 *  `truncateReason` is shared, so `lib/workbookTransfer` stops interpolating an
 *  unbounded backend `detail`; and that refusal no longer calls a book dead for
 *  good when the record says only that its last attempt failed. The
 *  lockfile is identical to main's, which is what makes the two comparable.
 *
 *  WHAT THE 821 BYTES BUY. A lazy Origin book whose fetch fails for good (a
 *  moved source, an expired upload token) used to be described exactly like one
 *  arriving imminently — "try again in a moment", forever — across five separate
 *  surfaces. The eager cost is `lib/bookData.lastBookError` plus the failure
 *  record it reads, and `store/pendingEdit.pendingStatusMessage`, whose two
 *  message STRINGS are most of the weight.
 *
 *  A REDUCTION WAS TAKEN FIRST, and it was not enough: the record's source
 *  identity went from a built key string to a direct three-field comparison and
 *  the `reasonOf` wrapper was inlined, together worth ~100 bytes (915,684 ->
 *  915,582). What remains is the message text itself.
 *
 *  THE LAZY SPLIT THIS FILE PRESCRIBES WAS BUILT, MEASURED, AND REVERTED — read
 *  this before trying it again. The failure text above says "Do NOT raise the
 *  budget. Make the new code lazy instead... anything only needed after a user
 *  action can be a dynamic import()", and a refusal message does qualify, so the
 *  two message strings were moved to a `lib/pendingMessage.ts` reached from
 *  `refusePendingEdit` through `import()`. It WORKED, arithmetically: 915,582 ->
 *  915,393, worth 189 bytes, leaving a 16-byte residue. It was still the wrong
 *  trade, for two measured reasons:
 *
 *    1. IT BROKE THE GUARD, and only a test said so. Looking the failure reason
 *       up inside the lazily-imported formatter runs it after the guard's retry
 *       kick has settled and cleared the record — so a book that had genuinely
 *       died was reported as "still loading its full data", the exact confusion
 *       BUG-009 exists to remove. Fixable (pass the reason in), and fixed, but it
 *       shows the split is not the free refactor it looks like.
 *    2. THE SYNCHRONOUS STATUS IS PART OF THE CONTRACT. Nine assertions (eight tests) across
 *       `cellEdit.test.ts`, `computedColumns.test.ts`, `levelOrder.test.ts` and
 *       `rowState.test.ts` read the status immediately after a refused action.
 *       Making it async to save 189 bytes — 0.02% of the eager bundle — rewrites
 *       four suites' expectations and leaves an error message about a failed
 *       fetch itself depending on a chunk fetch.
 *
 *  So the budget moves and the guard stays synchronous. The remaining eager cost
 *  could not be made lazy in any case: `lastBookError` and the record it reads are
 *  written by `installBookData` on the eager store path and read synchronously by
 *  `lib/workbookTransfer`.
 *
 *  A THIRD "REDUCTION" WAS REJECTED outright: shortening the user-facing message
 *  would have closed the gap. That is the same mistake as shaving an explanatory
 *  comment to fit a module ceiling, only aimed at the user instead of the next
 *  maintainer — the message IS the deliverable here.
 *
 *  MEASURED, not assumed: `_resetBookTransportForTests` is tree-shaken and costs
 *  0 bytes (removing it moved the total not at all).
 */
/*  915,735 -> 917,635 (2026-09-11, Group R / R2b: the "then by" picker that makes
 *  nested two-factor box grouping reachable). Measured 916,661 after `npm ci`,
 *  which is the CI-faithful number — 926 over the old budget — leaving the same
 *  ~1 kB of headroom the BUG-009 move left.
 *
 *  WHAT THE WEIGHT IS. #351 added the nested COMPUTE (`lib/nestedLevels.ts`,
 *  `groupsByNestedCategory` and its indexed twin, `nestedLabel`) and nothing
 *  eager imported it, so rollup shook it out and #351 cost ~nothing. R2b wires
 *  it into `lib/statstage.resolveGroups`, which the Stat Stage calls
 *  synchronously inside a `useMemo` during render — so the compute arrives in
 *  the eager bundle for the first time, along with the picker's own JSX and the
 *  four masking rules. It is new functionality, not new indirection.
 *
 *  TWO REDUCTIONS WERE TAKEN FIRST, and together they were not enough:
 *    1. `groupsByNestedCategory` and `groupsByNestedCategoryIndexed` were
 *       near-identical copies of the same triple loop. They are now one walk
 *       (`nestedCells`) plus a two-line projection, which also turns their
 *       "MUST stay in lockstep" comment into a structural guarantee. Worth
 *       ~0.1 kB: 895.2 kB -> 895.1 kB. (I wrote "~0.4 kB" in that file's header
 *       before measuring it, and corrected it.)
 *    2. Moving `exportFacetedFigure` out of the hook (it closed over six
 *       locals) shrank `useStatStage.ts` from 634 to 569 lines against its pin.
 *       That was a line-ceiling fix, not a byte fix; it cost ~0.1 kB eager.
 *
 *  THE LAZY SPLIT THIS FILE PRESCRIBES WAS BUILT, MEASURED, AND REVERTED — for
 *  the SECOND time (the BUG-009 block below is the first). The failure text says
 *  "anything only needed after a user action can be a dynamic import()", and the
 *  server-side figure export qualifies exactly: `exportFigure` is already async,
 *  and unlike the BUG-009 case the moved code reads no live state — every input
 *  arrives as an argument, so when it loads cannot change what it returns. The
 *  correctness objection that sank the last attempt does not apply here.
 *
 *  It lost on the arithmetic instead. `await import("./statStageExport")` made
 *  the EAGER total WORSE: 895.2 kB -> 895.6 kB. Rollup emitted a 1.93 kB
 *  `statStageExport` chunk and the chunk plumbing, plus the shared modules it
 *  could no longer fold into the eager graph, cost more than the 1.93 kB it
 *  moved. Reverted to an eager import.
 *
 *  So the lesson from BUG-009 needs widening: the prescription is worth TRYING
 *  and is not worth ASSUMING, in either direction. Build it, read the number,
 *  and be willing to throw it away — twice now the number has disagreed with a
 *  sound-sounding argument.
 */
/*  917,635 -> 918,800 (2026-09-12, Group S: the Data Filter joins undo, plus its
 *  review round). Measured 917,829 after `npm ci` — 194 over — leaving ~1 kB of
 *  headroom, the same margin the two moves before this left.
 *
 *  WHAT THE WEIGHT IS, and why none of it can be lazy: this is UNDO machinery on
 *  the store's eager path. `recordHistoryCoalesced` + `endHistoryRun` + `closeRun`
 *  in store/history.ts, `sameFilter` in store/rowState.ts, the gesture-boundary
 *  handlers in DataFilterPanel, and a narrowed `isEditing`. Every one of them
 *  runs while the user is editing; there is no "after a user action" boundary to
 *  put a dynamic import() behind, because the action IS the trigger. The lazy
 *  prescription in the failure text does not apply here — unlike the R2b case
 *  below it, where it did apply, was tried, and lost on the numbers anyway.
 *
 *  TWO REDUCTIONS WERE TAKEN FIRST, worth ~100 bytes together (896.4 -> 896.3 kB):
 *    1. `isEditing`'s type check was an allowlist of seven text-like input types
 *       in a Set; it is now a three-alternative regex naming the types that have
 *       NO text to undo. Smaller, and the default flipped to the safe side — an
 *       input type nobody has considered yet now keeps the browser's own field
 *       undo instead of having Ctrl+Z stolen.
 *    2. `undo` and `endHistoryRun` both strip a `coalesceKey` off an entry; that
 *       destructuring rest-strip is now one shared `closeRun` helper.
 *
 *  A THIRD REDUCTION WAS REJECTED: replacing `sameFilter`'s field-by-field
 *  comparison with a JSON.stringify compare would be shorter code. It would also
 *  be wrong the first time two identical filters were built with their keys in a
 *  different order, and that is the kind of silent wrongness this whole group
 *  exists to remove.
 */
/*  NO MOVE (2026-09-12, Group AB: baseline "Fit from region" — the
 *  optional 2-D y-box, MATLAB `onBGMouseUp` parity, PORT_CHECKLIST's last
 *  "Remaining (optional)" item on that row). Built on fe40adb5 it measured
 *  919,177 after `npm ci` (377 over the 918,800 budget of the time) and moved
 *  the pin to 920,201; integrated on top of Group U's 920,400 move below, the
 *  combined tree measures 919,699 B (898.1 kB) after `npm ci`, inside that budget,
 *  so this entry records the cost and its reductions without a second move.
 *
 *  WHAT THE WEIGHT IS, and why none of it can be lazy: the rubber-band gesture
 *  itself — `lib/uplotOpts.ts`'s `cursor.drag`/`setSelect` (region now tracks y
 *  too, past a pixel threshold) and `components/Stage/usePlotStageActions.ts`'s
 *  `onRegionSelect` (clamps the y span to the plotted y-extent) plus
 *  `lib/regionSelect.ts`'s `withYRange`. All three sit on the plot's core drag
 *  path, built and wired the instant the Stage mounts — the same reachability
 *  every OTHER interactive plot tool (zoom/pan/measure/select) already has, not
 *  a baseline-specific add. The baseline-specific HALF (the workshop's y-min/
 *  y-max fields, `useBaseline.ts`'s params, the request wiring) costs nothing
 *  here: `BaselinePanel`/`useBaseline.ts` load only from `AppOverlays.tsx`'s
 *  `lazyPanel()`, so that half was already off this budget before it was written.
 *
 *  TWO REDUCTIONS WERE TAKEN FIRST:
 *    1. The y-extent scan reuses `plotDecimate.xExtent` (already eager via
 *       PlotViewport) per plotted series instead of a duplicate min/max loop —
 *       measured in isolation (uplotOpts.ts held at its pre-feature version):
 *       342 B added with a self-contained loop, 329 B with the reused scanner.
 *       Saved 13 B.
 *    2. Two UI hint strings ("Drag to select a background range…") gained a
 *       "(drag down too for a y-box)" aside in `lib/plotToolbarDefs.ts` and
 *       `components/Stage/PlotReadouts.tsx`. Both reverted to their original
 *       text — the region tool's own box-edge fields already show the y-range
 *       once picked, so the aside was decoration, not the readout. Saved 56 B
 *       (919,233 -> 919,177).
 *
 *  A THIRD "REDUCTION" WAS REJECTED: dropping the y-extent clamp (send the raw
 *  drag's y0/y1 straight through) would read as a savings but is a behavior
 *  cut, not an implementation one — it is the one bit of parity with the
 *  existing x-only clamp (`clampPlottedRange`) this feature exists to extend,
 *  and `usePlotStageActions.test.ts`'s own "clamps the y-range to the plotted
 *  y-extent" case would go red for real, not as a sabotage.
 */
/*  918,800 -> 920,400 (2026-09-12, Group U: the P3.3 opt-in auto dash/marker
 *  cycle). REWRITTEN 2026-09-13, FOURTH review round — AGAIN measured against
 *  an ancestor rather than the real parent, the same mistake this block exists
 *  to police. The budget itself is unchanged and is NOT moved again.
 *
 *  Why rewritten three times, for three shapes of the same mistake.
 *
 *  The ORIGINAL block measured against `3145fe33`, which is not in this
 *  branch's history at all (it lived only on the first rework's worktree).
 *
 *  The SECOND rework measured against `2b60d4e6`, which IS an ancestor — but
 *  FIVE commits behind the actual parent of that work, `5f65ec8a`: `78cbc808`
 *  (a twelve-finding Library fix, the most likely mover), `d8c6f0f3` (a
 *  test-only pin) and `55870ed8` (a plans-only docs commit) came first, and
 *  only the last two, `ed596ec3` and `5f65ec8a` itself, are the region 2-D
 *  y-box work that block blamed alone. So its "156 B smaller than the tree it
 *  builds on, 810 B under budget" came off a stale baseline: `1b60872a`
 *  measures 920,089 here, which is 311 B under budget, not 810. That is not
 *  the whole story either — the second round ALSO mis-measured its OWN tree:
 *  it claimed 919,590 B for `1b60872a`/`dc0dbae9`, and that same tree checks
 *  out at 920,089 here, 499 B off. A stale baseline explains a wrong DELTA; it
 *  cannot explain a wrong measurement of one's own build — that was a second,
 *  separate mistake the second block never named.
 *
 *  The THIRD rework then repeated the identical mistake in a new shape: it
 *  measured against `dc0dbae9`, an ancestor of THIS commit's real parent
 *  `6797e77c` — two commits back, across `d6e67fb7` (P3.4's export-cancel
 *  work), which moved substantial frontend code onto lazy import paths and
 *  shifted the bundle by roughly 4.4 kB. Every headline figure in that block
 *  ("parent 920,089", "this work 920,031", "58 B smaller", "369 B under
 *  budget") reproduces exactly on `dc0dbae9` and is off by ~4.45 kB here.
 *  AN ANCESTOR IS NOT A PARENT — measure against the tree you are actually
 *  building, not a tree that happens to still be in the branch's history.
 *
 *  MEASURED HERE, each one a clean `npm ci` and a `node_modules/.vite` wipe
 *  followed by `npm run build` (the workflow's own two steps), eager total
 *  summed exactly as this script sums it:
 *
 *    6797e77c   915,638   the THIRD round's real parent on this branch
 *    95a211fc   915,587   the third round's commit
 *
 *  So the third round was 51 B SMALLER than the tree it actually built on, and
 *  4,813 B under the 920,400 budget. (The FOURTH round's own numbers are the
 *  cd402c1b / 916,102 table below — a different parent, because the export-
 *  cancel work landed in between.) The saving is a wash rather than a diet:
 *  the display-list refusal moved OUT of `figureSpec.ts` and the three-clause
 *  cycle gate the four call sites each spelled out became one shared
 *  `seriesStyleCycle.windowCyclesSeriesStyles`, which paid for the two new
 *  `CycleView` fields and the Publication Preview's window lookup.
 *
 *  THIS ROUND'S OWN FIX COST, measured against ITS real parent. That parent is
 *  NOT `95a211fc`: the P3.4 export-cancel fix round (`cd402c1b`) landed on the
 *  branch in between, and it is the commit that took the bundle from 915,587
 *  to 916,102 (+515 B, recorded in its own dated entry below). The fourth
 *  round's fix agent measured its work against `95a211fc` and charged that
 *  515 B to F4 — the ancestor-is-not-a-parent mistake, a fourth time, caught
 *  by the orchestrator re-measuring both trees before the push. Measured
 *  after `npm ci` and a `node_modules/.vite` wipe, summed exactly as this
 *  script sums (module script + modulepreload):
 *
 *    cd402c1b   916,102   this commit's real parent on this branch
 *    this work  916,102   F4 applied (round four)
 *
 *  F4 (`canonicalSession.ts` now calls `store/windowDocuments.ts`'s
 *  `plotWindowView(target)` instead of reading `target.view` directly, so an
 *  unfocused target is judged from its DOCUMENT, the same projection the
 *  canvas uses) costs 0 B: `figureDocumentToPlotView`'s dependency graph was
 *  already reachable from this chunk, so the import moved no boundary. The
 *  agent also tried inlining `figureDocumentToPlotView(target.document)` and
 *  measured the same 916,102 either way, which is consistent with a zero-cost
 *  import rather than the "no free shape exists" it concluded. Kept the
 *  import: calling the actual shared function `WindowCanvas.tsx` also calls is
 *  the point of the fix, and a hand-inlined reimplementation would create
 *  exactly the drift risk this file's own header warns against. 4,298 B under
 *  the unmoved 920,400 budget.
 *
 *  ONE MEASUREMENT WORTH KEEPING FROM THE THIRD ROUND, because it cost 626 B
 *  before it was caught — measured on that round's own (superseded) tree, not
 *  reproduced here. The first shape of that round had
 *  `figurebuilder/canonicalSession.ts` import the focused-window selector from
 *  `components/Stage/useStageSeriesCycle.ts`. That is one import of one
 *  already-eager function, and it measured 920,715 on that tree — 315 B OVER
 *  that tree's budget, +626 B against `dc0dbae9`. Moving the shared decision
 *  down into `lib/seriesStyleCycle.ts` (which both files already imported)
 *  avoided it with identical behaviour. A cross-directory import can move a
 *  chunk boundary; an import into a module both sides already pull does not.
 *  Build before assuming a one-line import is free. (The FOURTH round's own
 *  F4 fix added a different cross-directory import —
 *  `canonicalSession.ts` -> `store/windowDocuments.ts`'s `plotWindowView` —
 *  and re-measured it directly on the real tree rather than trusting this
 *  lesson to generalize; see the F4 entry in PRIMARY_SOFTWARE_AUDIT_PLAN.md.)
 *
 *  WHY THE BUDGET STAYS AT 920,400 rather than dropping to match. It was moved
 *  for the COMBINED Group U + Group AB tree (see the Group AB block above, which
 *  records the same tree at 919,699 before later commits landed), and those
 *  groups are still landing in parallel; a pin lowered to this branch's number
 *  would fail the next group's merge for a reason that has nothing to do with
 *  its own weight. The `EAGER_JS_BUDGET - SLACK` floor is 880,400, so this
 *  measurement is nowhere near forcing a reduction.
 *
 *  WHAT THE WEIGHT IS. The cycle itself is small: one resolver, two
 *  vocabulary arrays and four predicates in lib/seriesStyleCycle.ts. The cost is
 *  the PARITY WIRING, which is the whole point. The first cut kept the on/off
 *  flag in a module-level singleton that every `buildOpts`/`buildExportStyles`
 *  caller inherited silently, and review found five render paths cycling on
 *  screen with no export that could reproduce them. The fix makes the cycle an
 *  explicit argument — display POSITIONS — that a call site must pass, so each
 *  canvas and the export that reproduces it are wired as one pair and a path
 *  that has not wired its export stays uncycled by default. That threading — two
 *  hooks, three props, one extras field on each of two entry points, and one
 *  resolve-before-publish in the snapshot seam — is the byte cost, and it cannot
 *  be lazy: it runs during the first paint of the default plot.
 *
 *  REDUCTIONS TAKEN, measured on the THIRD round's (superseded) tree rather
 *  than argued, and not re-measured here — see the note above about
 *  quoting off-tree deltas forward:
 *    1. The "Vary dash & marker" checkbox is hand-written `qz-check` markup
 *       rather than `primitives/Checkbox`, which is deliberately NOT in the eager
 *       bundle (its header records that every other consumer is a lazy panel).
 *       Measured both ways on that tree: 920,133 with the import, 920,031
 *       without — 102 B. Worth recording that this number MOVES with the
 *       module graph: the first review predicted ~590 B off the original
 *       commit's graph, the first rework measured 74 B off its own, the
 *       second 111 B, and it was 102 B on the third. Re-measure it; do not
 *       quote it forward.
 *    2. `DefaultTrace` went to lib/types.ts beside `LineStyle`/`MarkerShape`
 *       rather than to lib/markers.ts, because eight of the ten files that need
 *       it already import from lib/types and could take it on an EXISTING import
 *       line. That was a line-ceiling decision first (two of those files sit
 *       exactly on shrink-only pins) and it costs nothing here.
 *    3. `resolveSeriesStyle` still carries no "nothing left to assign" fast path
 *       and no `Number.isFinite` index guard (kept from the first rework). The
 *       positions array is the gate, so an out-of-range index simply has no entry
 *       and the function returns the caller's own reference.
 *
 *  A REDUCTION REJECTED, for the second time: collapsing the two marker branches
 *  into one (an explicit `style.marker` and the ambient Scatter / Line + markers
 *  default trace) is shorter code and is exactly what the first cut did. It is
 *  also findings 5 (round one) and 1 (round two) — the export emits a marker only
 *  for an explicit `style.marker`, so a glyph taken from the default trace is
 *  drawn on screen and dropped from the PDF. `markers.markerDecision` keeps the
 *  two branches in ONE function precisely so they can be shared without being
 *  merged. Bytes do not buy that back.
 *
 *  A SECOND ONE REJECTED: splitting the palette (`cssVar`/`SERIES_VARS`/
 *  `seriesColor`) back out of lib/seriesStyleCycle.ts into its own module would
 *  make lib/publicationStyles.ts's "persistence never pulls screen colour code
 *  in" header literally true again — the first rework folded the palette in, and
 *  that header's own `MARKER_SHAPE_VALUES` import then crossed it. Folding those
 *  modules together is what the first rework measured at -379 B, so unfolding
 *  them to satisfy a comment would spend real bytes on prose. The header was
 *  rewritten to state what actually holds (the separation from lib/exportStyles,
 *  which is the one that carries weight) instead.
 *
 *  FOR THE RECORD, the numbers from the three superseded blocks, none of which
 *  should be quoted forward: the ORIGINAL block's base of 918,658 (against
 *  `3145fe33`, not in this history) and its "residual 593 B is parity wiring",
 *  which conflated the amount OVER the old budget with the feature's cost; the
 *  SECOND block's 918,459 / 919,746 / 919,590 triple with its "156 B smaller,
 *  810 B under budget", whose 919,746 baseline is `2b60d4e6` rather than the
 *  parent `5f65ec8a` (and whose own 919,590 was itself 499 B off, above); and
 *  the THIRD block's `dc0dbae9` 920,089 / this-work 920,031 pair, whose
 *  baseline is two commits short of the real parent `6797e77c` (915,638) — the
 *  intervening `d6e67fb7` moved ~4.4 kB, so every headline number in that block
 *  reproduces cleanly on its own (wrong) tree and is off by the same ~4.45 kB
 *  here. The feature's whole-history cost is deliberately not restated:
 *  `d28fcd6e` IS an ancestor, but its 918,459 was measured in the second round
 *  and not here, and the only numbers this block stands behind are the two it
 *  measured itself.
 *
 *  2026-09-13 — P3.4 export-cancel (d6e67fb7): export-csv/export-hdf5/
 *  export-page's command bodies moved off the eager path to the SAME
 *  click-only dynamic-import pattern export-figure/export-origin already
 *  used, as a side effect of giving each its own cancellable pendingOps
 *  entry rather than letting store/commands.ts's runAction wrap the
 *  returned promise in a second, non-cancellable op (see lib/
 *  exportActive.ts's header). Measured after `npm ci`: 920,089 -> 915,638
 *  B, -4,451 B net (despite the new cancel machinery being added, not
 *  removed). EAGER_JS_BUDGET stays at 920,400 — SLACK is 40,000, so
 *  915,638 is nowhere near the `EAGER_JS_BUDGET - SLACK` floor (880,400)
 *  that would force a lower pin.
 *
 *  Same day, adversarial-review fix round on the commit above (silent-
 *  cancel-during-resolve, the ParamDialog-backdrop-swallows-Cancel bug, and
 *  unhandled dynamic-import rejections — see lib/exportActive.ts's
 *  `cancelled`/`gerund` additions and commands/fileCommands.ts's
 *  `runLazy`). REWRITTEN 2026-09-13 (second adversarial-review round, same
 *  day): the original entry here recorded 916,153 B, "+515 B over the
 *  915,638 above", "4,247 B under budget" — the delta was measured against
 *  `d6e67fb7` (the P3.4 feature commit itself), not this commit's actual
 *  parent, and the absolute figure was 51 B too high (exactly what
 *  `95a211fc`, the dash/marker-cycle block above, shaved off on the same
 *  day) — the tree that produced 916,153 did not contain that change.
 *  Correct, measured against the real parent: 916,102 B, +515 B over the
 *  parent's 915,587 B (`d6e67fb7` itself measured 915,638 B), 4,298 B under
 *  budget.
 *
 *  Second adversarial-review round on THAT commit (honest clipboard-cancel
 *  docs and status wording, the export-figure double-registration guard,
 *  exportActive's silent resolve-to-`undefined` return, per-op Cancel
 *  accessible names, a widened weak-wait-ratchet regex, and a couple of
 *  test-hygiene fixes — see this same round's additions to
 *  lib/exportActive.ts, lib/clipboard.ts, components/Shell/StatusBar.tsx,
 *  and commands/fileCommands.ts). Its REAL parent on this branch is
 *  `51346052` (the dash/marker-cycle round-four fix, which measures 916,102 B
 *  — F4 there cost 0 B, so cd402c1b and 51346052 measure the same), NOT
 *  `95a211fc`: the fix agent measured against 95a211fc and reported "+595 B",
 *  which is the two export-cancel fix rounds ADDED TOGETHER. Both trees
 *  re-measured by the orchestrator after `npm ci` and a `.vite` wipe:
 *
 *    51346052   916,102   this commit's real parent on this branch
 *    this work  916,182   +80 B for the round-two fixes
 *
 *  4,218 B under the unmoved 920,400 budget, nowhere near the
 *  `EAGER_JS_BUDGET - SLACK` floor.
 *
 *  2026-09-13 — BUG-010 (`migrationWarnings` reach the user on every load
 *  path): one shared `notifyMigrationWarnings` toast helper in
 *  store/toasts.ts, called from lib/applyRecoveryChoice.ts (already lazy,
 *  free), useWorkspaceAutosave.ts, store/workspaceIO.ts and
 *  store/workbookTransfer.ts — three eager sites plus the helper. The fix
 *  agent measured its work on a stale tree (500cc64d, budget then 918,800)
 *  and raised the pin there; that raise was DROPPED on cherry-pick because
 *  this tree has headroom. Measured here by the orchestrator against the
 *  real parent (`npm ci`-fresh node_modules, `.vite` wiped):
 *
 *    bc8f14fa   916,182   parent (greyscale export commit)
 *    this work  916,380   +198 B, 4,020 B under the unmoved 920,400 budget
 */
/**
 * 2026-09-20 — pin RAISED 879,420 -> 881,442 for BUG-009's first
 * resolve-then-apply slice. Measured eager JS is 880,418 B; the new pin is
 * measured + 1,024 B. This is the store contract that queues row exclusion
 * and filter intent until a lazy Origin book resolves, cancels older queued
 * writes when a newer Clear supersedes them, and prevents a stale fetch/edit
 * from crossing into an unrelated replacement dataset that reused the id.
 *
 * A lazy split was tried first: moving the await/error/status machinery behind
 * resolvePendingEdit's user-action import measured 860.2 kB rounded, versus
 * 859.8 kB inline, because Vite added its shared dependencies to modulepreload.
 * The split was reverted. The remaining code must be eager: row-state actions
 * and Clear invalidation decide whether to queue before any mutation/history
 * write, and lazy-loading that decision would itself reorder the edit.
 *
 * 2026-09-20 — pin RAISED 878,182 -> 879,420 for BUG-009 preview-row-state
 * migration. Measured eager JS is 878,396 B; the new pin is the required
 * measured + 1,024 B margin. This is store lifecycle code: when a lazy Origin
 * preview is replaced, exclusions must be translated before the atomic data
 * swap and value filters must survive. Deferring it would briefly publish a
 * full dataset with preview indices, so it cannot sit behind a panel.
 *
 * Two lazy splits were tried first and rejected by measurement. Dynamically
 * importing only the 0.39 kB mapper still measured 858.0 kB rounded, 0.4 kB
 * over the old pin because its loader consumed the same eager bytes. Moving
 * the whole installer behind the action boundary measured 858.7 kB rounded,
 * 1.1 kB over, because Vite promoted its already-shared API dependencies into
 * modulepreloads. A clipboard-import split was also measured at 858.5 kB and
 * rejected. All three changes were reverted.
 *
 * 2026-10-02 — pin LOWERED 844,997 -> 841,233 after batch 27 (real-corpus plot
 * audit fixes + bundle diet slice 21). Measured eager JS is 840,209 B
 * (`.vite` wiped); the new pin is measured + 1,024 B.
 *
 * 2026-10-03 — pin LOWERED 841,233 -> 841,021 after batch 29 (plot audit
 * round 3; the magnifier inset moved behind its own chunk). Measured eager JS
 * is 839,997 B after `npm ci` with `.vite` wiped; pin is measured + 1,024 B.
 *
 * 2026-10-03 (bundle diet slice 22, `plans/BUNDLE_HEADROOM.md`) - pin
 * LOWERED 841,021 -> 834,639 (`measured + 1,000`). Plot audit rounds 2-4 and
 * the batch figure builder had left 16 B of headroom. Six halves of eager
 * modules that only lazy modules call moved out, each imported by its own
 * path; no `import()` was added. Exact bytes, `npm ci`-fresh, `.vite` wiped
 * before each build, 82 eager chunks throughout:
 *   `8c6ea3a` (parent)                                 841,005
 *   + dataset context-action registry                  837,565  (-3,440)
 *   + workbook-row Quick Plot gate                     836,770  (-795)
 *   + Library open dispatcher                          835,647  (-1,123)
 *   + encodings' facet/export wire                     834,555  (-1,092)
 *   + book-switcher helpers, fit-step decoder          833,639  (-916)
 * Net: -7,366 B, leaving 1,000 B of headroom.
 *
 * 2026-10-08 (bundle diet slice 24, `plans/BUNDLE_HEADROOM.md`) - pin
 * LOWERED 834,639 -> 834,257 (`measured + 2,000`). Nine halves of eager
 * modules that only lazy modules call moved out, each imported by its own
 * path; no `import()` was added. Exact bytes, `npm ci`-fresh, `.vite` wiped:
 * `cd6b941b` (main after PR #554) measured 834,605; merged with this slice,
 * 832,257 (-2,348 B). The 2,000 B of headroom is BANKED on purpose for the
 * queued Dependabot #548 (vite 8.3.2, +165 B preload helper) and the
 * pending plot batch (~+223 B); do not spend it on anything else.
 *
 * 2026-10-14 — pin RAISED 834,257 -> 837,509 for editable XRD reference
 * patterns. Clean-install measured eager JS is 836,485 B; the new pin is the required
 * measured + 1,024 B margin. The file parser, preview table, wavelength
 * conversion, and controls already live in the existing lazy Reductions
 * chunk. The remaining growth is irreducible first-paint contract code:
 * PlotView must synchronously validate a persisted stick before a project is
 * exposed, and the always-eager plot renderer must draw a reopened stick on
 * its first frame. Deferring either would publish unvalidated state or flash
 * a saved plot without its scientific overlay. The review pass removed
 * repeated per-stick provenance (one durable group label now carries it),
 * reducing the measured overage before this minimal raise.
 *
 * 2026-11-13 (bundle diet slice 25, `plans/BUNDLE_HEADROOM.md`) - pin
 * LOWERED 837,509 -> 827,796 (`measured + 6,000`). No source module moved
 * and no `import()` was added: `vite.config.ts` now writes every module the
 * entry runs at startup into the entry chunk (a `codeSplitting` group on
 * Rolldown's `$initial` tag, with `includeDependenciesRecursively: false`).
 * Automatic splitting had spread that code over 87 chunks, all of them
 * preloaded before first paint, and every boundary between two of them cost
 * an import and an export statement. Exact bytes, `npm ci`-fresh, `.vite`
 * wiped, `tsc -b --force`, `npm run build`:
 *   `d5c8ffba` (parent)                 836,984   87 eager chunks, 470 JS files
 *   + the `$initial` group, defaults    833,354   (-3,630; measured, NOT kept:
 *                                                 15 re-exported lazy halves
 *                                                 came back into the chunk)
 *   + `includeDependenciesRecursively:
 *      false` (this commit)             821,796   (-15,188)  2 eager chunks
 *                                                 (entry + Rolldown runtime),
 *                                                 385 JS files
 * The eager chunks' sourcemaps list the same source modules before and
 * after, so what loads at startup is unchanged; only the glue is gone.
 *
 * The margin is 6,000, not rule 3's 1,024, ON PURPOSE, the slice-24 form:
 * the slice exists to fund a named, queued wave of about ten feature
 * branches that each add a few hundred eager bytes, and under "never raise"
 * they can only land inside whatever this entry leaves. The other 9,713 B
 * are locked in. Once that wave has merged, lower the pin to
 * `measured + 1,024`; do not spend the banked bytes on anything else.
 *
 * 2026-11-13 (bundle diet slice 26, `plans/BUNDLE_HEADROOM.md`) - pin
 * LOWERED 827,796 -> 822,111 (`measured + 6,000`). Three on-demand surfaces
 * left the startup chunk, each warmed once its eager host has mounted: the
 * context-menu body (`components/overlays/ContextMenuLazy.tsx` for the five
 * startup hosts), the ⌘K palette body (`CommandPaletteGate.tsx`) and the
 * Appearance dropdown's body (`components/Shell/AppearancePanel.tsx`). Exact
 * bytes, `npm ci`-fresh, `.vite` wiped, `tsc -b --force`, `npm run build`:
 *   `5748292c` (parent, main after PR #643)   826,343
 *   this slice                                816,111   (-10,232)
 * (First measured on `f182f823`, before #643: 827,768 -> 817,481, -10,287.)
 * The margin is 6,000, the slice-24/25 form, for the same queued wave of
 * feature branches; slice 25's banked 6,000 had shrunk to 1,453 B. The
 * other 5,685 B of the reduction are locked in. Once the wave has merged, lower
 * the pin to `measured + 1,024`; do not spend the banked bytes on anything
 * else.
 *
 * 2026-11-14 (bundle diet slice 27, `plans/BUNDLE_HEADROOM.md`) - pin
 * LOWERED 822,111 -> 816,042 (`measured + 6,000`). Three pieces left the
 * startup chunk: the tool-dock plugins (pan, cursor readout, measure, region
 * statistics, integrate, FWHM; `lib/uplotToolPlugins.ts` behind
 * `toolPlugins()` in `lib/axisExtrasHook.ts`, warmed once the plot toolbar
 * mounts), the overlay half of horizontal bars (`lib/uplotTurn.ts`, a startup
 * chunk loaded by `lib/uplotOrient.ts`), and the `.dwk` figure-doc sanitizer
 * (`lib/figuredocSanitize.ts`, only the lazy workspace read calls it). Exact
 * bytes, `npm ci`-fresh, `.vite` wiped, `tsc -b --force`, `npm run build`:
 *   `6c449bcc` (parent)                       820,851
 *   + the tool-dock plugins                   812,626   (-8,225)
 *   + the overlay half of horizontal bars     811,088   (-1,538)
 *   + the `.dwk` figure-doc sanitizer          810,042   (-1,046)
 *   this slice                                810,042   (-10,809)
 * The margin is 6,000, the slice-24/25/26 form, for the same queued wave of
 * feature branches; slice 26's banked 6,000 had shrunk to 1,260 B. The other
 * 4,809 B of the reduction are locked in. Once the wave has merged, lower the
 * pin to `measured + 1,024`; do not spend the banked bytes on anything else.
 *
 * 2026-11-15 (bundle diet slice 28, `plans/BUNDLE_HEADROOM.md`) - pin NOT
 * moved (816,042). The overlay-binding branch added ~1.4 kB of eager code
 * (`lib/overlayPlacement.ts` is read by the canvas render path, so it cannot
 * be deferred) and measured 816,658 B, 616 B over. The Duplicate body
 * (`store/duplicateDatasetRun.ts`, behind `import()` in
 * `store/datasetListEdits.ts`; `duplicateDataset` already awaits
 * `resolveDataset`, so the gesture was async) left the startup chunk:
 *   overlay-binding head before the move      816,658
 *   + the Duplicate body behind import()      815,502   (-1,156)
 * 540 B of headroom remain against the unchanged pin.
 *
 *
 * 2026-11-21 (bundle diet slice 31, `plans/BUNDLE_HEADROOM.md`) - pin NOT
 * moved (816,042): the 17.5 kB freed is headroom for the queued feature
 * work, not to be locked in yet. Three plot-plugin families left the entry
 * chunk for startup chunks (the regionDecorLoader shape: the import starts at
 * app startup, a plot built before it lands rebuilds when it settles):
 * drawn shapes (`lib/uplotShapes.ts` via `lib/shapesLoader.ts`), text
 * annotations (`lib/uplotAnnotations.ts`, split out of `uplotOverlays.ts`,
 * via `lib/annotationsLoader.ts`), and the reference-line plugin plus the
 * peak-marker / baseline-anchor edit plugins (now in `uplotRegionShades.ts`).
 * Exact bytes, `npm ci`-fresh:
 *   `db9987a6` (parent)                          816,029
 *   + shapes startup chunk                       (about -8.4 kB)
 *   + annotations startup chunk                  (about -3.8 kB)
 *   + ref-line plugin, then the workshop edit plugins (about -2.4 and -3.0 kB)
 *   this slice                                   798,549   (-17,480)
 * 17,493 B of headroom remain against the unchanged pin.
 *
 * 2026-11-23 (bundle diet slice 32, `plans/BUNDLE_HEADROOM.md`) - pin NOT
 * moved (816,042), by the owner's call: feature work had left main 135 B under
 * the pin, and the 15.5 kB freed here is headroom for the next features, not to
 * be locked in. The cell-edit bodies (`store/cellEditRun.ts`, behind the
 * `store/lazyActions.ts` proxies), the annotation geometry
 * (`lib/annotationGeometry.ts`), the Plot-menu export opener, the plot readout
 * chips and thirteen lazy-only halves re-exported with `export *` left the
 * entry chunk. Exact bytes, `npm ci`-fresh, `.vite` wiped before each build:
 *   `0eb50dd1` (parent)                          815,907
 *   this slice                                   800,391   (-15,516)
 * 15,651 B of headroom remain against the unchanged pin.
 *
 * 2026-12-13 (bundle diet slice 41, `plans/BUNDLE_HEADROOM.md`) - pin NOT
 * moved (816,042): main sat 14 B under it, so every feature PR failed this check;
 * the freed bytes are headroom for them, not to be locked in. Two seams only lazy
 * chunks reach left the entry chunk behind the slice-39 `moreActions` proxies:
 * Add / edit a computed column (`store/computedColumnsRun.ts`; every caller reads
 * its boolean, so six lazy modules import `moreActionsReady`) and Apply Origin
 * figure with its preflights (`store/originFigureApply.ts` now loads with
 * `viewAppliersRun.ts`; the Stage sign's deferred count moved to
 * `store/originApplyDeferred.ts`). Exact bytes, `.vite` wiped before each build:
 *   `e1c7597a5` (parent)                         816,028
 *   + computed-column add / edit                 813,487   (-2,541)
 *   + Apply Origin figure and its preflights     810,386   (-3,101)
 *   this slice                                   810,386   (-5,642)
 * 5,656 B of headroom remain against the unchanged pin.
 *
 * 2026-12-24 (GUI redesign, Library, stacked on menu engine, quick wins,
 * palette, reachable calculations, accessibility and buttons) - pin raised
 * from 816,042 to 818,692 (measured + 1,024). One Delete with Undo adds code
 * that must run synchronously with the delete, in the eager store action
 * (`store/trash.ts` +1,260: what each entry keeps for Restore, whole-delete caps
 * and the "left the Trash" count, with `lib/trashVisible.ts` +694), plus the
 * Library's New folder, filter Escape and Trash row wiring (+457) and the
 * Delete-key guard (`lib/editingTarget.ts` +330). Restore, re-link, the Trash
 * row and the panel are already lazy. The splits left (the guard, the count)
 * come to about 1,000 B by estimate, short of the 1,626 B needed, and would
 * move a delete's bookkeeping behind a load. Exact bytes, `vite build`:
 *   parent (the stack before the Library)      814,487
 *   Library merged                             817,668   (+3,181)
 *
 * 2026-12-25 (GUI redesign, Action bar) - pin raised from 818,692 to 820,862
 * (measured + 1,024). The bar, its menus, the status-bar parts and the cursor
 * read-out are already lazy. What is left is first-paint wiring: the bar's row in
 * `App.tsx` (+410), the status bar's slots and graph count (+299), the stage's
 * hand-off to the bar (`PlotStageOverlays.tsx` +218, `stageActionsBridge` +71,
 * `lib/barPlacement` +82) and the Smart auto-scale command it moved to the Plot
 * menu (+185, less 436 for the excluded-rows chip it removed). No split of these
 * comes near the 1,146 B needed. Exact bytes, `vite build`:
 *   parent (the stack before the Action bar)   818,580
 *   Action bar merged                          819,838   (+1,258)
 */
const EAGER_JS_BUDGET = 816_042;

/** Lower the pin once the measurement drops more than this far below it —
 *  otherwise a real extraction silently leaves headroom for the next one to
 *  spend. */
const SLACK = 40_000;

const here = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(here, "..", "..", "src", "quantized", "web");
const indexHtml = join(distDir, "index.html");

let html;
try {
  html = readFileSync(indexHtml, "utf8");
} catch {
  console.error(`bundle-size: no build output at ${indexHtml} — run \`npm run build\` first.`);
  process.exit(1);
}

// Vite emits the entry as `<script type="module" ... src="/assets/x.js">` and
// each statically-reachable shared chunk as `<link rel="modulepreload" ...
// href="/assets/y.js">`. Anything NOT listed here is a lazy chunk fetched on
// demand, which is precisely what we are not charging for.
const eagerRefs = [
  ...html.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+\.js)"/g),
  ...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+\.js)"/g),
].map((m) => m[1]);

// The stamp `qz` and About read to say a build is stale (vite.config.ts
// buildStamp): a build that stops writing it must fail here.
let stamp = {};
try {
  stamp = JSON.parse(readFileSync(join(distDir, "build-stamp.json"), "utf8"));
} catch {
  /* reported below */
}
if (!stamp.built || !stamp.commit) {
  console.error("bundle-size: the build wrote no usable build-stamp.json (vite.config.ts buildStamp).");
  process.exit(1);
}

if (eagerRefs.length === 0) {
  console.error("bundle-size: parsed index.html but found no eager JS — has Vite's output format changed?");
  process.exit(1);
}

const files = eagerRefs.map((ref) => {
  // Refs are server-absolute ("/assets/x.js"); strip the leading slash so they
  // resolve inside the dist dir on every platform.
  const path = join(distDir, ref.replace(/^\//, ""));
  return { ref, bytes: statSync(path).size };
});

const total = files.reduce((sum, f) => sum + f.bytes, 0);
const kb = (n) => `${(n / 1024).toFixed(1)} kB`;

for (const f of files) console.log(`  ${kb(f.bytes).padStart(10)}  ${f.ref}`);
console.log(`  ${kb(total).padStart(10)}  eager total (budget ${kb(EAGER_JS_BUDGET)})`);

if (total > EAGER_JS_BUDGET) {
  console.error(
    `\nbundle-size: FAIL — eager JS is ${kb(total)}, over the ${kb(EAGER_JS_BUDGET)} budget by ${kb(total - EAGER_JS_BUDGET)}.\n` +
      `Do NOT raise the budget. Make the new code lazy instead: flag-gated panels belong in\n` +
      `AppOverlays.tsx's lazyPanel() list, and anything only needed after a user action can be\n` +
      `a dynamic import(). See MAIN_PLAN.md #29.`,
  );
  process.exit(1);
}

if (total < EAGER_JS_BUDGET - SLACK) {
  console.error(
    `\nbundle-size: FAIL — eager JS is ${kb(total)}, well under the ${kb(EAGER_JS_BUDGET)} budget.\n` +
      `Lower EAGER_JS_BUDGET in frontend/scripts/check-bundle-size.mjs to ${total + SLACK} to lock the gain in.`,
  );
  process.exit(1);
}

console.log(`bundle-size: OK — ${kb(total)} eager, ${kb(EAGER_JS_BUDGET - total)} under budget.`);
