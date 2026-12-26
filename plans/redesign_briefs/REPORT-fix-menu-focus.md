# Review report: fix-menu-focus (UX-022)

Reviewed branch: `claude/reviewed-fix-menu-focus` (from `origin/claude/fix-menu-focus`, with `origin/main` at
`5a2547cdd` merged in; no conflicts). Reviewed 2026-12-26.

## Verdict

**Ready to merge**, with the three review fixes on this branch. The safety rule holds in the running app: the Delete key
removes a dataset only while focus is in the Library, and removes nothing from the page body.

## What a user sees

- After a menu-bar command, a flyout command, Escape, the Search box or Ctrl+K, the keyboard is back where it was
  (the graph, the worksheet grid, the Library row), not on the page.
- Delete and Backspace remove datasets only while the Library has the keyboard.
- On a graph, a worksheet or the Format panel, Delete removes only the selected note, shape or cells.
- Anywhere else, the page itself included, Delete removes nothing and the status line says so.
- Right after a file is imported nothing has focus, so Delete does nothing until a Library row is clicked.
- After typing a note on a graph and pressing Enter, Delete removes that note (review fix).
- Edit > Delete works as before.

## Checked in the running app (real pointer and keyboard, branch build next to a clean build of main)

| Case | main | this branch |
|---|---|---|
| Delete right after import (focus on the page body) | dataset removed | nothing removed, message |
| Delete with a Library row focused | removed | removed, focus moves to the next row; Ctrl+Z restores |
| Delete with the graph focused, nothing selected | dataset removed | nothing removed, message |
| Delete with a note selected on the graph, after Plot > Grid lines | note removed (focus on body) | note removed, focus on the graph; Ctrl+Z restores |
| Delete on a selected worksheet cell, after Plot > Grid lines | cell cleared | cell cleared; Ctrl+Z restores |
| Library row, menu command, then ArrowDown / Ctrl+A / F2 / Escape / Ctrl+D / Ctrl+Z | act from the body | act from the row (ArrowDown moves the row focus) |
| Graph, menu command, then Ctrl+Z / Ctrl+D / F2 / Escape / tool keys / arrows | act | act the same |
| Worksheet, menu command, then F2 | renames the dataset | edits the cell (focus is back on the grid) |

Also walked: action-bar menus and split buttons by mouse and by keyboard, the technique chip, right-click menus on
the graph and on a Library row (Rename, Duplicate, Delete), the command palette, the Search box, F10, Tab out of a
menu, menu commands that open a dialog or tool window (focus stays in it and returns on close), Edit > Delete of the
last dataset (focus lands on the app root), dark and light theme, 1360 and 1088 px wide. The returned focus shows a
visible ring; no overflow.

## One intended difference to know about

Ctrl+A after a menu command with the **graph** focused no longer selects all datasets. On main it did, only because
focus had fallen to the page body. `lib/chords.ts` has always limited Select all to the Library or the page body, so
Ctrl+A on a focused graph never selected datasets; the branch is now consistent with that rule. From a Library row
Ctrl+A works as before.

## Findings fixed (failing test first for each)

1. **A note just typed on the graph could not be deleted with the key.** The type-in-place box left focus on the page
   body when Enter closed it; the note is shown selected, but Delete acts on nothing from the body. On main it
   deleted the note. Fix: Enter, Escape and Tab return focus to what had it before the box opened
   (`InPlaceTextEditor.tsx`). Tests: `InPlaceTextEditor.test.tsx` (3), browser test in `menu-focus.spec.ts`.
2. **The Format panel was treated differently in the two layouts.** In the window layout it was marked as a work
   surface, so a menu could return focus to the panel body; in the classic layout Delete pressed in the panel no
   longer removed the selected note (it did on main). Fix: one rule, the Format panel is never a focus target, and
   Delete in it acts on the selected plot object only (`lib/workSurface.ts`, `lib/deleteSelection.ts`). Tests:
   `workSurface.test.ts`, two cases in `useGlobalShortcuts.deleteTarget.test.ts`.
3. **Comments described the old rule** (`lib/focusGuard.ts`, `useGlobalShortcuts.ts`): corrected.
4. Changelog and bug record brought in line with the above; a browser test added for the Library keys after a menu
   command.

## Findings not fixed

- **A flyout that is drawn outside its scrolling menu**: if a scroll or resize closes the menu while focus is in that
  flyout, focus can still fall to the page body. Harmless since Delete does nothing there; rare; left as is.
- **Older comments in other files** (`Toaster.tsx`, `HomeScreen.tsx`, `ToolWindowFrameBody.tsx` and others) still say
  "Delete on the body removes the active dataset" as the reason for their own focus guards. The guards are still
  right; the wording is historical. Not touched, to stay inside the lane.
- **The status message** always says "select items in the Library, or an object on the graph", also when an object is
  selected but focus is elsewhere. Wording only.

## The author's "2 browser tests fail, also on main"

The author's report did not name them. The whole browser suite on this branch failed five tests. Each was then run
alone three times on this branch and three times on a clean checkout of `origin/main` (`5a2547cdd`, its own install,
build and server):

| Test | branch (alone, x3) | clean main (alone, x3) | Same error | Conclusion |
|---|---|---|---|---|
| `mini-bars.spec.ts:161` a selected axis | 3 fail | 3 fail | yes: `selectCurve` never selects the curve after the Y axis is set to log (line 58) | fails on main; not this lane. Passes at 125 % and 200 % zoom on the branch |
| `desktop-shell.spec.ts:144` closing with unsaved changes | 3 fail | 2 fail, 1 pass | yes: the second "Save changes" question never appears (line 172, 90 s timeout) | fails on main, intermittent; not this lane |
| `layout-fit.spec.ts:437` import toast | 1 fail, 2 pass | 1 fail, 2 pass | yes: "newest toast clipped at 820x700" | flaky on main; not this lane |
| `signal-excluded-rows.spec.ts:19` derivative | 3 pass | 1 fail, 2 pass | yes: 40 points where 41 are expected | flaky on main; not this lane |
| `refl-workspace-sharing.spec.ts:76` value menu | 3 pass | 3 pass | failed once in the full run only (no engine answer) | load flake; not this lane |

None of the five touches a menu, focus or Delete. Why they fail was not investigated further than the failing line.
One caveat on the environment: this container has Chromium build 1243 while the repository's Playwright expects
build 1260, so the suite was run through a local wrapper config that points at the installed browser and turns
failure videos off (no ffmpeg). CI may differ on these five.

## Code review notes

- Changed existing tests were compared with their old versions: each moves the Delete press from the page body to a
  Library row, which is the new rule; the "consumed key" controls still prove the listener is live. No check was lost.
- No `.tsx` over 400 lines (`ContextMenu.tsx` 377). No hard-coded colours. No saved-project field. No renamed
  command, so nothing for Help "What moved". The old Delete shortcut text is not referenced anywhere else.
- Eager bundle: 789.5 kB, 7.4 kB under the budget, budget unchanged.
- Commits: all by the repository owner identity, no AI attribution in any commit on the branch.

## Known limits

- Pop-out (second) windows were not exercised by hand; the unit test for a second window passes.
- Firefox and WebKit were not run (not installed here).
- Menus return focus to the last element focused outside the menus. If that element was removed, focus goes to the
  graph or grid of the focused window, then a Library row, then the app root.

## Test counts on the final head

- `npx tsc -b --force`: pass. `npx eslint` on the changed files: pass. `npm run build`: pass, bundle budget pass.
- Whole unit suite (`npm test`): 4104 files passed, 5 skipped; 42038 tests passed, 2 expected fail, 9 skipped, 0 failed.
- Lane browser spec (`menu-focus.spec.ts`, three zoom levels): 15 passed, 0 failed.
- Whole browser suite (876 tests): 862 passed, 9 skipped, 5 failed; the five are the tests in the table above, all of
  which also fail or flake on clean main.
- Backend: no backend file changed; ruff, mypy and pytest were not run.
