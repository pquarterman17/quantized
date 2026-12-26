# Flaky browser tests: findings (2026-12-26)

Branch `claude/fix-flaky-browser-tests`, from `origin/main` at `ec761e66`. Seven
reports of Playwright specs that failed or passed intermittently on a clean
checkout in a cloud container. Each was read, given a hypothesis, forced
(docs/testing.md: the race is forced, not repeated) and classified:

- **PRODUCT**: a user could hit it. Fixed in the product with a failing test
  first, or booked in `plans/BUGS_AND_ISSUES.md` when the fix does not belong in
  this branch.
- **TEST**: the spec assumed an order or a state the product does not promise.
  The spec now waits on the right state; nothing it asserts is weaker.
- **LOAD ONLY**: nothing wrong in order or logic; the work queues or needs more
  CPU than a busy machine has. Nothing changed; the evidence is recorded.

No wall-clock bound was lowered or raised, and no test was skipped, retried or
quarantined.

## Environment

- 4 cores, 15 GB. The pinned Playwright Chromium (build 1260) is not installed
  in the container, so every run used the container's Chromium (build 1243)
  through a local, uncommitted wrapper config (`e2e/local.config.ts`: same
  projects, `executablePath` set, trace/video off, one worker unless stated).
- One Playwright run at a time, `--trace off`, project `chromium-100`.
- "Forced" runs were made from a scratch copy of the spec with the forcing
  lines added; no forcing code of theirs is committed. The one forced reproduction
  that IS a committed test is the Signal processing one (#1:
  `SignalProcessingPanel.activate.test.tsx`, and the same race for "Rerun as new"
  in `AnalysisResultPanel.test.tsx`). Every other forced reproduction in this file
  exists only as the steps described here.

## Results

| # | Test | Cause | How it was forced | Class | What changed |
|---|------|-------|-------------------|-------|--------------|
| 1 | `signal-excluded-rows.spec.ts:19` (40 points, 41 expected) | Signal processing's Create adds the worksheet to the Library (which makes it active), THEN loads the `analysisResultActions` chunk, then activated it again and closed. The spec moved on at the Library row: its own `setActive(source)` could land first and be undone, so the second derivative ran on the 40-row first derivative. A user picking another worksheet in that moment was undone the same way, and their next tool ran on the wrong worksheet. | `page.route` delay on `**/assets/analysisResultActions-*.js`. 120 ms: fails 3 of 3 with exactly "Expected length: 41, Received length: 40". 250 and 600 ms: fails every time (the tool window closes under the spec). Unit (committed): the command is held on a deferred after it has added the worksheet, the source is picked, then it is released (failed before the fix). | PRODUCT (fixed) | The tool no longer activates the worksheet a second time; "Rerun as new" on a result did the same and is fixed with it. An identical output asked for again is still shown (the command activates it; tested). The spec also waits for the tool window to be gone after Create. |
| 2 | `desktop-shell.spec.ts:144` (second "Save changes" question never appears) | `closeGuard.ts` keeps its busy flag until the shell's REPLY to `close_decision(false)` comes back, but the shell is armed again as soon as it HAS the decision. A close request in between is acknowledged and dropped: no question, window stays open. A user who presses the close button again straight after Cancel hits it. | `page.route` holds the `close_decision` response 1.5 s: fails 3 of 3 at the reported line. | PRODUCT, not fixed here (BUG-052) | Nothing: neither the product nor the spec, so it can still fail intermittently. Asking again from the page is unsafe: the page cannot tell whether the shell saw the second request before or after it processed "keep open", and in the first order the shell ignores the answer to the re-asked question, so "Don't save" would stop running jobs and leave the window open. The fix (numbered requests in the page and both shells) is described in BUG-052. |
| 3 | `layout-fit.spec.ts:437` ("newest toast clipped at 820x700") | The spec's locator was "the last toast reading `imported 1 file`", resolved afresh on every call. An earlier import's toast is usually still up when the Library row appears and this import's toast follows the row, so the visible and slide-in waits passed on the earlier toast and the rect was read from the new one mid slide-in (`translateY(6px)`; measured top 687 against the row's 681, 400 ms later 681). In the bottom chip row 6 px is past the window edge. The slide-in itself is by design. | The waits pinned to the toast found when the row appears (an earlier one in 15 of 15 iterations), then wait for a toast node that was not there before the drop, then measure; slide-in slowed to 700 ms through CDP `Animation.setPlaybackRate`. Fails 5 of 5 with the reported message. | TEST | The spec marks the toasts that are up before the drop and waits for one that is not marked. Passes 5 of 5 under the slowed slide-in with 4x CPU throttle. |
| 4 | `refl-workspace-sharing.spec.ts:76` ("the engine's answer" missing) | `fit()` reads the job result in a response handler nobody awaits, and checked it as soon as the status chip showed the outcome. The screen has the answer before the runner has read its body; on a busy runner the check saw `null`. | A 1.5 s delay before the handler reads the body: fails 3 of 3 with "the engine's answer". | TEST | `fit()` and the shared `runCaptured()` (`e2e/utils/reflWs.ts`, same pattern) wait until the handler has stored the answer. All three tests of the spec pass 5 of 5 with the delay in place. |
| 5a | `figure-page-text-notes.spec.ts:23` | The preview render waits its turn. Every matplotlib render in the server goes through one process-wide lock (`calc/render_lock.py`, by design). Measured on a private server with the spec's own request: 1.5 to 2.1 s alone; 4, 8 and 16 at once finish strictly one after another (16 at once: 1.7 s to 26.6 s, all 200). With 4 workers on export-heavy specs the request was sent 1.4 to 2.7 s into the test and not answered inside the spec's 20 s. | `page.route` delay of 21 s on `/api/export/figure-page`: fails 2 of 2 at line 45 (`toBeVisible`, 20 s), the same line and message as 3 of 3 failures under 4 workers. | LOAD ONLY | Nothing. The same queue fails `figure-page-fits.spec.ts` and `export-roundtrip.spec.ts:91` under 4 workers (both pass alone); CI runs one worker. |
| 5b | `regression-matrix-screen.spec.ts:248` ("a break view mounts one legend": null) | `settledScreen()` says settled when the panels have their lines and two reads 250 ms apart agree. An X-break row's legend and title come in their own lazy chunk (`PanelFigureText`) and mount after the panels, which are still while it loads. Under 8x CPU throttle the legend came 1.2 s after the panels. | `page.route` delay of 2 s on `**/assets/PanelFigureText-*.js`: fails 3 of 3 with the reported message. | TEST | `settledScreen` takes a `withLegend` flag that makes the legend part of "settled"; the break test passes it. Passes 5 of 5 with the delay. |
| 6 | `refl-workspace-groups-dream-check.spec.ts:40` (180 s bound) | The sampler runs one at a time in the server. Alone: 78 s. Three copies side by side (bound lifted in a scratch copy to see the real times): 94 s, 175 s (89 s waiting, then its own run) and 242 s (81 s pending in the job pool, more waiting, then its own run). Each sampler took its normal time; the second and third were waiting. | Not a race: the measurement above is the evidence. 175 s and 242 s against 180 s is the reported "2 of 3". | LOAD ONLY | Nothing. |
| 7 | `refl-workspace-drag.spec.ts` "first data set off…" | No failure message was recorded. One cause is certain: the test ends in `runCaptured()`, which had the race of #4. | The 1.5 s delay of #4 in `runCaptured()`: fails 3 of 3 with the old helper ("the engine's answer"), passes 5 of 5 with the new one. | TEST (one cause) | Covered by the helper fix of #4. Whether this was the failure seen locally is not known; if it shows again with another message it is a new, unexplained flake. |

## Seen on the way, not changed

- **`layout-fit.spec.ts`, "the active-tool HUD stays inside the stage"**, seen
  once by a reviewer of this branch and unexplained: "HUD cut off at 1088x720",
  expected <= 792, received 1006; it passed 3 of 3 alone. The test reads both
  rects straight after `setViewportSize`, so it can see the frame before the
  layout has caught up. The test is unchanged. Open question: is a HUD left
  outside the stage for a frame after a resize a product matter?

- **Running the suite with several workers on one server** is what turns the
  render lock and the sampler queue into failures. The local default is half
  the cores; CI uses one.

## Test gap closed

- **`refl-workspace-groups-dream-check.spec.ts:40`, second estimate.** After
  "Re-estimate uncertainty" on the saved fit, the first run's intervals table was
  still on screen (visible 0.13 to 0.17 s after the click), so that check and the
  "does not reproduce" check passed before the second run had answered. The spec
  now waits for the "DREAM progress" bar to pass 0 (the server checks that the
  model reproduces the fit before the first generation) or for the run to stop,
  asserts it was not refused, and cancels. No second full sampler run; the wait
  keeps the 180 s bound of the check it replaces. Shown to fail by sending the
  saved-fit run a moved thickness: "refused: this model does not reproduce the
  saved fit (chi-squared 7.472e+05 here, 1266 saved)".

## Sibling tools looked at (#1)

Same pattern, fixed: "Rerun as new" (`AnalysisResultPanel.tsx`). Signal
processing's filter and spectrogram bodies do not activate after Create. Other
`setActive` calls under `components/workshops` and why they were left:

- `combinescans/useCombineScans.ts`: after `commitTransformOutput`, only for
  "save and send to reflectometry". It has no await after adding the output, and
  the activation is what "send" asks for. (A worksheet picked while it computes is
  still replaced by the sent one.)
- `reflmap/useReflMapSave.ts`, `digitizer/useDigitizer.ts`: no await between the
  commit and the call.
- `pipeline/runTemplate.ts`: hands the view back to the previously active
  worksheet after a recipe run ("keep active", rollback, cancel). A worksheet
  picked during such a run could be overridden; not this pattern, not examined
  further.
- `analysisresults` (other calls), `curvefit/useGlobalFit.ts`,
  `graphbuilder/useGraphBuilder.ts`, `search/SearchPanel.tsx`: direct answers to
  a click, no create-then-await.

## Checks

Before review (the author's runs): each touched spec passed 5 times on its own
under its forced condition (table above), and the whole unit suite passed.

After the review changes (2026-12-26):

- `npx tsc -b --force`: clean. `npx eslint` on the changed files: clean.
- `npx vitest run` on `src/*.test.ts(x)`, `lib/closeGuard`,
  `workshops/signalprocessing`, `workshops/analysisresults`, `lib/transformRun`
  and `store`: 566 files and 7,027 tests passed, 4 files and 7 tests skipped.
  The whole unit suite was not run again.
- `npm run build`: 791.4 kB eager (budget 796.9 kB).
- Browser (`chromium-100`, 2 workers): `signal-excluded-rows`, `layout-fit`,
  `regression-matrix-screen`, `refl-workspace-sharing`, `refl-workspace-drag` and
  `refl-workspace-groups-dream-check`, 41 passed.
