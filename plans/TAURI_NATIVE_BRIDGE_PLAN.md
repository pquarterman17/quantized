# TAURI_NATIVE_BRIDGE_PLAN — native file/project bridge for the installed app

**Status:** CODE COMPLETE, MANUAL ACCEPTANCE OWED (2026-12-24). PR 1 to 6 merged in PR #2023, PR 7 in PR #2035.
The owner acceptance checklist below has not been run on a packaged Windows release candidate, and `qz --desktop`
has not been tried in a real window on Windows or macOS. Closes PRIMARY_SOFTWARE_AUDIT_PLAN P1.1 once accepted.
Design history: priority set by the owner 2026-12-23; the design was verified by reading the repo (the design pass
compiled and ran nothing, on a v0.39.0 checkout; the core premise was rechecked on v0.59.0). **[A]** marks an
assumption made at design time.

## Problem

`qz --desktop` (pywebview) exposes `DesktopApi` (`desktop_bridge*.py`, ~4,000 lines) as
`window.pywebview`: native dialogs, real paths, in-place save, re-import, relink, project
locks, Pack Project. The shipped installer (Tauri over a PyInstaller sidecar) has no
bridge, so `hasDesktopShell()` is false and everything falls back to browser
upload/download. Neither shell prompts for unsaved changes on close.

## Goal

One code path for both shells: the existing Python `DesktopApi` served by the sidecar,
the shell supplying only the native dialog and close interception. pywebview ends as a
thin dev shell on the same routes, with `js_api` removed.

## Design

```
page --POST /api/desktop/<method> (cookie + own Origin)--> sidecar: DesktopApi
                                                             | _window = ShellWindow
                                         {"op":"dialog",...} | stdout pipe
                                                             v
                                       Tauri (Rust): native dialog, human picks
                                                             | stdin pipe {"id","paths"}
page <-- same dict pywebview returns <-- grant_paths(...) <--+
```

- **Seam:** all six dialog methods make one call, `self._window.create_file_dialog(...)`,
  then grant consent on its return value. Replacing `_window` with a proxy that asks the
  shell over the sidecar's private stdin/stdout leaves every consent line unchanged.
- **Consent invariant (reworded, not weakened):** *no route accepts a path and grants it;
  a route may only ask for a dialog.* The page can request a dialog; it cannot supply the
  result. The page gets no Tauri IPC; `tauri.conf.json` and the capability set do not change.
- **Rejected:** `tauri-plugin-dialog` from JS (path passes through the page, needs remote
  IPC); a Rust command from JS (same grant); Rust POSTing the path with a shell secret
  (adds a consent-granting route and a Rust HTTP client).

### Python
- `desktop_shell_channel.py` (new, stdlib only): `ShellChannel` (newline-delimited JSON,
  reader thread, replies matched by id) and `ShellWindow.create_file_dialog` with
  pywebview's signature.
- `cli.py`: hidden `--shell-channel stdio`. At startup, before heavy imports, dup fds 0/1
  to private non-inheritable fds and point 0/1 at devnull (stray prints, including the
  token URL, must never reach the protocol; a blocked stdin read can hang DLL loads on
  Windows **[A]**).
- `app.state.desktop_bridge = DesktopApi(shell="tauri")`; default `None`.
- stdin EOF or `{"op":"shutdown"}`: release held locks, clear grants, exit (also fixes
  sidecars orphaned by a shell crash).
- Routes (thin): `routes/desktop_bridge.py`, `routes/desktop_pack.py`,
  `routes/_desktop_bridge.py` (`require_bridge`: 404 without a bridge; Origin must equal
  this server's own, via a new `security.is_own_origin`). All POST. One dialog at a time
  (409 if busy), on its own thread. `write_project_file`, `pack_preview`, `pack_start` go
  as multipart (largest measured workspace is 188 MB; JSON escaping could pass 256 MiB).

### Frontend
- Detection stays synchronous: `web_guard._bootstrap` sets a readable non-secret cookie
  `qz_shell_<port>=tauri` only when a bridge is attached.
- `lib/desktopHttpBridge.ts` implements the existing `PyWebviewApi` interface with
  `fetch`; `api()` becomes `window.pywebview?.api ?? httpBridge()`. No caller changes.
- The cookie is set only once every method works: `hasDesktopShell()` switches about ten
  behaviours at once.

### Rust
- `src-tauri/src/shell_channel.rs`: serde request/reply types, pure parse/encode, reader
  thread, dialogs via `app.dialog().file()` off the UI thread. A non-Unicode path returns
  an error, never a lossy string. No new crates.
- `spawn_server`: pass `--shell-channel stdio`, pipe stdin/stdout. `kill_server`: send
  `shutdown`, wait ~2 s, then kill.

### Unsaved changes on close (page decides, shell enforces)
1. The main app arms a close guard (`window/close-guard {armed}`); splash and DiraCulator never arm.
2. On `CloseRequested` while armed, Rust prevents close and dispatches `qz:close-requested`.
3. The page acknowledges; if dirty, shows Save / Don't save / Cancel through the normal save path.
4. The page flushes autosave, releases its lock, then posts `close-decision`.
5. No acknowledgement in ~3 s: native "not responding, close anyway?".
6. Requests are numbered (`detail.seq`); a decision counts only if it names the newest request sent
   (`plans/close_guard_sequence_2026-12-26.md`).
Tray Quit and Update & Restart go through the same guard. `close_guard.rs` is a pure state machine.

### Threat model
| Attacker | Result |
|---|---|
| Script injected in the page | Same reach as a pywebview page today; cannot consent to a path |
| DNS rebinding | Refused by `host_allowed`; no cookie |
| Another local page/port | Foreign Origin: 403 |
| Another OS user | No token; cannot reach the anonymous pipes |
| Same-user process | Could trigger a dialog, not answer it (process injection is out of scope per SECURITY.md) |

## PR plan

- [x] **PR 1** `shell` CI job (Ubuntu + Windows): `cargo fmt --check`, `clippy -D warnings`, `cargo test --locked`. No behaviour change.
- [x] **PR 2** `desktop_shell_channel.py`, CLI flag, `DesktopApi(shell=)`, EOF shutdown, real-subprocess test on the three-OS matrix. Dormant.
- [x] **PR 3** Bridge and pack routes, strict Origin, OpenAPI/types, invariant wording (`desktop_consent.py`, `desktop_bridge.py`, `routes/parsers.py`, `docs/api_auth.md`). 404 everywhere.
- [x] **PR 4** Rust channel + dialogs, graceful shutdown, capability-absence test, frozen-sidecar smoke in `release.yml`.
- [x] **PR 5** Shell cookie, HTTP adapter, fake-shell Playwright e2e, `QZ_NATIVE_BRIDGE=0` off switch, docs. **Bridge goes live**; cut an rc.
- [x] **PR 6** Close guard (Rust + page).
- [x] **PR 7** pywebview onto the same routes; drop `js_api`; same close guard. Disable the bridge in `_run_desktop`'s reuse-a-running-server branch.

Tests that must exist: every public `DesktopApi` method has a route or an explicit
exclusion; a path in a request body never changes any grant count; 404 without a bridge;
403 for missing/foreign/Tauri Origin; GET refused; second concurrent dialog 409; HTTP
adapter keys equal `PyWebviewApi` keys.

## Owner acceptance (packaged Windows rc, upgraded in place)

1. One entry in Installed apps; both Start Menu shortcuts work.
2. Open a data file from another drive and from a network share; close, reopen, re-import.
3. Cancel every dialog: nothing happens, no browser picker follows.
4. Save As to a path with spaces and non-English characters, edit, Ctrl+S: same file updates, no dialog.
5. Saving over a raw data file is refused with a reason.
6. Same project in a second window: read-only or takeover offered.
7. Disconnect the share and re-import: says offline, not missing.
8. Relink with Browse; Pack Project to a new folder.
9. Leave a dialog open five minutes, then choose a file.
10. Close with unsaved changes: Save, Don't save, Cancel; repeat from tray Quit and Update & Restart.
11. End `Quantized.exe` in Task Manager: `qz-server.exe` disappears too.
12. DiraCulator closes without a prompt.
13. Repeat 2 and 4 with port 8000 already in use.

## Risks

- Windows pipe hang or corrupted stdout: fd redirection, subprocess test on Windows CI, frozen smoke.
- PR 5 flips many behaviours at once: off switch, fake-shell e2e, rc before release.
- A request stays open while a dialog is up; if a webview times out **[A]**, switch dialogs to ticket + poll.
- Close guard trapping the user: arm step plus native timeout fallback.

## Out of scope

Vector clipboard (needs pywin32 in the bundle), consent remembered across launches, Tauri
JS IPC, OS file associations / single instance, native file-drop paths.

## Open owner questions

1. ~~Should an unnamed workspace with data prompt on close?~~ **Decided 2026-12-23:** only if it changed since it was restored.
2. Consent is per launch, so reopening a Recent project shows the Open dialog once after a restart. Keep for the first release? (Proposed: yes.)
3. Windows-only first acceptance, macOS/Linux untested? (Proposed: yes.)
4. PR 7 now or after one release of real use? (Proposed: after.)

## Found on the way (not part of this work)

- RELEASE.md / `release.yml` pin Tauri CLI 2.11.2 to "match the locked crate", but `Cargo.lock` has tauri 2.12.3.
- RELEASE.md says the shell reuses a dev server on :8000; `main.rs` never does.

## Completed

- 2026-12-24 **After the packaged-app trial** (branch `claude/save-leftovers`). `qz --desktop` no longer
  reuses a running server: every window is served by its own process with its own bridge
  (`desktop_window_process.py`); a taken default port moves to a free one, an explicit `--port` that is
  taken is an error said before the heavy imports. This replaces PR 7's `?bridge=0` window (the page still
  honours the parameter; no launcher sets it). The process ends within 3 s of its window closing, but never while a
  project write or a job is running. A
  project's lock is released only after its running write has landed (page: `lib/desktopLockBridge.ts`;
  server: `DesktopExitBridge._no_write_running`). A deleted project folder, a slow drive, a Save dialog
  that cannot open and the causes of a failed write are each said as what they are.
  A project opened through the Open dialog is saved in place from its first Ctrl+S, and no save writes a
  file imported from (`desktop_project_open.py`).
  **Unverified until run by hand:** all of it in the packaged app and in a real `qz --desktop` window.

- 2026-12-24 **PR 7**, merged as PR #2035 (`qz --desktop` on the routes, `js_api` removed, Python
  close guard `desktop_close_guard.py` + `desktop_pywebview.py`,
  `routes/desktop_clipboard.py`; Linux shutdown fix `src-tauri/src/shutdown.rs`).
  Deviations: the reused-server window is opened with `?bridge=0` (the other
  process's cookie must not reach it, and clearing it would hit that process's
  window); no bridge when `--host` is not loopback; `QZ_NATIVE_BRIDGE=0` also
  turns it off here; on exit this shell now releases its locks and drops all
  consent; the Python guard has no update intent; its "not responding" box has
  OK/Cancel buttons; a page reload is not reported to it (no navigation-start
  event), so a page that never re-arms gets the "not responding" box.
  Dialogs run on the same kind of worker thread `js_api` used; GTK, Cocoa and Qt
  marshal themselves, WinForms shows on the calling thread as before.
  Also fixed on the way: pywebview drops downloads by default, so they are now
  allowed (checked on GTK; unverified on WebView2 and WKWebView); the floor is
  `pywebview>=5.4` for `run_js`.
  Verified on Linux only: one real `qz --desktop` window (GTK/WebKit2 under
  xvfb, dialog function replaced in the driver process) picked and imported a
  file, asked on close, stayed on Cancel and closed on Don't save.
  **Unverified until run on real Windows and macOS:** dialogs (threading,
  parenting), the close button, Cmd+Q and logoff, the "not responding" box, the
  clipboard write through the route, how long WKWebView lets a dialog request
  stay open (it may cut it at 60 s; `js_api` had no limit), and the shell cookie
  there. Also unverified: the Linux Tauri shutdown on a real desktop.
  Merged with it: only the `qz --desktop` window itself is a bridge client (any
  other page on the same server is refused on the desktop routes), the close
  prompt follows the "Warn before closing with unsaved changes" preference, and
  the installed app's tray cannot bring the window back while it is closing.
  The PR description records that no real pywebview window was exercised in
  its review, so treat the Linux run above as an implementation-time check only.
  The packaged Windows checklist ("Owner acceptance") is still to be run by the
  owner; it does not cover `qz --desktop`, which needs its own Windows pass
  (open, Save As, Ctrl+S, figure export, close with unsaved changes with all
  three answers, close with the page frozen). PR #2040 (merged)
  repairs saving and project locks found by trying the packaged app.

- 2026-12-23 **PR 6** (close guard: `close_guard.rs`, `close_flow.rs`,
  `routes/desktop_window.py`, `lib/closeGuard.ts`). Deviations: the routes are
  `window/close_guard`, `close_ack` and `close_decision`; the update is
  downloaded first and the page is asked right before `install`; a second close
  request after an acknowledgement restarts the 3 s timer, so a page that froze
  mid-question cannot trap the user; the page does not release the project lock
  (the sidecar releases its locks when stopped), because a late page whose
  decision is ignored must keep it; macOS gets a replacement Quit menu item;
  the existing "Warn before closing" preference also turns this prompt off.
  A late page can still show the question (or close pop-outs) after "Keep open".
  **Unverified until an rc:** the real close button, tray Quit, Update & Restart
  on Windows, macOS Cmd+Q and the replaced app menu, the "not responding" box,
  and that the autosave written while closing is there at the next launch.
  OS shutdown and logoff, and macOS Dock Quit, are not covered.

- 2026-12-23 **PR 5** (bridge live in the installed app; `qz_shell_<port>` cookie,
  `lib/desktopHttpBridge.ts`, `QZ_NATIVE_BRIDGE=0`, `e2e/specs/desktop-shell.spec.ts`).
  Deviations: the whole adapter is lazy (eager +403 B, 809,024 to 809,427); a 409 is
  turned into the method's own error dict (toasted where the caller would read it as
  a cancel) instead of a rejection; a stale shell cookie is also cleared on an
  ordinary index load. `grant_source_paths` and `pack_start` are written against the
  expected request shapes and must be re-checked against their routes. The e2e fake
  shell is Node, and the spec runs in the existing e2e job.
  Headless Chromium 161 completed a request left open 330 s.
  **Unverified until an rc:** everything in WebView2, WKWebView and WebKitGTK (cookie,
  Origin, multipart, how long a request may stay open: WebKit may cut it at 60 s);
  the native dialogs; the off switch on a packaged Windows build; dialog placement
  when asked for from a pop-out.
- 2026-12-23 **PR 4** (Rust side; no page behaviour change, no route opens a dialog until PR 3/5).
  `shell_channel.rs` (tests in `shell_channel_tests.rs`), protocol fixture
  `tests/fixtures/shell_channel_protocol.jsonl` read by cargo and pytest, IPC-absence test
  `tests/test_tauri_no_remote_ipc.py`, `tools/bundle/smoke_shell_channel.py` in `release.yml`.
  Deviations: the shutdown wait is 6 s, not ~2 s (the server's own watchdog is 5 s), with the
  windows hidden first; the updater now stops the sidecar in `on_before_exit` (the Windows
  installer path exits without a run event) and restarts the app if the installer fails to
  launch; a release Windows shell gives the sidecar a null stderr. `"*"` filters: kept on
  Linux, `*.*` and never first on Windows, dropped on macOS (all filters for Open).
  Known limit: rfd 0.18 panics on a Windows name with an unpaired surrogate, so that pick is
  never answered (no lossy path is sent).
  Verified on Linux: fmt, clippy (also `x86_64-pc-windows-gnu`), `cargo test --locked`
  (`Cargo.lock` unchanged), the Python tests, the smoke against the unfrozen server, and a
  one-off run of the Rust channel against the real Python sidecar with faked dialogs.
  **Unverified until an rc:** the native dialogs on each OS (parenting, start folder, suggested
  name, filters including extensionless files); the spawn and pipes of a release Windows build;
  the frozen sidecar with `--shell-channel`; close, tray Quit and Update & Restart timing and
  that no `qz-server` survives them; the MSVC build and Rust tests on Windows (CI).

- 2026-12-23 PR 1: `shell` job in `ci.yml` (`shell-checks` on Ubuntu + Windows, aggregate `shell`).
  No Rust source changes were needed. Verified locally on Linux (rustc 1.97.0 and 1.100.1):
  fmt, clippy `-D warnings` and `cargo test --locked` (20 passed), with only an empty
  `src/quantized/web/`; clippy also clean cross-compiled for `x86_64-pc-windows-gnu` (1.97.0).
  Left for CI: the workflow itself, the MSVC build, and the tests on Windows. Left for the
  owner: add `shell` to the required checks.
- 2026-12-23 **PR 2** (Python side, dormant). Wire protocol is
  written in `desktop_shell_channel.py`'s docstring: the Rust side follows it.
  Differences from the design above: launcher and exit code are in new
  `desktop_shell_server.py` and `desktop_bridge_exit.py` (500-line ceiling); the
  reader thread starts after the heavy imports; a 5 s watchdog ends the process
  if a running job or open request delays exit; exit also cancels a running pack
  and releases only the locks this process won (pywebview's exit releases none).
  `--shell-channel` is refused with `--dev`/`--desktop`. Not run on Windows or
  macOS here.
- 2026-12-23 **PR 3** (routes, dormant). Routes: `routes/_desktop_bridge.py`,
  `desktop_bridge.py`, `desktop_pack.py`; `security.is_own_origin`.
  `grant_source_paths` and `pack_start` followed, once the declared-source rule
  was settled for both shells: project content the page authored in this process
  can never establish new read eligibility (`desktop_consent_sources.py`,
  docs/api_auth.md). Every `PyWebviewApi` key PR 5 needs is served, bar the
  two clipboard methods.
