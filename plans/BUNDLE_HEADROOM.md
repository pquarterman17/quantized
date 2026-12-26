# Bundle headroom campaign

**Current state (2026-12-20, after slice 42):** main sat about 0.3 kB under the pin with two branches waiting. Three functions that only on-demand modules call (`sanitizePlotView`, `migrateGroupsToFolders`, `suggestBreaks`) moved to modules of their own: eager 796.6 -> 786.9 kB as `check-bundle-size.mjs` prints, the pin untouched, 10.0 kB of headroom. See "Slice 42".

**Previous state (2026-12-13, after slice 41):** main sat 14 B under the 816,042 B pin, so every feature PR failed the build. Add / edit a computed column and Apply Origin figure (with its preflights) left the entry chunk behind the slice-39 `moreActions` proxies: eager 816,028 -> 810,386 B (-5,642 B), the pin untouched, 5,656 B of headroom. Callers that read the boolean (six lazy worksheet modules) import `moreActionsReady`; the Stage sign's deferred count moved to `store/originApplyDeferred.ts`. Left alone: the plot view setters (callers read ids and sequence writes), the macro pipeline flags (`setPipelineRunning` must be synchronous) and the filter actions (`applyViewFilter` ends the history run on the next line). See "Slice 41".

**Previous state (2026-12-04, after slice 39):** 49 store actions that only lazy chunks call left the entry chunk behind one more `lazyActions` seam: eager 808,712 -> 791,284 B (-17,428 B), the
816,042 B pin untouched, so about 24.8 kB are for the queued branches. Next candidates: `batchEditDatasetMetadata`, `renameDataset`, `deleteWorkbook` and the window actions (all read their result or the store right after the call, see "Slice 39"). See "Slice 39".

**Previous state (2026-12-04, after slice 38):** the frame around a plot window is a chunk of its own: eager 815,508 -> 804,121 B (-11,387 B), the
816,042 B pin untouched, so about 11.9 kB are for the lanes of plan items 53 to 60. Next candidates: about 19 kB of store actions without an
eager caller. See "Slice 38".

**Previous state (2026-11-28, after slice 37):** main (`e0a8b43ba`) sat at 814,501 B against the 816,042 B pin (1,541 B of
headroom) after waves 15 and 16. Seven worksheet, Library and Quick Plot action bodies that only lazy chunks call
(Freeze Copy, Separate's commit, Combine, Open figure document in a window, and the Quick Plot template save, duplicate and
apply), plus two functions that no eager module calls, left the entry chunk. Eager **814,501 -> 809,416 B (-5,085 B)**;
the 816,042 B pin in `check-bundle-size.mjs` is NOT touched, so about 6.6 kB of headroom is for the queued feature
lanes. See "Slice 37".

**Previous state (2026-11-27, after slice 36):** main sat at 794.2 kB against the 796.9 kB pin (2.7 kB of headroom, the
parallel feature lanes' shared budget). The editable-figure lifecycle's session, promotion and Library-figure action
bodies, and the two helper modules only they reach, left the entry chunk. Eager **813,291 -> 805,993 B (-7,298 B)**;
the 816,042 B pin in `check-bundle-size.mjs` is NOT touched, so about 10 kB of headroom is for the queued feature
work. See "Slice 36".

**Previous state (2026-11-26, after slice 35):** main sat at the 816,042 B pin (816,016 B, no headroom) with a ternary
contour plot (~+300 B) and annotation tools (~+1,200 B) waiting. The computed-column removal body (and the formula-letter
rewrite, channel remap and column-shift holders it alone kept eager), a CDF drawing half and three halves that slices 32
had believed gone (they stayed in the entry chunk behind an impure import) left the entry chunk. Eager
**816,016 -> 806,041 B (-9,975 B)**; the 816,042 B pin is NOT moved, so the 10,001 B of headroom is for the queued
feature work. See "Slice 35".

**Previous state (2026-11-23, after slice 32):** main sat 0.1 kB under the 816,042 B
pin, which blocked every new feature. The owner's call (2026-11-23) was to free
room by lazy-splitting, not by raising the budget. Cell-edit bodies, the
annotation geometry, the Plot-menu export opener, the plot readout chips and
thirteen lazy-only halves left the entry chunk. Eager
**815,907 -> 800,391 B (−15,516 B)**; the 816,042 B pin is NOT moved, so the
15,651 B of headroom is for the queued feature work.

**Previous state (2026-11-21, after slice 31):** drawn shapes, text
annotations, the reference-line plugin and the peak-marker / baseline-anchor
edit plugins moved to startup chunks (`lib/shapesLoader.ts`,
`lib/annotationsLoader.ts`, `lib/uplotRegionShades.ts`). Eager
**816,029 -> 798,549 B (-17,480 B)**; the 816,042 B pin is NOT moved, leaving
17,493 B of headroom for queued feature work.

**Previous state (2026-11-15, after slice 30):** five more on-demand pieces
left the startup chunk: three async store-action bodies (Create derived
worksheet, the parse half of Paste data, the commit half of Append project),
the `.dwk` parse entry point (loaded once a file is picked), and the plot
object menus (annotation/shape right-click menus, their registry actions and
the selection mini-toolbar strip, warmed once a plot has an object).
Measured on main `c40ed030` (809,593 B, the same as `6c454b3c`):
**809,593 -> 803,410 B (-6,183 B)** with the review round's fixes, about
12.3 kB under the UNMOVED 816,042 B pin. That headroom is for
the pending feature branches (~+5-6 kB eager together). See "Slice 30".

**Previous state (2026-11-15, after slice 29):** the core command list's
help copy (descriptions and ⌘K keywords) left the startup chunk for the
full command list App loads right after mount. Measured on its parent
`964352e5`: **815,231 -> 802,210 B (-13,021 B)**; merged over slice 28
(`8df8529f`, 815,502 B) the eager total is **783.7 kB**, 13.2 kB under the
UNMOVED 816,042 B pin. That headroom is for the gap-audit-4 features queued
behind this slice. See "Slice 29".

**Slice 28 (2026-11-15):** one async-only seam, the Duplicate body
(`store/duplicateDatasetRun.ts`), taken to offset the overlay-binding
branch's ~1.4 kB of irreducible render-path code. **816,658 -> 815,502 B
(-1,156 B)**; the pin is NOT moved (816,042), 540 B of headroom remain. See
"Slice 28".

**Previous state (2026-11-14, after slice 27):** three pieces left the
startup chunk: the tool-dock plugins (pan, cursor readout, measure, region
statistics, integrate, FWHM), warmed once the plot toolbar mounts; the
overlay half of horizontal bars, a startup chunk; and the `.dwk` figure-doc
sanitizer. Main `6c449bcc` measured **820,851 B**, 1,260 B under the pin;
after, **810,042 B** (**−10,809 B**). The pin was LOWERED
**822,111 → 816,042 B** (`measured + 6,000`): 6,000 B is banked again for the
queued wave of feature branches, the other 4,809 B are locked in. See
"Slice 27".

**Previous state (2026-11-13, after slice 26):** three on-demand surfaces left
the startup chunk, each warmed once its eager host has mounted: the
context-menu body, the ⌘K palette body and the Appearance dropdown's body.
Main `5748292c` (after PR #643) measured **826,343 B**, 1,453 B under the
pin; after, **816,111 B** (**−10,232 B**). The pin was LOWERED
**827,796 → 822,111 B**
(`measured + 6,000`): 6,000 B is banked again for the queued wave of feature
branches, the other 5,685 B are locked in. See "Slice 26", which also
re-argues the slice-5 ruling that had banked the palette seam.

**Previous state (2026-11-13, after slice 25):** no source module moved. The
startup code is now written as ONE chunk instead of 87 always-preloaded ones
(`vite.config.ts`, a `codeSplitting` group on Rolldown's `$initial` tag), so
the import/export glue between those chunks is gone. Main `d5c8ffba` measured
**836,984 B**, 525 B under the pin; after, **821,796 B** (**−15,188 B**). The
pin was LOWERED **837,509 → 827,796 B** (`measured + 6,000`): 6,000 B is
banked for the queued wave of feature branches, the other 9,713 B are locked
in. See "Slice 25", which also says why the chunk-boundary tax that slices
16–24 kept measuring no longer exists.

**Previous state (2026-10-08, after slice 24):** nine halves of eager modules
that only lazy modules call moved out, each imported by its own path. Main
after PR #554 (`cd6b941b`) measured **834,605 B**, 34 B under the pin; merged
with the slice, **832,257 B** (**−2,348 B**). The pin was LOWERED to
`measured + 2,000`, **834,639 → 834,257 B**. The 2,000 B of headroom is banked
for Dependabot #548 (vite 8.3.2, +165 B) and the pending plot batch
(~+223 B). See "Slice 24".

**Previous state (2026-10-03, after slice 22):** six halves of eager modules
that only lazy modules call moved out, each imported by its own path. Plot
audit rounds 2–4 and the batch figure builder had left the pin 16 B of
headroom: the parent `8c6ea3a` measured **841,005 B**; after, **833,639 B**
(**−7,366 B**). The pin was LOWERED to `measured + 1,000`, **841,021 →
834,639 B**, leaving **1,000 B** of headroom. See "Slice 22". (Slice 21, three
user-action seams, is recorded in `plans/BUGS_AND_ISSUES.md`'s Completed log
and in `check-bundle-size.mjs`'s pin history.)

**Previous state (2026-10-02, after slice 20):** five halves of eager modules
that only lazy modules call moved out, each imported by its own path.
Batch 25's head `7554f4c1` measured **847,223 B**, 221 B OVER the pin;
after, **843,997 B** (**−3,226 B**). The pin was LOWERED to
`measured + 1,000`, **847,002 → 844,997 B**, leaving **1,000 B** of
headroom. See "Slice 20".

**Previous state (2026-10-01, after slice 19):** the five ROI-gadget region
computes load on the first debounced compute. Batch 24's head `1d88745f`
measured **848,804 B**, 559 B OVER the pin; after, **846,002 B**
(**−2,802 B**). The pin was LOWERED to `measured + 1,000`, **848,245 →
847,002 B**, leaving **1,000 B** of headroom. See "Slice 19".

**Previous state (2026-10-01, after slice 18):** the Origin-figure apply body
now arrives with the apply libraries the action already loaded on demand, and
takes two lazy-only halves with it. Parent `26110411` measured **853,098 B**
(931 B under the pin after later batches); after, **847,314 B**
(**−5,784 B**). The pin was LOWERED by that same amount, **854,029 →
848,245 B**, so the headroom is unchanged (**931 B**). See "Slice 18".

**Previous state (2026-10-01, after slice 17):** three async load seams, each
behind a user action (open workspace, workbook Paste/Duplicate, the
project-lock commands). Parent `482f4569` measured **856,884 B** (1,724 B
under the pin after later batches); after, **852,305 B** (**−4,579 B**). The
pin was LOWERED by that same amount, **858,608 → 854,029 B**, so the headroom
is unchanged (**1,724 B**). See "Slice 17".

**Previous state (2026-10-01, after slice 16):** two async load seams and
three more re-exported lazy halves. Parent `97932150` measured **859,253 B**
(3,954 B under the pin after later batches); after, **854,654 B**
(**−4,599 B**). The pin was LOWERED by that same amount, **863,207 →
858,608 B**, so the headroom is unchanged (**3,954 B**). See "Slice 16".

**Previous state (2026-10-01, after slice 15):** three lazy-only halves split
off behind `export *` re-exports, no seam. Parent `06a1a9ca` measured
**856,426 B**; after, **853,275 B** (**−3,151 B**). The pin was LOWERED by
that same amount, **866,358 → 863,207 B**, so the banked headroom is
unchanged (**9,932 B**). See "Slice 15".

**Previous state (2026-10-01, after slice 14):** two click-time seams, both
`runLazy`, no render seam. Taken on the batch-11 head (`6dbdbb05`), which
measured **860,080 B**, 6,278 B under the pin. Measured **854,211 B**
(**−5,869 B**): the relink store leaves the entry chunk behind a tiny open-flag
mirror, and the Recent Projects reopen body loads on the first reopen. The
pin is NOT moved (**866,358 B**), so **12,147 B** of headroom is left. See
"Slice 14".

**Previous state (2026-09-30, after slice 13):** no seam — three import
edges, the slice-12 method again. Taken on the batch-6 head (`01e2f252`),
which measured **866,165 B**, 193 B under the pin, with the next batch still
queued. Measured **859,599 B** (**−6,566 B**), with no behaviour or timing
change: every byte that left is code only already-lazy modules call. The pin
is NOT moved (**866,358 B**), so **6,759 B** of headroom is left. See
"Slice 13".

**Previous state (2026-09-29, after slice 12):** no seam — eight import
edges, the slice-11 method generalised. Taken on PR #486's tree
(`f277d2f4`, the Library explorer controls) to fund a queued batch that needs
~10.5 kB more eager. Measured **846,860 B** eager against that parent's
**861,092 B** (**−14,232 B**), with no behaviour or timing change: every byte
that left is code only already-lazy modules call. The pin is NOT moved
(**866,358 B**), so **19,498 B** of headroom is left, and the forced `SLACK`
floor (826,358 B) is 20,502 B below the measurement. See "Slice 12".

**Previous state (2026-09-27, after slice 10 and its review round):** one
async-only seam, the import slice (`store/importDatasets.ts` + six modules
only it reached), taken to fund the queued P2.5 derived-expressions work
(~+2.9 kB of formula-parser code that must be eager). Landed measured
**854,258 B** eager against main `3f43b99c`'s **866,002 B** (**−11,744 B**);
the SAME-DAY review round fixed a cold-import guard/pendingOps race, honest
retry semantics, and a dead append-fallback path (see "Review-round fixes"
under "Slice 10"), moving the measurement to **854,806 B** (**+548 B**). The
pin is NOT moved by this slice (the brief forbade touching
`check-bundle-size.mjs`): it stays **866,358 B**, so **11,552 B** of headroom
is left for P2.5 to spend, and the forced `SLACK` floor (826,358 B) is
nowhere near. Whoever lands P2.5 should ratchet the pin down to
`measured + 1,024` afterwards (rule 3). See "Slice 10".

**Previous state (2026-09-25, after slice 9):** react/react-dom **19.3.0**
taken (Dependabot #412), funded by five lazy seams rather than a raise.
Measured **865,334 B** eager against main `69e0741a`'s **867,524 B**
(**−2,190 B** net; React alone was **+29,277 B**, the seams **−31,467 B**),
pin LOWERED **868,308 → 866,358 B** (`measured + 1,024`). See "Slice 9",
which also records WHY a React minor cost 29 kB.

**Previous state (2026-09-25, after slice 8 and its review round, rebased onto
Group F `55f0cac9`):** measured **867,284 B** eager against that parent's
**881,369 B** (**−14,085 B**), pin LOWERED **881,442 → 868,308 B**
(`measured + 1,024`), leaving **1,024 B of headroom** by design. Group F (the
bounded clipboard transfer this margin was reserved for) landed first and was
itself 22 B lighter than `3ccf4972`, so it spent none of it. Slice 7 was built and never landed, and the pin was RAISED
three times on 2026-09-20 between slices 6 and 8 (876,469 → 878,182 →
879,420 → 881,442); both are recorded in "Slice 7" below. Slice 8's lasting
finding is not a seam: most of the "chunk-boundary tax" slices 3–5 kept
measuring was Vite's preload lists naming already-loaded chunks, and removing
them (build-time, runtime-neutral) recovered 10.7 kB by itself. See "Slice 8".

**Status:** measured 2026-08-30 on `af88f43`. **Slices 1, 3, 4, 5, 6, 8, 9, 10, 11, 12 and 13
executed; slice 7 built and reverted, never on main** (slice 5 deliberately small — see its ruling on `PlotLegend`; slice
6 ratchets the pin DOWN, the first slice authorized to) (see their sections
below); slice 2 is partially done. Slice 5 is no longer the
`lib/plotRecipeIO.ts` proposal it was reserved for — that candidate was
re-ranked out on the measured evidence below and the number was spent on two
render seams instead.

**Stale as of this document's own first draft** (kept for the record; see the
"What these numbers are NOT" note below and each slice's own measured
section for the numbers actually acted on): `main` sat at ~11 B of CI
headroom against an 889.4 kB eager budget at the time this campaign started,
so any eager addition was blocked then. `check-bundle-size.mjs`'s history
says "splitting is spent as a lever" and prescribes a justified raise
instead; that conclusion was drawn from a **chunk-level** profile, and this
document records a **per-module** one, which changed the picture enough to
be worth acting on.

**Earlier state (2026-09-19, after slice 6, round 2 following adversarial
review):** landed tip **875,445 B** eager against parent `8f79207d`'s
**888,562 B** measured bytes (**−13,117 B**, the largest single-seam win of
the campaign), pin LOWERED from the PRIOR PIN of **920,400 B** to
**876,469 B** (`measured + 1,024`), leaving **1,024 B of headroom** against
the new pin — by design: this slice's own forced-floor check (re-run
unmodified against the unmoved 920,400 pin) already FAILED before the pin
was touched, so the lower was compelled, not merely a deliberate discretionary
diet-and-lock-in choice (round 1 said the opposite; see slice 6's own
section for the correction). The next slice starts from a LOWER pin, not
from banked headroom.

**Earlier current state (2026-09-19, after slice 5):** landed tip **888,562 B**
eager against parent `cee0494f`'s **889,498 B** (**−936 B**), leaving
**31,838 B of headroom** against the unmoved 920,400 B budget. Slice 5 is the
first slice in this campaign whose limit is **not** candidate scarcity but the
ratchet's own LOWER bound — see "The ceiling this campaign has now hit" below
— and the first in which the biggest measured win was **rejected on
user-visible cost rather than on bytes**. Both of those findings outlast the
936 B, and both were the reason slice 6 ranked by the `PlotLegend` ruling
before it ranked by bytes.

**Earlier state (2026-09-18, after slice 4):** slices 3 and 4 are done. Slice
4's real parent is `b50f6602` (`git rev-parse 8a6f49ca^`), not `3f43467b`
(that's `HEAD~2` — the implementer's worktree was rooted there and the commit
was merged forward; `3f43467b`'s numbers below are that pre-merge worktree's,
kept as a labelled per-seam breakdown, not the landed measurement). Measured
against the real pair: landed tip 887,615 B eager against parent `b50f6602`'s
912,824 B (**−25,209 B**), which is **32,785 B of headroom** against the
unmoved 920,400 B budget — the first time this campaign has cleared the
25–40 kB its own history calls healthy. A tree's number is only valid for that
tree; re-measure before quoting it.

**Earlier note (2026-09-18, review round, finding 10):** slice 3 is done.
Budget is 920,400 B, unmoved throughout. Slice 3's own tree (`90ea30fa`)
measures 909,888 B eager against its real parent `e83c0cc8` (see slice 3's
section); the branch tip at the time of this note (`b621c5fa`, after P2.8
round 2 and BUG-016 round 3 landed on top) measures **910,371 B**, headroom
**10,029 B** — a tree's number is only valid for that tree, so re-measure
before quoting it as "today's".

## Reproducing this

The profiler is committed as `frontend/scripts/profile-eager-bundle.mjs`, so
every number below can be regenerated and every slice can measure its own
before/after:

```
cd frontend
npx vite build --sourcemap && node scripts/profile-eager-bundle.mjs
npm run build          # rebuild without maps afterwards
```

Measured on **`af88f43`** (the `main` this plan profiles), Node **v22.22.2**,
npm **10.9.7**, Linux x64. `TOP=n` widens the table.

It attributes minified generated bytes to source modules by walking each eager
chunk's VLQ mappings — a segment owns the generated text from its own column
to the next segment's — over exactly the chunk set `check-bundle-size.mjs`
calls eager (entry script + every `modulepreload`), so the two tools cannot
disagree about the denominator.

Two details there are easy to get wrong, and both were wrong in this script's
first version (found in review): an UNMAPPED segment still ends the preceding
span, or bundler glue gets charged to whichever module precedes it; and
sourcemap columns are UTF-16 code units, so a span must be sliced by column
and then measured with `Buffer.byteLength`, not reported as a unit count under
a "bytes" heading. The attribution core lives in
`frontend/scripts/eagerAttribution.mjs` with regression tests for both in
`src/lib/eagerAttribution.test.ts`.

```
eager chunks:        36
bytes on disk:       913,348
attributed:          897,425  (rest is chunk boilerplate/runtime)
  of which vendor:   241,688 (26.9%)
```

### What these numbers are NOT

**Every per-module figure is an UPPER BOUND on what deferring it could
recover, not expected yield.** A module only frees its attributed bytes if
nothing else eager still pulls it in, and a module that is *split* keeps
whatever share stays on the eager side. Slice headings below give the upper
bound; the measured net delta is TBD until a spike runs.

## Where the eager bytes actually are

| bundled | module | deferrable? |
|--------:|--------|-------------|
| 174,554 | `react-dom` (vendor) | no |
| 51,084 | `uplot` (vendor) | no — the plot is first paint |
| 36,562 | `store/useApp.ts` | only via slice decomposition (P4.1) |
| 12,336 | `lib/uplotOpts.ts` | no — plot rendering |
| 11,234 | `lib/uplotOverlays.ts` | no — plot rendering |
| 9,394 | `lib/plotview.ts` | no — plot model |
| 8,891 | `src/AppOverlays.tsx` | no — it *is* the lazy-panel registry |
| 8,140 | `store/windows.ts` | no |
| 8,041 | `commands/fileCommands.ts` | partially — see slice 2 |
| 7,680 | `commands/analysisCommands.ts` | partially — see slice 2 |
| 7,436 | `react` (vendor) | no |
| 7,121 | `lib/originFigures.ts` | **yes — slice 1** |
| 7,102 | `lib/uplotShapes.ts` | no — plot rendering |
| 7,016 | `store/figureLifecycle.ts` | unclear |
| 6,954 | `lib/plotspec.ts` | no — plot model |
| 6,736 | `lib/figureDocument.ts` | no — workspace parse needs it |
| 6,626 | `commands/plotCommands.ts` | partially — see slice 2 |
| 5,926 | `lib/plotRecipeIO.ts` | partially — slice 5 |
| 5,835 | `lib/contextActions.ts` | no — right-click latency |
| 5,231 | `lib/uplotGadgets.ts` | no — plot rendering |

**241,688 B (26.9%) is vendor** — react-dom 174.5 kB, uPlot 51 kB, react 7.4 kB
and the remainder. That is the single largest fact here and no amount of
splitting touches it.

## Ranked slices

### Slice 1 — split `lib/originFigures.ts` — **DONE**

**Upper bound 7,121 B · measured net eager delta −4.8 kB · MEDIUM risk**

Measured with `scripts/check-bundle-size.mjs` on the same machine, same Node,
back-to-back builds: **890.2 kB → 885.4 kB eager**. Local builds run ~0.9 kB
heavier than CI, so only this DELTA is evidence; on CI it takes the headroom
from ~11 B to ~4.8 kB. The budget pin was NOT raised.

Where the difference went, per `scripts/profile-eager-bundle.mjs`:

| module | before | after |
|--------|-------:|------:|
| `lib/originFigures.ts` | 7,121 | 1,914 |
| `lib/originPanels.ts` | 1,918 | 0 (lazy) |
| `lib/originFigureSelection.ts` (new) | — | 0 (lazy) |
| `lib/originSpatialPanels.ts` (new) | — | 0 (lazy) |
| `store/useApp.ts` | 36,562 | 36,897 |

The gap between the 7,121 B upper bound and the ~4.8 kB realised is exactly
what the caveat above predicted: the eager half keeps the Library row label,
the layer-family grouping, import-time entry construction and the legend-text
helpers `lib/originOverlay.ts` needs (1,914 B), and the store grew a preflight.
`lib/originPanels.ts` came along for free — the split module owns its only
value import.

**Not deferred, and why:** `lib/originOverlay.ts` (3,090 B) is apply-only from
`useApp`'s side, but `lib/plotSelectedTogether.ts` — eager, via
`contextActions`/`plotCommands` — statically imports `buildSelectionOverlay`
from it. Deferring it means splitting that module too; out of scope here.

**Shape of the fix:** the apply body was NOT rewritten. `applyOriginFigure`
keeps its synchronous `void` signature and its whole 190-line body verbatim;
only its ENTRY is gated. A third preflight joins the existing
confirm-then-defer chain: when `originApplyLibs()` is still null it loads the
chunk and re-enters the action, which then finds the modules cached and runs
straight through. One apply, one `set()` sequence, one macro entry, whichever
path it took. Guarded by the same `applySeq` counter the other two preflights
share (`store/originFigureApply.ts`).

**Cost:** the first Origin-figure apply of a session waits one chunk fetch.
Every later apply is synchronous. A prefetch on figure import would erase even
that, at the price of a nondeterministic warm-up in the suite; not taken.

**Original analysis, kept for the record:**

The bound is loose on purpose: `figureLabel`, `figureLayerFamily`, the
`OriginFigureEntry` type and whatever helpers the thin side keeps all stay
eager, so the recoverable figure is strictly less and possibly much less.
Measure it in the spike before committing to the slice.

Previously rejected as a lazy candidate because `useApp.ts` imports 7 symbols
"spread the length of the file". That judged the module as a whole. Per-export
use tells a different story: of its 21 exports, only `figureLabel` and
`figureLayerFamily` are reached at first paint (Library rows and
`libraryHierarchy`). The bulk — `resolveFigurePanels`,
`coincidentOverlayGroups`, `resolveSpatialPanels`, `spatialApplyNotices`,
`originFigureAnnotations`, `originRegionShades`, the legend/curve-style
helpers — runs only when an Origin figure is actually resolved or applied.

Split thin-eager from heavy-lazy, then reach the heavy half through the
`await …Libs()` pattern `store/plotRecipes.ts` already uses.

**Risk:** the heavy half is consumed from `useApp.ts`, so sync actions may
become async, changing caller contracts. This is core Origin project loading
with golden-tested behaviour — it needs its own PR and a careful pass, not a
ride-along.

**Acceptance criteria** — all met; where each is discharged:

1. Inventory every non-test importer and caller of each moved export BEFORE
   moving it; the move is only safe once that list is complete.
   → Done, and it corrected the plan's own premise: most apparent importers of
   `resolveFigurePanels`/`coincidentOverlayGroups`/`originFigureAnnotations`
   etc. were doc-comment MENTIONS, not imports. The real non-test importer set
   is nine files, and `store/useApp.ts` was the only eager consumer of the
   heavy half.
2. Preserve the synchronous public action contract where possible. If an
   action must become async, enumerate and update every caller, and say so
   explicitly in the PR rather than letting the signature change ride.
   → Preserved: `applyOriginFigure` is still `(id, opts) => void`. No caller
   signature changed. Three specs that assert state immediately after a click
   now warm the chunk in a `beforeAll`.
3. One history/macro entry per Origin apply, unchanged across the new async
   boundary — an await must not split one user action into two undo steps.
   → The body is untouched and runs once; asserted directly by "records exactly
   one macro step for a deferred apply".
4. Guard stale completion: if the active workspace or figure changes while the
   heavy chunk is loading, the resolved apply must not land. (Same seq-guard
   shape as `applyEnergyAsWavelength`.)
   → Shares `applySeq`. The obvious test (two chunk-deferred applies) does NOT
   hold this line — both resolve in registration order, so the newer one wins
   either way and the guard can be deleted with the suite still green (checked
   by mutation). The test that does hold it supersedes a chunk-deferred apply
   with one deferred on a slower PENDING SOURCE BOOK, and asserts the stale
   figure leaves no macro entry behind.
5. Cover single-layer, double-Y, spatial panels, annotations/region shades,
   and chunk-load failure.
   → The first four keep their existing `store/useApp.test.ts` coverage (warm
   path). Chunk-load failure, deferral, supersession and retry are new, in
   `store/originApplyLibs.test.ts`; each assertion was mutation-verified.
   `src/architecture.test.ts` gains a guard so a future static import from an
   eagerly-reachable module can't silently undo the split.
6. Report the measured net eager delta (profiler before/after) against an
   UNCHANGED budget pin. If the delta does not clear what the blocked lane
   needs, say so rather than raising the pin quietly.
   → Reported above; pin unchanged at 910,711 B. 4.8 kB of CI headroom is
   enough for the P3.5 workspace recipe-source completeness work this slice was
   cut to unblock, but it is well short of the 25-40 kB this file's own history
   calls healthy. Slices 2 and 3 stay on the table.

### Slice 2 — command metadata vs. handlers — **PARTIALLY DONE**

**Upper bound 22,347 B · measured so far −3,104 B of it · HIGHER risk**

**2026-09-14 (`b749f804`), the first two data points, both exactly this
slice's shape** — the `run` body behind a dynamic `import()`, the metadata
(id/label/description/keywords/section) left eager so the palette, the menus
and Help search are untouched:

| seam | module deferred | loader | measured eager delta |
|---|---|---|---:|
| worksheet reshapes | `lib/worksheetTransformCommands.ts` | `commands/dataCommands.ts` | **−2,645 B** |
| Page setup | `lib/pageSetupCommand.ts` | `commands/plotCommands.ts` | **−459 B** |

Both were measured cumulatively with `npm run build` after `npm ci` and a
`node_modules/.vite` wipe, on `4aafd3a3` (919,781 → 917,136 → … → 910,631 →
910,172 B across the four seams of that commit; the two rows above are the
reshape and Page-setup steps of that chain). `commands/plotCommands.ts` is in
this slice's own table above (6,626 B) and `commands/dataCommands.ts` is the
same axis — the Data-menu half of what `fileCommands`/`analysisCommands`
represent. The remaining bulk (`fileCommands` + `analysisCommands`, and the
rest of `plotCommands`) is untouched, so the slice stays open.

The Page-setup row is also the honest scale check this slice's own text asks
for: −459 B for one command's handler says the prize really is the handlers'
TRANSITIVE imports, not the command files' own bytes.

**2026-09-17 correction — `caa10f88` (round-2 seam-guard review close) recorded
its eager bytes against the wrong parent.** That commit's own body says
"eager JS 910,971 B at `56bb3599` -> 911,040 B here (+69 B)", but
`56bb3599` is `caa10f88^^`, not `caa10f88^` — the real parent
(`git rev-parse caa10f88^`) is `0565b674` (BUG-017's NaN/±Infinity/-0 cell
round-trip), which is two commits later than `56bb3599` and already carries
its own eager growth. Re-measured per `agent_rules.md` (`rm -rf
node_modules/.vite`, fresh `npm ci`, in scratch worktrees, exact bytes via
the eager-`<script type=module>`/`modulepreload` count in `dist/index.html`,
not the rounded kB the build's own `check-bundle-size.mjs` prints):

| tree | eager bytes (exact) |
|---|---:|
| `0565b674` (the real parent) | **912,846** |
| `caa10f88` | **912,915** |

+69 B, which matches the commit body's claimed delta exactly even though its
stated baseline was wrong — the arithmetic the round-3 review flagged as
"impossible" (a −795 B baseline shift against a claimed +69 B addition) does
not reproduce once the baseline is the real parent. Budget stays unchanged at
920,400 B; headroom is 7,485 B. **The pin is not moved.**

**Not in this slice, and not anywhere else yet: a root error boundary.** The
17 `lazy()` sites in `frontend/src` have none (measured 2026-09-15), so a
failed chunk load at a `Suspense` boundary unmounts the React root. Every
`lazy()`-shaped seam added here inherits that. It is a separate task, filed
as `plans/BUGS_AND_ISSUES.md` UX-003 — do not treat "the seam reports its
load failures" as true of `lazy()`-shaped seams.

Especially loose: the metadata (id, label, section, keywords) and the dispatch
seam must stay eager for the palette to list and search commands at all. The
real prize is the handlers' TRANSITIVE imports, which this attribution
credits to those modules rather than to the command files — so the bound says
little about the achievable number. (The spike this line asked for is the
table above; it landed at −3,104 B for two handlers, so the bound remains a
poor predictor and the rest still needs measuring one seam at a time.)

`fileCommands` + `analysisCommands` + `plotCommands` = 22,347 B. The earlier
rejection ("a dynamic import in front of the FIRST PRESS of every keyboard
shortcut") conflates two things: the command **metadata** (id, label, section,
keywords — needed eagerly so the palette can list and search) and the
**handler bodies** (needed only on invocation). Splitting them would keep the
palette instant and cost one import on first invocation per module, cached
thereafter.

Worth a measured spike before committing — the handlers' transitive imports,
not the command files themselves, are where the weight is.

### Slice 3 — three more lazy seams — **DONE (2026-09-18)**

**Measured net eager delta -6,890 B - budget UNMOVED at 920,400 B**

Headroom was 3,682 B (916,718 B eager) after P2.8's durable map-view contract
landed; it was 10,512 B on slice 3's own tree (`90ea30fa`) and 10,029 B on
the `b621c5fa` tip. The bundle pin is NOT edited in either direction,
and the map contract stays fully eager - it was explicitly out of scope.

**Review round correction (finding 3):** the pair below was originally
recorded against `c1757fb1`, the cherry-pick source's parent, not this
commit's real `git rev-parse HEAD~1`, which is `e83c0cc8` (`c1757fb1`'s
chain is 60 B lighter). Restated against the real parent; the delta itself
was already right (−6,890 B either way).

Bundle pair, exact bytes (the eager `<script type=module>` + `modulepreload`
count out of `dist/index.html`, not the rounded kB `check-bundle-size.mjs`
prints), both built in this worktree after `npm ci` with `node_modules/.vite`
wiped before every single build:

| tree | SHA | eager bytes |
|---|---|---:|
| parent (`git rev-parse HEAD~1`) | `e83c0cc8` | **916,778** |
| this commit (its own SHA) | slice 3 | **909,888** |

Cumulative, in the order the seams were measured - each row is a full
`npm run build` on the same machine, same Node, `.vite` wiped. **Measured on
the `c1757fb1` chain** (60 B lighter than the real parent above; the per-seam
deltas are unaffected, only the running totals carry that 60 B offset):

| seam | module deferred | loader | eager B | delta |
|---|---|---|---:|---:|
| parent | - | - | 916,718 | - |
| 1 | `components/windows/PanelPlotWindow.tsx` | `components/windows/WindowCanvas.tsx` | 913,251 | **-3,467** |
| 2 | `components/Stage/PolarStage.tsx` | `components/Stage/PlotStage.tsx` | 910,450 | **-2,801** |
| 3 | `store/plotRecipeApply.ts` | `store/plotRecipeApplyLazy.ts` (new) | 909,828 | **-622** |

Why each qualifies - every one runs strictly after a user action, never on
the default first paint. **Narrowed (review round, finding 4):** seams 1 and
2 are NOT true of a restored session — `polarMode` and `kind: "panel"` are
both persisted `PlotView`/window fields, hydrated straight into the live
singletons on project open (`store/useApp.ts`'s `hydrateView(...)`), so a
project restored **in** polar mode or **with** a panel window pays one chunk
fetch on that restore's first paint, not on a later gesture. No correctness
consequence (nothing reads the suspended frame before the chunk resolves;
`components/windows/lazyRenderSeams.test.tsx` pins exactly this), but the
"never on first paint, hydration, autosave restore or crash recovery" claim
this line originally made was false for those two paths:

1. **Panel windows.** `WindowCanvas`'s `win.kind === "panel"` branch. A panel
   window is either composed by the user in-session or restored from a saved
   `.dwk`/crash-recovery snapshot that already had one; either way it is
   never present on the DEFAULT first paint of a fresh project. `PanelPlotWindow`
   was the only eagerly-reachable importer of `PanelCell` and
   `PanelOverlayWindow`, so all three left together. `lazy()` + `Suspense
   fallback={null}`, the shape `BackgroundPlotWindow` two lines above it
   already uses.
2. **Polar mode.** PlotStage's third runtime-conditional alternate render mode
   and the only one still static (`MultiPanelStage` and `StatStage` were
   already `lazy()`). Entered by the Plot toolbar's polar toggle in-session, or
   already active on a restored project (`polarMode` is a persisted `PlotView`
   field). Takes `PolarStageCore` and `lib/polar.ts` with it.
3. **The Plot Recipe apply core.** `store/plotRecipes.ts` is composed into
   `useApp.ts`, so its static import of `store/plotRecipeApply.ts` - the
   apply/matching half (`resolveApplyOrStage`, `applyResolvedRecipe`,
   `resolvedCandidates`, `recipeLibs`) - was a permanent startup cost for a
   module every entry point into which is a recipe gesture. All seven actions
   that touch it were ALREADY `async`, because `recipeLibs()` lives inside that
   same module and was already awaited first in every one of them, so no public
   signature, return type or await count changed.

`src/architecture.test.ts` gains all three in `SEAMS`, and
`PanelCell`/`PanelOverlayWindow`/`PolarStageCore`/`lib/polar.ts` in
`DRAGGED_OUT`. Measured with the guard's own `eagerlyReachable()` walk against
the real parent `e83c0cc8` (finding 3 correction): 406 eager modules before,
400 after (three seams + four dragged out, minus the one module added -
`store/plotRecipeApplyLazy.ts`, the loader).

**Gesture preservation: not applicable to any of the three.** None writes the
clipboard or opens a file picker, so nothing here needs `copyTextAsync` or the
"start the promise inside the click's own task" discipline seam 3 of the first
diet did. The one candidate that WOULD have needed it is in the rejected list
below, and it was rejected on bytes, not on that.

**Failure reporting.** The `plotRecipeApply` seam rejects the action's own
promise on a chunk that will not load, which is exactly what a failed
`recipeLibs()` (an unguarded `Promise.all` of two dynamic imports, in that same
module) already did from those call sites - the seam adds no new failure MODE
for the five actions that were already unconditionally awaiting `recipeLibs()`
first, and nothing has mutated at that point. **Narrowed (review round, finding
6):** `matchingPlotRecipes`/`cleanMatchingPlotRecipe` (`resolvedCandidates`'s
two callers) now `await applyCore()` BEFORE `resolvedCandidates` short-circuits
on a `"generic"` technique or an empty pool — cases where the OLD code
performed zero dynamic imports and could not reject, so the new code CAN reject
where the old one never did. The only non-test caller is
`store/importBatchOffers.ts`'s recipe-suggestion offer, already wrapped in a
`try { … } catch { /* fall through to the plain toast */ }` (FINDING 3 there,
:150-168), so the user-visible outcome is unchanged — it degrades to the plain
"imported N files" toast, same as "no clean match found" already did. The two
`lazy()` seams inherit the
repo-wide gap: a `lazy()` boundary has no reporting of its own and unmounts the
React root. That is UX-003 in `plans/BUGS_AND_ISSUES.md` for all such sites at
once; it is not something these two introduced or can fix locally.

**Test lesson (review round fix): a component test that counts microtask
ticks after an action breaks once that action crosses a lazy seam.**
`src/components/overlays/PlotRecipeApplyDialog.test.tsx`'s `"Apply mapped
fields" applies the resolved subset, dropping the unmatched field` test drove
`confirmPendingRecipeApplicationPartial` (now behind this slice's
`plotRecipeApply` seam, one `await applyCore()`/dynamic import deeper than
before) with a single `await Promise.resolve();` and then asserted store
state — one microtask tick is no longer enough once the action itself awaits
a dynamic `import()`. Fixed to wait on STATE instead (the weak-wait ratchet's
own rule) in commit `b6282a5b`. Checked the rest of this seam's blast radius
for the same pattern (every `.test.ts(x)` calling `applyPlotRecipe` /
`saveAsPlotRecipe` / `confirmPendingRecipeApplication(Partial)` /
`matchingPlotRecipes` / `cleanMatchingPlotRecipe` / `applyPlotRecipeObject`):
`useWorkspaceAutosave.test.ts` and `store/importBatchOffers.test.ts` also
count fixed ticks (`await Promise.resolve()`, some looped 10x) around these
actions, but both were already generous enough to absorb the extra tick and
stayed green — `PlotRecipeApplyDialog.test.tsx` was the one case that broke.

#### Two seams measured and REJECTED, because they made the bundle BIGGER

**Correction (review round, finding 8):** this was originally headed "three
seams... rejected" — only two of the three rows below were actually rejected.
The third (`plotRecipeApply`) is the seam this slice KEPT; it is in the table
for comparison, not as a rejection.

This is the slice's most transferable finding, and it contradicts the
per-module table at the top of this file. Rollup's default chunking gives a
dynamic-import boundary a real cost: every module the deferred subtree SHARES
with the eager graph has to be carved into its own chunk, and each new chunk
pays import/export glue. Three seams were fully implemented and measured; two
were reverted on the measurement alone, one was kept:

| seam | attributed upper bound | measured |
|---|---:|---:|
| `store/reimport.ts` -> `lib/reimport.ts` + `lib/dependencyImpact.ts` (REJECTED) | 1,830 B | **+1,451 B** |
| `commands/fileCommands.ts` -> `lib/originTemplate.ts` (REJECTED) | 1,063 B | **+222 B** |
| `store/plotRecipes.ts` -> `store/plotRecipeApply.ts` (KEPT) | 2,857 B | **-622 B** (78% of the bound was eaten) |

**Finding 9 reconciliation:** the cumulative table above (seam 3's own row)
and this table disagreed on the kept seam's delta, -622 B vs -617 B, both
from this same file. -622 B is the cumulative table's value (the one measured
directly as that seam's own before/after build pair); this table now uses it
too rather than carrying a second, disagreeing number.

Deferring `lib/reimport.ts` split `lib/plotview.ts` (23.2 kB), `lib/formula.ts`
(10.1 kB), `lib/recalc.ts`, `lib/api`/`lib/api/http.ts`, `lib/figuredoc.ts` and
five smaller modules out into their own still-eager chunks; the module SET
shrank and the byte total went UP. (The two rejected seams were measured on top
of the `plotRecipeApply` one, so their deltas are marginal contributions in
that order - which is the number that decides whether to keep them.)

**The rule this slice adds:** rank candidates by how EXCLUSIVE the deferred
subtree is, not by attributed bytes. The two component seams realised 85% of
their bound (6,268 B of 7,422 B) because a React subtree is mostly its own; the
three `lib`/`store`-level ones realised **-79%** (`store/reimport.ts`:
1,451/1,830), -21% (`fileCommands`) and +22% (`plotRecipeApply`, kept) — the
first of those three was **-22%** here until the review round (finding 9)
caught the error: the file's own numbers above are 1,451 B against a 1,830 B
bound, which is -79%, not -22%. A seam whose target shares
`plotview`/`formula`/`api`-class modules with the entry graph is presumed a
loss until a real build says otherwise.

### Slice 4 — nine content-gated render seams — **DONE (2026-09-18)**

**Measured net eager delta −25,209 B — budget UNMOVED at 920,400 B**

Headroom is **32,785 B** against the unmoved 920,400 B budget, measured on
the landed pair below. The bundle pin is NOT edited in either direction. This
is the first slice whose result clears the 25–40 kB this file's own history
calls healthy.

**Real parent vs the implementer's build chain (2026-09-18 review round,
finding 1):** the commit's real parent is `b50f6602`
(`git rev-parse 8a6f49ca^`), not `3f43467b`. The implementer's worktree was
rooted two commits back at `3f43467b` and the commit was merged forward, so
every number originally recorded in this section — including the per-seam
table below — describes that pre-merge worktree, a tree that was never
committed. The per-seam table is kept because it is still the real,
individually-measured delta of each seam over `3f43467b`'s starting point and
its shape (which seam won how much, in what order) is unaffected by the
mislabel; it is now labelled explicitly as the `3f43467b` chain. The
authoritative before/after pair for this slice's own landed effect is the
`b50f6602` → `8a6f49ca` row below.

Bundle pair, exact bytes (the eager `<script type=module>` + `modulepreload`
count out of `dist/index.html`, not the rounded kB `check-bundle-size.mjs`
prints):

| tree | SHA | eager bytes | built by |
|---|---|---:|---|
| real parent (`git rev-parse 8a6f49ca^`) | `b50f6602` | **912,824** | orchestrator, `npm ci` + `.vite` wiped |
| this commit, as landed | `8a6f49ca` | **887,615** | orchestrator, `npm ci` + `.vite` wiped |
| — net delta — | — | **−25,209** | — |

The `3f43467b` chain below (the implementer's pre-merge worktree, ~1,529 B
lighter at the start than the real parent — the map colour-limits work in
`b50f6602` that chain never contained):

| tree | SHA | eager bytes | built by |
|---|---|---:|---|
| `3f43467b`-chain start (mislabelled "parent"/"`HEAD~1`" originally) | `3f43467b` | 911,295 | implementer, same-worktree `npm ci` + `.vite` wiped |
| `3f43467b`-chain end (pre-merge worktree tip) | slice 4 (pre-merge) | 885,632 | implementer, same-worktree `npm ci` + `.vite` wiped |

#### How the candidates were ranked

The per-module table at the top of this file gives an upper bound but says
nothing about whether a bound is reachable, which is what slice 3's rejected
seams were about. So this slice ranked candidates mechanically first: replay
`architecture.test.ts`'s own `eagerlyReachable()` walk over `src/`, then, for
every eager module with exactly one eager importer, CUT that edge and sum the
attributed bytes of everything that drops out (the **exclusive** bytes) plus
the bytes of everything reachable from the target that stays eager (the
**shared** set slice 3 warns gets carved into its own chunks). Scripts are in
the session scratch, not committed; the walk they replay is the guard's, so it
regenerates from `architecture.test.ts` plus
`scripts/profile-eager-bundle.mjs`.

That produced nine clean zero-shared leaves, four of which were unusable —
`store/graphBuilder.ts` and `store/datasetMeta.ts` are `useApp` slice
CREATORS (their state must exist at store construction), and
`lib/pageDocument.ts`/`lib/workspaceOrigin.ts` hang off `parseWorkspace`,
which is synchronous and would have to become async through every caller.
`lib/figureOverrides.ts` (4,526 B, the single largest zero-shared leaf) is the
same shape: its only eager use is `sanitizeFigureOverrides` inside
`sanitizeFigureDocument`, also a synchronous parse function. None of the five
was built or measured; they are analysis rejections, not measured ones, and
they stay on the table for a slice that is willing to move `parseWorkspace`.

**The ranking's own biggest miss is worth more than its hits, and it
qualifies slice 3's rule.** `components/Stage/PlotContextMenu.tsx` scored
*terribly* on that metric — 228 shared modules, 379 kB of them — so slice 3's
"a seam whose target shares `plotview`/`formula`/`api`-class modules with the
entry graph is presumed a loss" predicted a loss. Built and measured, it is
this slice's **largest single win at −6,328 B, 91% of its 6,985 B bound**.
The reconciliation: that rule was derived from `lib`/`store` seams, where the
shared modules are mid-graph and really do get carved out. A React component
seam's shared set is dominated by `useApp` and the entry-wide libraries, which
are *already* shared with dozens of other eager modules and therefore stay
exactly where they were. **Restated rule: rank a `lib`/`store` seam by the
exclusivity of its deferred subtree; rank a COMPONENT seam by its exclusive
bytes alone and ignore the shared set.** Slice 3's own component seams
(85% realised) were the first data point for this and were read too narrowly.

**Addendum (slice 5, 2026-09-19): a re-export shell is not a real seam.**
A component seam is only a win if its target's own bytes actually leave the
eager graph. When the "target" is a re-export shell wrapping content that is
*already* deferred behind some other loader, the shell adds a chunk-boundary
and its own module weight without removing anything — a pure loss. This is
why `DocumentWindow` (wrapping the already-lazy `MapWindow`/`WorksheetWindow`)
measured **+221 B** in slice 5's per-seam table below rather than a reduction:
check what a candidate's target actually re-exports before ranking it, not
just whether a gate exists to hang it on.

#### Per-seam measurements

Cumulative, in the order the seams were measured — each row is a full
`npm run build` on the same machine, same Node, `.vite` wiped first. Every
seam measured a REDUCTION, so none was rejected on measurement. **This table
is the `3f43467b` chain** (the implementer's pre-merge worktree, per the note
above) — the per-seam shape and ordering are real, but `3f43467b` is
`HEAD~2` of the landed commit, not its parent; do not quote this table's start
or end row as "the commit's" totals. Use the landed pair above for that.

| # | seam (module deferred) | loader | gate | bound | eager B | delta |
|---|---|---|---|---:|---:|---:|
| — | `3f43467b` chain start (not this commit's parent — see above) | — | — | — | 911,295 | — |
| 1 | `components/Library/SavedFiguresSection.tsx` | Library.tsx† | `figureDocs.length > 0` | 5,652 | 905,950 | **−5,345** |
| 2 | `components/Library/FiguresSection.tsx` | Library.tsx† | `originFigures.length > 0` | 3,912 | 902,454 | **−3,496** |
| 3 | `components/Library/CollectionsSection.tsx` | Library.tsx† | `collections.length > 0` | 2,717 | 900,019 | **−2,435** |
| 4 | `components/Library/SmartFoldersSection.tsx` | Library.tsx† | `smartFolders.length > 0` | 2,305 | 897,849 | **−2,170** |
| 5 | `components/Library/OriginFidelitySection.tsx` | Library.tsx† | `originFidelity.length > 0` | 1,523 | 895,914 | **−1,935** |
| 6 | `components/Library/ReportsSection.tsx` | Library.tsx† | `reports.length > 0` | 792 | 895,396 | **−518** |
| 7 | `components/Library/MultiSelectBar.tsx` | `Library.tsx` | `selectedIds.length > 1` | 1,660 | 893,958 | **−1,438** |
| 8 | `components/Stage/PlotResultChips.tsx` | `PlotStageOverlays.tsx` | `resultChipsVisible(...)` | 4,222 | 891,761 | **−2,197** |
| 9 | `components/Stage/PlotContextMenu.tsx` | `PlotStageMenus.tsx` | `menu && displayPayload` | 6,985 | 885,433 | **−6,328** |
| — | `LibrarySections.tsx` extraction (see below) | — | — | — | 885,632 | **+199** |

† Measured with `Library.tsx` as the loader. The nine seams took `Library.tsx`
to 417 lines, over the 400-line component ceiling, so the six flat sections
were then lifted into a new `components/Library/LibrarySections.tsx`, which
is now their loader — and an extra eager module plus its chunk glue, the
+199 B in the last row.

**Pre- vs post-extraction totals (2026-09-18 review round, finding 3):** the
nine seam deltas alone (rows 1–9 above, summed) are **−25,862 B** — this is
the number `architecture.test.ts`'s SEAMS comment carries. Adding the
`LibrarySections.tsx` extraction's +199 B honest cost gives **−25,663 B** —
the number this file (and the commit body) carry elsewhere. The two are not
in tension: one is the sum before paying the ceiling-compliance cost, the
other after. Both are the `3f43467b`-chain figures per the note above; the
landed net delta over the real parent `b50f6602` is the different, separately
measured **−25,209 B** at the top of this section.

Seam 6 (`ReportsSection`, −518 B against a 792 B bound) is the scale check
this slice owes the file: a section that is mostly JSX over a small helper set
gives back most of its own bytes and nothing else. Seams 1 and 9 are the
opposite and are where the slice actually lives — they drag `lib/*` modules
out with them (below).

#### Why each seam qualifies

Every flat Library section ALREADY returned `null` until its own store
collection was non-empty, and a fresh project's collections are all empty. So
on the default first paint the section bodies were pure dead weight: mounted,
rendering nothing, and in the entry chunk. Each is now `lazy()` +
`Suspense fallback={null}` behind the SAME emptiness test the section applies
internally, which is the whole trick — the gate is not a new judgement call,
it is the component's existing one hoisted one level so the chunk request
follows it.

- **The six flat sections** load strictly after the user authors that content
  or opens a project that already had it. That second path is a **persisted-
  state restore**, and it is stated here up front rather than as a later
  narrowing, which is what slice 3's finding 4 had to do for its polar/panel
  seams. A restore into a project with publication figures pays one chunk
  fetch on that restore's first paint. No correctness consequence — nothing
  reads the suspended frame — and `lazySectionSeams.test.tsx` pins both halves.
- **The multi-select bar** waits for the second selected row. Pure gesture;
  `selectedIds` is not a persisted field.
- **The plot result chips** (∫ Integrate · ∩ FWHM · the ROI gadget family) are
  the one seam with no restore path at all: those results are committed by an
  on-canvas tool and the workspace format never serializes them. Its gate is
  the component's own visibility predicate, moved into
  `components/Stage/resultChipsVisible.ts` and imported by BOTH the gate and
  the component, so a future chip kind cannot show up in one and not the other.
- **The plot context menu** was already rendered only on `menu &&
  displayPayload`, i.e. after a right-click on the canvas.

**BookFamiliesSection is deliberately NOT a seam** although it is the same
shape: its emptiness test is a DERIVED value (`originBookFamilies(datasets)`),
so gating on it would mean recomputing that grouping on every dataset change
to decide whether to fetch a ~1 kB chunk. Left static.

#### The cost, stated plainly

Eight of the nine seams cost nothing a user can perceive: the content they
render did not exist a moment earlier, so the chunk fetch overlaps the action
that creates it. **Seam 9 is different in kind** — the FIRST right-click on a
plot canvas in a session now waits one chunk fetch before the menu appears
(every later one is instant, and the app is served from localhost). This is
adjacent to the "no — right-click latency" annotation `lib/contextActions.ts`
carries in the table at the top of this file, so: that module is the shared
action registry behind the Library row menus and the palette, it is untouched,
and it stays eager. Only the plot-canvas menu RENDERER and its two helpers
moved. If the latency is ever judged unacceptable the seam is a one-line
revert worth +6,328 B.

#### Guards

`src/architecture.test.ts` gains all nine in `SEAMS`, and the six modules they
dragged out with them in `DRAGGED_OUT`: `FigureRow.tsx` + `lib/originPreview.ts`
(FiguresSection's), `lib/figureCompatibility.ts` (SavedFiguresSection's),
`lib/originFidelity.ts` (OriginFidelitySection's), and `lib/plotMenu.ts` +
`lib/plotHitTest.ts` (PlotContextMenu's — most of that seam's −6,328 B).
`FigureRow.tsx` is itself the LOADER of the pre-existing
`OriginSavedPreviewWindow` seam; that guard greps FigureRow's source and does
not require FigureRow to be eager, so it is unaffected.

Recorded originally as "400 eager modules of 914 before, 387 of 916 after,
against `3f43467b`" — wrong on two counts (2026-09-18 review round, finding
4): `3f43467b` is not this commit's parent (see above), and the walk was
mis-measured against it regardless. Re-measured with the guard's own
`eagerlyReachable()`/`sources()` against the REAL parent `b50f6602`: **402
eager modules of 920 before, 389 of 922 after** — the shape of the original
claim holds exactly (−13 eager modules, +2 corpus modules: the nine seams,
the six dragged out, minus the two modules ADDED —
`components/Library/LibrarySections.tsx`, `components/Stage/resultChipsVisible.ts`).
Nothing in `architecture.test.ts` asserts on these absolute counts (only
`> 200` plus an empty-intersection check), so no test was ever at risk — this
was a documentation defect only.

DOM coverage is `components/Library/lazySectionSeams.test.tsx` and
`components/Stage/lazyStageSeams.test.tsx`, in the shape slice 3's
`lazyRenderSeams.test.tsx` established: nothing on the first synchronous flush,
the real content once the chunk resolves. Both files pin the render-gate half
of seams 7 (`MultiSelectBar`) and 8 (`PlotResultChips`) too — their own
`resultChipsVisible(...)`/`selectedIds.length > 1` checks return `null`
internally regardless of the outer gate, so a DOM-only assertion cannot tell
a real gate from one deleted; an import-recording seam (`vi.hoisted` +
`vi.mock` factory) added in the 2026-09-18 review round closes that hole by
asserting the module was never imported while the gate stayed closed.

**Residual (2026-09-18 review round, finding 7, NOT fixed by this slice):**
seam 9 (`PlotContextMenu`) also defers `ContextMenu.tsx`'s own
`mousedown`/`keydown`(Escape)/`scroll`/`resize` dismissal listeners, since
`ContextMenu` is rendered by `PlotContextMenu` inside the deferred chunk.
During the one-chunk window after a session's first right-click, nothing owns
Escape or an outside click, so a user who dismisses that way in that window
still sees the menu once the chunk lands (menu `x`/`y` are captured at
right-click time, so position is unaffected). The window is one localhost
fetch, once per session, so this is minor and left as a named residual rather
than fixed here; a future slice that touches this seam should either move the
dismissal listeners to the eager loader or accept and re-state this cost.

**Test lesson this slice adds: a DOM-only test cannot see a render gate.**
Every one of these sections ALSO returns null internally when its collection is
empty, so deleting the outer `figureDocCount > 0` gate — which would put a
suspended boundary on the first paint and hand back the entire measured saving
— changes nothing a `queryByText` can observe. Measured: a DOM-only version of
the gate tests stayed GREEN through exactly that sabotage. What the deletion
does change is whether the module is ever IMPORTED, so the test now records
that directly, with a `vi.mock` factory per section that notes its own first
import and returns the real module via `importOriginal()`. The seams then run
in a fixed order and each asserts nothing had fetched its module before its own
gate opened — a claim about every earlier test in the file, all of which
rendered the same tree with that collection empty. The sabotage reddens two
tests.

**Blast-radius sweep for tick-counting**, per slice 3's own lesson: every test
touching a seam or its loader was grepped for `await Promise.resolve()` after
an action that now crosses a seam. The section tests render the sections
DIRECTLY and are unaffected. Five assertions across four tests in
`Library.test.tsx` did read state on the synchronous flush and are now DOM
state waits (`await screen.findByText(...)`), not counted ticks: `"2
selected"`, `"Clear"`, `"Smart folders"`, and `"Origin fidelity"` twice (one
test asserts it on two separate lines) — corrected 2026-09-18, review round,
finding 9 (originally undercounted as four).

#### What was left on the table

Beyond the five parse-path leaves above: `store/gadget.ts` (6,655 B exclusive,
28 shared modules / 23.7 kB) and `lib/statstage.ts` (6,444 B, 4 shared /
6,032 kB) are both real candidates, and both need a synchronous builder
(`useApp`'s gadget actions, `plotspec.ts`'s `buildSpecRender`) to become
async first. `components/overlays/ContextMenu.tsx` is a zero-shared 5,293 B
leaf with six `lazy()` sites, held back for the same right-click-latency
reason seam 9 already spends once. `commands/analysisCommands.ts` looks
superb on the metric (7,680 B exclusive, 4 shared / 180 B) and is a trap: its
bytes ARE the palette metadata (label/description/keywords), which must stay
eager, and its `run` bodies are one-liners — slice 2's shape would recover
almost nothing there.

### Slice 5 — one content-gated render seam — **DONE (2026-09-19)**

**Measured net eager delta −936 B — budget UNMOVED at 920,400 B**

This slice landed one seam out of five it built and measured. That is the
point of it, not a shortfall: the byte cap below is structural, and the single
largest win on the tree was **measured and then rejected on user-visible
cost**. Both findings are stated up front, in the "Current state" note near
the top of this file and in "The ceiling this campaign has now hit" just
below — that is what this slice is actually for.

Bundle pair, exact bytes (the eager `<script type=module>` + `modulepreload`
count out of `dist/index.html`, not the rounded kB `check-bundle-size.mjs`
prints). Both built in this worktree after `npm ci`, with `node_modules/.vite`
wiped before EVERY build:

| tree | SHA | eager bytes |
|---|---|---:|
| parent (`git rev-parse HEAD~1`) | `cee0494f` | **889,498** |
| this commit (slice 5) | see commit | **888,562** |
| — net delta — | — | **−936** |

Eager-walk module counts, measured with `architecture.test.ts`'s own
`eagerlyReachable()`/`sources()` replayed over `src/`: **394 of 927 before,
393 of 927 after** — the one seam. It drags no module out with it and this
slice adds no new module, so there is no offsetting `+1` of the kind slices 3
and 4 had to account for.

#### The ceiling this campaign has now hit — read this before slice 6

`scripts/check-bundle-size.mjs` is a two-sided ratchet. It fails the build
ABOVE `EAGER_JS_BUDGET` (920,400 B) and it also fails BELOW
`EAGER_JS_BUDGET - SLACK` (920,400 − 40,000 = **880,400 B**), demanding the pin
be ratcheted down so an unlocked gain cannot be silently spent. With the parent
at 889,498 B that leaves exactly **9,098 B** recoverable in a slice that does
not move the pin — and this slice was told not to move it.

That cap, not a shortage of candidates, is what sized slice 5 — together with
the cost ruling below, which disqualified the largest win independently of it.
Ranked candidates worth **~26 kB** were identified and five were fully built
and measured; two of them are banked below, unlanded, because landing them
would have left under 300 B of margin over the 880,400 B floor. **Slice 6's
first decision is not which seam to cut but whether it is authorized to ratchet
the pin DOWN** (the file's own protocol: lower to `measured + 1,024` right
after landing the reduction). Until then every further seam is unbankable.

#### How the candidates were ranked

Slice 4's corrected rule was applied as written: rank a `lib`/`store` seam by
the exclusivity of its deferred subtree, and rank a COMPONENT seam by its
exclusive bytes alone, ignoring the shared set. The guard's own
`eagerlyReachable()` walk was replayed over `src/` in a scratch script; for
every eager module with exactly one eager importer that edge was cut, and the
modules that fall out of the eager set were summed using
`scripts/profile-eager-bundle.mjs`'s per-module attribution (`npx vite build
--sourcemap`, `TOP=400`). The script is session scratch, not committed — it
replays the guard plus the committed profiler, so it regenerates from those
two.

Three of the four highest-ranked component candidates were rejected on
ANALYSIS, before any build, and are recorded here so slice 6 does not re-rank
them:

- `components/windows/PlotWindowFrame.tsx` (9,486 B exclusive) is **first
  paint**: `store/windows.ts` initializes `plotWindows: [_mainWindow]`, so a
  frame is on screen before any user action. No gate exists to hang it on.
- `components/Library/DatasetRow.tsx` (10,297 B exclusive, the single largest
  candidate on the tree) is reachable eagerly only through `Library.tsx`'s flat
  fallback row list, and `LibraryTree.tsx` + `SmartFoldersSection.tsx` both
  import it statically from inside ALREADY-lazy chunks. It therefore cannot be
  a `SEAMS` entry as-is — the guard's "no module value-imports a seam module
  statically" arm is corpus-wide and would go red for two importers that are
  doing nothing wrong. Landing it needs a thin `LibraryFlatRows.tsx` wrapper to
  be the seam instead (the `LibrarySections.tsx` shape, +~200 B of glue), which
  is real work this slice had no byte budget left to spend. Worth doing first
  in slice 6.
- `components/Stage/InsetPlot.tsx` (1,549 B) has the same two-importer shape
  (`BackgroundPlotWindow.tsx`), and is too small to be worth a wrapper.

#### Per-seam measurements — kept, banked and rejected

Each row is a full `npm run build` on the same machine, same Node,
`node_modules/.vite` wiped first, exact bytes out of `dist/index.html`. Five
seams were fully implemented and measured; one landed.

| # | seam (module deferred) | loader | gate | bound | delta | outcome |
|---|---|---|---|---:|---:|---|
| 1 | `components/windows/SnapshotPlotWindow.tsx` | `WindowCanvas.tsx` | `kind === "snapshot" && snapshot` | 1,169 | **−936** | **KEPT** |
| 2 | `components/Stage/PlotLegend.tsx` | `PlotStageOverlays.tsx` | `displayPayload && showLegend` | 6,259 | **−5,881** | **REJECTED on user-visible cost** — see the ruling below |
| 3 | `components/Stage/PlotToolbar.tsx` | `PlotStageOverlays.tsx` | `displayPayload` | 4,004 | **−3,644** | banked — breaches the 880,400 B floor outright |
| 4 | `components/overlays/CommandPalette.tsx` | `App.tsx` | `cmdkOpen` | 3,607 | **−2,935** | banked — would leave 259 B over the floor |
| 5 | `components/windows/DocumentWindow.tsx` (`MapWindow`+`WorksheetWindow`) | `WindowCanvas.tsx` | `kind === "worksheet"` / `"map"` | 866 | **+221** | **REJECTED on measurement** |

**Measured-alone vs marginal — do not confuse them.** Seam 1's −936 B is its
delta measured ALONE against the parent (889,498 → 888,562). The same seam
measured as a marginal addition on top of the PlotLegend tree read −585 B
(883,594 → 883,009): two seams landing in one build share chunk-boundary glue,
so a marginal figure is not the seam's own delta and the two are not
interchangeable. Seams 2–5 were measured on the PlotLegend tree and their
deltas are marginal in that order — which is the number that decides whether to
keep them, but not a number to quote as a standalone seam value. Seam 3's total
(879,950 B) FAILS the build outright: `bundle-size: FAIL — eager JS is 859.3 kB,
well under the 898.8 kB budget. Lower EAGER_JS_BUDGET … to 919950 to lock the
gain in.` Seam 4's total (880,659 B) passes by 259 B — a margin that thin is a
trap for the next lane, since any 260 B eager reduction anywhere then reddens
CI with a demand to move the pin.

#### The ruling on `PlotLegend`, and the trade it sets

`PlotLegend` was the largest clean win on the tree — −5,881 B, 94% of its
bound, one seam, a gate that already existed. It was built, measured, fully
tested (DOM + import-recorder, all sabotage cases green) and then **rejected,
on cost rather than on bytes**:

> The legend is part of the plot's MEANING, not chrome around it. Deferring it
> makes the first plot of a session paint for one chunk fetch before the legend
> appears, and every project restored with `showLegend` on pays the same on its
> first paint. That buys a visible first-paint artifact on a core surface with
> 5,881 B that the 880,400 B floor means the campaign **cannot bank for
> anything anyway**. With 31.9 kB of headroom already and ~8 kB of recoverable
> room, byte-hunting at the cost of perceived quality is the wrong trade.

The general rule this sets, and the one slice 6 should rank by first: **a seam
is disqualified by a perceptible artifact on a surface the user is looking at,
before bytes are considered at all.** Under it, seam 3 (`PlotToolbar`,
`displayPayload`-gated plot chrome) is now suspect on the same grounds and
should not be landed merely because it fits; seam 4 (`CommandPalette`) spends
its fetch on the first ⌘K of a session, which is the latency-sensitive class
slice 4 already flagged when it spent one on the right-click menu. Neither is
a free 3 kB waiting to be collected.

#### Why the kept seam qualifies, and what it costs

It runs strictly after a user action **or a persisted-state restore**, and the
restore path is stated here up front rather than as a later narrowing:

- **The snapshot window** is the `win.kind === "snapshot"` dispatch branch, one
  line from `PanelPlotWindow`'s slice-3 seam and the same in kind. **Pays a
  chunk fetch on open:** yes — `kind` is a persisted window field, so a project
  restored with a snapshot window fetches it on that restore's first paint;
  otherwise it waits for the user to take a snapshot, which creates the window
  in the same gesture that fetches the chunk. **Nothing perceptible on either
  path**, which after the `PlotLegend` ruling above is the property that
  qualified it, not its size.

It inherits the repo-wide `lazy()` gap: a chunk that will not load has no
reporting of its own and unmounts the React root at the nearest boundary. That
is UX-003 in `plans/BUGS_AND_ISSUES.md` for every such site at once, not
something this seam introduces or can fix locally.

#### Guards, and the slice-4 test lesson applied

`src/architecture.test.ts` gains the seam in `SEAMS`. `DRAGGED_OUT` is
unchanged: `SnapshotPlotWindow` is a prop-forwarding shell whose every import
is kept eager by something else, so it took no module with it.

DOM + import coverage is in `components/windows/lazyRenderSeams.test.tsx`.
**Slice 4's lesson — a DOM-only test cannot see a render gate — applies here
too, and was proved rather than asserted.** This gate is a ternary branch, so
the cheap break is to WIDEN it, not delete it; a widened branch still renders
*something* on every window, so the DOM assertions alone cannot separate it
from the real gate. Measured: widening it reddens the import recorder with
`expected [ 'SnapshotPlotWindow' ] to not include 'SnapshotPlotWindow'`.

All three `SEAMS` guard arms were verified against the seam by making it
static — the corpus-wide static-import arm, the `eagerlyReachable()` arm, and
the `(?<!typeof )` dynamic-import arm all went red. The last was additionally
verified in isolation (on the rejected `PlotLegend` seam, before it was
reverted) by leaving only a `typeof import("…")` type alias behind, which
reddens that arm alone; and the `DRAGGED_OUT` reachability arm was verified in
isolation by adding a static `LegendSample` import to an eager module, which
reddens that arm alone. Both isolation checks are recorded here because they
prove the ARMS work, which outlives the seams they were run against.

**Blast-radius sweep for tick-counting**, per slice 3's lesson: every
`.test.ts(x)` naming a `kind: "snapshot"` window or `SnapshotPlotWindow` — and,
while the legend seam existed, everything naming `PlotLegend`/`LegendSample`/
`qzk-legend` — was grepped for `await Promise.resolve()` after an action that
now crosses a seam. **Zero hits** in either radius. No test needed converting.

#### The `lib/plotRecipeIO.ts` candidate this slice was reserved for

Re-ranked and **not built**. The eager walk puts it at 5,789 B exclusive over
**43 shared modules / 66,434 B** behind its single eager importer
(`lib/workspace.ts`) — a `lib` seam with poor subtree exclusivity, which is
exactly the shape slice 3's rule presumes a loss until a build says otherwise,
and slice 4's restatement does NOT rescue it (that rescue is for COMPONENT
seams only). Its own note already conceded the structural problem:
`parseWorkspace` needs `sanitizeRecipes` at load, so only `parseRecipe` could
move and it shares most of the module's helpers with the half that stays. With
9,098 B of ratchet room available, spending a build on a candidate whose own
premise is "the win is small — verify before doing it" was the wrong trade
against two component seams with clean gates. It stays on the table for a slice
willing to split the module.

### Slice 6 — one seam (`DatasetRow` behind a wrapper), pin ratcheted DOWN — **DONE (2026-09-19, round 2 after adversarial review)**

**Measured net eager delta −13,117 B — pin LOWERED 920,400 -> 876,469 B**

**Corrected after adversarial review (round 2) — read this before the rest of
the section, which is otherwise the round-1 record with in-place fixes:**
the PRIOR PIN was **920,400**, not 888,562 as round 1 wrote — 888,562 is the
PARENT COMMIT's measured eager bytes, a different quantity, and conflating
them was the section's own error. Separately, round 1's claim that the
forced `total < EAGER_JS_BUDGET - SLACK` floor check "would not itself have
fired" was FALSE: re-run unmodified against this commit's `dist/`, that
check DOES fail against the unmoved 920,400 pin (`FAIL — eager JS is
854.9 kB, well under the 898.8 kB budget. Lower EAGER_JS_BUDGET … to
915428`) — this slice was COMPELLED to lower the pin, not merely authorized
to. The chosen 876,469 is still correct and stricter than the script's own
915,428 floor; only the narrative was wrong. A third defect (below, "the
seam is not free") changed the actual bytes by +17 (875,428 -> 875,445),
which is folded into the delta and pin above. See `check-bundle-size.mjs`'s
own history entry for the corrected numbers in full.

The first decision, per the tail this slice inherited, was whether it is
authorized to ratchet `EAGER_JS_BUDGET` DOWN at all (a pin-down slice or
nothing) — moot after the correction above: the forced floor check already
demanded a lower pin regardless of authorization. The pin was set to
`measured + 1,024` (876,469) rather than the script's own suggested floor
(915,428) so the gain is locked in tightly rather than left as spendable
slack for the next unrelated feature — exactly the trade the tail below
asked slice 6 to make explicit, now for the right reason.

#### Ranking: the `PlotLegend` ruling first, bytes second

Slice 5 left three inherited candidates (~26 kB, partly measured):
`DatasetRow` behind a wrapper, and slice 5's own banked `PlotToolbar`
(−3,644 B) and `CommandPalette` (−2,935 B) seams. Applying the `PlotLegend`
ruling — *a seam is disqualified by a perceptible artifact on a surface the
user is looking at, before bytes are considered at all* — to each, in
writing, before building anything:

- **`PlotToolbar`** (`displayPayload`-gated plot chrome) is disqualified on
  the same grounds as `PlotLegend` itself: it is part of what the user is
  looking AT on the plot's first paint (and on any restore with a plot
  already showing), not chrome around it. Rejected without a rebuild — the
  ruling covers it exactly as slice 5's own tail said it would.
- **`CommandPalette`** (opens on the first ⌘K of a session) is disqualified
  on the adjacent ground the ruling names: it spends its one chunk fetch on
  the FIRST invocation of a frequent, latency-sensitive gesture — the same
  class slice 4 already flagged when it spent one on the right-click menu
  (and accepted the cost there only because it was, at the time, the single
  largest win on the tree). Rejected without a rebuild.
- **`DatasetRow` behind a wrapper** is NOT disqualified. Its target is
  Library.tsx's own flat-list fallback body — the branch taken only when
  `query.trim() === "" && rows.length === 0`. Investigating that gate (not
  merely trusting the "component seam" label) found it is stronger than a
  persisted-restore-only claim: PR C's own invariant
  (`lib/libraryHierarchy.ts`'s `buildLibraryHierarchy` unconditionally adds a
  hierarchy worksheet node for every dataset, and `flattenLibraryHierarchy`
  always includes every root-level node regardless of expansion state) means
  `rows.length === 0` IMPLIES `datasets.length === 0`, which means `shown`
  (filtered from `datasets`) is empty too — so this branch renders zero
  `DatasetRow`s on every path in today's app, first paint AND restore
  included. Round-1 confirmed this only by trace and by the absence of a
  test exercising the impossible combination; round 2's adversarial review
  went further and PROBED it (dangling `workbookId`, dangling `folderId`,
  duplicate ids, cyclic/self-parent folders, an empty id, collapsed
  containers) via `vite-node`, and `rows.length` was ≥ 1 in every case.
  **Round 1 then overstated the cost claim: "deferring it is free" was true
  of the RENDERED content, but not of the ORIGINAL, un-gated code** — see
  "The seam is not free" fix below, applied in this round.

Also checked against the `lib`-vs-component rule (slice 3/4): `DatasetRow`'s
seam is a COMPONENT seam (a thin new `LibraryFlatRows.tsx` wrapper, the
`LibrarySections.tsx` shape), which slice 4's restatement rescues from the
"poor subtree exclusivity is presumed a loss" rule — and it was still
measured, not assumed.

#### Why `DatasetRow.tsx` itself can't be the `SEAMS` entry

`LibraryTree.tsx` and `SmartFoldersSection.tsx` both import `DatasetRow.tsx`
directly (they are its real render paths — the Tree view and Smart Folders),
and both are themselves already-lazy chunks. Making `DatasetRow.tsx` the
`SEAMS` `module` would make the guard's corpus-wide "no module value-imports
a seam module statically" arm red for those two importers, which are doing
nothing wrong. The seam is instead the new `components/Library/LibraryFlatRows.tsx`
wrapper (the `LibrarySections.tsx` precedent): it wraps Library.tsx's OWN
flat-list-fallback body (moved out verbatim — the `row()` helper and its
JSX, previously inline in Library.tsx), and `Library.tsx` is its only
importer, reached only via `lazy(() => import("./LibraryFlatRows"))`.

#### The seam is not free — round 2 fix (MED, adversarial review)

Round 1's gate on the `<Suspense>` boundary was `rows.length === 0` alone —
the SAME condition the branch's own analysis above traces, but not the same
as `shown.length > 0`. In the ONE state that actually reaches this branch
(an empty library — cold start, or a first run with nothing imported yet),
`rows.length === 0` is true and the round-1 code fetched
`LibraryFlatRows`'s chunk (and `DatasetRow`/`datasetRowMenu`/the
preview/Sparkline chunks with it) to render zero rows. Before this seam
existed those bytes were already sitting in the entry chunk, paid once, at
parse time, with no network round trip; after the seam, cold start pays a
NEW chunk fetch for content that was never going to render — a real cost,
and on exactly the surface ("first paint is free") the ranking above argued
was costless.

**Fix:** gate the `<Suspense>` boundary on `shown.length > 0` too (the same
condition `HomeScreen`, immediately below in the JSX, already computes for
free — no new derived state). `Library.tsx`'s branch chain is now `} else
if (shown.length > 0) { … } else { body = null; }`. Cold start (empty
library) now renders `body = null` and never touches the chunk;
`HomeScreen` renders the same as before either way.

Sabotage: reverted the gate to plain `else` (round 1's shape) and re-ran the
seam test — `libraryFlatRowsSeam.test.tsx`'s "never fetches on any REAL
state" test went RED at `expected [ 'LibraryFlatRows' ] to not include
'LibraryFlatRows'`, at the exact assertion that pins the true-empty state.
Reverted the sabotage; green again.

Re-measured (not assumed unchanged) after the fix: the gate is real,
non-comment code, so it moved the eager byte count by +17 B (875,428 ->
875,445) — folded into the Measurement table and the pin above.

#### Measurement

Both built in this worktree after `npm ci`, with `node_modules/.vite` wiped
before EVERY build; exact bytes out of `dist/index.html` (not the rounded kB
`check-bundle-size.mjs` prints). The PRIOR PIN was **920,400 B** — 888,562
below is the parent's MEASURED bytes, a different quantity (round 1's own
history entry conflated them; corrected here and in `check-bundle-size.mjs`):

| tree | SHA | eager bytes |
|---|---|---:|
| parent (`git rev-parse HEAD~1`) | `8f79207d` | **888,562** |
| this commit, before the `shown.length > 0` gate fix | — | 875,428 |
| this commit, as landed (with the gate fix) | see commit | **875,445** |
| — net delta (parent -> landed) — | — | **−13,117** |

Re-running `check-bundle-size.mjs` UNMODIFIED except for restoring the old
920,400 pin, against this commit's `dist/`, confirms the forced floor check
(`total < EAGER_JS_BUDGET - SLACK`) already failed before this slice touched
the pin: `FAIL — eager JS is 854.9 kB, well under the 898.8 kB budget. Lower
EAGER_JS_BUDGET … to 915428 to lock the gain in.` — round 1's claim that this
check "would not have fired" was wrong; this slice was compelled to lower
the pin, and chose 876,469 (`875,445 + 1,024`), stricter than the script's
own 915,428 suggestion.

Eager-walk module counts: first measured with a standalone replica of
`architecture.test.ts`'s own `eagerlyReachable()` walk (script kept in the
session scratch, not committed), then VERIFIED against the REAL guard
itself (round 2, adversarial review) — a temporary `console.log` dump of
`eagerlyReachable()`'s own output, run unmodified in both trees via
`npx vitest run src/architecture.test.ts -t "nothing eager reaches a seam"`,
gives **393 of 927 before, 382 of 928 after** (`sources().length` for the
corpus counts, also this file's own function) — the one seam (which itself
stays lazy, so it does not appear in either count) plus the eleven modules
it dragged out, minus the one module ADDED (`LibraryFlatRows.tsx`, the
loader, also lazy). The SET difference between the two real-guard dumps is
exactly the eleven `DRAGGED_OUT` entries below — nothing missed, nothing
extra. (The debug dump lines were removed from both trees' `architecture.test.ts`
after verification; they are not part of the committed diff.)

The realised delta (13,117 B) is LARGER than `DatasetRow.tsx`'s own
attributed bytes from the per-module table at the top of this file
(10,297 B) — expected, and not a discrepancy: that figure was one module's
own bytes, not its exclusive subtree, and the seam took DatasetRow's own
row-only siblings with it too (below).

#### What got dragged out

`DRAGGED_OUT` gains eleven modules, all measured (not assumed) with the same
before/after walk: `DatasetRow.tsx` itself, `DatasetRowParts.tsx`,
`DatasetRowPreview.tsx`, `Sparkline.tsx`, `datasetRowMenu.ts` (DatasetRow's
own imports — `libraryTileMenu.ts`, `datasetRowMenu.ts`'s other importer, is
itself reachable only from the already-lazy `LibraryWorkspace.tsx`/
`DetailsRow.tsx`, so it never made `datasetRowMenu.ts` eager), plus
`DerivedWorksheetMark.tsx` + `RecomputedMark.tsx` (rendered by
`DatasetRowParts.tsx`) and `lib/combineSeparateActions.ts` +
`lib/derivedWorksheetActions.ts` + `lib/downsample.ts` +
`lib/libraryPreviewPrefs.ts` (pulled in transitively by those). `ContextMenu.tsx`
and `Badge` (from `primitives`), also imported by `DatasetRow.tsx`, do NOT
drop — both stay eager via `PlotToolbar.tsx`/other primitives consumers, so
they correctly do not appear in `DRAGGED_OUT`.

#### Guard verification

`src/architecture.test.ts`'s `SEAMS` gains the one entry
(`LibraryFlatRows.tsx`, loader `Library.tsx`) and `DRAGGED_OUT` gains the
eleven modules above. All three `SEAMS` guard arms were verified by making
the seam static (replacing `const LibraryFlatRows = lazy(() =>
import("./LibraryFlatRows"))` with a plain `import LibraryFlatRows from
"./LibraryFlatRows"`), confirmed red, then reverted:

| sabotage | test | result |
|---|---|---|
| static import in the loader | "no module value-imports a seam module statically" | **RED** — `Library.tsx -> /components/Library/LibraryFlatRows` |
| static import in the loader | "nothing eager reaches a seam, or the modules the seams dragged out with them" | **RED** — all 12 (seam + 11 dragged-out) reappear eager |
| static import in the loader | "each loader reaches its seam through a dynamic import()" | **RED** |

DOM + import-recorder coverage: `components/Library/libraryFlatRowsSeam.test.tsx`
(the gate half — a `vi.hoisted` + `track()` import recorder, since this
seam's gate is strictly stronger than a DOM-visible ternary: even the round-2
`shown.length > 0` gate cannot be told apart from "deleted" by a DOM
assertion in the ONLY state real code can reach it in, because that state
renders nothing either way — only the import record can) and
`components/Library/LibraryFlatRows.test.tsx` (the wrapper's own render
output, unit-tested directly, decoupled from the mocked seam test so the
tracked import isn't fired early by a static top-level import in the same
file — a real trap: an earlier draft that imported `LibraryFlatRows`
statically in the seam test file for a second, direct-render assertion
fired the mock factory at file-load time instead of at Library.tsx's real
runtime `import()` call, permanently defeating the recorder for that file).

**Rewritten in round 2** to match the corrected gate and the adversarial
review's finding that the "gate open" state is unreachable through real
store state: `libraryFlatRowsSeam.test.tsx` now holds two tests —
(1) "never fetches the chunk on any REAL state, including the closest
approach to true-empty" drives `<Library />` through both real states
(dataset present -> tree; true-empty -> nothing) via `rerender()` and
asserts the chunk is never fetched in either, proving the round-2 fix; and
(2) "still fetches the chunk if the otherwise-unreachable gate is forced
open" mocks `useLibraryHierarchyModel` (wrapped in `vi.fn()`, defaulting to
the real implementation via `importOriginal`) to return `rows: []` while
`datasets` — and therefore `shown` — is non-empty, the one combination no
real app path can produce, and asserts the chunk STILL fetches and
`DatasetRow` still renders correctly if that ever becomes reachable. Proved
both halves reddened by sabotage (see the sabotage table): widening
`inHierarchy` to `false`, and separately reverting the `shown.length > 0`
gate, both redden test (1) at
`expected [ 'LibraryFlatRows' ] to not include 'LibraryFlatRows'` —
confirming a DOM-only version of either test (there isn't one, deliberately)
could not have caught it.

One React/testing-environment quirk surfaced in round 1 and is recorded so a
future seam test isn't re-surprised by it: two SEPARATE `render()` calls of
`<Library />` across two different `it()` blocks, both referencing the SAME
module-level `lazy(() => import(...))` object, do not reliably re-trigger
the tracked factory a second time. Round 1 worked around it with a single
`rerender()`-based test; round 2's rewrite keeps that shape for test (1) and
places test (2) — the file's only OTHER trigger of the factory — after it,
so it remains the first and only render to open the real gate in that
ordering.

#### Blast-radius sweep for tick-counting

Per slice 3's lesson: grepped every `.test.ts(x)` naming `DatasetRow` for
`await Promise.resolve()` after an action that now crosses this seam. One
file matched (`DatasetRow.test.tsx`), and its four `await Promise.resolve()`
sites are all inside the destructive-Remove confirm flow (waiting on
`askConfirm`'s own promise) on a `<DatasetRow>` rendered DIRECTLY — never
through `Library.tsx`/`LibraryFlatRows.tsx` — so none crosses the new seam.
**Zero hits.** The full Library suite (39 files / 531 tests) and the full
frontend suite (682 files / 11,547 tests) both pass unchanged.

#### The cost, stated plainly

None on the RENDERED content — this is still the first seam in the campaign
whose deferred branch renders zero content on every reachable path today, so
there is no first-paint or restore-time artifact to weigh against the bytes,
unlike `PlotLegend`/`PlotToolbar`/`CommandPalette`. Round 1 stopped there and
was wrong to: the ORIGINAL gate (`rows.length === 0` alone) DID cost a real
chunk fetch on cold start to render that zero content, which is fixed above
("The seam is not free"). With the `shown.length > 0` gate in place, the
cost really is none — not merely on what renders, but on whether the chunk
is ever fetched at all on the one path that could reach this branch.

**What `LibraryFlatRows.tsx` is, stated precisely (narrowing round 1's "real
fallback" language):** it is not a live fallback and nothing today exercises
it as one — no real store state can reach `rows.length === 0` with
`datasets.length > 0` (confirmed by trace AND by adversarial probing, see
above), so `shown.length > 0` can never hold at the same time as
`rows.length === 0`. It is a deliberately-retained UNREACHABLE guard: kept
in source, and now gated so it costs nothing even to check, because the
invariant that makes it unreachable lives in a different module
(`lib/libraryHierarchy.ts`) and this file should not assume that invariant
without proof. Calling it "the flat list" or "a real fallback" without that
qualifier is not backed by anything in the test suite, because nothing can
back it.

#### Sabotage table

| sabotage | test(s) | result |
|---|---|---|
| static import (seam made eager) | the 3 `SEAMS` guard arms | **RED** (all 3, see table above) |
| widen `inHierarchy` to always `false` | `libraryFlatRowsSeam.test.tsx`'s "never fetches the chunk on any REAL state" | **RED** — `expected [ 'LibraryFlatRows' ] to not include 'LibraryFlatRows'` |
| remove the `shown.length > 0` gate (round 2 fix reverted) | `libraryFlatRowsSeam.test.tsx`'s "never fetches the chunk on any REAL state" | **RED** — same assertion, at the true-empty (cold-start) state specifically |

### Slice 7 — window chrome, built and REVERTED; the three pin raises after it — **record added 2026-09-25**

Recorded by slice 8 because `check-bundle-size.mjs`'s 2026-09-20 entry said
"plans/BUNDLE_HEADROOM.md records what slice 7 established" and, on `main`,
it did not: slice 7's own section lived only on its unmerged branch. Sources,
all verifiable with `git show`: `8abdbd78` and `b51f0c53` (slice 7 rounds 1
and 2, **not ancestors of `main`** — `git merge-base --is-ancestor` says so)
and `7dd58552` (the first raise, on `main`).

- **Round 1** (`8abdbd78`) deferred `components/windows/PlotWindowFrame.tsx`
  behind `WindowCanvas.tsx`'s single-maximized fast path: −9,007 B, rejected
  on adversarial review because its `Suspense` wrapped the frame's
  `children`, i.e. the live `<PlotStage/>` — it blanked the plot on every
  multi-window path.
- **Round 2** (`b51f0c53`) deferred only `WindowTitleButtons.tsx`: −3,603 B
  (875,755 → 872,152). CI then failed e2e `group-facet-journey`, which
  right-clicks a window titlebar and waits for "Close Window":
  `windowMenu.ts` had gone lazy with the buttons, so the titlebar menu was not
  there when the user reached for it. Reverted (`7dd58552`'s message).
- **Standing rulings from slice 7:** the window-frame family (frame, titlebar
  buttons, titlebar menu) is disqualified — a titlebar is immediately
  interactive, not furniture; and `lib/plotRecipeIO.ts`'s `parseRecipe`
  split is measured-rejected at a **474 B** ceiling (deleting it outright
  saved only that, before any chunk-boundary cost).
- **The raises that followed** (each in `check-bundle-size.mjs` with its
  justification, all "measured + 1,024" under rule 2): 876,469 → 878,182
  (batch 9: UX-003 boundaries, BUG-019 projection, UX-004 node icons),
  → 879,420 (BUG-009 preview row-state migration), → 881,442 (BUG-009
  resolve-then-apply). That is how `main` reached 51 B of headroom.
- **No ratchet suspension is on record.** A brief for slice 8 mentioned a
  "round 11 batch" suspension of the ratchet; nothing in `plans/`, `docs/` or
  `check-bundle-size.mjs` at `3ccf4972` says so. The ratchet was never
  suspended — it was raised three times, each under the file's own rule 2.

### Slice 8 — preload-list pruning + the two promise dialogs, pin ratcheted DOWN — **DONE (2026-09-25)**

**Measured net eager delta −14,085 B — pin LOWERED 881,442 → 868,308 B** (868,037 at
landing; 868,330 after the review round's +293 B fix; 868,308 after rebasing
onto Group F `55f0cac9` — always `measured + 1,024`)

Exact bytes out of `dist/index.html` (the eager `<script type=module>` +
`modulepreload` set), `npm ci`, `node_modules/.vite` wiped before EVERY build,
every number reproduced by a second identical build:

| tree | eager B | delta |
|---|---:|---:|
| `3ccf4972` (parent) | 881,391 | — |
| + preload-list pruning | 870,673 | **−10,718** |
| + lazy `ConfirmDialog`/`ParamDialog` bodies | 867,013 | **−3,660** |
| + review round: first-ask key guard, replaced asks settle | 867,306 | **+293** |
| dialog bodies ALONE on the parent (no pruning) | 881,021 | −370 |
| rebased: Group F `55f0cac9` (new parent) | 881,369 | — |
| rebased: slice 8 on top of it | 867,284 | **−14,085** |

#### 1. Preload-list pruning — the chunk-boundary tax, found

Every dynamic `import()` Vite emits carries a preload list
(`__vite__mapDeps([...])` plus a per-chunk table of file names) naming the
target's **whole static-import closure**. For a seam reached from the entry,
most of that closure is the eager graph itself — `useApp`, `react`, `index`
— so each seam paid ~50 file names for chunks already fetched and evaluated
before its `import()` could run. On the parent, **18,363 B of the entry
chunk and 20,680 B across eager chunks** were these lists. That is the
mechanism behind slice 3's "+1,451 B for a 1,830 B bound" and slice 5's
marginal-vs-alone confusion: a new seam's list, not "glue".

`frontend/scripts/preloadPrune.mjs` (wired in `vite.config.ts` through
`build.modulePreload.resolveDependencies`, bundle captured by a
`generateBundle` hook ordered `pre`) drops, for JS hosts only, every chunk
certainly loaded before the host's code runs: the host chunk's own static
closure, and the HTML entry's (intersected across entries; this app has
one). ES modules link the whole static graph before evaluating any of it, so
those hints were already no-ops — Vite's preload helper found the existing
`<link rel="modulepreload">` and returned. Kept: the seam's own lazy chunk,
lazy chunks it shares with other seams (so they still preload in parallel —
observed in the browser: `ConfirmDialogBody` and `useDialogFocus` fetched
together), all CSS, and the HTML entry's own modulepreload tags. What is left
(10,747 B on the landed tree) is the per-chunk table naming each LAZY chunk
once, which is irreducible without changing chunking. Tests:
`src/lib/preloadPrune.test.ts`.

**The real output is gated, not just the pure functions (review round).**
An independent review re-checked every removal with its own
es-module-lexer probe (3,554 removals across 135 sites: 0 unsafe, 0 CSS
dropped) and asked for that probe in the build. It is now
`scripts/preloadVerify.mjs`, run from the prune plugin's `writeBundle`, so
every `vite build` (and so `npm run build` and CI) re-derives the static graph
from the EMITTED code — not from Rolldown's `imports`, which the prune itself
trusts — and fails on any list missing a chunk its target needs (target +
closure, minus host closure, minus entry closure) or any CSS Vite's own walk
would have listed. On the landed tree: 137 lists checked (137 wrapped
import() sites), 0 violations. *Review round 2:* the first version found only
130 -- it recognised an emptied list solely in the `import("./X"),[])` shape,
so the 7 async-destructure sites (`h(async()=>{let{x:e}=await import(..)},[])`)
were skipped, and emptying one of those passed the build (129 checked). Every
dynamic import must now be matched to a list or it is itself a violation; the
same sabotage (relinkPreview's list emptied) now fails the build.
Sabotage: a prune that drops one extra entry fails `npm run build` with 96
violations. `es-module-lexer` 2.3.2 became an exact devDependency (it was
already in the lock via vitest). Pruned lists put their CSS last because Vite
appends CSS after `resolveDependencies`; the CSS entries keep their relative
order and a JS modulepreload never takes part in the cascade, so this is
harmless (commented in `preloadPrune.mjs`).

**Consequence for future slices:** re-measure the "rejected on measurement"
seams (slice 3's `store/reimport.ts` and `fileCommands → originTemplate`,
slice 5's `DocumentWindow`); their losses were measured with the tax in
place. A seam alone on the parent is no longer the right comparison either —
measure on top of the pruning.

#### 2. `ConfirmDialog` / `ParamDialog` bodies

Both rendered nothing until something asked (`askConfirm`/`askParams`), yet
sat in the entry chunk with their focus machinery. Now:

- `store/confirmDialog.ts` / `store/paramDialog.ts` hold the stores and the
  ask functions (the `store/annotationTextDialog.ts` shape).
- `ConfirmDialog.tsx` / `ParamDialog.tsx` stay eager as thin gates that
  RE-EXPORT the ask functions, so ~40 call sites and ~67 test mocks of those
  module paths are untouched.
- The bodies (`ConfirmDialogBody.tsx`, `ParamDialogBody.tsx`, moved verbatim)
  are lazy. Dragged out with them: `useDialogFocus.ts`, `ParamFields.tsx`,
  `lib/params.ts`, `lib/scrollOutFocus.ts`. Replayed `eagerlyReachable()`:
  387 → 385 eager modules (four dropped, two stores added).

**Why they qualify under the `PlotLegend` ruling:** a dialog exists only
after something asked a question, so nothing on first paint, hydration or a
restore moves. **Cost, measured in a real browser** (Chromium, built SPA,
local `qz`, three runs each against the parent): the chunk fetch is
**8–12 ms** for the confirm body (+ `useDialogFocus`, in parallel) and
**4–5 ms** for the parameter body, on the FIRST open of a session only;
end-to-end open times were within run-to-run noise of the parent's (Export
figure first open 108–186 ms vs 114–137 ms; the first "Remove all" confirm is
~1.2–1.7 s on BOTH trees, a palette-first-run cost unrelated to this seam).
Later opens mount from `lazyRegion`'s resolved cache on the same flush.

**The first cut was rejected on the same ruling.** Mounting the body straight
into a suspending `lazyRegion` measured 300 B smaller but opened
**250–280 ms late** on the first Export figure: React holds a retry's reveal
until ~300 ms after the last committed Suspense fallback. So `lazyRegion`
gained `preload()`/`loaded()` and a `useRegionLoaded(region, wanted, onFail)`
hook: the gate starts the load when a request arrives and mounts the body
only once its chunk is in, so it never suspends. That is the +300 B in the
table above. The same hook is available to any `lazyPanel` that wants its
first open off the throttle — not applied to the existing ones here.

**Load failure (UX-003):** the load runs through `lazyRegion`'s tagged
loader and nothing throws during render, so the root is never at risk. The
pending ask settles with its cancel value (`false` — nothing destructive runs
behind a dialog nobody saw — or `null`, which every `askParams` caller
already handles), a danger toast says why, and the next ask retries the
fetch.

**First-ask key window — CLOSED in the review round.** As first landed,
nothing was modal while the first ask's chunk was in flight, so keys reached
the page behind. The reviewer's repro showed it was worse than a timing
nit: a second Enter on the focused trigger asked AGAIN and replaced the first
ask's `resolve`, so the first promise NEVER settled (`["ask2:false"]` where
the parent gave `["ask1:false"]`), and an Escape closed the `window`-layer
surface behind while the dialog then opened anyway. Fixed two ways:
`components/overlays/usePendingDialogGuard.ts` stands in for the dialog
while `open && !ready` (a `modal` escape surface that cancels the ask, and a
capture-phase swallow of Enter/Space on keydown and keyup), and both stores'
`open()` now settle a replaced ask with its cancel value (`false` / `null`)
instead of dropping it — which also closes the same loss for two asks
arriving back-to-back with the dialog already loaded.
`lazyDialogPendingKeys.test.tsx` holds the body chunk back and replays the
repro; disabling the guard, only the Enter swallow, or the stores' settle
each reddens it.

**Guards and sabotage** (each verified red, then reverted):

| sabotage | test | result |
|---|---|---|
| static import of a body in its gate | the three `SEAMS` arms in `architecture.test.ts` | **RED** (all three) |
| gate loads regardless of a pending ask | `lazyDialogSeams.test.tsx` import recorder | **RED** — `expected [ 'ConfirmDialogBody' ] to deeply equal []` |
| `useRegionLoaded` ignores a failed load | `lazyDialogSeamFailure.test.tsx` | **RED** — the ask never settles (timeout) |
| `preload()` does not fill the resolved cache | `lazyRegion.test.tsx` preload tests | **RED** (two tests) |

`lazyDialogSeamFailure.test.tsx` also asserts no `console.error` at all: the
failure stays a handled rejection. Not pinned by a test: that the gate waits
for `useRegionLoaded` rather than mounting into a suspending region (the
throttle regression) — that is only observable as wall-clock in a real
browser; the mechanism itself is pinned in `lazyRegion.test.tsx`.

#### Candidates considered and not landed

- **`CommandPalette`, `PlotToolbar`, `PlotLegend`** — still disqualified by
  the `PlotLegend` ruling (slices 5–6); not rebuilt.
- **`components/overlays/ContextMenu.tsx`** (5,293 B exclusive) — the
  right-click class slice 4 flagged, and the titlebar menu is exactly what
  broke slice 7 in e2e. Not built.
- **Window chrome** — slice 7's disqualification stands.
- **`store/recode.ts`** (3,935 B exclusive; only eager importer
  `AppOverlays.tsx`, which reads its `open` flag) — needs the store split so
  the flag survives without the actions; a `store`-level seam, not built.
- **`lib/template.ts`** (1,930 B) — its only eager use is a synchronous
  `hidden` predicate on the folder context menu; deferring it changes that
  menu's behaviour, not just its timing. Not built.
- **`components/Shell/AppearanceMenu.tsx`'s dropdown** (≤ 2,092 B bound,
  `lib/shortcuts.ts` stays eager via `MenuBar`) — plausible now that the tax
  is gone; not needed for this slice's target, left for the next.
- **`TooltipLayer` / `InteractionHints`** — `InteractionHints` must stay
  mounted for its reopen listener (`AppOverlays.tsx` header);
  `TooltipLayer` owns global hover listeners. Not built.

### Slice 9 — fund React 19.3: five async-only seams, pin ratcheted DOWN — **DONE (2026-09-25)**

**Measured net eager delta −2,190 B against main, with react/react-dom
19.2.8 → 19.3.0 taken — pin LOWERED 868,308 → 866,358 B** (`measured + 1,024`)

Dependabot #412 (react + react-dom 19.3.0) failed the gate at 875.6 kB over
848.0 kB, and `c9027ecd` held it back with "why a React minor grew that much
has not been established". Exact bytes out of `dist/index.html`, `npm ci`,
`node_modules/.vite` wiped before EVERY build, every figure reproduced by a
second identical build:

| tree | eager B | delta |
|---|---:|---:|
| main `69e0741a` (react 19.2.8) | 867,524 | — |
| + react/react-dom 19.3.0, nothing else | 896,801 | **+29,277** |
| + `.dwk` codec seam (+ parse-core fallback) | 875,379 | −21,422 |
| + re-import seam | 871,406 | −3,973 |
| + Origin fallback seam | 868,763 | −2,643 |
| + Save / Save As seam | 865,334 | −3,429 |

The per-seam rows are MARGINAL (each on top of the rows above it), not
standalone values — the slice-5 distinction.

#### 1. Why React 19.3 costs 29 kB — and why no config recovers it

All of it is the `index` chunk's `react-dom-client` (react/react-dom
wrappers +661 B). `react-dom/client` resolves, in production, to ONE file,
`cjs/react-dom-client.production.js`: **536,016 → 625,168 B** unminified
(+89,152 B, +17%). It is not a dev or profiling path leaking in (those are
separate files: `react-dom-client.development.js`,
`react-dom-profiling.profiling.js`), and not a changed export condition — the
`exports` maps of 19.2.8 and 19.3.0 differ in exactly one entry, the `deno`
condition of `./server`. The file itself grew because 19.3 compiles in the
features it made stable. Top-level functions new in 19.3, grouped by name
and summed as unminified source (scratch script, regenerable by diffing
`^function` spans of the two files):

| feature | new source bytes | examples |
|---|---:|---|
| `<ViewTransition>` | ~35,400 | `startViewTransition`, `commitEnterViewTransitions`, `measureNestedViewTransitions` |
| Fragment refs (`FragmentInstance`) | ~29,200 | `FragmentInstance`, `commitNewChildToFragmentInstances`, `observeChild` |
| Suspense-y images | ~5,400 | `suspendInstance`, `waitForImageToLoad`, `estimateImageBytes` |
| other (SuspenseList context, portal hide/unhide, dehydrated Suspense, ...) | ~11,600 | |
| growth of pre-existing functions | ~10,000 | |

Those are React's own build-time feature flags, constant-folded into the
published file; nothing reachable by `resolve.conditions`, a `define`, or a
different documented entry removes them, and the reconciler reaches all of
them through its fiber-tag switches, so no bundler can tree-shake them.
Patching or vendoring React was out of scope by rule. So the bytes had to be
funded.

#### 2. The five seams

Ranked with a dominator analysis over the build's own module graph (a
scratch Vite config dumping `getModuleInfo` + the committed attribution
core): for every eager module, the bytes it alone keeps eager. The
`.dwk` subsystem was the largest subtree on the tree that no first paint
touches — and every one of its entry points was ALREADY async:

- **`.dwk` codec** — `lib/workspace.ts` + 15 modules only it reached
  (`workspaceDatasetParse`, `workspaceSerialize`, `plotRecipeIO`,
  `pageDocument`, `workspaceOrigin`, `peakTable`, ...). Loader
  `lib/workspaceCodecLazy.ts`; callers: autosave (IndexedDB is async),
  Save/Save As, native Open, Open Recent. `lib/parseWorkspaceFile.ts`'s
  no-Worker fallback reaches `workspaceParseCore` dynamically too (the worker
  bundles its own copy). `workspaceIO` now imports `mergeWorkspace` from
  `lib/workspaceMerge.ts` directly, so the synchronous append path stays eager.
- **Save / Save As** — `store/workspaceIO.ts`, via `store/workspaceIOLazy.ts`
  (same two `Promise<void>` functions; `useApp.ts` changed one import path).
  The synchronous `appendWorkspace` body moved to
  `store/workspaceHydration.ts`, next to `loadWorkspace`.
- **Re-import** — `store/reimport.ts` + `lib/reimport.ts` +
  `lib/dependencyImpact.ts`, via `store/reimportLazy.ts`. Slice 3 measured
  this seam at **+1,451 B** with the preload tax in place; after slice 8's
  pruning it measures **−3,973 B** — the re-measure slice 8 asked for.
- **Origin graph-recovery fallbacks** — `store/originFallback.ts` +
  `lib/originSources.ts`, via `store/originFallbackLazy.ts`. The seed field
  and its synchronous clearer stay eager; the recovery logic is untouched.

`store/toolwindows.ts`'s `import { type ToolWindowLayout }` became
`import type` so the architecture guard's scanner (which does not erase
inline-`type` imports) agrees with the bundler that `lib/toolwindow.ts` left.

#### 3. Why they qualify under the `PlotLegend` ruling, and what they cost

Nothing on first paint parses or writes a workspace, re-imports, or recovers
an Origin source. The one startup caller is the autosave restore, and it
starts the codec fetch alongside its IndexedDB read. **Measured in Chromium**
against a local `qz`, 5 runs each, restore of an autosaved demo dataset
(navigation → "restored 1 dataset from autosave" on screen): branch
**178–239 ms**, main **192–347 ms** — no regression within noise (the codec
chunk, 12.8 kB, loads in parallel and finishes around first contentful
paint). First Ctrl+S of a session: the save chunk (4.9 kB) arrives 9–13 ms
after the keypress. Re-import and Origin recovery pay one localhost fetch on
their first use.

**Failure contracts** (each loader drops a rejected promise, so the next
gesture refetches):

| gesture | chunk will not load |
|---|---|
| Save / Save As | status + danger toast "save failed — couldn't load ...", nothing picked or written |
| autosave write | reported through autosave health (the persistent StatusBar alert), next save retries |
| **startup restore** | `loadAutosaveGeneration` REJECTS (never "nothing to restore", which would show an empty library over a good autosave); the hook toasts "Couldn't restore the autosaved library ... reload to try again" |
| Open (native) / Open Recent | the existing "open failed" status / danger toast a parse failure gets |
| re-import | "re-import failed" status + toast ending "— the dataset is unchanged" |
| Origin source / remake | danger toast, same phrasing the real actions use for a failed book fetch |

#### Guards and sabotage

`architecture.test.ts`: `store/workspaceIO.ts` and `store/originFallback.ts`
are `SEAMS` entries; `lib/workspace.ts`, `lib/workspaceParseCore.ts` and
`store/reimport.ts` cannot be (other LAZY modules import them statically:
`lib/workbookTransfer.ts`, the parse worker, `store/reimportAllRun.ts`), so
they and the 16 modules only the seams reached are `DRAGGED_OUT`. Build
graph: 407 → 390 eager modules. Behaviour: `store/slice9LazySeams.test.ts`
(13 cases: delegation with arguments, each failure contract, retry).

| sabotage | result |
|---|---|
| restore swallows a codec failure (`return null`) | RED — 2 cases (restore rejects; hook toasts) |
| loaders cache a rejected load | RED — 5 cases |
| `useApp.ts` imports `./originFallback` statically | RED — both `SEAMS` arms |
| eager `openWorkspaceCommand.ts` value-imports `./workspace` | RED — `DRAGGED_OUT` arm (14 modules) |

**Tick-counting blast radius** (slice 3's lesson): `openWorkspaceConfirm` and
`openWorkspaceSafe` counted 6 microtasks after a pick, which the fallback's
dynamic import outlasts (14 cases red). Their helpers, and the
`openWorkspaceNative` / `useWorkspaceAutosave` ones that stayed green by
luck, now `await vi.dynamicImportSettled()` (one macrotask, then every
pending import) before counting. Every other spec calling a seamed action
already awaits the action itself.

#### Candidates considered and not taken

`store/importDatasets.ts` (7.1 kB subtree; its guard store and error-role
edits are synchronous and would need a split), `store/recode.ts` (needs the
store split slice 8 noted), and moving `lib/autosave.ts` itself (its
`autosaveHealth()` is read synchronously). Not needed for the target.

### Slice 10 — the import slice, one async-only seam, headroom for P2.5 — **DONE (2026-09-27, review round same day)**

**Measured net eager delta −11,744 B — pin NOT moved (866,358 B)**

**Review-round fixes (same day, before this landed further).** The first cut
above raced the command layer: the guard and the pendingOps entry were only
set once the chunk had actually loaded, so during a cold fetch a SEPARATE
synchronous pre-flight check elsewhere (`commands/fileCommands.ts`'s
`rejectIfImportRunning`, guarding "Import & append…") could see the guard as
free, claim it itself, and start its own import — the earlier, already
in-flight caller's `runImport` then refused ITSELF once its chunk finally
arrived, silently dropping whatever it was importing. Fixed in
`store/importDatasetsLazy.ts`: the cold path now claims the guard and begins
its own pendingOps entry ("Loading the importer for N files…")
SYNCHRONOUSLY, before `import("./importDatasets")` is even requested, and
hands both off to the real `runImport` once the chunk resolves
(`InternalRunOptions.bypassGuard`/`existingOpId` in `store/importDatasets.ts`)
so the StatusBar shows ONE continuous entry, never two, and a cancel during
the load aborts before any upload starts. Also fixed in the same round:
- **Honest retry.** The doc/toast/test claiming "a rejected load is not
  cached; the next gesture refetches" was true only under `vi.resetModules()`
  — a real browser caches a failed dynamic `import()` of the same chunk URL
  for the page's lifetime, so no in-session gesture actually refetches it.
  `lib/onDemand.ts` (new; also now backs `reimportLazy.ts`/`workspaceIOLazy.ts`
  /`originFallbackLazy.ts`/`plotRecipeApplyLazy.ts`, replacing their
  once-per-file `inflight ??= import(...).catch(...)` boilerplate, with their
  existing auto-retry-on-failure behavior unchanged) takes a
  `retryOnFailure` flag; the import seam alone passes `false`, and the
  status/toast now say "reload the app to retry" instead of promising a
  refetch that cannot happen.
- **The append-fallback dead path**, noted below as "found in passing, not
  changed" in the original landing, is now fixed: `importFilesAppended`'s
  degrade-to-N-datasets fallback passes `{ bypassGuard: true }` to
  `importFiles`, so it actually runs instead of refusing itself under the
  guard "import-append" already holds.
- `store/importDatasets.ts` no longer re-exports the guard names
  (`isImportRunning`/`useImportBatch`/`ALREADY_RUNNING_MSG`) — importers use
  `store/importBatch.ts` directly (the `architecture.test.ts` SEAMS check
  already forbids a NEW eager importer of `importDatasets.ts` either way).

Eager bytes after the fixes (same `npm ci` + `.vite`-wiped measurement):
**854,806 B** (+548 B over the original 854,258 B landing, from the
`bypassGuard`/`existingOpId` plumbing and `lib/onDemand.ts`) — still 11,552 B
under the 866,358 B pin, so it stays unmoved.

Brief: main sat at 866,002 B against the 866,358 B pin (356 B of headroom),
and the queued P2.5 derived-expressions PR adds ~2.9 kB of formula-parser
code (`lib/formula*.ts`) that is on the first-paint path and cannot be
deferred. Target: free ≥ 3.5 kB without touching `check-bundle-size.mjs` or
any file P2.5 edits. Exact bytes out of `dist/index.html` (entry +
`modulepreload`), `npm ci`, `node_modules/.vite` wiped before EVERY build,
reproduced by a second identical build:

| tree | eager B | delta |
|---|---:|---:|
| main `3f43b99c` (separate worktree, own `npm ci`) | 866,002 | — |
| + import-slice seam | 854,258 | **−11,744** |

(The first cut, without the synchronous-after-load path described below,
measured 854,249 B; that path costs 9 B.)

#### How it was found

The slice-9 dominator analysis, rebuilt as a scratch script: a Vite config
that dumps `getModuleInfo` static edges at `buildEnd`, the committed
attribution core (`scripts/eagerAttribution.mjs`) over a `--sourcemap` build,
and for every eager module the attributed bytes that stop being reachable
from `main.tsx` when that module's incoming static edges are cut. Ranked, the
largest subtree behind a gesture that is already async was
`store/importDatasets.ts`: **13,545 B exclusive across 9 modules**. Slice 9
had listed it at 7.1 kB and set it aside because "its guard store and
error-role edits are synchronous and would need a split"; the subtree has
since grown, and the split turned out to be small.

**The "`ConfirmDialog` is 150 kB" claim, checked.** The build prints a
~147 kB eager chunk named `ConfirmDialog-*.js`. That is Rolldown naming a
SHARED chunk after one of its modules. Attributed from its sourcemap, it is
91 modules / 143,074 B: the store core (`store/useApp.ts` 11,804 B,
`lib/uplotOverlays.ts` 11,064 B, `store/gadget.ts`, `store/cellEdit.ts`,
`store/plotRecipes.ts`, …). `ConfirmDialog.tsx` itself is **1,122 B** of it
(plus `store/confirmDialog.ts` 407 B and `usePendingDialogGuard.ts` 365 B):
the thin gate slice 8 left, whose body is already lazy. Nothing to recover
there; the chunk's name is not its content.

#### The seam

- `store/importBatch.ts` (new, eager): the double-import guard
  (`useImportBatch`, `isImportRunning`, `ALREADY_RUNNING_MSG`), moved out of
  `importDatasets.ts` because `commands/fileCommands.ts` reads it
  synchronously in its pre-flight check. `importDatasets.ts` no longer
  re-exports the three names (review round) — importers use
  `store/importBatch.ts` directly.
- `store/importDatasetsLazy.ts` (new, eager): composes an identically-typed
  `ImportSlice` into `useApp.ts` (one import path changed). The error-role
  EDIT actions (`store/importErrorRoles.ts`, 608 B, synchronous) stay eager
  and are spread in directly; `importFiles` / `importPaths` fetch the real
  module on first use.
- Dragged out with it (build graph 397 → 392 eager modules):
  `lib/workbooks.ts`, `lib/originFolders.ts`, `lib/datasetSource.ts`,
  `lib/bundlePath.ts`, `store/importBatchOffers.ts`,
  `store/importTargetFolder.ts`.

Four details keep the behaviour identical, including on a COLD first import
(review round — the first three below replace the original "only the first
import waits" claim, which raced the command layer's own pre-flight check):

1. **The guard and a pendingOps entry ("Loading the importer for N files…")
   are claimed SYNCHRONOUSLY on a cold call, before `import("./importDatasets")`
   is even requested.** A later caller's own synchronous pre-flight check
   (`commands/fileCommands.ts`'s `rejectIfImportRunning`) sees it busy from
   that same tick on, not only once the chunk has resolved.
2. **The chunk load hands off to the real `runImport`, which continues the
   SAME pendingOps entry** (`InternalRunOptions.existingOpId`) instead of
   registering a second one, and inherits the guard (`bypassGuard`) instead
   of re-claiming it — one continuous StatusBar entry, never two. A cancel
   during the load aborts before any upload starts.
3. **Once the module is in, a LATER import calls straight through on the
   caller's own tick**, with no bypass at all — the batch's pendingOps entry
   and the guard are its own, set synchronously with the call, exactly as
   before this seam existed (`importDatasets.test.ts` warms the module in a
   `beforeAll` and asserts this steady state).
4. **An empty batch never fetches** — a canceled picker settles with `[]`
   and stays the silent no-op `runImport` made it.

**History batches.** `store/relink.ts`'s `importChangedAsNewVersion` wraps
`importPaths` in `withHistoryBatch`. The chunk fetch is an `await` BEFORE the
first fold, which that design already handles (it captures its pre-batch
snapshot lazily at the first fold); the invariant it depends on — no real
await AFTER the last fold — is untouched.

#### Why it qualifies under the `PlotLegend` ruling, and what it costs

Nothing on first paint, hydration or an autosave restore imports a file
(restore goes through the `.dwk` codec, not this slice). Every entry point —
⌘O, the Library button, drag-drop, Recent files, the command palette, relink's
"import as new version" — is a user gesture that is followed by a network
upload/parse. **Measured in Chromium** (built SPA, local `qz`, the
`import-drop` journey's fixture, 6 runs each, drop → dataset row visible):
main **820–852 ms** (one outlier at 354 ms), branch **826–847 ms**; the
import chunk is requested 16–25 ms after the drop and was absent from every
startup's requests. The ~830 ms first-drop time is the same on both trees
(the second drop of a session takes 35–54 ms on both), so the seam is not
visible in it. Nothing renders differently: there is no component seam here,
so no fallback, focus or Escape path changed.

**Failure contract.** A chunk that will not load settles the action with
`[]` (never rejects — the real action never did either), sets the status line
and raises a danger toast "import failed — couldn't load the importer: … —
reload the app to retry (N files skipped)", before anything was uploaded or
written, and releases the guard/op it claimed. **Honest retry (review
round):** the load is NOT retried by a later gesture — a real browser caches
a failed dynamic `import()` of the same chunk URL for the page's lifetime, so
`lib/onDemand.ts` is told `retryOnFailure: false` for this seam specifically
(the other four seams it now also backs keep their existing
retry-on-failure behavior, since a transient library-chunk fetch failure for
those genuinely does recover on a later gesture — see
`store/plotRecipeApplyLibs.test.ts`'s header for why that is not the same
claim `vi.resetModules()` proves). `resetImportCoreForTests()` is the
explicit, honest stand-in for the reload that actually clears it.

#### Guards and sabotage

`architecture.test.ts`: `store/importDatasets.ts` is a `SEAMS` entry (its
only non-test importer is now the loader); the six modules above are
`DRAGGED_OUT`. Behaviour: `store/importDatasetsLazy.test.ts` (11 cases: cold
delegation with arguments and options, the synchronous COLD guard/op claim
and its cancel-before-upload, the hand-off to one continuous pendingOps
entry, the synchronous warm path, the cold-window double import, the empty
batch, the failure contract, the no-retry contract, the explicit-reload
retry). `commands/importGuard.test.ts` additionally pins the command-layer
race directly (a cold `importFiles` claiming the guard before "import-append"
gets to run). `importDatasets.test.ts` warms the module in a `beforeAll`,
since it asserts the steady state.

| sabotage | result |
|---|---|
| `useApp.ts` imports `./importDatasets` statically | RED — both `SEAMS` arms |
| cold path does not claim the guard/op synchronously | RED — `importDatasetsLazy.test.ts`'s cold-claim case, `importGuard.test.ts`'s race case |
| chunk hand-off does not reuse the existing op | RED — the "ONE continuous pendingOps entry" case |
| loader retries a failed load (default `retryOnFailure`) | RED — the no-retry case (`failOnce` called twice) |
| empty batch goes through the loader | RED — the empty-batch case |
| no synchronous path once loaded | RED — 8 `importDatasets.test.ts` cases |
| `importFilesAppended`'s fallback omits `bypassGuard` | RED — `useApp.test.ts`'s guard-held append-fallback case |

#### Candidates considered and not taken

- **`store/workbookTransfer.ts`** (4,158 B exclusive) — already a wrapper over
  a lazy core; Copy starts its clipboard write before the core loads on
  purpose (user-activation window), so deferring the wrapper would break it.
- **`store/recode.ts`** (3,934 B) — still needs the store split slice 8 noted,
  and one of its importers is under `components/Stage/worksheet/`, which the
  in-flight P2.5 work owns.
- **`useWorkspaceAutosave.ts`, `store/history.ts`, `store/cellEdit.ts`,
  `store/gadget.ts`** — synchronous on the startup or edit path.
- **`ContextMenu`, `CommandPalette`, `PlotToolbar`, `PlotLegend`, window
  chrome** — disqualified by earlier rulings; not rebuilt.

**Fixed in the review round** (originally landed here as "found in passing,
not changed"): the "Import & append as one dataset…" command sets the import
guard itself before calling `importFilesAppended`, whose
degrade-to-separate-imports fallback called `importFiles` — which found the
guard set and refused with "an import is already running", so the fallback
could never actually run from that command, silently dropping every file
instead of importing them separately. Fixed by passing
`{ bypassGuard: true }` from the fallback's `importFiles` call
(`store/useApp.ts`) — the guard is still held by, and released by,
"import-append" for the whole gesture; the fallback just no longer trips over
its own enclosing guard.

### Slice 11 — one import edge: `PLOT_MARKS` out of the plot-spec grammar — **DONE (2026-09-28)**

**Measured net eager delta −17,951 B — pin NOT moved (866,358 B)**

Brief: main `726da942` measured 865,437 B, 921 B under the pin, and the queued
work (#462, #466, then ~+1.7 kB more) needed more than that. Target: free
≥ 5,000 B without touching `EAGER_JS_BUDGET` or the files in flight elsewhere.
Exact bytes out of `dist/index.html` (entry + `modulepreload`), `npm ci`,
`node_modules/.vite` wiped before EVERY build, reproduced by a second
identical build:

| tree | eager B | delta |
|---|---:|---:|
| main `726da942` (parent) | 865,437 | — |
| + `PLOT_MARKS` moved to `lib/plotMarks.ts` | 847,486 | **−17,951** |

Re-measured after rebasing onto main `d7ea72dd` (#462, #466, #468 landed): 848,423 B
eager, 17,935 B under the pin (same `npm ci` + wiped `.vite` procedure).

#### How it was found

Not a seam this time: a scan for EXPORTS of eager modules that only lazy
modules import (scratch script over the build's own `getModuleInfo` graph +
each importer's named value imports). A module is placed in one chunk with
every export any importer uses, so one small eager import can pin a whole
module — and everything only it reaches — into the entry chunk. The
dominator pass (slice 9/10's method) then priced it: `lib/figureDocument.ts`
(eager — window documents, figure lifecycle) value-imported exactly one name
from `lib/plotspec.ts`, the six-string `PLOT_MARKS` allow-list, and that was
the ONLY eager edge into the plot-spec grammar. Cutting it drops seven
modules: `lib/plotspec.ts` 6,876, `lib/plotspec2.ts` 4,778, `lib/statstage.ts`
2,744, `lib/statschooser.ts` 2,396, `lib/tdist.ts` 1,157,
`lib/nestedLevels.ts` 267 and `lib/types.ts`'s 118 runtime bytes (18,336 B
attributed; 400 → 394 eager modules in the build graph, `lib/plotMarks.ts`
added). The measured −17,951 B is that minus the new leaf and the preload
table entries the five new lazy chunks cost.

#### The change

`lib/plotMarks.ts` (new, a leaf with no value imports) holds `PLOT_MARKS`;
`lib/plotspec.ts` imports and re-exports it (its importers are unchanged, its
line count too) and `lib/figureDocument.ts` imports it from the leaf. No
function, value or control flow changed. None of the seven modules has
top-level side effects (checked), so nothing that ran at startup stops
running.

#### Why it qualifies under the `PlotLegend` ruling, and what it costs

Nothing on first paint evaluates the grammar: every static importer left is
already lazy — Graph Builder, the stat stages, `plotSpecFigure`, the `.dwk`
codec, import, Pack Project, plot-recipe apply. Those chunks now name the
grammar's five chunks (plotspec 12.2 kB, statstage 4.1 kB, statschooser
2.5 kB, nestedLevels, types; ~19.4 kB) in their preload lists, checked in the
emitted output, so each first use fetches them IN PARALLEL with the chunk it
was already fetching — no serial round trip, and no new `Suspense` boundary,
fallback, focus or Escape path. The one startup-time consumer, the autosave
restore, starts the codec fetch alongside its IndexedDB read (slice 9) and
now fetches the grammar in the same batch; those bytes were previously part
of the eager download, so the restore moves the same bytes, only later and
in parallel. Not measured in a browser (no Playwright browser in this
environment); the claim rests on the preload lists above.

#### Guards and sabotage

`architecture.test.ts`: the six `src` modules above are `DRAGGED_OUT` (every
one is still statically imported by lazy modules, so only reachability can
hold them; `lib/types.ts` is not listed because the guard's scanner keeps
inline-`type` imports and sees it as eager). Sabotage — `figureDocument.ts`
importing `PLOT_MARKS` from `./plotspec` again — reddens the `DRAGGED_OUT`
arm with all six modules named.

#### Candidates found by the same scan, not taken

Upper bounds, unmeasured; each needs the split, not a seam: `lib/contextActions.ts`
(5,756 B — the Library row/folder action builders are imported only by lazy
modules, the eager side uses four names), `lib/figureOverrides.ts` (4,526 B —
the eager side uses only `sanitizeFigureOverrides`), `lib/report.ts`
(2,661 B — the eager side uses only `pruneReportRefs`; `sanitizeReports` and
its validators serve the codec), `lib/foldertree.ts`, `lib/panelLayout.ts`,
`lib/pipeline.ts`, `lib/desktopBridge.ts` (save-path helpers).

### Slice 12 — eight import edges, no seam — **DONE (2026-09-29)**

**Measured net eager delta −14,232 B — pin NOT moved (866,358 B)**

Brief: PR #486 (`sol/origin-project-explorer-v1`, about to merge) measured
861,092 B, 5,266 B under the pin, and a batch of queued features needs
~10.5 kB more eager. Target: free ≥ 12 kB (aim 14 kB) with no behaviour
change, without touching `EAGER_JS_BUDGET` or the Stage-encoding, Graph
Builder, Quick Figure Builder, reflectivity, StatusBar/jobs/pendingOps,
Figure Builder, CommandPalette or ToolWindow code in flight elsewhere (one
import line in `CommandPalette.tsx` is the only touch there). Exact bytes out
of `dist/index.html` (entry + `modulepreload`), `npm ci` once, then
`node_modules/.vite` wiped before EVERY build:

| tree | eager B | delta |
|---|---:|---:|
| `f277d2f4` (parent, PR #486 head) | 861,092 | — |
| + `pruneReportRefs` → `lib/reportRefs.ts` | 858,476 | **−2,616** |
| + `formatShortcut`/`isMacPlatform` → `lib/shortcutFormat.ts` | 856,292 | **−2,184** |
| + `PanelFit`/`PANEL_FITS`/`nextPanelFit` → `lib/panelFit.ts` | 854,025 | **−2,267** |
| + folder + curve action registries out of `lib/contextActions.ts` | 851,432 | **−2,593** |
| + Quick Plot template `.dwk` sanitizer → `lib/quickPlotTemplatesSanitize.ts` | 848,865 | **−2,567** |
| + `facetGridSize` → `lib/facetGrid.ts` | 847,631 | **−1,234** |
| + `sanitizeFigureOverrides`/`compactOverrides` → `lib/figureOverridesSanitize.ts` | 846,860 | **−771** |
| + folder registry folded into `folderRowMenu.ts`, guards (landed tip) | 846,860 | 0 |

Rows are MARGINAL (each on top of the rows above it), the slice-5
distinction. The landed tip was re-measured with the full CI recipe
(`npm ci`, `.vite` wiped, `tsc -b --force`, `npm run build`): 846,860 B,
`check-bundle-size` "827.0 kB eager, 19.0 kB under budget", `preload-verify`
160 lists / 160 sites / 0 violations. `npm run lint` clean; full `npx vitest
run` 863 files, 14,042 passed + 2 expected-fail, 0 failed.

#### How it was found

Slice 11's scan (eager modules' exports that only lazy modules import), run
over the build's own `getModuleInfo` graph, then priced per DECLARATION
rather than per module: a scratch variant of `scripts/eagerAttribution.mjs`
that keeps each mapping segment's original source LINE and sums bytes per
top-level declaration. That turns "module X is 4.5 kB and the eager side uses
one name" into "the eager side's name is 89 B and the rest is 2.5 kB", which is
what decides whether an edge is worth cutting. Two shapes came out:

- **Small eager half** (slice 11's `PLOT_MARKS` shape): the eager importer
  needs a few hundred bytes of a module whose bulk only lazy code uses. The
  small piece moves to a leaf the eager side imports; the original module
  re-exports it, so every other importer is untouched, and the module leaves
  the entry chunk. `lib/report.ts` (eager needed `pruneReportRefs`, 89 B, of
  2,661 B — the rest is the `.dwk` report validators), `lib/shortcuts.ts`
  (menubar/palette needed `formatShortcut` + `isMacPlatform`, 245 B, of
  2,479 B — the rest is the Help cheat-sheet table), `lib/panelLayout.ts`
  (the plot-view model/store needed the fit-mode cycle, 115 B, of 2,403 B —
  the rest is spatial pixel geometry), `lib/multipanel.ts` (the panel-window
  model needed `facetGridSize`, 110 B, of 1,288 B), `lib/figureOverrides.ts`
  (the figure-document parser needed the sanitizer and the compaction it
  calls; merge / legend locations / the y2 gate serve the lazy Figure Builder
  and exporters).
- **Large lazy half**: the eager module is genuinely eager but carries code
  only lazy modules call. That code moves OUT to a module only lazy modules
  import; nothing re-exports it. `lib/contextActions.ts`'s folder registry
  (1,600 B incl. `hasSavedTemplates`/`activeDataset`; consumers
  `folderRowMenu.ts` and `LibraryTree.tsx`, both in the lazy tree chunk) and
  curve registry (802 B; consumer `lib/plotMenu.ts`, lazy since slice 4), and
  `lib/quickPlotTemplates.ts`'s `.dwk` sanitizer (~2.4 kB; consumer the lazy
  codec). `lib/templateKey.ts` left with the folder registry.

Replayed over the build graph: 408 → 407 eager modules (`report`,
`shortcuts`, `panelLayout`, `multipanel`, `figureOverrides`, `templateKey`
out; the five leaves in).

#### Why it qualifies under the `PlotLegend` ruling, and what it costs

No function, value or control flow changed — every move is verbatim — and no
`import()` was added, so no `Suspense`, fallback, focus or Escape path exists
to regress, and no chunk fetch was put in front of any gesture. Each moved
piece is imported STATICALLY by a module that was already lazy, so it now
arrives in (or in parallel with, via the pruned preload list) the chunk
fetch that module already paid. In particular the right-click latency that
`lib/contextActions.ts` is kept eager for is unchanged: a folder row cannot
be right-clicked before the lazy Library tree that renders it has loaded,
and the folder registry is in that tree's static graph; the plot-canvas curve
menu's renderer was already lazy (slice 4) and the curve registry rides with
it. None of the modules that left has top-level side effects (checked), so
nothing that ran at startup stops running. The ⌘K palette's dataset actions,
the menubar's shortcut labels, report pruning on dataset removal, the
figure-document parse and the panel-fit cycle all still run synchronously
from the entry chunk. Not measured in a browser (no Playwright browser here);
the claim rests on the emitted preload lists, which `preload-verify` checks
on every build.

**Why the folder registry lives in `folderRowMenu.ts`, not its own file.**
The first cut put it in a new `components/Library/folderContextActions.ts`;
that is one more file under `components/` calling `useApp.getState()` (in
handlers — legitimate), which the getState file-count ratchet (pin 81) counts
regardless. Moving it to `lib/` instead would have needed its
`import("../components/Library/folderOps")` loader — a new `lib` →
`components` edge the lib layering guard exists to stop, which its
`from "…components/"` regex happens not to see for a dynamic import; relying
on that blind spot would be evading the guard, not satisfying it. Its one
real consumer, `folderRowMenu.ts`, already calls `getState()`, so the
registry was folded in there (no pin moved; 187 lines).

#### Guards and sabotage

`architecture.test.ts`: the nine modules below that left or never joined the
eager set are `DRAGGED_OUT` (each is still imported statically by lazy
modules, so only reachability can hold them): `lib/report.ts`,
`lib/shortcuts.ts`, `lib/panelLayout.ts`, `lib/multipanel.ts`,
`lib/figureOverrides.ts`, `lib/templateKey.ts`,
`components/Library/folderRowMenu.ts`, `lib/curveContextActions.ts`,
`lib/quickPlotTemplatesSanitize.ts`.

| sabotage | result |
|---|---|
| `store/removeDatasets.ts` imports `pruneReportRefs` from `lib/report` again, and `MenuBar.tsx` imports from `lib/shortcuts` again | RED — `DRAGGED_OUT` arm names `/lib/report.ts`, `/lib/shortcuts.ts` |
| `lib/contextActions.ts` re-exports `curveActions` from the new module | RED — `DRAGGED_OUT` arm names `/lib/curveContextActions.ts` |

Not guarded: code moving back INTO an eager module (e.g. the folder registry
pasted back into `contextActions.ts`) is invisible to a reachability check;
the bundle-size gate is what sees it. No test needed converting — nothing
crosses a new async boundary, so there is no tick-counting blast radius; the
four tests that imported a moved name (`contextActions.test.ts`,
`quickPlotTemplates.test.ts`, `quickFigureRoles.test.ts`,
`quickFigureSeriesX.test.ts`) now import it from its new module.

#### Candidates found by the same scan, not taken

Upper bounds from the per-declaration attribution, each a verbatim move of the
same kind, not needed for the target: `lib/foldertree.ts` (~1.5 kB of
lazy-only query/drop helpers; `parseFolders` shares helpers with the eager
mutators, so it needs care), `lib/pipeline.ts` (~1.0 kB: `sanitizeSteps`,
`validateExpression`, `pipelineToScript`), `lib/panelwindow.ts` (~1.3 kB:
`buildOverlayPayload` and the panel-cell drag codec), `lib/barlayout.ts`
(~1.0 kB), `lib/quickPlot.ts` (~0.9 kB of worksheet pickers),
`lib/quickFigureMapping.ts` (~0.8 kB), `lib/desktopBridge.ts` (~0.8 kB of
save helpers), `lib/columnmeta.ts` (~0.6 kB). Render seams considered and not
built: `LibraryFocusBar` (renders only while a session-only focus is set, so
never on first paint, but ~0.7 kB before chunk costs) and
`LibraryExplorerControls` (on first paint for any non-empty Library —
disqualified by the `PlotLegend` ruling). Command `description`/`keywords`
strings are most of `commands/*.ts`'s bytes, but the ⌘K palette and Help
search read them synchronously; not a candidate.

### Slice 13 — three import edges, no seam — **DONE (2026-09-30)**

**Measured net eager delta −6,566 B — pin NOT moved (866,358 B)**

Brief: the batch-6 head `01e2f252` (main plus the global fit, live-plot
patch, stats-tests workshop, Origin project export and dataset-patch upload
work) measured 866,165 B, 193 B under the pin. Target: free ≥ 4 kB (aim 6+)
without touching `EAGER_JS_BUDGET` or any pin. Exact bytes out of
`dist/index.html` (entry + `modulepreload`), `npm ci` once, then
`node_modules/.vite` wiped before EVERY build:

| tree | eager B | delta |
|---|---:|---:|
| `01e2f252` (parent, batch-6 head) | 866,165 | — |
| + AppOverlays gates Recode on `store/recodePanel.ts` | 862,123 | **−4,042** |
| + panel window record half → `lib/panelWindowModel.ts` | 860,516 | **−1,607** |
| + pipeline step model → `lib/pipelineStep.ts` | 859,599 | **−917** |

Rows are MARGINAL (each on top of the rows above it), the slice-5
distinction.

#### How it was found

What the batch added first: `b8365c73` (the batch's base) and `01e2f252`
profiled side by side with `scripts/profile-eager-bundle.mjs` put the batch
at about +4 kB attributed — `lib/api/datasetCache.ts` (+1,367 B, the
shared-upload/cell-patch path every plot fetch goes through),
`lib/uplotSeries.ts` (+1,351, offset by −1,085 in `lib/uplotOpts.ts`: the
same per-series code, moved), `lib/useStableByEquality.ts` (+595, a plot
render hook), command metadata for the new commands (+932 across
`analysisCommands`/`fileCommands`) and `useLivePaint` (+356). All of it is
on the plot-fetch or plot-render path or is palette metadata read
synchronously, so none of it was a candidate; the fit, stats-tests, export
and Origin-project additions were already lazy.

So the bytes came from the older tree, by the slice-9/12 methods over the
build's own module graph (a scratch Vite config dumping `getModuleInfo`):
a dominator pass (the bytes each eager module alone keeps eager) and the
slice-12 per-declaration pass (exports no eager module value-imports, priced
by source line). Three edges came out:

- **`store/recode.ts` (3,936 B), a whole store for one boolean.** Its only
  eager importer was `AppOverlays.tsx`, reading `s.open` to gate the lazy
  `RecodePanel`. The heavy store is unchanged; it now copies `open` into the
  new dependency-free `store/recodePanel.ts` from a `subscribe` registered
  when it evaluates, and AppOverlays reads that. This is the
  `store/levelOrderPanel.ts` precedent with one difference: there the tiny
  store is the source of truth, which moved the refusal check to panel mount.
  Here the heavy store stays the source of truth, so `openRecode`'s
  synchronous refusal toast and every other path are byte-unchanged. Only
  `store/recode.ts` can make `open` true and it must be loaded to do so
  (WorksheetPane's "Recode…" entry and the panel both import it), so the
  mirror cannot disagree with it, and zustand runs the subscriber inside the
  store's own `set`, so AppOverlays re-renders in the same tick it always
  did.
- **`lib/panelwindow.ts` (small eager half).** `lib/plotview.ts` needed its
  `.dwk` sanitizers and `store/panels.ts` its title and reorder/remove list
  edits; the grid shape, sync key, cell-drag codec, unit families and the
  overlay payload builder serve only the lazy `PanelPlotWindow` tree. The
  record half moved verbatim to the leaf `lib/panelWindowModel.ts`, which
  `panelwindow.ts` re-exports. `lib/facetGrid.ts` left with it (only
  `panelGridShape` reached it eagerly).
- **`lib/pipeline.ts` (small eager half).** The macro recorder
  (`store/macroPipeline.ts`, composed into useApp) needs `makeStep`,
  `regenerateStep` and `moveStep` on every recorded action; the script
  export, expression validation, param-form schema and `.dwk` sanitizer serve
  only the lazy Pipeline panel, Macro card and codec. The step model moved
  verbatim to the leaf `lib/pipelineStep.ts`, which `pipeline.ts`
  re-exports — so `sanitizeSteps` and every recorder still share ONE
  `makeStep` id counter.

Replayed over the build graph: 426 → 425 eager modules (`recode`,
`panelwindow`, `facetGrid`, `pipeline` out; the three leaves in).

#### Why it qualifies under the `PlotLegend` ruling, and what it costs

No function, value or control flow changed — every move is verbatim — and no
`import()` was added, so no `Suspense`, fallback, focus or Escape path exists
to regress, and no chunk fetch was put in front of any gesture: each module
that left is imported STATICALLY by modules that were already lazy (the
worksheet pane and Recode panel, the panel-window renderer, the Pipeline
panel, Macro card and `.dwk` codec) and now arrives with the chunk they
already fetch. None of them had top-level side effects apart from
`store/recode.ts` creating its store, which now happens on the worksheet
chunk's first load instead of at startup, before anything could read it.
`preload-verify` passes on the emitted lists (179 sites, 0 violations). Not
measured in a browser (no Playwright browser here).

#### Guards and sabotage

`architecture.test.ts`: `store/recode.ts`, `lib/panelwindow.ts`,
`lib/facetGrid.ts` and `lib/pipeline.ts` are `DRAGGED_OUT` (each is still
imported statically by lazy modules, so only reachability can hold them).
`store/recode.test.ts` pins the mirror: it follows open, close, a refusal, a
commit and a direct `setState`.

| sabotage | result |
|---|---|
| AppOverlays imports `store/recode` again, `store/panels.ts` imports from `lib/panelwindow`, `store/macroPipeline.ts` from `lib/pipeline` | RED — `DRAGGED_OUT` arm names all four modules |
| the recode subscriber stops copying `open` | RED — both mirror cases |

#### Candidates found by the same scan, not taken

Upper bounds, unmeasured, not needed for the target: `openRecentProject`
(~1.4 kB; the palette command calls it, so it needs a `runLazy` seam, not an
edge), `lib/foldertree.ts`'s lazy-only queries, drop geometry and `.dwk`
parse (~1.9 kB, "large lazy half": eight lazy importers change paths),
`lib/clipboard.ts`'s `copyImageAsync`/`copySvgAsync` (~0.7 kB, five test
files mock them through `lib/clipboard`), `lib/desktopBridge.ts`'s save
helpers (~0.8 kB; `store/workspaceIO.ts` is their only caller), and
`store/relink.ts` (2.2 kB, three eager importers). `lib/contextActions.ts`'s
dataset action lists look lazy-only to the per-declaration scan but are not:
`datasetActions` composes them for the eager ⌘K palette.

### Slice 14 — the relink store and the Recent Projects reopen — **DONE (2026-10-01)**

**Measured net eager delta −5,869 B — pin NOT moved (866,358 B)**

Brief: the batch-11 head `6dbdbb05` measured 860,080 B, 6,278 B under the
pin. Target: free ≥ 4 kB from slice 13's not-taken list without touching
`EAGER_JS_BUDGET`, any pin, `store/useApp.ts` or the Library row components.
Exact bytes out of `dist/index.html` (entry + `modulepreload`), `npm ci`
once, then `node_modules/.vite` wiped before EVERY build:

| tree | eager B | delta |
|---|---:|---:|
| `6dbdbb05` (parent, batch-11 head) | 860,080 | — |
| + relink store behind `store/relinkPanel.ts` | 856,630 | **−3,450** |
| + reopen body → `commands/recentProjectReopen.ts` | 854,211 | **−2,419** |

Rows are MARGINAL. Both beat their slice-13 estimates (2.2 and 1.4 kB): the
estimates priced the module alone, and each also took one `modulepreload`
chunk boundary with it (76 → 75 eager files after the first edge).

#### The two edges

- **`store/relink.ts` (with `store/relinkBrowse.ts`).** It had three eager
  importers, each for one thing. AppOverlays read `s.open` to gate the lazy
  RelinkPanel: it now reads the new dependency-free `store/relinkPanel.ts`,
  a mirror kept by a `subscribe` registered when the heavy store evaluates —
  the slice-13 `store/recodePanel.ts` shape exactly. `lib/openWorkspaceReplace.ts`
  called `closePanel()` at the replace chokepoint: it now calls
  `closeRelinkPanel()`, which runs the closer the heavy store registers when
  it evaluates (`useRelink.getState().closePanel()`, read at call time).
  Before the store loads that is a no-op, and that is the same outcome:
  only the store can open the panel or mint the directory grant `closePanel`
  revokes. The one difference is that an app that never loaded relink no
  longer sends a `revoke_relink_dir` bridge call on each workspace replace;
  there is nothing to revoke (the backend also clears directory grants at
  the native open itself). The ⌘K "Relink sources…" command loads the store
  through `runLazy` and then calls `openPanel()`; the panel it opens is a
  lazy chunk that imports the same store, so that gesture already waited on
  a fetch.
- **`openRecentProject`.** The body (with `pickProjectNear`) moved verbatim
  to `commands/recentProjectReopen.ts`. `commands/recentProjectsCommands.ts`
  stays eager (Stage mounts its palette hook) and keeps an
  `openRecentProject` with the same signature that loads the body through
  `runLazy`, so HomeScreen and the palette entries are unchanged. A chunk
  that will not load is toasted by `runLazy` and settles `"failed"` — the
  outcome that already meant "a reason was toasted" — so HomeScreen's
  double-click guard and the palette never see a rejection. The crash-
  recovery chooser (`lib/applyRecoveryChoice.ts`, already lazy) imports the
  body directly, so "Keep the last project" runs the same function as
  before with no extra hop.

#### Why it qualifies under the `PlotLegend` ruling, and what it costs

Nothing renders differently: no component seam, no `Suspense`, no fallback,
focus or Escape path. Both new `import()`s sit behind a click whose next step
was already async — opening a lazy panel, or a `pathState` bridge round trip
before anything is read — so the chunk fetch joins a wait that was already
there, with `runLazy`'s busy entry covering it. The import-running refusal
in the reopen body now toasts after the chunk loads instead of on the click's
own tick; it only ever toasted, and the guard is still checked before any
bridge call. `preload-verify` passes on the emitted lists (185 sites,
0 violations). Not measured in a browser (no Playwright browser here).

#### Guards and sabotage

`architecture.test.ts`: `store/relink.ts`, `store/relinkBrowse.ts` and
`commands/recentProjectReopen.ts` are `DRAGGED_OUT` (each is still imported
statically by lazy modules: the panel, re-import, the commit/preview halves,
the recovery chooser). `store/relink.test.ts` pins the mirror (open, close,
direct `setState`) and that `closeRelinkPanel()` runs the real `closePanel`
(consent cleared, grant revoked). `commands/recentProjectsCommands.lazyFail.test.ts`
pins the load-failure contract; `recentProjectsCommands.test.ts` preloads the
body in `beforeAll`; `relinkCommands.test.ts` waits on the store's state.

| sabotage | result |
|---|---|
| the new `DRAGGED_OUT` entries added before the change | RED — the arm names `store/relink.ts`, `store/relinkBrowse.ts` |
| `recentProjectsCommands.ts` imports `./recentProjectReopen` statically | RED — `DRAGGED_OUT` arm, and the lazy-failure file fails to load |

#### Candidates still not taken

Slice 13's list minus these two, unchanged: `lib/foldertree.ts`'s lazy-only
queries and `.dwk` parse (~1.9 kB), `lib/desktopBridge.ts`'s save helpers
(~0.8 kB), `lib/clipboard.ts`'s `copyImageAsync`/`copySvgAsync` (~0.7 kB).

### Slice 15 — three re-exported lazy halves, pin ratcheted DOWN — **DONE (2026-10-01)**

**Measured net eager delta −3,151 B — pin LOWERED 866,358 → 863,207 B**

The three candidates slices 13 and 14 left. Exact bytes, `npm ci`, then
`node_modules/.vite` wiped before every build:

| tree | eager B | delta |
|---|---:|---:|
| `06a1a9ca` (parent) | 856,426 | — |
| + `lib/foldertree.ts` lazy half → `lib/foldertreeQueries.ts` | 854,602 | **−1,824** |
| + `lib/desktopBridge.ts` save half → `lib/desktopSaveBridge.ts`, `lib/clipboard.ts` extras → `lib/clipboardExtras.ts` | 853,275 | **−1,327** |

The last row is two moves measured together. Sourcemap attribution splits it
roughly 1,025 B (desktopBridge, 2,013 → 988) and 442 B (clipboard, 1,576 →
1,134). The method is the one `lib/desktopRelinkBridge.ts` already used:
move the code only lazy modules call verbatim into a sibling and re-export it
from the parent with `export *`. Rollup bundles a re-exported module only
where its names are used, so each half ships with the lazy chunks that call
it. No importer, test mock, call or timing changed, and no `import()` was
added. That means there is no seam and no load-failure path to test.
`preload-verify` passes (186 wrapped sites, 0 violations).

- **foldertree:** the eager store slices need only the mutations
  (`createFolder` … `migrateGroupsToFolders`) and `folderPath`. The tree
  counts, captions, import reveal, drag-and-drop geometry and `.dwk` parse
  serve only the Library tree, the rows, the Inspector, import and the codec.
- **desktopBridge:** the eager app uses the shell check, the import picker,
  the project open dialog and `pathState`. `readProject`, the save dialog
  and write, the refusal helpers and `LOCK_LOST` serve only
  `store/workspaceIO.ts` and `commands/recentProjectReopen.ts`.
- **clipboard:** `tableToTSV`, `copyImageAsync` and `copySvgAsync` serve only
  the worksheet view and the Copy Figure command.

**Guard:** `DRAGGED_OUT`'s walk follows `export *`, so it would call each
half eager. The new `REEXPORTED_LAZY_HALVES` arm in `architecture.test.ts`
checks two things. No eager module except the parent imports a half, and no
eager module imports a half's value name, or a namespace, from the parent.
The guard went RED before the halves existed. Sabotage turned it RED on all
three: `store/libraryPanel.ts` importing `parseFolders`, `App.tsx`
importing `desktopSaveBridge` directly, and `commands/uiCommands.ts`
importing `copySvgAsync`.

**Pin:** lowered by exactly the measured saving, not to `measured + 1,024`.
That keeps the headroom slices 10–14 banked for queued work (9,932 B on
this tree) and locks in this slice's gain. Nothing is left on the
slice-13 candidate list.

### Slice 16 — two async seams, three more lazy halves, pin ratcheted DOWN — **DONE (2026-10-01)**

**Measured net eager delta −4,599 B — pin LOWERED 863,207 → 858,608 B**

Later batches had taken the tree to 859,253 B, 3,954 B under the pin.
Exact bytes, `npm ci`, then `node_modules/.vite` wiped before every build.
Rows are cumulative:

| tree | eager B | delta |
|---|---:|---:|
| `97932150` (parent) | 859,253 | — |
| + append-import body → `store/importAppendRun.ts` | 858,283 | **−970** |
| + Separate plan builder (`lib/workbookSeparate.ts`) behind `import()` | 856,870 | **−1,413** |
| + `lib/recode.ts` → `lib/recodeMappings.ts`, `lib/rowSidecars.ts` → `lib/rowSidecarsConcat.ts` | 855,209 | **−1,661** |
| + `lib/datafilter.ts` → `lib/datafilterSanitize.ts` | 854,654 | **−555** |

**The recent-batch modules the brief named were checked first.** Of
`statFigureCommands`, `statStageBridge`, `exportAxisTitles`,
`exportDefaultTrace`, `polarFigureSpec`, `screenOnlyExport`, `fitSpecParse`,
`undoStep` and `uplotErrorRange`, only the last two are eager. `undoStep` is
119 B. `uplotErrorRange` (1,641 B, split from `uplotOpts` with the error-range
y-extents) and `uplotXRange` run on every plot render, so they stay. The
growth since slice 15 was mostly those two plus `store/importAppend.ts`, which
left `useApp.ts` as an eager slice.

#### The two seams

- **`importFilesAppended`.** The action was already async: it uploads every
  file before touching the store. `store/importAppend.ts` keeps the slice, the
  "fewer than two files" refusal and the progress status line. The upload,
  review and merge body moved verbatim to `store/importAppendRun.ts`, loaded
  on the first append. A body that will not load keeps the action's own
  contract (never a dead import): a danger toast, then `importFiles(files,
  { bypassGuard: true })`, the same degrade every other failure takes.
  `uploadFile` is passed in rather than imported. A static `lib/api` import
  from the lazy body made Rolldown split `lib/api` into an eager chunk of its
  own. That cost +53 B of boundary (−881 B instead of −970), which is the
  same finding `commands/fileCommandsLazy.ts` records.
- **`previewSeparateWorksheets`.** Only the preview needs
  `computeSeparatePlan`, and its one caller is the lazy dataset-row menu
  (`lib/combineSeparateActions.ts`, already `DRAGGED_OUT`). The action now
  returns a `Promise` that resolves once the preview is open. The plan is
  computed against the state as of the load. A builder that will not load
  sets the status and raises a danger toast (`Separate failed to load: …`),
  and opens no preview. Nothing mutates. Commit and close are unchanged and
  stay synchronous. The cost is that `lib/libraryHierarchy.ts` now ships as
  its own eager chunk (4,474 B, about 145 B of boundary over its
  attribution). The table's −1,413 B is net of that.

#### The three halves

These use the slice-15 method: code that only lazy modules call moves
verbatim into a sibling, and the parent re-exports it with `export *`.

- **recode:** the eager formula engine needs the recode math only.
  Find/replace mapping, saved-mapping reapply and the panel's channel
  re-resolve serve the lazy Recode panel, worksheet pane and level-order
  panel.
- **rowSidecars:** `withoutRowSidecars` and `concatRowSidecars` serve only
  `lib/merge.ts`.
- **datafilter:** `sanitizeFilter` serves only the `.dwk` codec.

**Tried and dropped:** `lib/quickPlot.ts`'s workbook-row gate
(`quickPlotWorkbookGate`) as a fourth half saved **0 B**. Its only importer,
`lib/workbookContextActions.ts`, is lazy by the import walk. Rolldown still
emits it into the eager `ConfirmDialog` shared chunk, so splitting its callee
moves nothing. Before a half is pinned, check that its importers' code
actually leaves the eager chunks, not just the walk. Also dropped: deferring
the "Import Origin template" body behind `runLazy`. It netted only about
−700 B, because a lazy `lib/originTemplate.ts` made Rolldown re-chunk
`lib/api`, `lib/figuredoc`, `lib/publicationStyles` and
`lib/seriesStyleCycle` into new eager chunks.

#### Guards and tests

`architecture.test.ts`: both seams are `SEAMS` entries (nothing imports them
statically). The three halves are `REEXPORTED_LAZY_HALVES` entries. Sabotage
turned three arms RED: a value import of `computeSeparatePlan` in
`store/workbookSeparate.ts` (the seam and reachability arms), and `App.tsx`
importing a half's name from its parent (the lazy-half arm).
`store/importAppend.lazyFail.test.ts` and
`store/workbookSeparate.lazyFail.test.ts` pin the load-failure contracts and
the retry. Both were RED before their change. The existing Separate store,
dialog and row-menu tests now await the preview, or wait on its state.
`preload-verify` passes (188 wrapped sites, 0 violations).

**Pin:** lowered by exactly the measured saving, the slice-15 convention. That
locks in the gain and keeps the 3,954 B of headroom this tree had.

### Slice 17 — three async seams behind user actions, pin ratcheted DOWN — **DONE (2026-10-01)**

**Measured net eager delta −4,579 B — pin LOWERED 858,608 → 854,029 B**

Later batches had taken the tree to 856,884 B, 1,724 B under the pin.
Exact bytes, `npm ci`, then `node_modules/.vite` wiped before every build.
Rows are cumulative; the last one was reproduced by `npm run build` after a
second `npm ci`:

| tree | eager B | delta |
|---|---:|---:|
| `482f4569` (parent) | 856,884 | — |
| + open-workspace replace half (`lib/openWorkspaceReplace.ts`) behind `import()` | 854,621 | **−2,263** |
| + workbook Paste/Duplicate bodies → `store/workbookTransferRun.ts` | 852,954 | **−1,667** |
| + Take Over Editing / Open as Copy bodies → `commands/projectLockRun.ts` | 852,305 | **−649** |

**The brief's candidates were checked first and left alone.**
`store/columnRemovalRefs.ts`, `lib/channelRemapDocs.ts` and
`store/derivedSheetShift.ts` are the cross-reference remap files other lanes
are editing (together 1,582 B attributed). `store/historySnapshot.ts` runs on
every `recordHistory`. The `lib/formula*.ts` engine is imported by the eager
recalc path (`store/useApp.ts`, `lib/recalc.ts`), and `lib/formulaRename.ts`
is reached through `store/computedColumns.ts` and the remap files.
`lib/storageWarning.ts` is 117 B. `lib/exportStyles.ts` is not eager. The three seams below are the
largest eager code whose every entry point is an already-async user action.
They were found with a dominator walk over the static import graph (the bytes
each module would take with it), checked against the sourcemap attribution.

#### The three seams

- **Open workspace.** `commands/fileCommands.ts` loads the replace-and-confirm
  half once a picked `.dwk` has parsed. It takes `store/projectLockLifecycle.ts`
  with it. `openWorkspaceCommand` already chained `dispatch` inside its
  `.then`. The dispatches now return the load's promise, so a half that will
  not load lands in the same "open failed: …" / "append failed: …" status a
  parse failure does. Nothing is replaced, appended or asked. The append
  dispatch loads before it merges, so a failed load cannot append without
  recording the Recent Projects entry. The click still reaches
  `openFilePicker` in its own task, so the picker rule that kept
  `lib/openWorkspaceCommand.ts` eager is untouched.
- **Workbook Paste/Duplicate.** Both actions were already async and already
  loaded the transfer core. They now load `store/workbookTransferRun.ts`
  instead, which holds their bodies, the id generators, the merge and the
  success report, and imports the core statically. The slice keeps the steps
  that run before the core (the clipboard read, the pending-worksheet resolve),
  so every refusal keeps its order and wording. Copy is unchanged: its
  clipboard write must start in the click's own task.
- **Project-lock commands.** The two run bodies moved verbatim.
  `run()` returns the load's promise, the Pack Project shape, so `runAction`
  shows the busy label and toasts a load failure naming the command.

**The boundary tax, measured again.** The first cut of the transfer seam saved
only −486 B. The lazy body imported `fail` from `store/workbookTransfer.ts` and
`nextFigureId` from `store/figureLifecycle.ts`, and Rolldown split both into
eager chunks of their own (77 → 79 chunks). Passing them in a `TransferCtx`
recovered +1,181 B. Static imports of modules that were already separate eager
chunks (`store/toasts.ts`, `store/idSeq.ts`, `store/workbookIds.ts`,
`lib/plural.ts`) cost nothing. Before you pin a seam, check the chunk count as
well as the total.

**Tried and dropped:** `lib/figuredoc.ts`'s `.dwk` sanitizer
(`sanitizeFigureDocs` and its helpers) as a re-exported half saved **0 B**.
Its only caller is the lazy codec, but the parse worker reaches it as well, and
Rolldown emitted it into the eager `workspaceMerge` chunk. That chunk holds
code shared by the main graph and the worker. A codec-only half is not lazy if
the worker also reaches it.

#### Guards and tests

`architecture.test.ts`: `store/workbookTransferRun.ts` replaces
`lib/workbookTransfer.ts` as the `SEAMS` entry. The core moved to
`DRAGGED_OUT` because the run module imports it statically.
`commands/projectLockRun.ts` is a new `SEAMS` entry, and
`lib/openWorkspaceReplace.ts` and `store/projectLockLifecycle.ts` are
`DRAGGED_OUT`, since lazy modules import them statically. Sabotage turned
each arm RED: `fileCommands.ts` value-importing `recordNativeOpen`,
`projectLockCommands.ts` value-importing `openAsCopy`, and
`store/workbookTransfer.ts` value-importing `canPasteText`.
`commands/openWorkspace.lazyFail.test.ts` and
`commands/projectLockCommands.lazyFail.test.ts` pin the load-failure contracts
and the retry. Two new cases in `store/workbookTransferLazy.test.ts` cover the
Paste and Duplicate bodies. All were RED before their change.
`commands/projectLockCommands.test.ts` now awaits `run()`. `preload-verify`
passes (190 wrapped sites, 0 violations).

**Pin:** lowered by exactly the measured saving, the slice-15 convention. That
locks in the gain and keeps the 1,724 B of headroom this tree had.

### Slice 18 — the Origin apply body rides the apply-libs load, pin ratcheted DOWN — **DONE (2026-10-01)**

**Measured net eager delta −5,784 B — pin LOWERED 854,029 → 848,245 B**

Later batches had taken the tree to 853,098 B, 931 B under the pin.
Exact bytes, `npm ci`, then `node_modules/.vite` wiped before every build.
Rows are cumulative; the parent and the last row were reproduced after a
second `npm ci`:

| tree | eager B | delta |
|---|---:|---:|
| `26110411` (parent) | 853,098 | — |
| + `applyOriginFigure`'s body → `store/originApplyRun.ts`, loaded with the apply libs | 849,838 | **−3,260** |
| + figure overlay half of `lib/originOverlay.ts` → `lib/originOverlayFigure.ts` | 848,113 | **−1,725** |
| + curve style/legend half of `lib/originFigures.ts` → `lib/originCurveText.ts` | 847,314 | **−799** |

**How the candidates were found.** A dominator walk over the static import
graph (TypeScript AST imports, type-only edges dropped) gave, for each eager
module, the attributed bytes of everything that leaves the eager graph if its
static importers are cut. The top of that list is shell, plot and store
slices. Below them, `store/viewAppliers.ts` (6,640 B with what it alone
reaches) stood out: most of it was the 240-line `applyOriginFigure` body,
which already sat behind slice 1's lazy apply-libs preflight.

#### The seam

Slice 1 left `applyOriginFigure` synchronous on purpose. When
`originApplyLibs()` is still null, the third preflight
(`deferOriginApplyLibs`) loads the apply libraries and re-enters, and the
body then runs synchronously, one undo step and one macro step. The body
itself stayed eager. It now lives in `store/originApplyRun.ts`, moved
verbatim, and `loadOriginApplyLibs` fetches it in the same `Promise.all` as
`lib/originFigureSelection` and `lib/originSpatialPanels`. The action keeps
its preflights and calls `libs.runOriginFigureApply(...)`.

Nothing changes for the user or the callers. The first apply of a session
already waited for that load, and the body is one more chunk in the same
parallel fetch. Every later apply runs synchronously, as before. The action's
signature, the one-edit-step wrapper and the macro text are unchanged. A body
chunk that will not load rejects the same `Promise.all`, so it lands in the
preflight's existing failure path: `couldn't apply Origin figure — …` as
status and a danger toast, with nothing applied and no undo or macro entry.
The failed load is not cached, so the next apply retries.

#### The two halves, and why neither is re-exported

With the body lazy, two groups of helpers had only lazy callers:

- **`lib/originOverlayFigure.ts`:** `buildOverlayDataset`,
  `originOverlayDataset`, `overlayBooks` and the style/label read-backs.
  `lib/originOverlay.ts` keeps `buildSelectionOverlay` (eager, through
  `lib/plotSelectedTogether.ts`), the shared `assembleOverlay` core (now
  exported for the half) and `ORIGIN_OVERLAY_VERSION`.
- **`lib/originCurveText.ts`:** `originCurveSeriesStyle`, `curveDisplayName`
  and `resolveLegendTemplate`. Only the overlay half and
  `lib/originFigureSelection.ts` call them.

**The slice-15 method did not work here.** With the half re-exported from its
parent by `export *`, the build left it in the parent's eager `originOverlay`
chunk. The result was the same whether the lazy body imported the half
directly or through the parent: 849,838 B, a saving of 0. Without the
re-export, the half moved into the body's lazy chunk (−1,725 B). The
parent's chunk is shared by eager and lazy importers, which is the likely
difference from slice 15's halves; the cause was not pinned down further. So
both halves are imported by path, and the two test files that named the moved
functions now import them from the new modules. **Before pinning a half,
check which chunk its sourcemap `sources` land in, not only the walk.**

#### The boundary tax, measured again

The first step split `lib/plotview.ts` out of the eager `figureEncoding` chunk
into its own (78 → 79 eager chunks). The two chunks together went
18,268 → 18,215 B, so the split itself cost nothing. Passing the three
`plotview` helpers into the body through a context object, instead of
importing them, measured **+137 B** worse and kept 79 chunks. It was dropped.

#### Guards and tests

`architecture.test.ts`: `store/originApplyRun.ts` is a `SEAMS` entry (loader
`store/originApplyLibs.ts`). The two halves are `DRAGGED_OUT` entries, since
lazy modules import them statically. Sabotage turned every arm RED.
`store/viewAppliers.ts` value-importing `runOriginFigureApply` failed the
static-import and reachability arms. `lib/originFigures.ts` re-exporting
`./originCurveText` and `lib/plotSelectedTogether.ts` importing
`overlayBooks` from the overlay half failed the reachability arm, naming both
halves. `store/originApplyRun.lazyFail.test.ts` pins the load-failure
contract and the retry. It was RED before the change, and RED again under the
static-import sabotage. The existing apply specs warm the load in
`beforeAll`, so they run unchanged. `preload-verify` passes (191 wrapped
sites, 0 violations). Not measured in a browser (no Playwright browser here).

#### Candidates still not taken

- **The ROI-gadget compute bodies** (`store/gadget.ts`, 6,448 B with what it
  alone reaches). `runQuickFit`, `runGadgetIntegrate`, `runGadgetStats` and
  `runGadgetFft` are already async network calls behind a 350 ms debounce,
  and each reads its state when it runs, so a seam would not change what it
  computes. `runGadgetDifferentiate` is synchronous and would become async.
  Estimated 2.5–3 kB.
- **`confirmPendingRecipeApplication` and its Partial variant**
  (`store/plotRecipes.ts`). They already await the lazy apply core. Their
  early refusals must stay synchronous, so only the tail can move. Estimated
  under 1 kB.
- **Not candidates:** `facetByColumn`/`breakAtGaps` and `store/cellEdit.ts`
  are synchronous actions with synchronous callers.
  `lib/figureOverridesSanitize.ts` runs during the startup workspace
  hydration.

**Pin:** lowered by exactly the measured saving, the slice-15 convention. That
locks in the gain and keeps the 931 B of headroom this tree had.

### Slice 19 — the ROI-gadget computes behind `import()`, pin ratcheted DOWN — **DONE (2026-10-01)**

**Measured net eager delta −2,802 B — pin LOWERED 848,245 → 847,002 B**

Batch 24 had taken the tree to 848,804 B, 559 B OVER the pin. Exact bytes,
`npm ci`, then `node_modules/.vite` wiped before every build:

| tree | eager B | delta |
|---|---:|---:|
| `1d88745f` (parent) | 848,804 | — |
| + the five ROI-gadget region computes → `store/gadgetRun.ts`, behind `import()` | 846,002 | **−2,802** |

**The brief's batch-24 candidates were checked first and left alone.**
`lib/axisLim.ts` (390 B), `lib/canvasLims.ts` (262 B) and
`components/Stage/useResolvedLims.ts` (286 B) resolve the plot's limits on
every render. `lib/plotsnapshot.ts` (2,368 B) is reached by
`lib/plotview.ts` and by `useLiveSnapshotPublish`, which `PlotStage` runs on
every render. `lib/drawnSeriesStyle.ts` and `lib/libraryHelp.ts` are not in
the eager chunks at all: the sourcemap attribution has no bytes for them.

#### The seam

Slice 18 left the gadget computes as a candidate. `store/gadget.ts` keeps
the slice: its state, `setQfitRoi`, `setQfitModel`, `setGadgetMode`, the
350 ms debounce, the `runGadget` dispatch, the cursors readout and both
Commit actions. `runQuickFit`, `runGadgetIntegrate`, `runGadgetStats`,
`runGadgetDifferentiate`, `runGadgetFft` and the shared `runRegion` moved
verbatim to `store/gadgetRun.ts`. The slice passes the store, the request
sequence and `dropQfitResult` in a context object, so the sequence still
lives in one place. The bodies take `lib/differentiate.ts` and
`lib/api/statsDescriptive.ts` with them.

The computes run after the debounce, and each reads its state when it runs,
so loading first changes when a compute runs, not what it computes. The
first compute of a session waits for one small chunk. After that the loaded
runner is cached and every compute starts as it did before.
`runGadgetDifferentiate` now returns a `Promise`. Its only caller is the
already-async `runGadget`.

A body that will not load ends the compute in the mode's own error slot,
like a failed request: `ROI gadget failed to load: …` in `qfitError` (fit)
or `gadgetError` (the other modes), busy cleared, and nothing requested or
drawn. If the region moved or was cleared while the chunk loaded, the
failure is dropped silently, just as a stale response is. The failed load is
not cached, so the next ROI move fetches again.

**The boundary tax.** `lib/measure.ts` split out of the eager `quickfit`
chunk into its own (78 → 79 eager chunks). The two chunks together went
1,771 → 1,774 B, so the split cost 3 B. The entry grew 82 B for the loader.

#### Guards and tests

`architecture.test.ts`: `store/gadgetRun.ts` is a `SEAMS` entry (loader
`store/gadget.ts`). `lib/differentiate.ts` and `lib/api/statsDescriptive.ts`
are `DRAGGED_OUT` entries. Sabotage turned every arm RED.
`store/gadget.ts` value-importing `createGadgetRun` failed the static-import
and reachability arms. Value imports of `centralDifference` and of
`statsDescriptive` in the same file failed the reachability arm, naming each
module. Changing the loader's call to `import("./gadgetRun.ts")` failed the
dynamic-import arm. `store/gadgetRun.lazyFail.test.ts` pins the load-failure
contract for the fit, async and differentiate modes, the silent drop for a
cleared region, and the retry. Four of its five cases were RED before the
change; the silent-drop case also holds on the eager code. The file fails
again under the static-import sabotage. `store/gadget.test.ts`,
`store/gadgetStale.test.ts`, `store/quickfit.test.ts` and
`store/quickfitRace.test.ts` warm the load in `beforeAll`, so their
fake-timer specs run unchanged. `preload-verify`
passes (195 wrapped sites, 0 violations). Not measured in a browser (no
Playwright browser here).

#### Candidates still not taken

- **`commitGadgetFft` and `commitQfit`.** Both are synchronous user
  actions, and the tests and chip call them synchronously. Each needs a
  result only a loaded compute can produce, so the cached runner could carry
  them. That would need the tests that seed `qfitResult` or
  `gadgetFftPreview` by `setState` to warm the load first. Estimated under
  1 kB together.
- **`confirmPendingRecipeApplication` and its Partial variant**
  (`store/plotRecipes.ts`), as slice 18 recorded. Estimated under 1 kB.

**Pin:** the tree started over the pin, so it could not keep "the headroom
this tree had". It was lowered to `measured + 1,000` instead, which leaves
1,000 B for queued work and locks in the rest of the gain.

### Slice 20 — five lazy-only halves, imported by path, pin ratcheted DOWN — **DONE (2026-10-02)**

**Measured net eager delta −3,226 B — pin LOWERED 847,002 → 844,997 B**

Batches 22–25 had taken the tree to 847,223 B, 221 B OVER the pin. Exact
bytes, `npm ci`, then `node_modules/.vite` wiped before every build. Rows are
cumulative; the parent and the last row were reproduced after a second
`npm ci`, and the eager chunk count stayed at 80 throughout:

| tree | eager B | delta |
|---|---:|---:|
| `7554f4c1` (parent) | 847,223 | — |
| + facet/break panel domains → `lib/facetDomains.ts` | 846,759 | **−464** |
| + bar matrix and grouped/stacked geometry → `lib/barMatrix.ts` | 846,031 | **−728** |
| + page geometry → `lib/pageGeometry.ts` | 845,455 | **−576** |
| + saved-ROI `.dwk` codec → `store/roisCodec.ts` | 844,396 | **−1,059** |
| + gadget chip labels and fit readout → `lib/quickfitChip.ts` | 843,997 | **−399** |

**The brief's batch 22–25 candidates were checked first and left alone.**
Since slice 19 the eager attribution grew +1,089 B, spread thin:
`Toaster.tsx` +350, `lib/canvasLims.ts` +211, `useGlobalShortcuts.ts` +129,
`store/history.ts` +93, `useEffectiveComposition.ts` +85, the rest under
75 B each. None is worth a seam. The Toaster's focus restore runs inside the
action button's click, so it has to be loaded by then; the most a
first-toast load could recover is about 300 B. The shortcut guard runs on
every keydown. The limit-note text was already trimmed by `a574e20f`. The
break-source rebuild runs in a render memo, so a load there would draw an
un-paneled frame first. The pack and CSV helpers (`lib/csvCell.ts`,
`lib/desktopPackBridge.ts`) have no bytes in the eager chunks. The API
hardening (`81828839`) changed `public/loading.*` only, which is not bundled
JS.

**How the halves were found.** A scan over the static import graph
(TypeScript AST, type-only edges dropped) listed, for every eager module,
the exported declarations that no eager module imports and that nothing
inside the module calls. The five taken are the largest ones whose
importers are all lazy and that the earlier slices did not already rule
out. Each half is moved verbatim and imported by its own path, with the
private helpers only it uses. The parent re-exports nothing (slices 18 and
19). No `import()`, timing or behaviour changed, so there is no load and no
load-failure path to test. `preload-verify` is unchanged (195 wrapped sites,
0 violations).

- **`lib/facetDomains.ts`:** `facetSliceRowIds`, `facetSplitChannels`,
  `sharedXDomain` and `sharedYDomain`. The store's facet and break gestures
  and the durable composition keep the rest of `lib/facet.ts`.
- **`lib/barMatrix.ts`:** `seriesStat`, `buildBarMatrix`, `groupedBarSlots`,
  `stackedSegments` and `stackedTotal`. The eager graph needs
  `lib/barlayout.ts` only for the category labels. (Slice 12 listed this one
  as ~1.0 kB.)
- **`lib/pageGeometry.ts`:** unit conversions, `defaultPageSetup`,
  `pageSetupFromDecoded`, `pageSizeInches`, `marginFractions`, and three
  exports only the tests call (`fromInches`, `pageAspect`,
  `contentRectFractions`). `lib/pagesetup.ts` keeps the model,
  `PAGE_UNITS` and the sanitizer `lib/plotview.ts` runs, and now exports
  `DEFAULT_PAGE_WIDTH_IN` for the half.
- **`store/roisCodec.ts`:** `serializeRois`, `deserializeRois` and their
  shape checks. Only `lib/workspace.ts` and `lib/workspaceSerialize.ts`
  call them. The saving is larger than the source suggests: the attribution
  for `store/rois.ts` fell 1,999 → 1,008 B.
- **`lib/quickfitChip.ts`:** `GADGET_MODE_LABELS` and `formatQfitParams`,
  which only the lazy `Stage/PlotResultChips.tsx` renders.

Every half was checked against a `--sourcemap` build: none of the five
appears in the eager chunks' `sources`.

#### Guards and tests

`architecture.test.ts`: the five halves are `DRAGGED_OUT` entries, because
lazy modules import them statically. One sabotage run broke all five, each in
a different way, and the reachability arm failed naming all five:
`lib/facet.ts` re-exporting `./facetDomains` with `export *`,
`lib/plotdata.ts` importing `seriesStat`, `lib/plotview.ts` importing
`pageSizeInches`, `store/rois.ts` re-exporting `serializeRois`, and
`store/gadget.ts` importing `GADGET_MODE_LABELS`. The tests that named the
moved functions now import them from the new modules. Not measured in a
browser (no Playwright browser here).

#### Candidates still not taken

- **More halves from the same scan**, upper bounds in source characters,
  roughly half that minified: `lib/columnmeta.ts` (~700:
  `DESIGNATION_BADGE`, `originTextColumns`, `originTextColumnNames`,
  `hasOriginReportSheets`; seven lazy importers, mostly the worksheet),
  `lib/grouping.ts` (~730: `familyBooks`, `bookLabel`),
  `components/Library/libraryOpen.ts` (~720), `store/pendingOps.ts` (~740:
  `trackJob`, `runCancellable`; about 20 lazy import sites), `lib/mapView.ts`
  (~640, the `.dwk` serializer), `lib/smartfolders.ts` (~620) and
  `lib/plotEncodingBinding.ts` (~770). Before pinning any of them, check
  that the importers' code really leaves the eager chunks (the slice-16
  `quickPlotWorkbookGate` and slice-17 `sanitizeFigureDocs` cases).
- **`commitGadgetFft` and `commitQfit`** and **`confirmPendingRecipeApplication`
  and its Partial variant**, as slice 19 recorded. Each is under 1 kB.
- **The Toaster's focus restore** (~300 B at most, on the first toast).

**Pin:** the tree started over the pin, so it was lowered to
`measured + 1,000`, the slice-19 rule. That leaves 1,000 B for queued work and
locks in the rest of the gain.

### Slice 22 — six lazy-only halves, imported by path, pin ratcheted DOWN — **DONE (2026-10-03)**

**Measured net eager delta −7,366 B — pin LOWERED 841,021 → 834,639 B**

Plot audit rounds 2–4 and the batch figure builder (#523–#525) had left the
tree 16 B under the pin. Exact bytes, `npm ci`, then `node_modules/.vite`
wiped before every build. Rows are cumulative; the parent and the last row
were measured after a fresh `npm ci`, and the eager chunk count stayed at 82
throughout:

| tree | eager B | delta |
|---|---:|---:|
| `8c6ea3a` (parent) | 841,005 | — |
| + dataset context-action registry → `lib/datasetContextActions.ts` | 837,565 | **−3,440** |
| + workbook-row Quick Plot gate → `lib/quickPlotWorkbook.ts` | 836,770 | **−795** |
| + Library open dispatcher (`selectLibraryNode` → `lib/librarySelect.ts`) | 835,647 | **−1,123** |
| + encodings' facet split, export wire, palette → `lib/plotEncodingWire.ts` | 834,555 | **−1,092** |
| + book-switcher helpers → `lib/originFamilyBooks.ts`, fit-step decoder → `lib/fitStepDecode.ts` | 833,639 | **−916** |

**The brief's recent-batch candidates were checked first and left alone.**
A sourcemap profile of slice 20's tree (`049c2ce`) against this parent shows
the growth since then is plot rendering: `lib/logTicks.ts` +1,150,
`store/windowDefaults.ts` +497, `lib/uplotSeries.ts` +412,
`lib/unitDisplay.ts` +395, `lib/logGaps.ts` +298, `lib/uplotOverlays.ts`
+287, `lib/sharedAxisTitle.ts` +167 and `lib/uplotRightPad.ts` +166. All of
them run on every plot render (`unitDisplay` labels the axes through
`uplotOpts`), so they stay. The stack page export, the legend auto-place
helpers, the batch figure builder and its launcher have no bytes in the
eager chunks. `PlotReadouts.tsx` (1,633 B) draws on the plot surface, so a
seam there fails the `PlotLegend` ruling.

**How the halves were found.** The slice-20 scan, extended to follow
private helpers: for every module with bytes in the eager chunks (the
sourcemap set, not the import walk), it lists the top-level declarations
that no eager import reaches, directly or through another declaration. The
six taken are the largest whose importers have no bytes in the eager
chunks. Each is moved verbatim with the private helpers only it uses. No
parent re-exports its half (slices 18–20). No `import()`, timing or
behaviour changed, so there is no load and no load-failure path to test.

- **`lib/datasetContextActions.ts`:** the dataset registry
  (`datasetCoreActions` … `datasetActions`) and the
  `lib/datasetRemoveActions.ts` re-export, which only it reaches. The callers
  are the lazy row menu (`components/Library/datasetRowMenu.ts`) and the
  palette bridge (`lib/paletteContextActions.ts`), which the palette loads
  with `import()` since 2026-10-01. `actionPaletteEntry` moved into that
  bridge, its only caller. `lib/contextActions.ts` keeps the engine and the
  target types. The saving is larger than the source suggests: the
  attribution for `lib/contextActions.ts` fell 3,134 → 671 B, and
  `lib/datasetRemoveActions.ts` (861 B) left with it.
- **`lib/quickPlotWorkbook.ts`:** `pickQuickPlotWorksheet`,
  `pickConfigureQuickPlotWorksheet`, `quickPlotWorkbookGate` and their two
  private helpers. Slice 16 measured a split of the gate alone at 0 B, because
  `lib/workbookContextActions.ts` then shipped in the eager `ConfirmDialog`
  chunk. It no longer has bytes there, and the split now saves 795 B.
- **`components/Library/libraryOpen.ts`:** the eager Library panel calls
  only `selectLibraryNode`, so that function moved to `lib/librarySelect.ts`
  and the open dispatcher stays where it was, now lazy-only. It went to
  `lib/`, not beside the panel, because the getState()-in-render ratchet
  counts files under `components/`, and this store helper is not a
  component.
- **`lib/plotEncodingWire.ts`:** `facetEncoding`, `facetSplitEncoding`,
  `figureEncodingWire` and `resolvedPalette`. The callers are the facet Stage,
  the series derivation (`lib/plotEncoding.ts`) and the export builders.
  `lib/color.ts` (462 B) left with the palette.
- **`lib/originFamilyBooks.ts`:** `bookLabel` and `familyBooks`, which only
  the worksheet's `SheetTabs` calls.
- **`lib/fitStepDecode.ts`:** `fitSpecFromStepParams` and its weight
  decoder, which only the pipeline executor calls. `lib/fitselection.ts`
  keeps the encoder that the eager fit path records with.

A `--sourcemap` build confirms that none of the moved modules appears in the
eager chunks' `sources`, and neither does `lib/color.ts`.

#### Guards and tests

`architecture.test.ts`: the seven lazy-only modules are `DRAGGED_OUT`
entries. One sabotage run broke all of them, each in its own way, and the
reachability arm failed naming all seven: `lib/contextActions.ts`,
`lib/quickPlot.ts`, `lib/plotEncodingBinding.ts` and `lib/fitselection.ts`
re-exporting their halves with `export *`, `lib/grouping.ts` re-exporting
`bookLabel`, and `Library.tsx` importing `openLibraryNode`. The tests that
named the moved functions now import them from the new modules. The
importers' own test files pass unchanged. Not measured in a browser (no
Playwright browser here).

#### Candidates still not taken

- **More halves from the same scan**, upper bounds in source characters,
  roughly half that minified: `store/pendingOps.ts` (~1,050: `trackJob`,
  `runCancellable`, `updateOp`; about 20 lazy import sites),
  `lib/columnmeta.ts` (~880), `lib/ticks.ts` (~860: `niceTicks`, five lazy
  importers), `store/windowDocuments.ts` (~730: `withFocusedEncoding`, the
  Graph Builder), `lib/api/finitePairs.ts` (~700, the magnetometry tools),
  `store/prefs.ts` (~700: the accent swatches and two Preferences savers),
  `lib/mapView.ts` (~690, the `.dwk` serializer), `lib/smartfolders.ts`
  (~680), `lib/logOffset.ts` (~590: `logOffsetWire`; `lib/figureSpec.ts` is
  at 499 lines) and `lib/colormap.ts` (~550, the correlation matrix's
  diverging map). Check each against the eager chunks' `sources` before
  pinning it (the slice-16 and slice-17 cases).
- **`lib/nonFiniteCells.ts`** (~1,800 in the scan) and
  **`lib/categorical.ts`**'s `sanitizeDataStruct`: both serve the workspace
  load path, which another lane is editing; not touched.
- **`commitGadgetFft` and `commitQfit`** and **the Toaster's focus
  restore**, as slices 19 and 20 recorded.

**Pin:** the tree had 16 B of headroom, so it was lowered to
`measured + 1,000`, the slice-19 rule. That leaves 1,000 B for queued work and
locks in the rest of the gain.

### Slice 23 — four lazy-only halves fund the Signal Processing workbench — **DONE (2026-10-06)**

The first General Signal Processing tranche crossed the 834,639 B startup
ratchet even though its panel was already flag-gated and lazy. Four helpers
identified by the earlier source scan moved to modules reached only by
existing lazy callers; no new `import()` or user-visible loading boundary was
introduced:

- `store/pendingOpActions.ts`: `trackJob` and `runCancellable`;
- `store/accentSwatches.ts`: the fixed folder/Preferences paint table;
- `lib/mapViewSerialize.ts`: default detection and the `.dwk` save copier;
- `lib/logOffsetWire.ts`: the export-only `log_offsets` builder.

Production callers import those modules directly, and none of the eager
parents re-exports them. `architecture.test.ts` lists all four in
`DRAGGED_OUT`, so a future eager import fails the reachability guard. The
focused owner tests, architecture suite, TypeScript build, and production
bundle gate pass. Final exact eager size from `dist/index.html` is **834,392
B**, 247 B under the unchanged 834,639 B pin. The margin is intentionally
small; the next eager feature should begin with another measured extraction,
not a budget raise.

### Slice 24 — nine lazy-only halves, headroom banked for queued merges — **DONE (2026-10-08)**

**Measured net eager delta −2,348 B — pin LOWERED 834,639 → 834,257 B**

Slice 23 left 247 B under the pin, and three queued merges (PR #554 +545 B,
Dependabot #548's vite 8.3.2 preload helper +165 B, the plot batch ~+223 B)
did not fit. Exact bytes, `npm ci`, then `node_modules/.vite` wiped before
every build. Rows are cumulative on the slice's own parent `bba59442`:

| tree | eager B | delta |
|---|---:|---:|
| `bba59442` (parent) | 834,060 | — |
| + elementwise gap substitute → `lib/api/finiteSubstitute.ts` | 833,685 | **−375** |
| + unsaved-edit predicates → `store/figureUnsavedEdits.ts` | 833,392 | **−293** |
| + Graph Builder encoding apply → `store/focusedEncoding.ts` | 833,105 | **−287** |
| + thumbnail channel, peak marker column → `lib/plotdataExtras.ts` | 832,929 | **−176** |
| + diverging colormap, cell ink → `lib/divergingColormap.ts` | 832,619 | **−310** |
| + Combine dialog name pre-fill → `lib/combinedWorkbookName.ts` | 832,359 | **−260** |
| + marker-shape picker list → `lib/markerShapes.ts` | 832,048 | **−311** |
| + rich-label live validation → `lib/richtextValidate.ts` | 831,927 | **−121** |
| + clickable peak-marker projection → `lib/peakMarkersVisible.ts` | 831,694 | **−233** |

Net on that parent: −2,366 B (83 → 82 eager chunks). PR #554 then merged:
`cd6b941b` measured **834,605 B**, and the merge of this slice onto it
**832,257 B** (−2,348 B), the number the pin is set from.

**How the halves were found.** The slice-22 scan, now weighing each
unreached declaration by the generated bytes its source lines own in the
eager chunks (sourcemap segments carry the original line), not by source
characters. That drops declarations the bundler already tree-shakes (most of
`lib/desktopBridge.ts`'s flagged half, `plainText`) and ranks the rest by
what a move can actually recover. Modules the workspace-parse worker also
bundles (`lib/figuredoc.ts`, `lib/nonFiniteCells.ts`, `lib/categorical.ts`,
`lib/smartfolders.ts`) were skipped: slice 17 measured such a half at 0 B.
Each half moved verbatim; `lib/divergingColormap.ts` reads the RDBU stops as
`COLORMAPS.rdbu`, the same array. No parent re-exports its half. No
`import()`, timing or behaviour changed.

**Measured and reverted.** Moving `sendEditableFigureToReport` (its
`runLazy` import and preload list) next to the lazy Library artifact menu
cost **+3,020 B** and six new eager chunks: Rolldown re-chunked the shared
`fileCommands` helpers. Moving `isDeclaredBinding` out of
`lib/errorRoles.ts` cost +30 B and an extra eager chunk. Both reverted.

**Left alone by design.** `store/importErrorRoles.ts`'s seed functions (the
module header keeps the seed and the edits together so they cannot drift),
`nodeIcons.ts`'s labels (the single iconography source), the two
`useStageSeriesCycle` hooks (kept together on purpose), and
`getBackendHealth`, `readLiveWaterfallSpan` and the Preferences savers, which
read module-private state. `lib/api.ts`'s `fftSpectral`/`peaksIntegrate`/
`querySqlite` and `lib/api/http.ts`'s `postBlob` (~0.8 kB together) are
mocked by path in many test files; moving them means rewriting those mocks.

#### Guards and tests

`architecture.test.ts`: the nine modules are `DRAGGED_OUT` entries. One
sabotage run appended `export * from` each half to its parent, and the
reachability arm failed naming all nine. The tests that named the moved
functions now import them from the new modules; the importers' own tests pass
unchanged. Not measured in a browser (no Playwright browser here).

**Pin:** lowered to `measured + 2,000` on the merged tree, not
`measured + 1,000`: 2,000 B is banked for Dependabot #548 and the pending
plot batch. Do not spend it on other work.

### Slice 25 — the startup code as one chunk, pin ratcheted DOWN — **DONE (2026-11-13)**

**Measured net eager delta −15,188 B — pin LOWERED 837,509 → 827,796 B**

The brief was a measured slice of at least 6 kB that touches none of the
files about ten concurrent feature branches are editing. Exact bytes, `npm
ci`, `node_modules/.vite` wiped, `npx tsc -b --force`, then `npm run build`:

| tree | eager B | delta | eager chunks | JS files |
|---|---:|---:|---:|---:|
| `d5c8ffba` (parent) | 836,984 | — | 87 | 470 |
| + `codeSplitting` group on `$initial`, defaults (measured, not kept) | 833,354 | −3,630 | 2 | 377 |
| + `includeDependenciesRecursively: false` (landed) | 821,796 | **−15,188** | 2 | 385 |

The whole change is one `build.rolldownOptions.output.codeSplitting` entry in
`frontend/vite.config.ts`. No file under `frontend/src` changed.

#### Where the bytes were

Seams and lazy halves had been ranked by the sourcemap profile for 24 slices.
This time the profile's own first two lines were the finding:

```
bytes on disk:       841,097      (836,984 without the sourcemap comments)
attributed:          798,250  (rest is chunk boilerplate/runtime)
```

38.7 kB of the eager bundle belonged to no source module. A per-chunk
breakdown of that remainder (every generated span no mapping segment covers)
put 23.5 kB in Vite's preload tables (two chunks carry one each; slice 8 had
already cut them to the chunks that are not loaded yet), 2.2 kB in the
preload helper and Rolldown's runtime, and the remaining 12.9 kB in
`import{…}from"./x.js"` and `export{…}` statements at the top and bottom of
85 chunks.

Those statements exist because Rolldown's automatic splitting gives each
distinct "which entries reach this module" set a chunk of its own. A startup
module that a lazy panel also imports is split out of the entry chunk, and it
stays eager: `index.html` listed all 87 chunks as `<script type="module">` or
`<link rel="modulepreload">`. Splitting code that always loads together buys
nothing and costs a pair of statements per boundary.

`tags: ["$initial"]` is Rolldown's built-in name for "statically needed by an
entry". A group on that tag writes those modules into the entry chunk. The
lazy chunks then import from the entry chunk the way they imported from its
86 siblings.

#### Why `includeDependenciesRecursively: false` is not optional

With the group's defaults the total was 833,354 B, and 15 modules that had
been lazy were in the startup chunk: `lib/api/crystallography.ts`,
`exportMultivar.ts`, `figurePage.ts`, `report.ts`, `stats.ts` and `xray.ts`,
`lib/clipboardExtras.ts`, `lib/datafilterSanitize.ts`, the three
`lib/desktop*Bridge.ts` halves, `lib/foldertreeQueries.ts`,
`lib/multiSelected.ts`, `lib/recodeMappings.ts` and
`lib/rowSidecarsConcat.ts`. Every one is reached from an eager module only
through a re-export (`export * from "./foldertreeQueries"`), the slice-15
method. `$initial` itself does not tag them. The group's default
`includeDependenciesRecursively: true` does pull them in, because a re-export
is a dependency of the captured module. With it off, the eager chunks'
sourcemaps list exactly the source modules the parent's did (compared file by
file, no difference either way), and the 11,558 B those halves weigh stay in
the lazy chunks. Nothing but the ratchet guards the option: without it the
build is 5,558 B over the new pin and `check-bundle-size.mjs` fails, and
without the group at all it is 9,188 B over.

#### What it does not change

- **What loads at startup.** Same source modules, checked as above.
- **When lazy code loads.** The preload lists are still pruned and verified
  (`preload-verify`: 237 lists, 0 violations, the same count as the parent).
- **Any test.** No source or test file changed. `architecture.test.ts` and
  `lazyImportGuard.test.ts` read the source import graph, not the chunks.

A real browser ran it. The whole Playwright suite passed at 100% scale in
Chrome (95 passed, 1 skipped; `csp-auth` and `modal-inert` included) against
a build whose entry chunk is byte-identical to this one's
(`index-C-cuxlg_.js`, which names every lazy chunk by its content hash).

One file of ~821 kB replaces 87 parallel requests. The app is served by `qz`
from the same machine, so neither the request count nor per-chunk caching
matters here; a deployment behind a real network would want to look again.
Vite's "chunk larger than 500 kB" warning now fires on the entry by design,
so `chunkSizeWarningLimit` is set to 900 (kB) with a comment. That warning
never gated anything; `check-bundle-size.mjs` does.

#### What this means for later slices

- **The chunk-boundary tax is gone.** Slices 16, 17, 18, 19 and 24 each
  recorded a move that cost bytes or saved nothing because Rolldown re-split
  the eager side ("check the chunk count as well as the total"). With one
  startup chunk there is no eager boundary to create. A module that leaves
  the startup set now saves about what the profile attributes to it, minus
  roughly 9 B per name a lazy chunk still imports from the entry (the entry's
  `export{…}` statement is 4,730 B for 533 names).
- **Moves reverted for that reason are worth re-measuring**:
  `sendEditableFigureToReport` (+3,020 B in slice 24, 258 B attributed),
  `isDeclaredBinding` (+30 B, 160 B), and `lib/figuredoc.ts`'s `.dwk`
  sanitizer (0 B in slice 17, 1,046 B attributed).
- **`REEXPORTED_LAZY_HALVES` now carries more weight.** A startup module that
  starts using a name from one of those halves brings the whole half into the
  startup chunk, as it always did; the guard in `architecture.test.ts` is
  unchanged and still the thing that catches it.

#### Measured and not taken

- **A second group for code shared between lazy chunks**, to shorten the
  preload lists. With `entriesAware: true` and a 2,048 B merge threshold the
  eager total went UP to about 822.8 kB as the script prints it (above the
  parent): Rolldown names each such chunk after the entries that share it,
  and the longer file names cost more in the preload table than the fewer
  entries saved. With `minShareCount: 24` (one `panel-kit` chunk of ten
  modules, 19.9 kB) it saved about 1.0 kB on top of the default group. Not taken: the gain is small, and
  the chunk makes every dialog fetch 8.7 kB of signal-recipe code.
- **A hand-written walk** (the static import closure with re-exports followed
  by name) as the group's `test`. Built, unit-tested and validated against
  the parent's eager set, then deleted: the two options above give the
  byte-identical output without it. While it existed it excluded the startup
  stylesheets from the group by mistake. The HTML entry chunk was then CSS
  only, Vite removed it as a pure-CSS chunk, and the build exited 0 with an
  `index.html` that loaded no script. `check-bundle-size.mjs` caught it
  ("found no eager JS"). Worth knowing before anyone adds a `test` to this
  group.

#### Candidates still not taken

- **The preload tables**: 12,157 B of file names (335 lazy chunks) and
  8,434 B of index lists (147 `import()` sites) in the entry chunk. They are
  what lets a panel's chunks download in parallel, so removing them trades
  first-open latency for bytes. That is the owner's call, not a diet slice's.
- **Lazy-only declarations still in eager modules**, from the slice-24 kind
  of scan, rewritten and run on this tree (bytes the declarations own in the
  eager chunks):
  `lib/figuredoc.ts` 1,046 (the `.dwk` sanitizer), `lib/categorical.ts` 714
  and `lib/nonFiniteCells.ts` 551 (workspace-load path), `lib/smartfolders.ts`
  323, `Button` in `components/primitives/index.tsx` 317, `lib/api.ts` 297
  and `lib/api/http.ts` 271 (mocked by path in many tests),
  `components/Library/nodeIcons.ts` 296, `lib/api/finitePairs.ts` 254,
  `lib/rowstate.ts` 221. About 4.3 kB in all. None taken here: the brief
  asked for a diff the queued branches cannot conflict with.
- **Already-async store actions whose bodies are still eager**:
  `duplicateDataset` 1,318, `createDerivedWorksheet` 1,081,
  `pasteDataFromClipboard` 763, `previewSeparateWorksheets` 337. Each needs a
  load-failure path and its test (the slice-17 shape).

**Pin:** lowered to `measured + 6,000`, the slice-24 form, not rule 3's
`measured + 1,024`. The slice was commissioned to fund a queued wave of about
ten feature branches that each add a few hundred eager bytes, and nothing may
raise the pin for them. 9,713 B of the gain are locked in now. When the wave
has merged, lower the pin to `measured + 1,024`.

### Slice 26 — three on-demand surfaces, warmed after mount, pin ratcheted DOWN — **DONE (2026-11-13)**

**Measured net eager delta −10,232 B — pin LOWERED 827,796 → 822,111 B**

Slice 25's banked 6,000 B had been spent down to 28 B by the merges since
(1,453 B once PR #643 had moved three more pieces out).
The brief: at least 8 kB (target 10+) from code that does not run at
startup, leaving figure export, axis breaks, typography, page setup and
templates to the branch moving those. Exact bytes, `npm ci`, `.vite` wiped,
`npx tsc -b --force`, `npm run build`:

| tree | eager B | delta |
|---|---:|---:|
| `5748292c` (parent, main after PR #643) | 826,343 | — |
| this slice | 816,111 | **−10,232** |

The slice was first built on `f182f823`, before #643 merged: 827,768 →
817,481 B (−10,287). It was rebased onto #643 and re-measured; the rows
above are the numbers the pin is set from.

Measured one build at a time on the way (plain `vite build`, first cuts
without the warm-up and failure toasts): the context menu and the palette
together −9,135 B; the Appearance split another −1,136 B.

#### How it was found

Slice 25 left one startup chunk, so the profile's per-module bytes are now
close to what a move recovers. A module-graph dump (a throwaway vite plugin
writing `getModuleInfo().importedIds`) gave, for each eager module, the
eager bytes only it keeps reachable. Ranked by those bytes, the largest
subtrees that only render after a click were the three below. The other big
subtrees (the command registry, the plot stage, the store) run at startup.

#### The three surfaces

- **Context-menu body** (`components/overlays/ContextMenu.tsx`, with
  `ContextMenuBoxes.tsx`, `contextMenuHelp.ts` and `lib/menuKeyboardNav.ts`).
  The five startup hosts (MenuBar, WindowTitleButtons, PlotStageMenus,
  PlotLegend, PlotToolbar) import `ContextMenuLazy.tsx` instead, a wrapper
  with the same props. It renders nothing until the body is loaded and then
  commits it through `useRegionLoaded`, the slice-8 gate, so a cold open
  costs the fetch and never Suspense's ~300 ms retry throttle. Lazy panels
  keep importing the body directly, so it is guarded by reachability
  (`DRAGGED_OUT`), not as a SEAMS entry.
- **⌘K palette body** (`CommandPalette.tsx`, with `lib/fuzzy.ts` and
  `openerCapture.ts`). App mounts `CommandPaletteGate.tsx`; the shortcut and
  the `cmdkOpen` flag were already eager. Once loaded the palette stays
  mounted while closed, as before.
- **Appearance dropdown body** (`components/Shell/AppearancePanel.tsx`, split
  out verbatim). The gear button, open flag, outside-click and Escape surface
  stay in `AppearanceMenu.tsx`, because the title bar is visible from first
  paint.

#### The slice-5 ruling, re-argued

Slice 5 banked the palette seam because it spent a chunk fetch on the first
⌘K of a session, and slice 4 flagged the right-click menu as the same
latency class. The warm-up removes that cost. Each body is fetched from a
mount effect of its host, the timing `MenuBar` already uses for its menu
model (and `main.tsx` uses, two seconds later, for Save): `MenuBar` warms
the context menu, the gate warms the palette, `AppearanceMenu` warms its
panel. So a first open after first paint renders from the module cache on
its own frame, the way the eager import did. Only an open in the few
milliseconds before that fetch lands waits for it. Nothing on screen at first
paint changes, which is what the `PlotLegend` ruling protects.

In a real browser (headless Chromium against `qz --no-browser`, built tree):
the File menu, ⌘K with a query and Enter, the Appearance dropdown with a
theme switch, a legend entry's right-click menu, the toolbar's Options and
drawing-tool flyouts and the plot canvas's right-click menu all opened, with
no console error or warning.

#### Load failure

A body whose chunk will not load closes its surface (the host's `onClose`,
`setCmdk(false)`, or the dropdown's own flag) and shows a danger toast. The
next open tries again. Nothing throws during render, so no error boundary is
involved. `onDemandMenus.loadFail.test.tsx` pins all three.

#### Guards and tests

- `architecture.test.ts`: SEAMS entries for the palette and the Appearance
  panel; `DRAGGED_OUT` entries for the context-menu body, its three helpers,
  `lib/fuzzy.ts` and `openerCapture.ts`.
- `onDemandMenus.test.tsx`: cold opens. The menu appears whole, Escape still
  returns focus to the opener, a ⌘K before the palette has loaded opens it,
  and a reopen once loaded needs no wait.
- Suites that open a menu from a startup host and query it synchronously
  (PlotToolbar, PlotToolbar overflow, PlotLegend keyboard, PlotWindowFrame,
  the render half of the accessible-names ratchet) warm the body in a
  `beforeAll`, as the app does when the menu bar mounts. `AppearanceMenu`'s
  suite and the accessible-names check of the opened dropdown now wait for the
  panel. Without that wait the accessible-names check would have passed on the
  bare gear button.

#### Candidates still not taken

Slice 25's list is unchanged: the `lib/figuredoc.ts` `.dwk` sanitizer and the
other lazy-only declarations (~4.3 kB), and the async store actions whose
bodies are still eager (`duplicateDataset`, `createDerivedWorksheet`,
`pasteDataFromClipboard`, `previewSeparateWorksheets`, ~3.5 kB). Smaller
on-demand bodies also remain: `components/windows/windowMenu.ts` (~1.2 kB,
the plot-window menu's item registry) and `restoreFromTrash`.

**Pin:** lowered to `measured + 6,000`, the slice-24/25 form, for the same
queued wave of feature branches. When the wave has merged, lower it to
`measured + 1,024`.

### Slice 27 — tool plugins on demand, the turn's overlay half, the `.dwk` sanitizer, pin ratcheted DOWN — **DONE (2026-11-14)**

**Measured net eager delta −10,809 B — pin LOWERED 822,111 → 816,042 B**

The Origin sprint (#648–#650) spent slice 26's banked 6,000 B down to
1,260 B. The brief: at least 8 kB (target 10+) from code that does not run
at startup, behaviour identical, warmed where a first interaction would
otherwise wait. Exact bytes, `npm ci`, `node_modules/.vite` wiped,
`npx tsc -b --force`, `npm run build`; rows are cumulative:

| tree | eager B | delta |
|---|---:|---:|
| `6c449bcc` (parent, main after #650) | 820,851 | — |
| + the tool-dock plugins → `lib/uplotToolPlugins.ts` | 812,626 | **−8,225** |
| + the overlay half of horizontal bars → `lib/uplotTurn.ts` | 811,088 | **−1,538** |
| + the `.dwk` figure-doc sanitizer → `lib/figuredocSanitize.ts` | 810,042 | **−1,046** |
| this slice | 810,042 | **−10,809** |

#### How it was found

The slice-26 method: a throwaway vite plugin wrote each module's
`getModuleInfo().importedIds`, the sourcemap profile
(`scripts/profile-eager-bundle.mjs`) gave each eager module's bytes, and for
every eager module the bytes that become unreachable from `main.tsx` without
it were summed. The brief named the Origin-sprint additions as likely
candidates; on this tree almost all of them were already lazy (the
fidelity and worksheet-loss UI, Set As, the matrix-export preference, the
fit-model catalog, the Library unrecovered-graphs section all sit in panel
or row chunks). Of the new code only `lib/uplotOrient.ts` (2,437 B) was in
the startup chunk. The largest subtrees that run only after a click were
the plot's tool-dock plugins: `lib/uplotTools.ts` 4,817 B with
`lib/regionStats.ts` 760 B, and `lib/uplotRegionTools.ts` 3,448 B with
`lib/peakwidth.ts` 718 B and `lib/integrate.ts` 435 B.

#### The three moves

- **Tool-dock plugins.** `panPlugin`, `readoutPlugin` (the cursor tool),
  `measurePlugin` and `statsPlugin` moved verbatim from `lib/uplotTools.ts`
  to `lib/uplotPointerTools.ts`; `lib/uplotTools.ts` keeps wheel zoom, the
  view bounds and the view history every plot uses, and now exports the
  scale setter pan shares with wheel zoom. `lib/uplotToolPlugins.ts` gathers
  them with `lib/uplotRegionTools.ts` (integrate, FWHM) as one chunk,
  loaded through a third getter seam in `lib/axisExtrasHook.ts`
  (`toolPlugins()` / `loadToolPlugins()`), the shape the qfit gadget frame
  has used since the figures audit. `buildOpts` pushes none of them while
  the getter is null. A plot whose tool needs the chunk, or that draws an
  integral / FWHM result, loads it and rebuilds when it lands
  (`Stage/useLazyPlotParts.ts`, `needsToolPlugins`; the multi-panel stage
  goes through the same hook). **Warm-up:** `PlotToolbar` starts the load
  from a mount effect, so a first tool pick after first paint builds with
  the plugin already in the module cache. A failed warm-up is silent; the
  pick that needs the chunk retries it. The pointer and zoom tools, the
  default, never needed any of these.
- **The overlay half of horizontal bars.** `turnedFrame`, `uprightView`,
  its canvas context and the draw-hook wrapper moved verbatim to
  `lib/uplotTurn.ts`; the wrapper is `turnPlugins` there. What makes the
  plot itself turn stays eager: `orientAxes` (the scale orientation and axis
  sides, which `BAR_PATHS` reads), `orientArgs`, `hasHorizontalBars` and the
  toolbar's `TURNED_TOOLS` note. `lib/uplotOrient.ts` starts the import when
  it loads, the `lib/regionDecorLoader.ts` shape, and `orientPlugins` returns
  the plugins unchanged until it lands. A turned plot built before that
  (bars and axes already turned, overlays still upright) rebuilds once it
  settles: `plotDecorNeeds` takes the series styles and sets `turned`. The
  plot itself waits for its data from the backend, so in practice the chunk
  has landed before any plot is built.
- **The `.dwk` figure-doc sanitizer** (`sanitizeFigureDocs` and its two
  helpers) moved verbatim to `lib/figuredocSanitize.ts`. Only
  `lib/workspace.ts`, the lazy workspace read, calls it. Slice 25 listed it
  at 1,046 B and asked for a re-measure once the chunk-boundary tax was
  gone; the measured saving is exactly that.

In a real browser (headless Chromium against `qz --no-browser`, built tree):
the tool chunk was fetched after first paint and before any tool was
picked, and the turn's chunk at startup. Pan moved the view, the data
cursor, measure and region-stats readouts appeared, integrate and FWHM
committed their results, and a CSV plot whose series were then set to
horizontal bars turned on its side with the integral band and FWHM marker
drawn turned and the pointer-driven tools disabled. No console error or
warning.

#### Guards and tests

- `architecture.test.ts`: SEAMS entries for `lib/uplotToolPlugins.ts`
  (loader `lib/axisExtrasHook.ts`) and `lib/uplotTurn.ts` (loader
  `lib/uplotOrient.ts`); `DRAGGED_OUT` entries for
  `lib/uplotPointerTools.ts`, `lib/uplotRegionTools.ts`,
  `lib/regionStats.ts`, `lib/peakwidth.ts`, `lib/integrate.ts` and
  `lib/figuredocSanitize.ts`. `lib/uplotOpts.ts`'s line pin went DOWN
  1269 → 1262.
- `Stage/lazyToolPluginsTurn.race.test.tsx` forces both races
  (`docs/testing.md`): each chunk is held behind a gate, a plot in a plugin
  tool (or with a region result, or turned) asks for exactly one rebuild when
  its chunk lands, and a zoom / upright plot asks for none.
- `PlotToolbar.test.tsx`: mounting the toolbar loads the tool plugins.
- `uplotOpts.test.ts`: pan and cursor build without their plugin before the
  chunk lands, with it after. The suites that drive a tool plugin through
  `buildOpts` (`navGestureScales`, `readoutWaterfall`, `xReversed`) load the
  chunk in `beforeAll`, as the mounted toolbar does in the app;
  `uplotOrient.overlays.test.ts` awaits `orientTurnSettled` next to
  `regionDecorSettled`.

#### Candidates still not taken

Slice 25's list, less the sanitizer: the other lazy-only declarations
(`lib/categorical.ts`, `lib/nonFiniteCells.ts`, `lib/smartfolders.ts`,
`Button`, `nodeIcons`, `finitePairs`, `rowstate`, ~3.3 kB) and the async store
actions whose bodies are still eager (~3.5 kB). Larger subtrees this ranking
found that only run after an interaction but need more than a move:
`lib/uplotShapes.ts` with `lib/shapeHit.ts` (9,054 B; the shapes are drawn
on first paint when a plot has any, so it would be a startup chunk like the
turn), the plot-window drag/resize gesture
(`components/windows/usePlotWindowGesture.ts` with `lib/windowSnap.ts`,
3,933 B; a hook, so its handlers would need splitting from its state), and
the command registry's description and keyword strings (most of the
~38 kB the five `commands/*Commands.ts` modules weigh; the menus use the
descriptions only as item titles, and the palette and Help that search them
are lazy now, but moving them apart from their commands is a design change,
not a diet slice).

**Pin:** lowered to `measured + 6,000`, the slice-24/25/26 form, for the same
queued wave of feature branches. When the wave has merged, lower it to
`measured + 1,024`.

### Slice 28 — the Duplicate body behind one async seam — **DONE (2026-11-15)**

**Measured net eager delta -1,156 B — pin unchanged (816,042 B), 540 B headroom**

The overlay-binding branch measured 816,658 B, 616 B over the pin: about
1.0 kB of that is `lib/overlayPlacement.ts`, which the canvas render path
(`Stage/usePerSeriesX.ts`) reads on every plot build, so it stays eager. The
offset came from the "already-async store actions whose bodies are still
eager" list in slice 25's candidates.

- **`duplicateDataset`** (`store/datasetListEdits.ts`) now awaits
  `resolveDataset`, then `import("./duplicateDatasetRun")` and runs the clone
  builder and per-dataset view reset there, moved verbatim. Callers are the
  Library row menu, the dataset context action and the "Duplicate active
  dataset" command, all user gestures that already `await`/`void` a promise;
  no clipboard or file-picker activation is involved and the signature is
  unchanged. A chunk that will not load reports a status line and a danger
  toast ("Duplicate failed to load: ...") and mutates nothing, the slice-17
  contract. `architecture.test.ts` has a SEAMS entry for the module; its
  imports are all shared with eager modules, so no DRAGGED_OUT entries.

Exact bytes (`npm ci`, `.vite` wiped, `tsc -b --force`, `npm run build`):
816,658 before, 815,502 after (-1,156).

#### Candidates still not taken

`createDerivedWorksheet` 1,081 B and `pasteDataFromClipboard` 763 B (slice 25
list), unchanged.

### Slice 29 — the core commands' help copy on demand, pin UNMOVED — **DONE (2026-11-15)**

**Measured net eager delta −13,021 B — pin unchanged at 816,042 B**

Exact bytes, `npm ci`, `node_modules/.vite` wiped, `npx tsc -b --force`,
`npm run build` (entry chunk + Rolldown runtime):

| tree | eager B | delta |
|---|---:|---:|
| `964352e5` (parent) | 815,231 | — |
| this slice | 802,210 | **−13,021** |

#### How it was found

The slice-26/27 method (a throwaway plugin dumping `getModuleInfo()`
import edges, the sourcemap profile, bytes each eager module alone keeps
reachable) found no remaining click-only subtree worth a seam: what is left
either runs at startup or is a synchronous store action. The largest
startup-unused bytes were the string fields slice 27 named: the 115 core
commands (File, View/Edit/Help, Data, Plot, Insert) carried ~12.4 kB of
`description` and `keywords` text in `commands/*Commands.ts`.

#### The move

Only three surfaces read that copy: the menus' item tooltips (the menu
model, `appMenuModel.ts`, is lazy), the ⌘K palette (lazy since slice 26)
and Help (lazy). The copy moved verbatim (by a TypeScript-AST codemod,
checked string-for-string) into `commands/commandDocs.ts`, keyed by command
id. `buildAppActions` (`appCommands.ts`, the full list App already loads in
a mount effect to add the Analyze group) merges it back with
`withCommandDocs`, so the list the menus, palette and Help read once it lands
is the same as before: dumped before and after, the full list is identical
field for field (key order aside), and the core list differs only by the
missing copy. `buildCoreActions`, the list App paints with, has none.

The one observable difference is the window between first paint and the
full list's arrival (the same mount-effect fetch that already brings the
whole Analyze menu): a menu opened inside it shows core items without a
tooltip, and a palette query inside it matches labels but not keywords.
Both surfaces are themselves lazy chunks fetched in the same window. If the
full-list chunk fails to load, the existing "Could not load the Analyze
commands" toast fires and core tooltips stay absent along with Analyze.

#### Guards and tests

- `architecture.test.ts`: `DRAGGED_OUT` entry for `commands/commandDocs.ts`.
- `commands/commandDocs.test.ts`: exactly one entry per core command and
  none without one; no core command still carries its own description or
  keywords (one home for the copy); the full list carries every entry; the
  merge keeps other fields and ignores `Object.prototype` names.
- The suites that pinned copy through a per-domain builder
  (`dataCommands.statsText`, `figureBuilderCommand`, `fileCommands`) read it
  through `withCommandDocs`, as the app does. `helpContent.test.ts` and
  `tooltipSentenceAudit.test.ts` (which scans `commands/` sources) cover the
  table unchanged.

#### Candidates still not taken

Slice 27's list less this one: the other lazy-only declarations (~3.3 kB),
the async store actions' bodies (~3.5 kB), `uplotShapes`+`shapeHit`, the
plot-window gesture, and the published-command copy of
`useWindowCommands.ts` (same shape as this slice, smaller).

### Slice 30 — four async seams and the plot-object menus, pin UNMOVED — **DONE (2026-11-15)**

**Measured net eager delta −6,183 B — pin unchanged at 816,042 B**

Several pending branches together add roughly +5 to +6 kB eager, which would
have left main within a few hundred bytes of the pin. Exact bytes, `npm ci`,
`node_modules/.vite` wiped, `npx tsc -b --force`, `npm run build` (entry
chunk + Rolldown runtime); per-step rows are plain `vite build`s on the way,
cumulative:

| tree | eager B | delta |
|---|---:|---:|
| `6c454b3c` (parent, main after #707) | 809,593 | — |
| + Create derived worksheet body -> `store/derivedWorksheetCreate.ts` | 808,557 | −1,036 |
| + Paste data parse half -> `store/pasteDataRun.ts`, Append project commit -> `store/appendWorkspaceRun.ts` | 807,449 | −1,108 |
| + `.dwk` parse entry point behind `import()` (`lib/parseWorkspaceFile.ts`) | 806,889 | −560 |
| + plot-object menus -> `components/Stage/objectMenus.tsx` | 802,784 | −4,105 |
| (tidy-up: lint fixes, `recentProjectReopen` import) | 802,703 | −81 |
| merged with main `c40ed030` (#712; main itself also measures 809,593) | 802,703 | 0 |
| + review round: queued-gesture cancel, mini-toolbar subscription (L-1, L-2) | 803,410 | +707 |
| this slice, as landed | 803,410 | **−6,183** |

#### How it was found

The slice-26/27 method: a throwaway vite plugin dumping each module's
`getModuleInfo().importedIds`, the sourcemap profile
(`scripts/profile-eager-bundle.mjs`), and for every eager module the bytes
that become unreachable from `main.tsx` without it. Two more scans (not
committed): every `async` function body in an eager module, and every
eager-module export no eager module imports. The halves scan found only
scattered few-hundred-byte declarations, most of them also used inside
their own module. The async scan gave the three store actions. The
dominator ranking gave the object-menu family: `annotationShapeActions.ts`
2,033 B, `SelectionMiniToolbar.tsx` 966 B and the menu bodies of
`useShapeEdit.ts` / `useAnnotationEdit.ts`, none of which can run before a
plot has an annotation or a shape.

#### The moves

- **Create derived worksheet** (`store/derivedWorksheets.ts`): the action
  awaits `import("./derivedWorksheetCreate")` and runs the body there,
  moved verbatim (`summarizePipeline` with it). Every caller already awaits
  the promise. A chunk that will not load reports a status line and a danger
  toast ("Create derived worksheet failed to load: …"), returns null and
  creates nothing: the slice-17/28 contract.
- **Paste data** (`store/dataIntake.ts`): the clipboard read, its refusal
  and the empty check stay in the action, in the gesture's own task (a
  clipboard read can need user activation). The guess/parse/commit half,
  with its `pasted data N` counter, loads after the read
  (`store/pasteDataRun.ts`). A load failure says "Paste failed to load: … —
  nothing was added".
- **Append project** (`store/workspaceHydration.ts`): `runAppendWorkspace`
  already loaded the merge engine through `runLazy` before recording
  history; it now loads `store/appendWorkspaceRun.ts` instead, which imports
  the merge engine and holds the commit verbatim. The empty-project refusal
  stays eager. A load failure is `runLazy`'s toast and a rejected promise,
  and the project and undo stack are untouched, as before.
  (`adoptFitModels` is exported for it.)
- **The `.dwk` parse entry point** (`lib/parseWorkspaceFile.ts`, with its
  Worker URL): the Open/Append command loads it inside the same `withOp`
  once a file is picked; the picker still opens in the click's own task.
  `currentViewport` moved to `lib/currentViewport.ts` so the viewport is
  still read at pick time; `parseWorkspaceFile.ts` re-exports it. A load
  failure lands in the existing "open failed: …" status.
- **Plot-object menus.** `components/Stage/objectMenus.tsx` holds the
  annotation and shape right-click menu builders (the hooks' former
  `openMenu` bodies, verbatim), the selection mini-toolbar's strip, and
  re-exports the two dialog helpers; it is the only eager-side importer of
  `annotationShapeActions.ts`, now lazy. `objectMenusLoader.ts` is the
  `lib/axisExtrasHook.ts` getter shape: once loaded, a right-click, a label
  double-click or a text-box placement runs on the gesture's own frame, as
  the eager import did. **Warm-up:** `useAnnotationEdit` / `useShapeEdit`
  start the load as soon as their canvas bridge exists (pointer tool and at
  least one annotation / shape), and `useShapeDraw` as soon as the text-box
  tool is armed; nothing in this family can run before then, so a plot
  without objects never fetches it. A gesture that finds the module unloaded
  is queued, and only the newest queued gesture runs. Review round (same
  day, finding L-1): it is dropped if the user moves on before the chunk
  lands (a pointerdown anywhere, Escape, the menu's close, or leaving the
  pointer tool), where it used to pop up late at the old position. A placed
  text box is the exception to the tool check, since its own commit flips
  the tool to pointer. A failed load shows "Could not load the object menu:
  …" for a gesture still current and opens nothing, and nothing is cached,
  so the next gesture retries. The mini-toolbar shows nothing until the
  module is in (a failed warm-up is silent); it subscribes to the loader,
  so a later load by any caller, or a load it starts for a newly selected
  object, shows the strip without a deselect (finding L-2).

In a real browser (headless Chromium against `qz --no-browser`, built tree,
real backend): none of the five chunks was fetched at startup. Paste data
read a real clipboard and parsed through the backend; Create derived
worksheet ran the real corrections API; the object-menu chunk was NOT fetched
with a plotted dataset and no objects, and WAS fetched as soon as an
annotation existed; the annotation's right-click menu (with Frame), the
selection mini-toolbar and the double-click text editor all opened and
committed; Append workspace through the File picker loaded the parse and
append chunks and appended. No console error; the one warning is Chromium's
existing canvas `getImageData` readback note. The e2e `@core` set (87 tests)
and the annotation/shape, quick-figure, multi-panel and mouse-editing
journeys passed against the same build.

#### Guards and tests

- `architecture.test.ts`: SEAMS entries for `store/derivedWorksheetCreate.ts`,
  `store/pasteDataRun.ts`, `store/appendWorkspaceRun.ts`,
  `lib/parseWorkspaceFile.ts` and `components/Stage/objectMenus.tsx`; a
  `DRAGGED_OUT` entry for `components/Stage/annotationShapeActions.ts`.
  `commands/recentProjectReopen.ts` now imports `currentViewport` from its
  own module.
- `store/slice30Seams.lazyFail.test.ts`: each of the three store bodies
  failing to load is reported and changes nothing (paste still reads the
  clipboard first). `lib/parseWorkspaceFile.lazyFail.test.ts`: the parse
  chunk failing lands in "open failed: …" and clears the busy op, and the
  next open loads the parser and opens.
- `components/Stage/objectMenus.lazy.test.tsx`: a right-click whose chunk
  fails toasts and opens nothing, then a retry opens the menu; an annotation
  menu and the mini-toolbar strip appear once loaded.
- `components/Stage/objectMenus.cold.test.tsx` (review round, finding L-3):
  a fresh module graph per test with the chunk held behind a gate, so each
  race is forced. No objects means no fetch, and the first annotation
  starts one. A queued right-click opens once the chunk lands, and only the
  newest queued gesture runs. A pointerdown, Escape, `closeMenu` or leaving
  the pointer tool drops a queued menu. A double-click edit and a placed
  text box run once it lands, and a text box whose chunk fails toasts and
  creates nothing. After a failed load the strip appears on a new selection
  or on any other caller's load. Removing the gesture check or the loader's
  notification turns five of these red.
- The suites that open an object menu and read it synchronously
  (`useAnnotationEdit`, `useShapeEdit`, `useShapeDraw`,
  `SelectionMiniToolbar`) load the module in `beforeAll`, as the warm-up
  does in the app.

#### Candidates still not taken

Slice 29's list less the paste/derived-worksheet bodies: the scattered
lazy-only declarations (~3 kB, mostly also used inside their own module),
`uplotShapes`+`shapeHit`, the plot-window gesture, the published commands'
copy (`useWindowCommands.ts` and four `commands/*Commands.ts`, ~1 kB), and
`useAxisLabelEdit.ts`'s menu (923 B, the same shape as this slice's object
menus). Sync store actions whose bodies only lazy panels call
(`createQuickFigureFromMapping`, `commitSeparateWorksheets`, the figure
lifecycle) would need their signatures made async first.

**Pin:** unmoved, as in slices 28-29: the reclaimed bytes are headroom for
the queued branches, not a lock-in.

### Slice 31 — the panel family loads after mount, pin UNMOVED — **DONE (2026-11-16)**

**Measured net eager delta −19,082 B — pin unchanged at 816,042 B**

Main sat 2,359 B under the pin with roughly +2.5 kB of pending lanes queued.
Exact bytes, `npm ci`, `node_modules/.vite` wiped, `npx tsc -b --force`,
`npm run build` (entry chunk + Rolldown runtime):

| tree | eager B | delta |
|---|---:|---:|
| `b3da5769` (parent, main after #722) | 813,683 | — |
| + flag-gated panels and dialogs -> `AppOverlayPanels.tsx`, loaded after mount (first cut) | 794,394 | −19,289 |
| + review round: retry on the next gesture via `useRegionLoaded(…, attempt)` | 794,601 | +207 |
| this slice | 794,601 | **−19,082** |

The new after-mount chunk `AppOverlayPanels-*.js` is 24,617 B.

#### How it was found

The slice-30 method (graph dump plugin, sourcemap profile, bytes each eager
module alone keeps reachable). `AppOverlays.tsx` ranked first among modules
that render nothing at first paint: 13,590 B of its own and 17,723 B
dominated. Its own bytes were the ~60 `lazyPanel()` declarations (each a
`__vitePreload` call with its dependency index list) and their open-flag
selectors. The saving is larger than the profile's figure because the entry
chunk's `__vite__mapDeps` table, which no sourcemap segment covers, no longer
lists the panel chunks' files.

#### The move

- `AppOverlays.tsx` was renamed to `AppOverlayPanels.tsx` (history follows
  it) and its render split into three parts (the dialogs before
  TooltipLayer, WhatIsThis, and the rest), with the selectors and the
  keep-mounted state of each part in its own component. Mount lines and
  `lazyPanel()` calls are byte-identical.
- The new `AppOverlays.tsx` is the eager shell App already mounts: ParamDialog
  and ConfirmDialog (promise APIs eager code awaits), Toaster, TooltipLayer,
  InteractionHints (its listener and the first-run card) and the SQLite
  dialog's open listener. It fetches the panel module from a mount effect and
  renders the three parts around its own overlays in the original DOM order,
  Param/Confirm/Toaster still last (R12).
- A flag set before the chunk lands is read when it does. The shell loads
  through `useRegionLoaded`, so the commit is `flushSync`ed (BUG-031); the
  hook gained an optional `attempt` argument so an always-wanted region can
  load again. A failed load shows a danger toast (at most one per 10 s), and
  the next pointer or key press anywhere loads again, so the gesture that
  opens a panel is also the one that retries. Nothing else depends on the
  chunk.
- Trade-off: a panel opened before the chunk lands (the first milliseconds
  after mount, or a startup recovery prompt) waits for two fetches in a row,
  the panels module and then its own chunk.

#### Guards and tests

- SEAMS entry `/AppOverlayPanels.tsx` <- `/AppOverlays.tsx`.
- `AppOverlays.panelsLoad.test.tsx` forces both races behind a gated mock:
  a failed load toasts, a key press reloads, and a panel opened while the
  retried load is in flight mounts once it lands (red with the retry made a
  no-op, and with the gesture listener removed). A source-order test pins
  the three parts' positions and Param/Confirm/Toaster last.
- The raw-source mount assertions (Split, Text formatting, Help, Reductions,
  aux-figure, upload-cache) read `AppOverlayPanels.tsx`.

**Pin:** unmoved, as in slices 28-30: the reclaimed bytes are headroom for
the queued branches, not a lock-in.

### Slice 32 — cell-edit bodies, annotation geometry and thirteen lazy-only halves, pin UNMOVED — **DONE (2026-11-23)**

**Measured net eager delta −15,516 B — pin unchanged at 816,042 B**

Owner decision 2026-11-23: free headroom by lazy-splitting, do not raise the
budget, and do not lower the pin in this lane (the headroom is for the next
features). Main `0eb50dd1` measured 815,907 B, 135 B under the pin. Exact bytes,
`npm ci`, `node_modules/.vite` wiped, `npx tsc -b --force`, `npm run build`
(entry chunk + Rolldown runtime). The per-step rows are plain `vite build`s on
the way, in the budget script's kB (1,024 B), cumulative:

| tree | eager kB | delta kB |
|---|---:|---:|
| `0eb50dd1` (parent) | 796.8 | — |
| + cell-edit bodies -> `store/cellEditRun.ts` behind `store/lazyActions.ts` | 791.0 | −5.8 |
| + annotation geometry -> `lib/annotationGeometry.ts` (took `lib/richtextCanvas.ts` with it) | 787.2 | −3.8 |
| + Plot-menu export opener, plot readout chips, collapsed-workbook rename/move | 783.9 | −3.3 |
| + `lib/apiLazy.ts`, `lib/autosaveGenerationRules.ts`, `lib/nonFiniteCellsStruct.ts` | 782.7 | −1.2 |
| + `lib/errorRolesSanitize.ts`, `lib/colorscatterPaint.ts` | 782.3 | −0.4 |
| + `lib/lockStateOps.ts`, `lib/macroScript.ts`, `ButtonSelect.tsx`, `payloadToTSV` | 782.1 | −0.2 |
| + `store/commandsRun.ts`, `lib/desktopPathBridge.ts`, `lib/groupingFamilies.ts` | 781.6 | −0.5 |
| this slice, as landed (review fixes: fail-closed refusal, readouts load-failure report) | 782.0 | **−14.8** |

#### How it was found

The slice-30 method again: the sourcemap profile of a `--sourcemap` build, then
two scans that were not committed. A dominator walk over the static import
graph (for every import edge, the bytes that stop being reachable from
`main.tsx` if it goes) ranked the store slices and components. A declaration
scan then listed, per eager module, the top-level declarations no eager module
reaches: the exports only lazy chunks import, plus the helpers only those call.
A lazy chunk's import keeps such a name in the entry chunk, so the only way to
free it is to move it. That scan produced the halves below.

#### The moves

- **Cell edit** (`store/cellEdit.ts`, 8.7 kB with what only it reached). The
  five actions (`setCellValue`, `setCellBlock`, `insertRows`, `deleteRows`,
  `setCategoricalCell`) are called only from the lazy worksheet and the store
  helpers it alone reaches (`worksheetGrow`, `worksheetFill`, `moveRows`,
  `setColumnValuesRun`); no eager module names one outside a comment. The
  bodies moved verbatim to `store/cellEditRun.ts`; `store/cellEdit.ts` keeps one
  proxy per action (`store/lazyActions.ts`). Once the bodies are in, a proxy is a
  plain synchronous call returning the body's value. `WorksheetPane.tsx` awaits
  `warmCellEdit()` at its top level, so the worksheet chunk finishes loading
  only once they are in and the grid never takes an edit before them. A call
  that still beats the FIRST load (none in the app) waits for it and runs in call
  order. A chunk that will not load says "Worksheet editing failed to load.
  Reload to try again." (status line + danger toast, once) and drops the waiting
  calls. From then on the slice FAILS CLOSED (review fix, 2026-11-23): a cold call
  is refused ("... nothing was changed ..." once per failure episode, never
  queued, so it can never apply later and break the synchronous callers in
  `setColumnValuesRun`, `worksheetGrow`, `worksheetFill`, `moveRows`) and kicks a
  background reload that only warms; once it lands the actions are synchronous
  again. Final measured eager 800,746 B (781.98 kB, +0.4 kB for the refusal path). Slice 18 had ruled this slice out as
  "synchronous actions with synchronous callers"; the callers are all behind the
  worksheet chunk, which is what the top-level await relies on.
- **Annotation geometry** (`lib/uplotOverlays.ts`). Where an annotation's dot and
  label land, the page/data anchor conversions, the font helpers and the
  text-box frame defaults moved to `lib/annotationGeometry.ts`, imported by path
  by `lib/uplotAnnotations.ts` and `lib/uplotShapes.ts`. `clampAnnotationSize`
  stays (the store clamps with it). `lib/richtextCanvas.ts` had no other eager
  importer and went with it. The `lib/uplotOverlays.ts` size pin is removed (the
  file fell under 500 lines).
- **Plot menu export opener.** "Publication preview…", "Export figure…" and the
  quick dialog load `lib/exportFigureView.ts` on the first pick, with the
  `runLazy` + `.then(act, onLoadFailure)` shape. `figureBuilderCommand.test.ts`
  loads it up front and lets one macrotask pass after a run.
- **Plot readout chips** (`components/Stage/PlotReadouts.tsx`). They draw nothing
  until a tool or a hover gives them something. `PlotStageOverlays` loads the
  chunk through `useRegionLoaded` as soon as it mounts, so the first hover finds
  it in; a plot that cannot load it simply shows no chips.
- **Thirteen lazy-only halves**, each re-exported from its parent with `export *`
  so no importer changed (the slice-15 shape, and the `REEXPORTED_LAZY_HALVES`
  guard now accepts a `.tsx` half): `store/collapsedWorkbookMoves.ts`,
  `lib/apiLazy.ts`, `lib/autosaveGenerationRules.ts`,
  `lib/nonFiniteCellsStruct.ts`, `lib/errorRolesSanitize.ts`,
  `lib/colorscatterPaint.ts`, `lib/lockStateOps.ts`, `lib/macroScript.ts`,
  `components/primitives/ButtonSelect.tsx`, `lib/clipboardExtras.ts` (gained
  `payloadToTSV`), `lib/desktopPathBridge.ts`, `store/commandsRun.ts`,
  `lib/groupingFamilies.ts`.

#### Guards and tests

- `architecture.test.ts`: SEAMS entries for `store/cellEditRun.ts` and
  `components/Stage/PlotReadouts.tsx`; `DRAGGED_OUT` entries for
  `lib/annotationGeometry.ts`, `lib/richtextCanvas.ts` and
  `lib/exportFigureView.ts`; twelve new `REEXPORTED_LAZY_HALVES` rows; the
  `/store/cellEdit.ts` entry in the `.excludedRows` allow list became
  `/store/cellEditRun.ts`; a new guard that no eagerly reachable module has a
  top-level `await` (the worksheet's one would hold the entry behind its fetch
  if the pane ever became eager).
- `test/setup.ts` warms every lazy slice before each file
  (`warmAllLazyActions`), after the file's own imports and mocks are in place, so
  the many specs that call a cell-edit action read its effect synchronously.
- `store/lazyActions.test.ts` forces each race behind a gated promise: calls made
  before the load run in order once it lands; a warm call is synchronous and
  returns the body's value; a failed load is reported once, drops every waiting
  call and retries on the next; a reset makes the next call cold.
  `store/cellEdit.cold.test.ts` does the same through the real store, including
  the failure report.

#### Candidates considered and not taken

- **Workbook Copy / Paste / Duplicate** (`store/workbookTransfer.ts`): Copy must
  start its clipboard write in the click's own task, which is why its header
  already splits it as it is. `openWorkspaceCommand` is the same for the picker.
- **Actions whose callers use the return value** (`figureLifecycle`'s begin /
  apply / open, `pageDocuments`, `quickPlotAction`, `quickFigureCreate`): a cold
  proxy returns a Promise, which a caller testing the boolean would read as true.
  They would need their signatures made async first.
- **`lib/rowstate.ts`'s unused halves**: the architecture guard allowlists only
  that file to read `excludedRows`, so the half would need its own allow entry.
- **`store/windowHydration.ts`'s staged-restore half**: it shares the animation
  frame handle with the eager `forceHydrate` and `pruneHydration`.
- **`Toaster`, `ConnectionBanner`**: on screen from first paint, or the one
  surface that must work when chunks cannot load.
- The remaining lazy-only declarations (~10 kB of source, mostly 100-300 B each).

**Pin:** unmoved, as in slices 28-31, by the owner's call: the reclaimed bytes are
headroom for the queued branches, not a lock-in. The floor check
(`EAGER_JS_BUDGET - SLACK`) is 776,042 B, so this slice is nowhere near it.

### Slice 33 — hook-command help copy, legacy labels and five bodies, pin UNMOVED — **DONE (2026-11-25)**

**Measured net eager delta -4.8 kB (796.7 kB -> 791.9 kB as `check-bundle-size.mjs` prints, `npm ci`-fresh) - budget UNMOVED**

Built with `npm run build` and read from the script's own printout; no pin edit.

| step | eager kB | delta |
|---|---:|---:|
| parent (`38f935d2`) | 796.7 | |
| hook commands' description/keywords -> `commands/hookCommandDocs.ts`; `LEGACY_LABELS` applied there too (`mergeSearchable`, used by the palette and Help; the menu model merges the docs itself) | 793.8 | -2.9 |
| Load sample, Clear autosave and the three open/append-workspace confirm bodies -> `commands/fileCommandsLazy.ts` | 793.2 | -0.6 |
| `commitGadgetFft` body -> `store/gadgetRun.ts` (runner already loaded whenever a preview exists; cold path loads it) | 791.9 | -1.3 |

Also moved: the Copy diagnostics body (`commands/copyDiagnostics.ts`).

**Rejected, because a guard pins the shape:** dropping the core File/UI/Data/Plot lists from the first-paint
list (about 20 kB). `architecture.test.ts` anchors `appCommandsCore.ts` and its four registries as eagerly
reachable, and `EmptyProjectStage` reads the File list at first paint.

### Slice 34 — command bodies, the desktop open branch and 29 lazy-only halves, pin UNMOVED — **DONE (2026-11-25)**

**Measured net eager delta -4,350 B (816,012 B -> 811,662 B; 796.9 kB -> 792.6 kB as `check-bundle-size.mjs` prints, `npm ci`-fresh) - budget UNMOVED**

Lane `bundle-trim`, parent `a2e2a8e2` (main at 796.9 kB, 0.0 kB under the pin). `npm ci`, then `vite build`; exact bytes are
the entry chunk plus the Rolldown runtime. The pin is untouched (the script's floor is 40 kB under it).

| step (cumulative) | eager B | delta B |
|---|---:|---:|
| parent | 816,012 | |
| `rowSidecars`, `desktopBridge` halves | 815,653 | -359 |
| + `nodeIcons`, `rederived`, `format`, `axisDivideLabel`, `measure`, `axisFormat` halves | 814,245 | -1,767 |
| + `projectLockPaths`, `committedOutputGraph`, `figureDocument`, `plotDecimate` halves | 813,901 | -2,111 |
| + `windowHydration` staged-restore half | 813,673 | -2,339 |
| + `windowSnap`, `api/http`, `types`, `pointLabels`, `smartfolders`, `composition`, `originTextColumnCells`, `plotGroupSplit`, `uplotErrorRange`, `api` halves | 813,143 | -2,869 |
| + Waterfall / Recipe library / Plot in new window / Add demo bodies behind `runLazy`, `toasts` half | 812,019 | -3,993 |
| + `mapdata`, `uplotXRange`, `sessionMarker`, `plotsnapshot` halves | 811,898 | -4,114 |
| + `api/datasetCache`, `recipeFidelity` halves | 811,750 | -4,262 |
| Add demo body put back (the empty-project card's Demo button is a first-paint control, see below) | 811,985 | -4,027 |
| + desktop branch of Open / Append workspace -> `lib/openWorkspaceNative.ts` (this slice, as landed) | 811,662 | **-4,350** |

#### How it was found

The slice-32 method: a `--sourcemap` build and `scripts/profile-eager-bundle.mjs`, then a declaration scan (per
eager module, the top-level declarations no eager module reaches: exports only lazy modules import, plus the helpers
only those call; run with the TypeScript compiler API over `src/`). The scan's source-character counts overstate
the saving about four-fold (types and doc comments are erased), so each candidate was ranked by the minified size of
the declaration built alone with Rolldown. A dominator scan over the static import graph ranked the command modules
by the bytes only they keep eager.

#### The moves

- **Command bodies behind `runLazy`** (the slice-33 shape: `runLazy(label, () => import(...)).then(act, onLoadFailure)`):
  Plot > Waterfall... (`commands/waterfallCommand.ts`, 724 B alone), Plot > Plot in new window (new
  `commands/plotCommandsLazy.ts`, which takes `lib/plotInNewWindow.ts` and `lib/commandTarget.ts` with it),
  and Plot > Recipe library... (`store/recipeManager.ts`). Each stays a plain void `run`, so a first click shows
  the usual busy entry, then acts; a chunk that will not load gets the standard toast.
  `plotCommandsLazy.ts` is a `SEAMS` entry. The other three have lazy importers of their own (the figure dialogs,
  the Inspector reveal hook, the recipe panels), so they are held by `DRAGGED_OUT` (reachability) instead, with
  `lib/plotInNewWindow.ts` and `lib/commandTarget.ts`.
- **Desktop branch of Open / Append workspace** (`lib/openWorkspaceNative.ts`, a `SEAMS` entry): inside the desktop
  app the command already loaded the working-folder store before the native dialog, so that branch now loads as
  one chunk with it, in the same order (working folders, dialog, parse). A browser tab still runs the picker
  fallback synchronously in the click.
- **Put back:** File > Add demo dataset as a lazy body (about 230 B). The empty-project card's Demo button runs that
  command on the first paint of a new project, and `EmptyProjectStage.test.tsx` pins its one-click result, so it
  stays eager.
- **29 new lazy-only halves** (and `lib/rowSidecarsConcat.ts`, which gained `sidecarRowCount` and
  `insertRowIndexes`), each moved verbatim and re-exported from its parent with `export *` (the slice-15
  shape), each a `REEXPORTED_LAZY_HALVES` row: `desktopCapabilitiesBridge`, `nodeIconLabels`, `rederivedChecks`, (`formatStats` dropped at merge: #1029 moved those helpers into the lazy `lib/locale.ts`),
  `axisDivideReserve`, `measureFormat`, `axisFormatInherit`, `projectLockReasons`, `committedOutputIdsOf`,
  `figureDocumentWire`, `plotDecimateBuckets`, `windowHydrationStaged`, `windowSnapResize`, `api/httpExtras`,
  `typesBook`, `pointLabelNames`, `smartFolderMembership`, `compositionSpatial`, `originTextColumnNamesOf`,
  `plotGroupSplitLevels`, `uplotErrorRangeBand`, `apiDemoSample`, `toastsMigration`, `mapdataGate`,
  `uplotXRangeFixed`, `sessionMarkerMark`, `plotsnapshotThaw`, `api/datasetCacheEdits`, `recipeFidelityWhole`.
  Where a moved body read a module-private binding, the binding is now exported (free in the bundle):
  `mapdata` (`gate`, `tooSmall`), `uplotXRange` (`fixedRanges`), `sessionMarker` (`ACTIVE_KEY`),
  `plotsnapshot` (`mapNullish`), `datasetCache` (`handles`, `pending`, `derived`). `windowHydration` keeps the
  animation-frame handle in an exported `drain` object so the staged drain (moved) and `stopDraining` (eager)
  share it; `stopDraining` and `updatePending` are exported for the half.
- `store/toasts.ts` and `store/windowHydration.ts` annotate their store creation `/* @__PURE__ */` (see the rule below).
  The annotation only lets the build drop an UNUSED store; both stores are used, so the output is unchanged.

#### The rule this slice found (it explains why halves silently stay eager)

A re-exported half leaves the entry chunk only if its PARENT module is effect-free, as Rolldown sees it. A parent
with an unannotated top-level call (`create(...)`, `readMarker()`, `Object.freeze(...)`), a statement such as
`window.addEventListener(...)`, or a bare import of a side-effectful package (`react`) keeps its `export *` edge,
and the half is written into the entry chunk although no eager module reads it. Reproduced on a four-file Rolldown
project (an unannotated call in the parent moves the half into the entry chunk; `/* @__PURE__ */` on the call, or no
call, keeps it out); on this tree the symptom was a half listed by `profile-eager-bundle.mjs`. The guard in
`architecture.test.ts` checks names, not placement, so it stays green either way: after adding a half, confirm it is
absent from the profile. Not taken for that reason: `autosave` (stayed eager even with its two top-level calls and the `toasts` store annotated),
`toolDock` (a `window.addEventListener` statement), `bookData` (still eager after annotating one dependency), every
React-hook parent (`useDockClearance`, `useStageSeriesCycle`, `useLibraryStore`), and `columnmeta` (43 B, stayed
eager). Not taken for a guard: `rowstate` (606 B of candidates) and `bookData`'s excluded-row readers sit behind the
`excludedRows` allow-list, which a new half would have to widen.

#### Tests and guards

- `architecture.test.ts`: 29 `REEXPORTED_LAZY_HALVES` rows, two `SEAMS` entries (`commands/plotCommandsLazy.ts`,
  `lib/openWorkspaceNative.ts`), four `DRAGGED_OUT` entries.
- `lib/oneActiveDataset.test.ts`: the Plot in new window case waits on the window it opens (the body loads on the click).

**Pin:** unmoved, as in slices 28-33: the reclaimed bytes are headroom for the queued branches.

### Slice 35 — computed-column removal body, three stuck halves freed and a CDF half, pin UNMOVED — **DONE (2026-11-26)**

**Measured net eager delta -9,975 B (816,016 B -> 806,041 B; 796.9 kB -> 787.1 kB as `check-bundle-size.mjs` prints, `npm ci`-fresh) - budget UNMOVED**

Lane `bundle-slice-35`, parent `24e4baf4b` (main at the pin, 0.0 kB of headroom, with a ternary contour plot (~+300 B) and
annotation tools (~+1,200 B) waiting). Owner decision 2026-11-23: free room by lazy-splitting, not by raising the pin. `npm ci`,
then `vite build`; exact bytes are the entry chunk plus the Rolldown runtime (`ls -l` of the two files). The pin is untouched. The rows are `--sourcemap` builds (the sourceMappingURL comment adds 41 B); the final `npm run build` reads
806,000 B (787.1 kB, 9.8 kB under the pin), and the whole frontend suite passed with it (17,010 tests).

| step (cumulative) | eager B | delta B |
|---|---:|---:|
| parent (`24e4baf4b`) | 816,016 | |
| `/* @__PURE__ */` on `lib/columnmeta.ts`'s `new Set(...)`: the `errorRolesSanitize` half finally leaves the entry chunk | 815,522 | -494 |
| `fitModel` -> `lib/apiFitModel.ts`: the `apiLazy` half leaves | 815,160 | -856 |
| `/* @__PURE__ */` on `store/pendingOps.ts`'s `create(...)`: the `commandsRun` half leaves, and `lib/lastAction.ts` with it | 814,248 | -1,768 |
| `lib/statCdf.ts` drawing helpers -> `lib/statCdfGeometry.ts` half | 813,678 | -2,338 |
| `removeFormula` body -> `store/removeFormulaRun.ts` behind `store/removeFormulaLazy.ts` (this slice, as landed) | 806,041 | **-9,975** |

#### How it was found

The slice-34 method: `npx vite build --sourcemap` and `scripts/profile-eager-bundle.mjs`, then a declaration scan (a
TypeScript-compiler-API walk, not committed: per eager module, the top-level declarations no eager module reaches, ranked by
the size of the declaration minified alone with Rolldown) and a dominator scan over the static import graph (for every
module, the profiled bytes that stop being reachable from `main.tsx` without it; and the same per import EDGE, which is what
found the big one). Joining the declaration scan to the profile showed five already-shipped halves still sitting in the
entry chunk (slice 32's `collapsedWorkbookMoves`, `apiLazy`, `errorRolesSanitize`, `commandsRun`, `ButtonSelect`), 2.6 kB
that the slice-32 and slice-34 notes believed was gone. The edge scan over `store/computedColumns.ts` showed that its
`removeFormula` body was the only thing keeping `formulaRename`, `channelRemap`, `channelRemapDocs`, `graphLayerRemap` and
`columnRemovalRefs` (3.9 kB profiled) eager.

#### The moves

- **`removeFormula` body** (`store/removeFormulaRun.ts`, the slice-32 `lazyActions` shape: `store/removeFormulaLazy.ts` is the
  eager proxy, with its own failure message). Only `useWorksheetView` (the lazy worksheet) calls it; the body is what pulls
  the positional-letter rewrite of the surviving formulas, the channel remap and the figure / window / graph column-shift
  holders. `computedColumns.ts` exports `refuseLinkedGraph`, `withRecomputedFormulasAnd` and (already) `refreshFitRefsLater`
  for the body. `WorksheetPane.tsx` calls `void warmRemoveFormula()` beside `await warmCellEdit()` (not awaited: a first click
  that beats the load waits for it and runs, in call order). The removal's observable behaviour is unchanged; the whole
  removal path through the real store is covered by the existing `channelRemap`, `columnRemovalRefs` and
  `pointLabelsIntegration` specs, which run against a warmed slice (`test/setup.ts` warms every lazy slice).
  Measured -7,637 B: the edge scan counted 3,929 B, and `lib/channelRemap.ts` (another 3,929 B profiled) left as well,
  because the other importers the scan counted for it are not actually eager.
- **Three stuck halves freed by purity, not by moving code** (the slice-34 rule: a half stays in the entry chunk while it
  or something it imports has a top-level call Rolldown cannot prove pure):
  - `lib/columnmeta.ts` had `new Set<...>(ORIGIN_DESIGNATIONS)`, which `errorRolesSanitize` imports. Annotated.
  - `store/pendingOps.ts` had an unannotated `create(...)`, which `commandsRun` imports. Annotated (the store is used, so
    the output is unchanged). `lib/lastAction.ts` was only kept by `commandsRun` and left whole.
  - `lib/apiLazy.ts` imported `lib/fitSolverBody.ts` for one function. A half that statically imports that module stays
    eager (reproduced: stubbing the import freed the half; an inline `import()` of `fitPrefs` did not). `fitModel` moved to
    `lib/apiFitModel.ts` (eager, 94 B), re-exported from `lib/api.ts`; the other six wrappers now leave.
- **`lib/statCdfGeometry.ts`**: `stairPath`, `cdfGeometry`, `rugTicks`, `rugWire` and `CdfGeometry`, re-exported from
  `lib/statCdf.ts` with `export *`. The entry chunk keeps the types, the rug limits, `resolveRug` and `sanitizeRugPick`.

#### Tried and put back

- **Marking `react`, `react-dom`, `scheduler` and `clsx` side-effect-free** in `vite.config.ts`
  (`treeshake.moduleSideEffects`): `ButtonSelect` left but every import name got longer, net only -299 B, and it changes a
  global build behaviour for one 500 B half. Reverted.
- **`store/collapsedWorkbookMoves.ts` (787 B)** still stays: it imports `store/useApp.ts`, whose unannotated `create(...)`
  keeps the half eager (stubbing the import frees it). `useApp.ts` is held by in-flight work; one `/* @__PURE__ */` there
  frees it. **`ButtonSelect`** stays for the same reason through `react/jsx-runtime`.
- Left in the scan, each under 330 B: `lineStyleSanitize` (322), `autosave` (303, its parent has top-level calls),
  `useDockClearance`, `desktopBridge.openProject`, `backendHealth`, `figuredoc`. `rowstate`, `bookData` (excluded-row
  allow-list) and `toolDock` (a `window.addEventListener` statement) were not touched, per the recorded rulings.

#### Tests and guards

- `architecture.test.ts`: one `SEAMS` entry (`store/removeFormulaRun.ts`), five `DRAGGED_OUT` entries
  (`lib/formulaRename.ts`, `lib/channelRemap.ts`, `lib/channelRemapDocs.ts`, `lib/graphLayerRemap.ts`,
  `store/columnRemovalRefs.ts`), one `REEXPORTED_LAZY_HALVES` row (`lib/statCdfGeometry.ts`). Confirmed absent from the
  profile after the move: all of them, and `errorRolesSanitize`, `apiLazy`, `commandsRun`, `lastAction`.
- `lib/fitSolverPrefs.test.ts` imports `fitModel` from `./apiFitModel`.

**Pin:** unmoved, as in slices 28-34: the reclaimed bytes are headroom for the queued branches.

### Slice 36 — the figure lifecycle's session, promotion and Library-figure bodies, pin UNMOVED — **DONE (2026-11-27)**

**Measured net eager delta -7,298 B (813,291 B -> 805,993 B; 794.2 kB -> 787.1 kB as `check-bundle-size.mjs` prints, `npm ci`-fresh) - budget UNMOVED**

Lane `bundle-slim`, parent `4143eb5aa` (main at 794.2 kB, 2.7 kB under the pin). `npm ci`, then `npm run build`; exact bytes are the entry chunk plus the Rolldown runtime (a script over `dist/index.html`: the module script plus every `modulepreload`). The pin is untouched. The `--sourcemap` pair for the same move read 813,332 -> 805,945 B before the
warm gate was added (the comment adds 41 B to each).

| step | eager B | delta B |
|---|---:|---:|
| parent (`4143eb5aa`) | 813,291 | |
| ten `createFigureLifecycleSlice` actions -> `store/figureLifecycleRun.ts` behind `store/figureLifecycleLazy.ts`, with the warm gate (`store/figureLifecycleReady.ts`) | 805,993 | **-7,298** |

#### How it was found

The slice-35 method, plus two scans that were not committed: a per-module attribution of the entry chunk by original source line (the VLQ walk of `scripts/eagerAttribution.mjs`,
keeping the original line), joined to the TypeScript AST to price each store action by the minified bytes of its own span; and, for every action of every eager store slice,
a word search for its callers, marked eager or lazy by the static import walk from `main.tsx`. Actions with no eager caller are the candidates. `createFigureLifecycleSlice`
had ten of them worth 4.3 kB between them, and the edge scan put 9.8 kB behind the `useApp -> figureLifecycle` edge (the slice, the legacy-figure converter
`lib/figureDocumentPublication.ts` and the library-apply decision `store/figurePublicationLibrary.ts`, with the trash byte estimate).

The cheap routes were already spent: a declaration scan of every eager module for exports that no eager module imports found only halves that earlier slices had moved, and the
`/* @__PURE__ */` on `useApp`'s `create(...)` does not free `store/collapsedWorkbookMoves.ts` (the store module also calls `syncPrefs(useApp.getState())` at the top level, a real
effect). The command files are already near their floor (`commands/fileCommands.ts`, `dataCommands.ts`: every body is a `runLazy` stub, the rest is the metadata the palette needs).

#### The move

- **Ten actions** (`store/figureLifecycleRun.ts`, moved verbatim): `beginFigurePublicationEdit`, `beginDetachedFigurePublicationEdit`, `beginFigurePublicationEditForFigure`,
  `applyFigurePublicationEdit`, `promoteLegacyFigureDoc`, `saveFigureAs`, `openEditableFigure`, `renameEditableFigure`, `duplicateEditableFigure`, `deleteEditableFigure`.
  Every caller is a lazy chunk (the Publication Preview opener, the Graph Builder, figure builder and Figure Page workshops, the Library's figure sections and context actions, the window
  menu), checked by walking the import graph; `saveFigure` (the title-bar Save button), `cancelFigurePublicationEdit`, `replaceFigurePublicationDraft` and
  `patchFigurePublicationDraft` stay eager because they are small or the eager chrome calls them. `store/figureLifecycleLazy.ts` is the eager proxy (the slice-32 `lazyActions`
  shape, one failure message).
- **No behaviour change, by construction:** once the bodies are in, a proxy is the same synchronous call returning the body's own value. Where a caller reads the RESULT of its first call
  (the preview opener's `if (beginFigurePublicationEdit()) return`, Graph Builder's open, the figure builder's Apply, the Figure Page's promote and duplicate), its chunk imports
  `store/figureLifecycleReady.ts` for its effect, a module that awaits `warmFigureLifecycle()` at the top level, so the chunk finishes loading only once the bodies are in
  (`lib/exportFigureView.ts`, `lib/plotSpecFigure.ts` for Graph Builder, `useFigureBuilder.ts`, `useFigurePage.ts`). The two Library sections start the load at module evaluation.
  Any other call that beats the load waits for it and runs, in call order; a chunk that will not load says so in the status line and a danger toast, and later cold calls are
  refused (`store/lazyActions.ts`). A side-effect import was used rather than an inline `await` because `useGraphBuilder.ts` (pin 587) and `useFigureBuilder.ts` (499 of 500) have no
  line to spare.
- Helpers that only the bodies use left with them: `lib/figureDocumentPublication.ts` and `store/figurePublicationLibrary.ts` (`DRAGGED_OUT`).

#### Tests and guards

- `architecture.test.ts`: one `SEAMS` entry (`store/figureLifecycleRun.ts`), two `DRAGGED_OUT` entries, `store/figureLifecycleReady.ts` in the top-level-await allowlist, and a check that
  each of the four reader chunks imports it.
- `store/figureLifecycle.cold.test.ts` (new): calls before the load run in order once it lands (and the undo log says so), a warm call is synchronous and returns the body's value
  (including the busy-session refusal), and a body that will not load is reported once and changes nothing. Every existing figure spec runs against the warmed slice (`test/setup.ts`).
- Run: `src/store`, `src/commands`, `src/components/Library`, `components/windows`, the figure builder, figure page and graph builder workshops, `architecture` and `lazyImportGuard`
  (6,388 tests); e2e on `chromium-100`: `export-preview-view`, `figure-document-roundtrip`, `quick-figure-lifecycle`, `export-roundtrip`, `plot-export-prefs`, `quick-figure-builder` (9 tests).

#### Left on the table

Same shape, each under about 1 kB and each needing the same proxy, warm points and cold test: `quickPlotTemplates` save/duplicate (~1.0 kB), `graphBuilder` `duplicatePlotSpec` and
`saveAsPlotSpec` (~0.7 kB), `datasetMeta.batchEditDatasetMetadata` (0.7 kB), `workbookCombine.combineWorkbooks` (0.7 kB), `trash.restoreFromTrash` (0.5 kB). `workspaceHydration.loadWorkspace`
(3.2 kB) is not a candidate: `clearAll` and the autosave restore call it synchronously.

**Pin:** unmoved, as in slices 28-35: the reclaimed bytes are headroom for the queued branches.

### Slice 37 — worksheet, Library and Quick Plot action bodies on demand, pin UNMOVED — **DONE (2026-11-28)**

**Measured net eager delta -5,085 B (814,501 B -> 809,416 B; 795.4 kB -> 790.4 kB as `check-bundle-size.mjs` prints, `npm ci`-fresh) - budget UNMOVED**

Lane `headroom16`, parent `e0a8b43ba` (main after wave 16, 1.5 kB under the pin). `npm ci`, then `npm run build`; exact bytes are the entry chunk plus the Rolldown runtime (a script over `dist/index.html` that applies `check-bundle-size.mjs`'s own two regexes). The pin is untouched.

| step | eager B | delta B |
|---|---:|---:|
| parent (`e0a8b43ba`) | 814,501 | |
| seven action bodies -> `store/miscActionsRun.ts` behind `store/miscActionsLazy.ts`; `importPathsAppended` -> `store/importPathsAppended.ts`; `sendEditableFigureToReport` -> `commands/sendEditableFigureToReport.ts` | 809,416 | **-5,085** |

#### How it was found

The slice-36 method: `npx vite build --sourcemap`, then two uncommitted scans over the entry chunk's sourcemap (the per-original-line
bytes of `scripts/eagerAttribution.mjs`'s VLQ walk, joined to the TypeScript AST). The first prices every store action and top-level
function and lists those whose name no other entry-chunk module uses; the second lists the `async` bodies. Waves 15 and 16 added
almost nothing to the entry chunk (the largest eager growths were under 60 lines each), so the candidates were old: slice 36's
"left on the table" list plus the same class elsewhere.

#### The moves

- **Seven actions** (`store/miscActionsRun.ts`, moved verbatim, the slice-32 `lazyActions` shape): `freezeCopy`,
  `commitSeparateWorksheets`, `combineWorkbooks`, `openFigureDocInWindow`, `saveQuickPlotTemplate`, `duplicateQuickPlotTemplate`,
  `applyQuickPlotTemplate`. Each slice keeps its interface and doc comments and spreads `miscActions(set, get).<name>` from
  `store/miscActionsLazy.ts` (one shared loader). Every caller is a lazy chunk, checked against the entry chunk's module list.
  Callers that read a result on their first call import `store/miscActionsReady.ts` (a top-level `await` of the load, the slice-36
  gate): the Separate and Combine dialogs, Quick Plot With, the recipe library's actions and `commands/importAsSheets.ts`. The
  others (the derived-worksheet banner and context action, the Saved figures section, the Quick Figure builder's save) ignore
  the result, so a call that beats the load simply waits for it and runs. A chunk that will not load says so in the status line
  and a danger toast, and later cold calls are refused (`store/lazyActions.ts`).
- **`importPathsAppended`** (493 B profiled) -> `store/importPathsAppended.ts`; its only caller is the lazy `fileCommandsLazy.ts`.
- **`sendEditableFigureToReport`** (376 B) -> `commands/sendEditableFigureToReport.ts`; its only caller is the Library's lazy context
  actions (`sendFigureToReport` stays in `plotCommands.ts`: an eager command body calls it).

#### Tried and put back

- **`encodePersistedCells`** into the existing `nonFiniteCellsStruct` half (307 B): the sourcemap scan showed no eager user, but
  `lib/figureDocumentWire.ts` is statically reachable from the entry graph and imports it, so the re-exported-half guard in
  `architecture.test.ts` refuses it. Reverted.
- **`store/collapsedWorkbookMoves.ts`** (787 B) stays for the slice-35/36 reason (its `useApp` import); `useApp.ts` is not touched.
- **`addFormula` / `updateFormula`** (2.5 kB between them) are the largest remaining set with no entry-chunk caller, but their callers
  (`setColumnValuesRun`, `mirrorColumn`, `insertSimilar`, the pipeline's `executeSteps`, `worksheetColumns`) read the boolean result
  synchronously from several unrelated lazy roots, so a gate per root would be a wide audit for one slice.
- Not taken: `batchEditDatasetMetadata` (720 B), whose result the Library's details and multi-select bar read from chunks that
  load right after mount, so a gate would delay their first render; `duplicatePlotSpec` / `saveAsPlotSpec` (`useGraphBuilder.ts` has no line
  to spare for the gate import).

#### Tests and guards

- `store/miscActions.cold.test.ts` (new): a call before the load runs once it lands (with its undo entry), a warm call is synchronous and
  returns the body's value (including a refusal), and a body that will not load is reported once and changes nothing. Every existing
  spec for the seven actions runs against the warmed slice (`test/setup.ts`).
- `architecture.test.ts`: one `SEAMS` entry (`store/miscActionsRun.ts`), `store/miscActionsReady.ts` in the top-level-await allowlist, and a
  check that each of the five reader chunks imports it.

**Pin:** unmoved, as in slices 28-36: the reclaimed bytes are headroom for the queued branches.

### Slice 38 — the MDI window frame as its own chunk, pin UNMOVED — **DONE (2026-12-04)**

**Measured net eager delta -11,387 B (815,508 B -> 804,121 B; 796.4 kB -> 785.3 kB as `check-bundle-size.mjs` prints, `npm ci`-fresh) - budget UNMOVED**

Lane `headroom-38`, parent `c382498df` (main with 534 B under the 816,042 B pin). `npm ci`, then `npm run build`; exact bytes are the entry chunk plus the Rolldown runtime (a script over `dist/index.html` that applies `check-bundle-size.mjs`'s own two regexes). The pin is untouched.

| step | eager B | delta B |
|---|---:|---:|
| parent (`c382498df`) | 815,508 | |
| `PlotWindowFrame` (with `WindowTitleButtons`, `usePlotWindowGesture`, `windowSnap`) -> its own `lazyRegion` chunk | 804,121 | **-11,387** |

#### How it was found

The slice-37 method, plus an edge scan that was not committed: a `--sourcemap` build and `scripts/profile-eager-bundle.mjs` (465 app modules, 511 kB of the 781 kB attributed), the static import graph of the eager modules, and for every import EDGE the profiled bytes that stop being reachable from `main.tsx` if only that edge goes. Waves 17 to 50 had added nothing that sits behind one cheap edge, but the scan put 11.6 kB behind `WindowCanvas -> PlotWindowFrame`: the frame, its gesture hook, its title buttons and the snap math are used by no other eager module. A second scan (per top-level declaration and per store action, bytes by original source line, joined to a word search for callers in eager and lazy modules) listed what the store slices still hold.

#### The move

- `WindowCanvas.tsx` declares `const PlotWindowFrame = lazyRegion(() => import("./PlotWindowFrame"), "Window frame")` beside the other three window renderers and warms it in a mount effect (`PlotWindowFrame.preload()`, a failure is left to the region). `WindowCanvas` already renders a sole maximized window as `PlotStage` alone, with none of the frame in the DOM; the frame draws only with two or more windows, or a sole window restored down. A project restored with several windows, or the first new window, finds the chunk in or waits one chunk fetch with the Suspense fallback `null`; a chunk that will not load shows the region's "Window frame failed to load." card with a Retry (`lib/lazyRegion.tsx`).
- `lib/windowSnap.ts` is now reachable only through the frame, so its `REEXPORTED_LAZY_HALVES` row (`windowSnapResize`) went: that guard demands an eager parent. `windowSnap.ts` joined `DRAGGED_OUT` with the frame, `WindowTitleButtons.tsx` and `usePlotWindowGesture.ts`.

#### Tried and put back / not taken

- **A `SEAMS` entry for the frame:** refused by the guard, because `components/workshops/windowlayout/FloatLayer.tsx` (itself lazy) imports the frame statically. Held by `DRAGGED_OUT` (reachability) instead, the slice-34 shape.
- **Store action bodies behind more `lazyActions` proxies** (the slice-37 shape). The scan lists about 19 kB of actions with no eager word match (`rowState` 2.7 kB, `datasetMeta` 1.6 kB, `workbookTransfer` 1.6 kB, `pageDocuments` 1.4 kB, `reportsFigureDocs` 1.2 kB, `mapView` 1.2 kB, `plotViewSettings` 0.9 kB, `plotRecipes` 0.9 kB, `graphBuilder` 0.7 kB), each needing a proxy, a warm point, a cold test and a check of which callers read the result. Not started: one seam met the 10 kB goal. These are the next candidates.
- **Not taken, kept for first paint or first key:** `PlotLegend` (10.6 kB), `PlotToolbar` (7.7 kB), `Library` (25.9 kB: a late Library would be a visible skeleton), `useGlobalShortcuts` (3.8 kB, keys pressed before the load would be lost), `useWorkspaceAutosave` (4.1 kB, a change before the load must not escape the autosave). `formula.ts` and `formulaParser` (11.6 kB) are held by `recalc`, `bookData` and `computedColumns`, which evaluate formulas synchronously from many roots.

#### The traps

- **A lazy parent changes a guard's premise.** Once the frame left, `windowSnap.ts` was no longer eager and `REEXPORTED_LAZY_HALVES` failed with "these parents are imported by no eager module". After a seam, rerun `architecture.test.ts` and read EVERY entry it lists.
- **A test that expected a frame on the first flush** (`lazyRenderSeams.test.tsx`, the panel window) now waits for the frame; the panel body is the second chunk and starts only once its frame is drawn, so "content not there yet" can no longer be asserted without a race.
- **`vi.resetModules` gives a test a second store.** The failure test seeds the fresh `useApp` it imports after the reset; seeding the old one left the canvas on a single window and the frame never drawn.
- **An orphan e2e server keeps its port.** A Playwright run whose launch failed left `qz --no-browser` listening on the lane's port with another token; the next run reused it and every spec stopped at "needs its launch link". Check the port before a run.

#### Tests and guards

- `components/windows/WindowCanvas.frameSeam.test.tsx` (new): with two windows the first flush has the frames' host and no frame, the frames land once the chunk resolves, and a chunk that will not load says "Window frame failed to load." and recovers on Retry.
- `architecture.test.ts`: four `DRAGGED_OUT` entries (`PlotWindowFrame`, `windowSnap`, `WindowTitleButtons`, `usePlotWindowGesture`), one `REEXPORTED_LAZY_HALVES` row removed.
- Whole vitest suite 31,843 passed (2,863 files); `npx tsc -b --force` clean.

**Pin:** unmoved, as in slices 28-37: the reclaimed bytes are headroom for the queued branches.

### Slice 39 — 49 store actions on demand behind one seam, pin UNMOVED — **DONE (2026-12-04)**

**Measured net eager delta -17,428 B (808,712 B -> 791,284 B; 789.8 kB -> 772.8 kB as `check-bundle-size.mjs` prints) - budget UNMOVED**

Parent `7ce470097` (main). Exact bytes are the entry chunk plus the Rolldown runtime (`bytes.mjs` over `dist/index.html`). The pin is untouched.

| step | actions | eager B | delta B |
|---|---:|---:|---:|
| parent (`7ce470097`) | | 808,712 | |
| `rowState` (5), `datasetMeta` (4), `pageDocuments` (5), `workbookTransfer` (2) | 16 | 804,458 | -4,254 |
| `mapView` (11), `plotRecipes` (13), `graphBuilder` (5) | 29 | 799,903 | -4,555 |
| `quickFigureCreate` (1), `quickPlotAction` (1), `viewAppliers` (2) | 4 | 791,318 | -8,585 |
| warm imports in the callers | | 791,284 | +12 |

#### How it was found

Two uncommitted scans over a `--sourcemap` build. (1) Per declaration: the minified bytes of every store action and top-level function by original source line, joined to a word search for callers in the entry chunk's modules. The word search must STRIP COMMENTS: slice 38's run counted a doc comment that names an action as an eager use, and hid `mapView` (11 actions) and `setChannelRole`. (2) Per import edge: for each static edge, the profiled bytes that stop being reachable from `main.tsx` if only that edge goes. That scan, not the per-action bytes, ranked the work: `quickFigureCreate` and `quickPlotAction` are one action each (0.9 and 0.7 kB) but 3.4 and 2.5 kB behind their imports (`lib/quickPlot`, `lib/quickFigure*`), and together gave -5.9 kB.

#### The move

One seam: `store/moreActionsLazy.ts` (eager proxy, the slice-37 `lazyActions` shape, one failure message), `store/moreActionsRun.ts` (composes ten part modules so none passes the ceiling), `store/moreActionsReady.ts` (top-level `await` of the load, for chunks that read a result on the first call) and `store/moreActionsWarm.ts` (starts the load, holds nothing back). Each slice keeps its interface, doc comments and state, and spreads `lz.<name>` for each moved body. Bodies are moved verbatim (`store/rowStateRun.ts`, `datasetMetaRun.ts`, `pageDocumentsRun.ts`, `workbookTransferMoreRun.ts`, `mapViewRun.ts`, `plotRecipesRun.ts`, `graphBuilderRun.ts`, `quickFigureCreateRun.ts`, `quickPlotActionRun.ts`, `viewAppliersRun.ts`). Helpers both halves use moved to `store/rowStateShared.ts`.

- **How each caller was checked.** For every action, a comment-stripped word search listed every caller; each was read for "does it use the result, or read the store, right after the call". Callers that only fire and forget (menus, buttons, Inspector fields, Library rows, `plotLassoMask`, `plotLayoutCommands`) wait for the load when cold and run in call order. Callers that read the result:
  - Graph Builder (`savePlotSpec`, `saveAsPlotSpec`, `duplicatePlotSpec`, `facetByColumn` then more store actions), Figure Page (`savePage`, `savePageAs`): `store/figureLifecycleReady.ts` now also imports `moreActionsReady`, and both chunks already import the figure lifecycle gate.
  - Quick Figure Builder's Create button: imports `moreActionsReady`.
  - `store/quickPlotRun.ts` (reads the boolean on the same line, and the Library's row menu reaches it, so no gate): calls the body directly (`createQuickPlotActionRun(...)`), no proxy. A static import of a part from a lazy module is allowed; only the seam module itself must not be imported statically.
  - The Quick Plot template apply in `store/miscActionsRun.ts` (a slice-37 seam body, loaded by lazy chunks only) imports `moreActionsReady`; a first draft called the create body directly and `quickPlotTemplates.test.ts` caught it, because that spec stubs the store action to prove the apply delegates to it.
  - A gate was NOT used for anything under the Library: a top-level `await` there would delay its first render by one chunk fetch.
- **Warm points.** The worksheet through `warmCellEdit` (store/cellEdit.ts, which the pane already awaits; `components/Stage/worksheet/*` untouched), and `moreActionsWarm` imported by the Library root, the Notes card, the map stage, its colour dialog and cell labels, the plot context menu and slice menu, `plotLassoMask`, `plotLayoutCommands`, the recipe apply dialog, the recipe manager's actions, `saveFigureAsRecipe`, `importBatchOffers`, and the palette and workbook context actions.

#### Tried and put back / not taken

- **`copyWorkbookToClipboard`** (0.7 kB) stays: its clipboard write must start in the click's own task (`buildForCopy`'s header); a cold call waiting for a chunk spends the user activation and reports "clipboard unavailable".
- **`batchEditDatasetMetadata`** (0.7 kB): the Library's details and multi-select bar read the count it returns, and the Library cannot take a gate.
- **`renameDataset`, `renameWorkbook`, `deleteWorkbook`, `moveWorkbookToFolder`, `moveDatasetsToFolder`**: `store/sheetActions.ts`, `store/collapsedWorkbookMoves.ts`, `store/collapsedWorkbookActions.ts` and `store/importTargetFolder.ts` read the store on the next line, and they sit in the Library's import graph. `deleteWorkbook` alone holds `lib/quickPlotTemplates` (2.7 kB) eager.
- **Window actions** (`rebindWindow`, `closeWindow`, `minimizeWindow`, `toggleMaximizeWindow`, 2.3 kB): `learningSamples`, the harness and the Graph Builder's apply read the window list right after each call.
- **`importFilesAppended`**: its failed-load contract is "import the files separately", which the generic proxy would replace with "do nothing".
- **Actions an eager module calls** stay: `setPlotRecipes` (the workspace restore), `addReport` (`lib/sendFigureToReport` trims the history it just wrote), `setWindowGeometry` (`moveWindow` calls it).

#### Traps

- **A comment is not a caller.** Strip comments before the word search; see above.
- **A static import of a body into the proxy's own caller is legal and is the cheapest way to keep a synchronous reader synchronous.** The architecture guard forbids static imports of the seam module (`moreActionsRun`) only.
- **The key list is generated, then type-checked.** `KEYS` in `moreActionsLazy.ts` and the composition in `moreActionsRun.ts` were generated from the part modules' returned property names, and `satisfies readonly (keyof MoreActionsRun)[]` fails the build on a typo or a missing part.
- **A guard that reads a file by name** (`architecture.test.ts` row-state allow list, `Dataset.excludedRows`) moves with the body: `store/rowStateRun.ts` joined it and `store/rowState.ts` left it (the staleness check demanded that).

#### Tests and guards

- `store/moreActions.cold.test.ts` (new, 11 tests): for one action of each of seven slices, a call before the load lands runs once it has with its one undo entry; two quick calls keep their order; warm calls are synchronous and return the body's value (including refusals); an async action called cold resolves; a chunk that will not load is reported once (status and one danger toast), changes nothing, and a later cold call is refused.
- `architecture.test.ts`: one `SEAMS` entry, `moreActionsReady` in the top-level-await list with its readers checked, 16 `DRAGGED_OUT` entries (ten parts, `lib/quickPlot`, four `lib/quickFigure*`, `plotRecipeApplyLazy`), the row-state allow list.
- Real app (`qz` on a worktree build, `?harness`, a cold page each): Library row menu Add tag then Ctrl+Z; the e2e specs exclude-include-points-undo (plot menu Exclude / Include, undo), graph-builder (save, reopen), group-facet-journey (facet), break-panels-fit (break at gaps), quick-figure-builder and quick-figure-lifecycle (create, undo, reopen), map-roi-integration and origin-journey-worksheet: 11 passed on `chromium-100`.
- Run: vitest over `src/components` (Stage/Map*, Inspector, Library, the Graph Builder, Figure Page, Quick Figure Builder and Recipe Manager workshops, the recipe dialog, worksheet), `src/commands` (339 files, 3,260 tests); `architecture` and `lazyImportGuard`; the final `src/store` run is listed in the PR. `npx tsc -b --force` and eslint clean.

**Pin:** unmoved, as in slices 28-38: the reclaimed bytes are headroom for the queued branches.

### Slice 41 — computed-column add / edit and Apply Origin figure on demand, pin UNMOVED — **DONE (2026-12-13)**

**Measured net eager delta -5,642 B (816,028 B -> 810,386 B) - budget UNMOVED**

| step | eager B | delta B |
|---|---:|---:|
| parent (`e1c7597a5`) | 816,028 | |
| `addFormula`, `updateFormula` (`store/computedColumnsRun.ts`) | 813,487 | -2,541 |
| `applyOriginFigure` + `originFigureApply` preflights (`store/viewAppliersRun.ts`) | 810,386 | -3,101 |

Found with a per-import-edge reachability scan over a `--sourcemap` build (bytes that stop being reachable from `main.tsx` if one static import goes) joined to a comment-stripped word search for eager callers.

- **Computed columns.** Both actions return a boolean that six lazy modules read (`worksheetColumns`, `setColumnValuesRun`, `insertSimilar`, `mirrorColumn`, `rowNumberX`, `pipeline/executeSteps`), so each imports `store/moreActionsReady.ts` (top-level await; listed in `MORE_ACTIONS_READERS`). A cold proxy would return a truthy Promise. The helpers eager modules read (`withRecomputedFormulas`, `linkSheets`, `refreshFitRefsLater`, ...) stay in `computedColumns.ts`.
- **Apply Origin figure.** Its callers fire and forget (Library open under `openPageWithSign`, the saved-preview window, the migration cockpit). The facade counts a call that waited for the load through `store/originApplyDeferred.ts`, so the Stage's sign keeps holding exactly as it did for the old `deferOriginApplyLibs` path; `lib/pageOpenSign.ts` reads that module instead of `originFigureApply`.
- **Not taken:** plot view setters (`addAnnotation` and `setSeriesStyle` callers read the id or sequence writes), the macro pipeline flags (`setPipelineRunning(true)` must suppress recording synchronously), `setDatasetFilter` (`applyViewFilter` ends the history run on the next line), `datasetListEdits` (about 0.6 kB in small actions whose callers read the store next).
- **Tests:** `store/moreActions.cold.test.ts` gained the warm boolean contract for add / edit and the deferred count of a cold figure apply; `architecture.test.ts` lists the six readers.

**Pin:** unmoved, as in slices 28-39.

### Slice 42 — the persisted plot-view reader and two more halves on demand, pin UNMOVED — **DONE (2026-12-20)**

**Measured net eager delta 796.6 -> 786.9 kB (`check-bundle-size.mjs`) - budget UNMOVED**

- **`sanitizePlotView`** (`lib/plotview.ts` -> `lib/plotviewRead.ts`) with its private helpers. Its callers (`figureDocumentSanitize`, `plotWindowsSanitize`, `quickPlotTemplatesSanitize`) all load on demand; the function alone kept most of `plotviewSanitize`, `plotviewDecor`, the panel, overlay and page sanitizers in the entry chunk.
- **`migrateGroupsToFolders`** -> `lib/foldertreeMigrate.ts`, **`suggestBreaks`** -> `lib/suggestBreaks.ts`.
- Bodies moved verbatim. Importers name the new path: a re-export from the old module would pull the body back into the entry chunk.
- **Found with** a scan for exports of entry-chunk modules that no entry-chunk module imports and that their own file does not use (229 exports, about 50 kB of source). Next on that list: `postJSONDatasetAware` is NOT movable (`api/http.ts` uses it through a multi-line import, check the callers by hand); `titleLookCss`, `overlayXTitle`, `fitStepParams`, `incompleteAsymmetricPairs`, `sanitizePanelCells`, `withWindowDocumentErrors`, the trash helpers.

### Slice 43 — the stored axis-format reader and the page-label mover on demand, pin back to 816,042 — **DONE (2026-12-24)**

**Measured net eager delta 797.2 -> 793.6 kB (`check-bundle-size.mjs`, clean install); 794.5 kB with the quick wins merged. The 817,905 raise of the same day is taken back.**

- **`sanitizeAxisExtras`** with `gridLook`, `cleanAffix` and `normalizeCustomTicks` (`lib/axisFormat.ts` -> `lib/axisFormatRead.ts`): only workspace, template and recipe reading and the Axis dialog call them, all loaded on demand.
- **`clearOfNumbers`** (`lib/pageLabelNumbers.ts` -> `lib/pageLabelNumbersEdit.ts`, its one caller).
- Bodies moved verbatim; found with the slice 42 scan. Next on that list: `lib/nameTail.splitNameTail` (0.8 kB), `lib/errorRoles.incompleteAsymmetricPairs`, `lib/focusedDoc.trackDocument`, `lib/titleLook.withLook`, `lib/panelFrame.frameOf` (about 0.5 kB each).

### Slice 44 — six modules the startup chunk never read, pin lowered to 816,042 — **DONE (2026-12-24)**

**No code moved: `treeshake.moduleSideEffects` in `vite.config.ts` names modules whose unused re-export the bundler could not drop on its own.** They are re-exported by a startup module, nothing at startup reads them, and something they import has work to do at load, so the whole module was written into the startup chunk. An architecture test holds each to imports and declarations only.

| Step (clean `npm ci`, exact bytes) | Eager B | Delta |
|---|---|---|
| `cbaac7f40` (parent) | 818,580 | |
| + `ButtonSelect`, `apiLazy`, `axisDivideReserve`, `clipboardExtras` (takes `csvCell` too) | 815,775 | -2,805 |
| + `apiFitModel` (takes `fitSolverBody`) | 815,469 | -306 |
| + `plotviewDecor` (takes `shapeMeasureFields`) | 811,087 | -4,382 |

With the Action bar (#2052) merged: 812,401 B. Pin 820,862 -> 816,042. First use: each module now arrives in the chunk of whatever first needs it, fetched with that chunk, so there is no extra request on a path that did not already load one. To find more: a module in the startup set that no startup module imports by name, only re-exports.

### Slice 45 — two helpers no startup module calls, pin UNMOVED — **DONE (2026-12-25)**

- `splitNameTail` is `lib/nameSplit.ts` now (`EXTENSION` stays in `lib/nameTail.ts`), and `incompleteAsymmetricPairs` is
  `lib/errorPairs.ts`. Both were on slice 43's list; their callers load on demand. Bodies moved verbatim.
- Measured with the desktop saves (#2071) and the legends (#2080) merged: 796.9 -> 796.1 kB, 0.8 kB under the pin.

### Slice 45 — lazy halves of 23 startup modules, 6.4 kB (2026-12-25)

Functions that only lazy chunks call still sat in the startup chunk, because the
bundler places code by module. Each moved to a sibling module that its old home
re-exports with `export * from`, so no importer changed
(`architecture.test.ts`, `REEXPORTED_LAZY_HALVES`, lists the pairs; the halves
the bundler would otherwise keep are in `vite.config.ts`, `DECLARATIONS_ONLY`).
The bodies of Data > Sort and Add column load on the pick. No pin change.
794.4 -> 788.0 kB eager.

To find more: walk the startup chunk's modules for top-level declarations that
no startup code reaches.

### Slice 46 — lazy-only helpers and actions, 8.9 kB, pin UNMOVED (2026-12-26)

795.7 -> 786.8 kB eager. Three kinds of move, bodies verbatim:

- Functions only lazy chunks call, into siblings re-exported with `export * from`
  (`REEXPORTED_LAZY_HALVES`, `DECLARATIONS_ONLY`).
- Actions only lazy screens call, into `store/*LaterRun.ts` behind `store/moreActionsLazy.ts`; each caller
  imports `store/moreActionsReady`, so calls stay synchronous. A slice takes only its own proxies: spreading
  them all overwrote the `applyOriginFigure` wrapper.
- `recompute` is imported from `store/recompute.ts`; the `useApp` re-export is gone.

Left eager on purpose: actions behind Library rows, window frames and Inspector cards (about 4 kB), which
would make the first screen wait for a second chunk.

## What this does NOT change

Vendor is 26% and fixed. `useApp.ts` at 36.5 kB is the largest app module and
only P4.1-style slice decomposition touches it. A raise may still be the
honest answer for a lane that needs room *now*; these slices are how the
budget stops being a recurring blocker.

What has changed since that was written is which end of the ratchet binds,
and then, after slice 6, that the ratchet moved. Slice 6 ranked its three
inherited candidates by the `PlotLegend` ruling before bytes: `PlotToolbar`
and `CommandPalette` were both disqualified on user-visible cost (plot
chrome on first paint; the first ⌘K of a session) and stay banked, unlanded;
`DatasetRow` behind a `LibraryFlatRows.tsx` wrapper was not disqualified —
its target branch renders zero content on any reachable path today — and
landed at −13,117 B, the largest single-seam win of the campaign. The pin
was then lowered from the prior 920,400 B to 876,469 B (`measured + 1,024`)
— compelled by the script's own forced-floor check having already failed
against the unmoved pin, not a purely discretionary diet-pass choice (see
slice 6's round-2 correction), so that gain is locked in rather than left
as spendable slack.

**As of slice 6, headroom was 1,024 B against the 876,469 B pin** (stale:
three raises followed, then slice 8 lowered the pin to 868,308 B with
1,024 B of headroom — see the top of this file) — by design, not
by exhaustion. The two banked seams (`PlotToolbar` −3,644 B,
`CommandPalette` −2,935 B) remain on the table, unlanded, under the
`PlotLegend` ruling; landing either needs that ruling to be re-argued, not
merely a slice with spare bytes. A future slice with real headroom to spend
starts by re-measuring against the NEW pin, not by assuming the 8.1 kB or
31.8 kB figures this section's earlier drafts cited — both are stale as of
slice 6.
