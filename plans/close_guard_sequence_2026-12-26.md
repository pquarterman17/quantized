# Close guard: numbered close requests (2026-12-26)

Fixes BUG-052 (`plans/BUGS_AND_ISSUES.md`). Files: `src/quantized/desktop_close_guard.py`,
`src/quantized/desktop_pywebview.py`, `src-tauri/src/close_guard.rs`, `src-tauri/src/close_flow.rs`,
`src-tauri/src/shell_channel.rs`, `src/quantized/routes/desktop_window.py`, `frontend/src/lib/closeGuard.ts`.

## Protocol before

1. The page arms the guard (`close_guard {armed}`).
2. On a close press while armed, the shell holds the close and dispatches `qz:close-requested` (no payload).
3. The page acknowledges (`close_ack`) every event; no acknowledgement in 3 s brings the native
   "not responding, close anyway?" question.
4. The page asks Save / Don't save / Cancel and posts `close_decision {close}`.
5. The shell honours a decision whenever it is holding a request.

The fault: the page was busy until the REPLY to `close_decision {close: false}` came back; the shell was armed
again as soon as it HAD the decision. A request sent in between was acknowledged and dropped. Remembering it in
the page alone is not a fix: the page cannot tell whether the shell saw the second press before or after "keep
open", and in the "before" order the shell had already used the old "keep open" for the new request.

## Protocol after

- **The shell numbers requests.** Every request it sends to the page carries `detail.seq`, an integer that only
  grows (never reused, also across disarm and re-arm; numbers may be skipped). The number the shell holds
  changes exactly when a request is sent. While the native question is up nothing is sent, so the held number
  stands.
- **The page echoes.** `close_decision {close, seq}` names the request being answered.
- **The shell honours one number.** A decision counts only if `seq` equals the newest number sent. Older (the
  user closed again since), never sent, or absent: ignored; the window stays and the request stays held.
- **The page asks one question at a time.**
  - A newer request that arrives *before the decision is on its way* (question on screen, Save still writing,
    the page still leaving) is covered by the question in hand: the decision names the newer number.
  - A newer request that arrives *while a decision is being delivered* is remembered and answered next, once,
    after the delivery ends (whether it succeeded or failed), with the work read again.
  - After "Don't save" to the save question, a further request about the same work (same dirty revision) is
    closed without a second question, while that close is on its way and for 5 s after its decision was
    delivered (`DISCARD_STANDS_MS`). Cancel, a failed Save, any change to the work, or those 5 s ending: the
    next request is asked again. "Close anyway" about a running job is not such an answer.
  - If the work changed while the page was leaving (after the answer, before the decision is sent), the page
    asks about it and does not close.
  - An event without a valid number is not acknowledged and not answered.
- **Unchanged:** `close_ack` (not numbered: it only says the page is alive), the 3 s deadline (a repeat in the
  wait does not postpone it), the native question and its override, disarm on dispose, `PageGone`.

### A decision without a number (compatibility)

Page and shells ship in one build, so nothing is negotiated. The fail-closed choice was made: **refuse**.
`POST /api/desktop/window/close_decision` requires `seq` (integer, at least 1; strict, so no string, float or
boolean) and answers 422 without telling the shell. Both state machines also ignore a decision whose number is
absent, and the Tauri pipe treats a `seq` that is not a non-negative integer as a junk line. "Treat it as
answering the oldest request" was rejected: it is the old behaviour that let a stale answer stand in.

### Choices made on the way

- **Any decision that is not the newest number is ignored**, not only older ones: a number the shell never sent
  cannot come from this build's page.
- **The number is formatted into the evaluated script.** The script was a constant; it is now constant apart
  from one integer the shell formats itself (`ask_script`). Nothing from the page or a file goes in.
- **The numbering is done by the caller, under the state's lock**, and passed in the `CloseRequested` event. The
  state machines stay pure, and the Rust `State` enum needed a field only where a request is held.
- **No reply from the shell to a decision.** The Tauri pipe carries notices one way; a reply would need a new
  request/reply path or a second evaluated script. The page instead converges without one: a decision the shell
  ignored as stale is always followed by the newer request reaching the page, and the page then answers that.
  The "same work after Don't save" rule exists for this: without it, a request that reaches the page after
  the reply to an ignored "close" would ask a second question after the page had already left.

## Interleavings

S = shell, P = page. `req n` = S sends request n. `keep n` / `close n` = P's decision for n.

| # | Order of events | Shell ends | Page | Outcome |
|---|---|---|---|---|
| 1 | req 1, P asks, Cancel, `keep 1` taken | armed | idle | window stays |
| 2 | req 1, Cancel, `keep 1` taken by S, **req 2 before P has the reply** (the bug) | holds 2 | remembers 2, asks once after the reply | second question; its answer is honoured |
| 3 | req 1, Cancel, **req 2 at S before `keep 1` arrives** | ignores `keep 1`, holds 2 | same as 2 | same as 2: both orders converge |
| 4 | req 1, question up, req 2 | holds 2 | one question, refocused; answer names 2 | honoured; no second question |
| 5 | req 1, Save chosen and still writing, req 2 | holds 2 | covered; `close 2` or `keep 2` when Save ends | honoured |
| 6 | req 1, Don't save, page leaving (decision not sent), req 2 | holds 2 | not asked; sends `close 2` | closes |
| 7 | req 1, Don't save, `close 1` sent, **req 2 at S first** | ignores `close 1`, holds 2 | remembers 2; same work, so `close 2`, no question | closes |
| 8 | as 7, but req 2 reaches P only after the reply | holds 2 | idle; same work, so `close 2`, no question | closes |
| 9 | as 8, but the work changed after Don't save | holds 2 | asks about the new work | answer honoured |
| 10 | req 1, Cancel, `keep 1` fails to deliver, req 2 during it | holds 2 (or 1 then 2) | toast; remembered request asked | answer honoured |
| 11 | req 2 remembered, guard disposed | disarmed by the dispose | nothing opens, nothing more sent | next close goes ahead unasked, as for any disarmed page |
| 9a | Don't save or Save, page leaving, the work is edited (with or without a second press) | holds the newest | asks about the edit; sends no `close` | answer honoured |
| 9b | Don't save taken as in 8, but the window stayed and close is pressed more than 5 s later | holds it | asks again | answer honoured |
| 12 | several requests during one delivery | holds the newest | one more question; answer names the newest | honoured |
| 13 | second question, but the work was saved meanwhile | holds 2 | no question; `close 2` | closes |
| 14 | duplicate `keep 1` / `close 1` after it was taken | armed, or holding 2 | - | ignored both ways |
| 15 | decision with no number, or one never sent | still holding | - | ignored; held request can still be answered |
| 16 | disarm, re-arm, new request | holds a new number | - | a decision left over from before does not match |
| 17 | page silent for 3 s (any request number) | native question | - | "Close anyway" closes; "Keep open" re-arms: unchanged |
| 18 | native question up, close pressed again | no new number, nothing sent | - | the page's answer to the request it has still counts: unchanged |
| 19 | event without a number | - | not acknowledged | the shell's 3 s question, if a shell sent it |

### The invariants

1. **No close with unsaved work without the user's answer.** The shell closes only on `close n` for the request
   it holds; the page sends `close` only after Save succeeded, after Don't save, or with nothing to ask. Rows
   6-8 carry one Don't save to a newer request about the *same* work, for at most 5 s after it was delivered;
   rows 9, 9a and 9b show that changed work, and the same work later, are asked again.
2. **At most one question.** A question starts only from idle or when the previous answer has fully ended.
3. **No press dropped, no question whose answer is ignored.** Rows 2-5, 12: every press is covered by the
   question on screen or gets the next one, and that question's answer names the number the shell holds.
4. **The page leaves only when the shell will close.** In rows 6-8 the "close" the shell ignored is followed by
   one it takes. One case remains, and it is not new: see below.
5. **Existing protections.** Rows 11, 17, 18 and 10.
6. **Missing number.** Row 15.

### Not closed by this change

If the page does not acknowledge within 3 s and the user answers the native question with "Keep open", the shell
is armed again and holds nothing. A page that then wakes up still shows its question, and the shell ignores the
answer; on "Don't save" the page has stopped its jobs and written its autosave while the window stays. This is
the behaviour before the change (the comment on `leave()` describes it, and it is why the project lock is not
released there). Numbers cannot fix it: the page is not told the request was withdrawn. It needs a message from
the shell to the page on that override; not done here, to keep the timeout path exactly as it was. In that
case a close pressed within 5 s of the ignored "Don't save", with the work unchanged, closes without a second
question; later, or after any change, it asks.

Also as before: a `close_decision` request that never gets any reply (no error either) leaves the page waiting,
acknowledging further requests and showing nothing. `postJSON` has no timeout; not changed here.

In row 9a the page has already stopped its jobs and written its autosave when it asks again; Cancel there
leaves the window open in that state. Asking was chosen over closing on work nobody was asked about.

## What each test proves

**Python, `tests/test_desktop_close_guard.py`** (pure machine, then the pywebview wiring with forced threads)
- the five transition tables, updated: every event from every state, with numbers
- `only_the_held_request_s_number_answers_it`: older, never sent, zero, absent; close and keep; all three holding states
- `request_then_keep_open...`, `keep_open_then_request...`, `both_orders_end_holding_the_second_request`: rows 2, 3
- `a_duplicate_decision_answers_nothing_twice`: row 14
- `the_acknowledgement_keeps_the_number...`: a repeat in the wait takes a new number and keeps the deadline
- `no_number_is_taken_while_the_not_responding_question_is_up`: row 18
- wiring: each request's script has the next number; numbers survive disarm (row 16); both orders through
  `CloseGuard` (rows 2, 3); a decision without a number is refused and the request is still answerable (row
  15); the native question still comes for a numbered repeat (row 17)
- `tests/test_desktop_bridge_routes.py`: the route forwards `seq`; a body without one, or with a string, float,
  boolean, null or zero, is 422 and the shell is told nothing
- `tests/test_shell_channel_protocol.py` with `tests/fixtures/shell_channel_protocol.jsonl`: the notice on the wire

**Rust, `src-tauri/src/close_guard_tests.rs`**: the same tables and the same seven numbered cases, plus the
update intent through a numbered second request. `shell_channel_tests.rs`: the fixture's numbered notices, the
junk `seq` lines, and a notice without `seq` parsing as unnumbered.

**Page, `frontend/src/lib/closeGuard.sequence.test.ts`**: a model of the shell's guard takes the decisions; each
decision's arrival at the shell and its reply to the page are held on deferreds. Rows 2, 3 (answered both
Cancel and Don't save), 4, 5, 6, 7, 8, 9, 9a (after Don't save and after Save), 9b (the clock is a stubbed
`performance.now`), 10, 11, 12, 13, 19, repeated numbers, and "Cancel takes back an earlier Don't save". Run
against the guard as it was before the change, 14 of the first 16 written fail.
`closeGuard.jobs.test.ts`: "Close anyway" about a job is not an answer about the work.
`closeGuard.test.ts`: the earlier cases, with numbered requests.

**Browser, `frontend/e2e/specs/desktop-shell.spec.ts`**: the decisions now assert the number of the request they
answer. `e2e/utils/fakeShell.ts` numbers its requests; it keeps no guard state (it never did).

## What was run, and what was not

Run in this container:
- `ruff check src tests tools`, `mypy src`: clean
- `pytest -n 4` on `tests/test_desktop_*.py`, `test_shell_channel_protocol.py`, `test_openapi_snapshot.py`,
  `test_repo_integrity.py`: all pass except 8 tests in `test_desktop_bridge.py`,
  `test_desktop_bridge_path_shapes.py` and `test_desktop_project_open.py`, which fail identically on `main`
  without this change (project-file naming and permissions; not touched here)
- `rustc --test src-tauri/src/close_guard.rs`: the pure module and its tests, standalone: 18 pass
- `rustfmt --check` on the changed Rust files
- frontend: `npm ci`, `npx tsc -b --force`, `eslint` on the changed files, the whole unit suite, `npm run build`
  (eager 793.9 kB, budget 796.9 kB, not changed)
- browser: `desktop-shell.spec.ts` and `project-model-desktop.spec.ts`, 100 % project, with the container's
  Chromium through a local wrapper config that is not committed (the pinned build is not installed, and video
  was turned off because there is no ffmpeg). `project-model-desktop.spec.ts:97` failed once in four runs, at
  its Escape on the "Open" question, before any close request is sent; it passed the other three times and was
  not looked into
- forced: a scratch copy of the "Cancel, then Save" test that fetches `close_decision`, holds the response
  1.5 s, then fulfils it: 5 of 5 pass. The forcing code is not in the spec

Not run:
- **`cargo test` in `src-tauri`, and any build of the Tauri crate.** The container has cargo but not the GTK /
  WebKit system libraries the crate links, and they are not installable here. So `close_flow.rs` (numbering
  under the lock, `ask_script`, passing `seq` on) and `shell_channel.rs` with `shell_channel_tests.rs` were
  **not compiled**. What stands in: the pure module ran standalone (above), and the `Notice` enum's serde
  attributes and the script format were checked in a scratch crate with the same lines. CI must confirm the rest.
- The browser test against `main` with the hold (the 3-of-3 failure is as reported; the failing-first evidence
  here is the page test file against the old guard).
- The real shells: no pywebview or Tauri window was driven.
- The whole backend suite and the 125 % / 200 % browser projects.
