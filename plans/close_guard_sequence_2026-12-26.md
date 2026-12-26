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
  grows (never reused, also across disarm and re-arm; numbers may be skipped). The shell takes the number when it
  decides to send the request. While the native question is up nothing is sent, so the held number stands.
- **A request that could not be sent gives its number back.** If the send fails (pywebview's `run_js` raises; Tauri's
  `eval` is refused or there is no main window), the page never got that number, and its question, if it has one,
  still names the request before it. The shell goes back to holding that request: `Unsent {seq, previous}`, phase
  and deadline unchanged, so the "not responding" question comes exactly when it would have. With no request
  before it, the shell holds no number (0): no decision is taken, whatever it names, and the deadline brings the
  native question, as on `main`. Numbers are given out in order but can arrive out of order (pywebview sends each from its own thread):
  the page acknowledges and drops a number older than the newest it has seen.
- **The page echoes.** `close_decision {close, seq}` names the request being answered.
- **The shell honours one number.** A decision counts only if `seq` equals the number it holds. Older (the user
  closed again since), never sent, or absent: ignored; the window stays and the request stays held.
- **The page asks one question at a time.**
  - A newer request that arrives *before the decision is on its way* (question on screen, Save still writing,
    the page still leaving) is covered by the question in hand: the decision names the newer number.
  - A newer request that arrives *while a decision is being delivered* is remembered and answered next, once,
    after the delivery ends (whether it succeeded or failed), with the work read again.
  - An event without a valid number is not acknowledged and not answered.
- **"Don't save" answers the work, not only the request.** The answer is about the work as it then was: the
  document (`docEpoch`) at its dirty revision. It also answers
  - every request that arrives while the resulting `close` is being delivered (the shell held a newer request,
    or took one just then), and
  - otherwise the first request that finds the page idle, once, and only if it **arrives within 5 s of the
    reply** to that `close` (`HELD_REQUEST_WINDOW_MS`: the newer request reached the page only after the reply;
    it was sent before the shell had the `close`, so it is moments behind). Later, the press is a new one and is
    asked about.

  Whether it does is settled **when the request is taken up**, synchronously, and carried with the request; a
  request that joins the one in hand shares it. The clock is read once, at that moment, for the idle case only,
  and never again for that request. The work is compared at every check, so changed
  work is always asked about. Cancel, Keep open, a failed Save or a failure to ask takes the answer back for
  good. "Close anyway" about a running job is not such an answer.
- **Leaving is what it was.** `leave()` stops the jobs, fires the page-hide path, waits for storage and sends
  `close`; apart from the number and the "Closing…" cover (BUG-053) it is the function on `main`. It asks nothing:
  the cover keeps the user from editing until the decision's reply.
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
- **A failed send is an event of the pure machine** (`Unsent`), not a rule of the wiring, so it is tested in both
  languages. The number is taken before the send because the page can answer before the send returns
  (pywebview's `run_js` blocks until the page has run the script). Which number to go back to is kept by a small
  pure ledger beside the machine (`Sends`): sends overlap, and two can fail in either order.
- **"Don't save" carries over by a rule settled at arrival** (above). A first version let it stand for 5 s after
  the decision was delivered and read the clock late, after the jobs query and again after leaving; on a slow
  machine the answer ran out on the way and the user was asked again with jobs stopped and the page-hide fired. A
  second version had no bound at all for the idle case: a close pressed an hour after a "Don't save" that did not
  close the window went ahead unasked. Too permissive; the bound is back, read once.
- **Why a bound read at arrival is not the wall-clock dependence `docs/testing.md` warns about.** That warning
  is about a test (or a rule) whose outcome depends on how fast a loaded machine gets through the code. Here the
  two instants compared
  are both events from outside the page's own work: the reply to `close` coming back, and the next request
  arriving. Nothing the page does in between or afterwards (jobs query, stopping jobs, storage) is inside the
  interval, so a slow page cannot change the outcome; a blocked page delays both readings together. What the
  bound measures is the shell's delay in delivering a request it had already sent, and exceeding it fails closed:
  the user is asked, and the answer is honoured. The tests stub `performance.now` and wait on state.

## Interleavings

S = shell, P = page. `req n` = S sends request n. `keep n` / `close n` = P's decision for n. "Leaves" counts how
often the page ran its leave path (jobs stopped, page-hide fired).

| # | Order of events | Shell ends | Page | Outcome |
|---|---|---|---|---|
| 1 | req 1, P asks, Cancel, `keep 1` taken | armed | idle | window stays |
| 2 | req 1, Cancel, `keep 1` taken by S, **req 2 before P has the reply** (the bug) | holds 2 | remembers 2, asks once after the reply | second question; its answer is honoured |
| 3 | req 1, Cancel, **req 2 at S before `keep 1` arrives** | ignores `keep 1`, holds 2 | same as 2 | same as 2: both orders converge |
| 4 | req 1, question up, req 2 | holds 2 | one question, refocused; answer names 2 | honoured; no second question |
| 5 | req 1, Save chosen and still writing, req 2 | holds 2 | covered; `close 2` or `keep 2` when Save ends | honoured |
| 6 | req 1, Don't save, page leaving (decision not sent), req 2 | holds 2 | joins the request in hand; sends `close 2` | closes; leaves: 1 |
| 7 | req 1, Don't save, `close 1` sent, **req 2 at S first** | ignores `close 1`, holds 2 | remembers 2; same work, so `close 2`, no question | closes; leaves: 2 |
| 8 | as 7, but req 2 reaches P only after the reply | holds 2 | idle; first request after, same work: `close 2`, no question | closes; leaves: 2 |
| 9 | as 7 or 8, but the work changed after Don't save | holds 2 | asks about the new work | answer honoured |
| 9a | Don't save or Save, page leaving, the work is edited (with or without a second press) | holds the newest | not asked: `close` for the newest | closes; the edit cannot be made by the user (BUG-053: the page is covered) |
| 9b | Don't save, but the window stayed (`close 1` not delivered, or the native "Keep open" of row 17 came first); close pressed again, same work | holds 2 | within 5 s of the reply: as row 8, once. Later: asks "Save changes?" | answer honoured |
| 9c | as 7, but request 2 finds a job running: asked about the job only; Keep open | armed | answer taken back | the next press asks "Save changes?" about the same work |
| 9d | as 7 or 8 (request 2 arrived in time), and the jobs query or the leave for request 2 takes any time | holds 2 | same as 7 / 8: settled when 2 was taken up | closes, no question |
| 10 | req 1, Cancel, `keep 1` fails to deliver, req 2 during it | holds 2 (or 1 then 2) | toast; remembered request asked | answer honoured |
| 11 | req 2 remembered, guard disposed | disarmed by the dispose | nothing opens, nothing more sent | next close goes ahead unasked, as for any disarmed page |
| 12 | several requests during one delivery | holds the newest | one more question; answer names the newest | honoured |
| 13 | second question, but the work was saved meanwhile | holds 2 | no question; `close 2` | closes |
| 14 | duplicate `keep 1` / `close 1` after it was taken | armed, or holding 2 | - | ignored both ways |
| 15 | decision with no number, or one never sent | still holding | - | ignored; held request can still be answered |
| 16 | disarm, re-arm, new request | holds a new number | - | a decision left over from before does not match |
| 17 | page silent for 3 s (any request number) | native question | - | "Close anyway" closes; "Keep open" re-arms: unchanged |
| 18 | native question up, close pressed again | no new number, nothing sent | - | the page's answer to the request it has still counts: unchanged |
| 19 | event without a number | - | not acknowledged | the shell's 3 s question, if a shell sent it |
| 20 | req 1 acknowledged, question up; **req 2 cannot be sent** | holds 1 again, waiting for an acknowledgement until 3 s after the second press | its question names 1 | the answer is honoured; with none in 3 s, the native question, as on `main` |
| 21 | req 1 sent, not yet acknowledged; **req 2 cannot be sent**; then the acknowledgement of 1 | holds 1, acknowledged; the deadline was the first one's | question names 1 | honoured |
| 22 | req 1 delivered; req 2 and req 3 both on their way, both fail, in either order | holds 1 | question names 1 | honoured |
| 23 | req 1 cannot be sent, nothing held before | holds no number; takes no decision | nothing | native question at the deadline: unchanged from `main` |
| 23a | as 23, and an acknowledgement arrives (a send that hung before a native "Keep open" gets through late; the page asks about that older request) | ignores the acknowledgement and the answer; deadline keeps running | question about a request the shell no longer holds | native question at the deadline; it used to become "acknowledged, no number" and could not be closed |
| 23b | a request is acknowledged by such a stray acknowledgement while its own send is still on its way, and the send then fails, nothing held before | no deadline is left: native question at once | - | "Close anyway" closes; "Keep open" re-arms |
| 24 | req 2 reaches P before req 1 (sent from two threads) | holds 2 | asks for 2; acknowledges and drops 1 | one question; answer names 2, honoured |

### Why the "Don't save" rule is right in every row

The page keeps two things: `answered`, the work "Don't save" has answered for the request in hand, and
`discarded`, the same kept for one request taken up from idle, with the time the reply to its `close` came back. `asks()` is "there is unsaved work, and it is not
the work `answered` names", with the work read at that moment.

- Rows 1-5, 10-13: no "Don't save" was given, both are empty, and the page asks as on `main`. Any keep-open
  clears both (`stay()`), so nothing survives a Cancel (row 9c, and its variant where the next press arrives
  during the keep-open's delivery).
- Row 6: the request in hand has the user's own answer; a request that joins it shares `answered`.
- Row 7: request 2 was remembered during the delivery of `close 1`. It is started with `answered` from the
  request that just ended, before anything is awaited. The work is unchanged, so no question; `close 2`.
- Row 8: nothing was remembered. Request 2 arrives with the page idle, moments after the reply, and takes
  `discarded`, which is emptied in the same step. Same as row 7 from there.
- Row 9: `answered` names the old work; the comparison fails at the check, so the question is asked. The same
  if the change comes while request 2 is waiting for the jobs query (tested), or if another document was opened.
- Row 9b: the window stayed, so the next press is a new one. Inside 5 s of the reply the page cannot tell it
  from row 8 and treats it the same, once. After that it finds `discarded` too old, empties it, and asks; so does
  every request after the one use.
- Row 9d: the decision was made when the request arrived, so a 5 s jobs query, 10 s of stopping jobs and
  10 s of storage change nothing (tested with a clock that jumps a minute).
- A chain (the shell held 3 when `close 2` arrived): if 3 arrives during the delivery of `close 2` it is
  remembered and inherits `answered`, as in row 7; if it arrives after the reply and row 8 already used
  `discarded`, it is asked. That question's answer names 3 and is honoured: asking is the safe side.

### The invariants

1. **No close with unsaved work without the user's answer.** The shell closes only on `close n` for the request
   it holds; the page sends `close` only after Save succeeded, after Don't save, or with nothing to ask. Rows
   6-8 carry one Don't save to a newer request about the *same* work (same document, same revision) that
   arrives during the delivery or within 5 s of the reply; rows 9, 9b and 9c show that changed work, the same
   work later, and the same work after a keep-open, are asked again.
2. **At most one question.** A question starts only from idle or when the previous answer has fully ended.
3. **No press dropped, no question whose answer is ignored.** Rows 2-5, 12, 24: every press is covered by the
   question on screen or gets the next one, and that question's answer names the number the shell holds. Rows
   20-22: the shell never holds a number the page did not get while the page has a question about an earlier one.
4. **The page leaves only when the shell will close.** In rows 7 and 8 the page leaves twice, once for each
   `close` it sends; the shell ignores the first and takes the second. The second leave is not skipped: it is the
   one just before the window really closes, the page was live in between (a pop-out reopened, a preference
   changed, a new recovery copy pending), and every step of leaving is safe to repeat (it is what a browser tab
   does each time it is hidden). Two cases remain where the page leaves and the window stays; neither is new: see
   below.
5. **Existing protections.** Rows 11, 17, 18 and 10; rows 20, 21 and 23 keep the deadline they had.
6. **Missing or stale number.** Rows 14, 15, 16.

### Not closed by this change

If the page does not acknowledge within 3 s and the user answers the native question with "Keep open", the shell
is armed again and holds nothing. A page that then wakes up still shows its question, and the shell ignores the
answer; on "Don't save" the page has stopped its jobs and written its autosave while the window stays. This is
the behaviour before the change (the comment on `leave()` describes it, and it is why the project lock is not
released there). Numbers cannot fix it: the page is not told the request was withdrawn. It needs a message from
the shell to the page on that override; not done here, to keep the timeout path exactly as it was. A close
pressed within 5 s of that ignored "Don't save", with the work unchanged, closes without a second question;
later, or after any change, it asks (row 9b).

In rows 20 and 21, a decision for request 1 that reaches the shell while request 2 is still being sent is ignored
(the shell holds 2 at that moment); when the send then fails the shell holds 1 again, the page has nothing more to
say, and the native question comes at the deadline. `main`, which takes any decision while it holds a request,
took that decision instead (and with it dropped the second press). It needs a failed send and a decision in the
same instant, and it ends with the user being asked, so it was left on the safe side.

Acknowledgements carry no number: one only says the page is alive. That is enough while the shell holds a number.
Either the page has that request, or it is on its way (as on `main`), or its send fails and the shell goes back to a
request the page has, or to none. Holding none is the one state where "alive" says nothing about a request the page
can answer, so there the acknowledgement is ignored (row 23a), and a lost send that finds the guard already
acknowledged asks natively at once (row 23b). In row 23a the page's question about the older request stays on
screen and its answer is ignored, as in the "Keep open" case above.

After a "Don't save" whose `close` the shell ignored, the next request may be asked about a running job only.
That prompt can stay up for any length of time, and "Close anyway" on it then closes without asking about the
save again, as long as the project is unchanged: the work is read again at that click, and nothing else is.

Also as before: a `close_decision` request that never gets any reply (no error either) leaves the page waiting,
acknowledging further requests and showing nothing. `postJSON` has no timeout; not changed here.

An edit made while the page is leaving would be closed over without a question (row 9a). Asking again at the end of
`leave()` was tried and taken out, because Cancel on that question left the window open with jobs stopped and
pop-outs closed. Since BUG-053 the page is covered while leaving, so the user cannot make one; work already under
way that writes to the project by itself still can.

## What each test proves

**Python, `tests/test_desktop_close_guard.py`** (pure machine, then the pywebview wiring with forced threads)
- the five transition tables: every event from every state, with numbers
- `only_the_held_request_s_number_answers_it`: older, never sent, zero, absent; close and keep; all three holding states
- `request_then_keep_open...`, `keep_open_then_request...`, `both_orders_end_holding_the_second_request`: rows 2, 3
- `a_duplicate_decision_answers_nothing_twice`: row 14
- `the_acknowledgement_keeps_the_number...`: a repeat in the wait takes a new number and keeps the deadline
- `no_number_is_taken_while_the_not_responding_question_is_up`: row 18
- `a_request_that_was_not_sent_gives_the_number_back`, `an_unsent_notice_for_another_request_changes_nothing`,
  `the_timeout_of_a_lost_repeat_is_the_one_it_had`: `Unsent` from every state; phase and deadline kept
- `a_lost_request_with_none_before_it_leaves_no_number_to_answer`,
  `a_request_lost_after_a_lost_first_one_also_leaves_no_number`: row 23; no decision is taken, the native
  question and its override still work
- `an_acknowledgement_while_no_number_is_held_changes_nothing`,
  `a_request_lost_after_a_stray_acknowledgement_asks_the_user_at_once`: rows 23a, 23b; in the wiring,
  `a_late_send_s_acknowledgement_does_not_hide_a_lost_request` (a `run_js` that hangs past the native "Keep
  open", a second request lost, the hung send delivered, acknowledged and answered: not taken, native question at
  the deadline) and `a_request_lost_after_a_stray_acknowledgement_gets_the_native_question`
- `sends_name_the_request_to_go_back_to`, `sends_lost_in_either_order_go_back_past_each_other`,
  `a_lost_send_goes_back_to_a_later_delivered_request_not_past_it`: the ledger (row 22)
- wiring: each request's script has the next number; numbers survive disarm (row 16); both orders through
  `CloseGuard` (rows 2, 3); a decision without a number is refused and the request is still answerable (row
  15); the native question still comes for a numbered repeat (row 17)
- wiring with `run_js` raising on the second request: after and before the acknowledgement the page's answer to
  request 1 closes, and one for the undelivered 2 does not (rows 20, 21); keep-open for 1 is taken and no native
  question follows; the native question still comes at the first deadline (row 21 with a silent page) and 3 s
  after the second press (row 20); two failures in either order (row 22); a lost first request (row 23); a
  request delivered after a lost one is the one held
- `tests/test_desktop_bridge_routes.py`: the route forwards `seq`; a body without one, or with a string, float,
  boolean, null or zero, is 422 and the shell is told nothing
- `tests/test_shell_channel_protocol.py` with `tests/fixtures/shell_channel_protocol.jsonl`: the notice on the wire

**Rust, `src-tauri/src/close_guard_tests.rs`**: the same tables, the same seven numbered cases and the same
`Unsent` and `Sends` cases, plus the update intent through a numbered second request and through a lost one.
`shell_channel_tests.rs`: the fixture's numbered notices, the junk `seq` lines, and a notice without `seq`
parsing as unnumbered. `close_flow.rs` (numbering and the ledger under the lock, `ask_script`, reporting a failed
`eval`) has no test of its own; it is compiled.

**Page, `frontend/src/lib/closeGuard.sequence.test.ts`**: a model of the shell's guard takes the decisions; each
decision's arrival at the shell and its reply to the page are held on deferreds, and so is the answer to the jobs
query. Rows 2, 3 (answered both Cancel and Don't save), 4, 5, 6, 7 and 8 (with the number of leaves), 9, 9a
(after Don't save and after Save: one `close`, no question, one leave), 10, 11, 12, 13, 19, 24, repeated
numbers, and another document at the same revision. "Don't save and a slow page" has `performance.now` stubbed.
Row 9b: a request arriving 4,999 ms after the reply closes without a question, once; one arriving 5,001 ms
after is asked "Save changes?" with the work unchanged, and so is one long after the native "Keep open"; with
the reply held for 6 s, the 5 s still count from the reply (not from the answer, nor from the send). Row 9d,
the clock jumping a minute after the request arrived: a held jobs query (remembered request, and idle request
that arrived in time), a held leave (both), a jobs query with no answer (asked about the job only; "Close
anyway" closes), a request joining the one in hand, and changed work still asked.
`closeGuard.jobs.test.ts`: "Close anyway" about a job is not an answer about the work; row 9c, with the next
press after and during the keep-open's delivery and the work unchanged; the same when the job question cannot
be shown (the page says so and stays open): that takes "Don't save" back too.
`closeGuard.test.ts`: the earlier cases, with numbered requests.

**Browser, `frontend/e2e/specs/desktop-shell.spec.ts`**: `e2e/utils/fakeShell.ts` holds the request it sent and
marks each decision honoured or not by the shells' rule. The decisions assert the number and that they were
honoured. "closing again while Cancel is still on its way back" is row 2 forced: `page.route` passes
`close_decision` on to the server and holds the response; close is pressed again; on release the second question
appears, and its answer is `{close: true, seq: <second>}`, honoured. `project-model-desktop.spec.ts` asserts the
number of the request its Cancel answers.

## What was run, and what was not

Run in this container (2026-12-26):
- `ruff check src tests tools`, `mypy src`: clean
- `pytest` on `tests/test_desktop_*.py`, `test_shell_channel_protocol.py`, `test_openapi_snapshot.py`,
  `test_repo_integrity.py`: 834 passed, 8 skipped, 8 failed. The 8 are in `test_desktop_bridge.py`,
  `test_desktop_bridge_path_shapes.py` and `test_desktop_project_open.py` and fail identically on `main` (the same
  list, compared; the container runs as root: project-file naming and permissions, not touched here).
  `tests/test_desktop_close_guard.py` alone: 93 passed
- every sequence of up to 5 events through the real `CloseGuard` wiring, the reviewer's enumerator extended with
  a press whose send fails and decisions naming the lost number: 2,000,718 sequences, 0 with a violation
  (1,508,597 of them without a failed send, 0). Checked in each: the window is destroyed only by `close` for the
  held, delivered number or by "Close anyway"; no press is dropped; a stale, absent, never-sent or never-delivered
  number changes nothing; the end state can still close; phase and deadline equal `main`'s machine step by step;
  an acknowledgement while no number is held (2,474 of them) changes nothing, and that state always has its timer
- Rust: the whole Tauri crate, built offline in a scratch copy of `src-tauri` with a stub `src/quantized/web`
  folder and the protocol fixture beside it (the stub is not committed). `cargo test --offline close_guard`:
  31 passed (30 in the pure module and one notice-parsing test); `cargo test --offline shell_channel`: 16 passed.
  `rustfmt --check` on the changed files
- frontend: `tsc -b --force`, `eslint` on the changed files, `vitest run` with the top-level test files, `src/lib` and
  `src/test` as filters (1511 files and 18769 tests passed, 2 files and 2 tests skipped), `npm run build` (eager 793.9 kB, budget 796.9 kB, not changed)
- browser: `desktop-shell.spec.ts`, `project-model-desktop.spec.ts` and `project-model.spec.ts`, 100 % project:
  11 passed
- the forced browser case against `main`'s `closeGuard.ts`, in a scratch build: it fails. With the file as it is
  on `main` already the first decision is refused (no number, 422); with `main`'s logic made to echo the number,
  the second question never appears
- mutations, each in a scratch copy with the tests named above failing: keep-open not clearing either half of
  the answer; the idle use not used up; `seq <= newest` loosened to `===`; a remembered or an idle request not
  inheriting; the work not compared; the document left out of the work; the re-ask inside `leave()` put back; the
  arrival check removed; the clock read again after the jobs query, and at the end of leaving; "Close anyway"
  counted as "Don't save"; the window started at the answer, or at the send; a failure to ask keeping either
  half of the answer; in Python, a lost number kept when none was before it and a decision naming 0 taken;
  in Rust, `Unsent` not giving the number back and the ledger not relinking

Not run:
- The real shells: no pywebview or Tauri window was driven. `close_flow.rs` is compiled, not exercised.
- The whole backend suite, the other browser specs, and the 125 % / 200 % browser projects.
