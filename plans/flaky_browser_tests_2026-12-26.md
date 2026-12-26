# Flaky browser tests: findings (2026-12-26)

Branch `claude/fix-flaky-browser-tests`, from `origin/main` at `ec761e66`. Seven
reports of Playwright specs that failed or passed intermittently on a clean
checkout in a cloud container. Each was read, given a hypothesis, forced
(docs/testing.md: the race is forced, not repeated) and classified:

- **PRODUCT**: a user could hit it. Fixed in the product, failing test first.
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
  lines added; no forcing code is committed.

## Results

| # | Test | Cause | How it was forced | Class | What changed |
|---|------|-------|-------------------|-------|--------------|
| 1 | `signal-excluded-rows.spec.ts:19` (40 points, 41 expected) | Signal processing's Create adds the worksheet to the Library, THEN loads the `analysisResultActions` chunk, makes the new worksheet active and closes. The spec moved on at the Library row: its own `setActive(source)` could land first and be undone, so the second derivative ran on the 40-row first derivative. Not an off-by-one: the product computed the right thing for the worksheet that was active. | `page.route` delay on `**/assets/analysisResultActions-*.js`. 120 ms: fails 3 of 3 with exactly "Expected length: 41, Received length: 40". 250 and 600 ms: fails every time (the tool window closes under the spec). | TEST | The spec waits for the tool window to be gone after Create (the button itself is renamed while busy, so it cannot be the signal). Passes 5 of 5 at 120 ms, and at 250 and 600 ms. |
| 2 | `desktop-shell.spec.ts:144` (second "Save changes" question never appears) | `closeGuard.ts` kept its busy flag until the shell's REPLY to `close_decision(false)` came back, but the shell is armed again as soon as it HAS the decision. A close request in between was acknowledged and dropped: no question, window stays open. A user who presses the close button again straight after Cancel hits it. | Browser: `page.route` holds the `close_decision` response 1.5 s: fails 3 of 3 at the reported line. Unit: `closeGuard.reask.test.ts` holds the reply with a deferred, dispatches the request into that window, releases (fails before the fix). | PRODUCT | `closeGuard.ts`: a request that arrives while "keep open" is being delivered is remembered and answered once that answer is over; a request during a close that is going ahead is still not re-asked. New unit test (2 cases). CHANGELOG line. Browser spec unchanged: 5 of 5 with the 1.5 s hold. |
| 3 | `layout-fit.spec.ts:437` ("newest toast clipped at 820x700") | The spec's locator was "the last toast reading `imported 1 file`", resolved afresh on every call. An earlier import's toast is usually still up when the Library row appears and this import's toast follows the row, so the visible and slide-in waits passed on the earlier toast and the rect was read from the new one mid slide-in (`translateY(6px)`; measured top 687 against the row's 681, 400 ms later 681). In the bottom chip row 6 px is past the window edge. The slide-in itself is by design. | The waits pinned to the toast found when the row appears (an earlier one in 15 of 15 iterations), then wait for a toast node that was not there before the drop, then measure; slide-in slowed to 700 ms through CDP `Animation.setPlaybackRate`. Fails 5 of 5 with the reported message. | TEST | The spec marks the toasts that are up before the drop and waits for one that is not marked. Passes 5 of 5 under the slowed slide-in with 4x CPU throttle. |
| 4 | `refl-workspace-sharing.spec.ts:76` ("the engine's answer" missing) | `fit()` reads the job result in a response handler nobody awaits, and checked it as soon as the status chip showed the outcome. The screen has the answer before the runner has read its body; on a busy runner the check saw `null`. | A 1.5 s delay before the handler reads the body: fails 3 of 3 with "the engine's answer". | TEST | `fit()` and the shared `runCaptured()` (`e2e/utils/reflWs.ts`, same pattern) wait until the handler has stored the answer. All three tests of the spec pass 5 of 5 with the delay in place. |
| 5a | `figure-page-text-notes.spec.ts:23` | The preview render waits its turn. Every matplotlib render in the server goes through one process-wide lock (`calc/render_lock.py`, by design). Measured on a private server with the spec's own request: 1.5 to 2.1 s alone; 4, 8 and 16 at once finish strictly one after another (16 at once: 1.7 s to 26.6 s, all 200). With 4 workers on export-heavy specs the request was sent 1.4 to 2.7 s into the test and not answered inside the spec's 20 s. | `page.route` delay of 21 s on `/api/export/figure-page`: fails 2 of 2 at line 45 (`toBeVisible`, 20 s), the same line and message as 3 of 3 failures under 4 workers. | LOAD ONLY | Nothing. The same queue fails `figure-page-fits.spec.ts` and `export-roundtrip.spec.ts:91` under 4 workers (both pass alone); CI runs one worker. |
| 5b | `regression-matrix-screen.spec.ts:248` ("a break view mounts one legend": null) | `settledScreen()` says settled when the panels have their lines and two reads 250 ms apart agree. An X-break row's legend and title come in their own lazy chunk (`PanelFigureText`) and mount after the panels, which are still while it loads. Under 8x CPU throttle the legend came 1.2 s after the panels. | `page.route` delay of 2 s on `**/assets/PanelFigureText-*.js`: fails 3 of 3 with the reported message. | TEST | `settledScreen` takes a `withLegend` flag that makes the legend part of "settled"; the break test passes it. Passes 5 of 5 with the delay. |
| 6 | `refl-workspace-groups-dream-check.spec.ts:40` (180 s bound) | The sampler runs one at a time in the server. Alone: 78 s. Three copies side by side (bound lifted in a scratch copy to see the real times): 94 s, 175 s (89 s waiting, then its own run) and 242 s (81 s pending in the job pool, more waiting, then its own run). Each sampler took its normal time; the second and third were waiting. | Not a race: the measurement above is the evidence. 175 s and 242 s against 180 s is the reported "2 of 3". | LOAD ONLY | Nothing. |
| 7 | `refl-workspace-drag.spec.ts` "first data set off…" | No failure message was recorded. One cause is certain: the test ends in `runCaptured()`, which had the race of #4. | The 1.5 s delay of #4 in `runCaptured()`: fails 3 of 3 with the old helper ("the engine's answer"), passes 5 of 5 with the new one. | TEST (one cause) | Covered by the helper fix of #4. Whether this was the failure seen locally is not known; if it shows again with another message it is a new, unexplained flake. |

## Seen on the way, not changed

- **`refl-workspace-groups-dream-check.spec.ts:40`, second estimate.** After
  "Re-estimate uncertainty" on the saved fit, the intervals table was visible
  0.13 to 0.17 s after the click in every run (a sampler run takes about 78 s),
  so that check and the "does not reproduce" check after it pass before the
  second run has answered. It cannot flake; it also does not test the second
  run. Waiting for that run would add a second sampler under the same bound,
  so it is left for the owner to decide.
- **Signal processing, the moment after Create (#1).** The new worksheet is
  already active when it appears; the tool then activates it again a moment
  later. Selecting another worksheet in that moment (one chunk load on a local
  server) is undone. Too narrow to call a bug; noted because the spec found it.
- **Close guard, the other order (#2).** If the shell sends a close request
  BEFORE it has processed "keep open", the shell's own state machine
  (`desktop_close_guard.py`, `close_guard.rs`) uses that decision as the answer
  to the new request and re-arms; the page's later question is then answered
  to an armed shell, which ignores it, and the next close press asks afresh.
  That order needs two close presses inside one local round trip and was not
  reproduced; the shell side is unchanged.
- **Running the suite with several workers on one server** is what turns the
  render lock and the sampler queue into failures. The local default is half
  the cores; CI uses one.

## Checks (on the branch head, 2026-12-26)

- `npx tsc -b --force`: clean. `npx eslint` on the eight changed files: clean.
- `npm test` (whole unit suite, 3 workers): 4,122 files and 42,249 tests
  passed, 2 expected failures, 11 skipped.
- `npm run build`: 791.4 kB eager (budget 796.9 kB), the same as before the
  change (the close guard is lazy).
- `uv run ruff check src tests tools`, `uv run mypy src`: clean. No backend
  code was touched, so no pytest file applied.
- Browser: each touched spec passed 5 times on its own under its forced
  condition (table above), and `signal-excluded-rows`, `desktop-shell`,
  `layout-fit`, `regression-matrix-screen`, `refl-workspace-drag` and
  `refl-workspace-sharing` passed whole without forcing (47 tests).
