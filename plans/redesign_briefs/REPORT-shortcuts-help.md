# Review report: redesign step 6.6, shortcuts and Help

Branch `claude/reviewed-redesign-shortcuts-help` (from `claude/redesign-shortcuts-help`, with `origin/main` merged). 2026-12-25.

## Verdict

**Ready to merge**, with two things the orchestrator should know:

- The eager bundle is only 59 bytes under its budget (815,966 of 816,025 bytes). Any other lane that adds eager code will push it over.
- The shortcuts were checked in Chromium, Firefox and WebKit under Playwright. No real pywebview, Tauri or macOS window was available.

## What a user now sees

- F1 opens Help, also above an open dialog.
- Ctrl+O is "Open…": it takes a project (asks before replacing) or data files (imports them). It used to be Import data.
- Ctrl+I is Import data.
- Ctrl+E opens Export figure; Ctrl+Shift+E exports the worksheet's data.
- Ctrl+D duplicates the selected dataset (one undo step). In a worksheet it is still fill down.
- Ctrl+A selects every dataset when focus is in the Library or on the empty page. In a worksheet it selects cells, in a text box the text.
- Ctrl+F finds in the worksheet you are in, otherwise in the project; Ctrl+Shift+F always finds in the project. The search box has focus and Escape closes it.
- Ctrl+Shift+C opens a "Copy as" menu (figure, vector, screen image, data).
- Ctrl+N is New project in the desktop app only. It asks first (Cancel has focus) and one Undo brings everything back. In a browser the menu shows no key for it, and the palette says "(desktop app)". It used to make a new workbook; that is File > New > Workbook.
- None of these fire while typing in a text box, a cell editor or a dialog field, nor behind a modal dialog (F1 excepted).
- The shortcut sheet (press ?) has a search box for keys or actions; its rows for the new keys come from the same table as the bindings.
- The "?" on a tool or panel opens a short explanation beside it, with "Full help" and "Close". Escape, a click outside, or Tab past either end closes it and focus returns to the "?".
- Preferences were not changed: the tabs already had a fixed order and a search box.

## Cross-browser result

Firefox 162 and WebKit 27.2 were installed for this review (Playwright 1.66.1), plus the matching Chromium build.

- `shortcuts-help.spec.ts` passes on Chromium at 100, 125 and 200 % (6 of 6) and 40 of 40 repeated runs on Firefox and WebKit.
- Playwright sends keys straight to the page, so it cannot show whether a browser's own window takes a key first. Ctrl+N is known to be taken by Chrome, Firefox and Safari and is printed for the desktop app only. Ctrl+O, I, E, D, F, Shift+F, Shift+C and F1 can be claimed by a page in all three browsers, and the app claims them; nothing was removed from print.
- `src/quantized/desktop*.py` and `src-tauri` register no key accelerators.

## Checked by hand (real keys and pointer, with screenshots)

File, Edit and Help menus; the palette; the sheet and its search; every new key in a Library rename box, a worksheet cell, a header editor, a Preferences field and on a button inside Preferences; Ctrl+O with a project, data files, both together, and an unknown extension; New project with confirm and undo; empty-project behaviour; popovers on a tool window and on Format cards; 1360x900 dark and 1088x700 light (no overflow or overlap). Ctrl+Z, Ctrl+S, Ctrl+K, Ctrl+J, F, P and Z still work.

## Findings fixed

1. **Merge with main conflicted in the Open dialog bridge.** Main added an `append` flag, the lane a `data` flag. Both are kept (`open_project_file(directory, append, data)`). A data file picked through Open is now noted as imported, so a project can never be saved over it (new test).
2. **The lane's changelog lines had landed under the released 0.62.0-rc1 heading** after the merge. Moved to Unreleased; the Ctrl+O / Ctrl+I change is under Changed.
3. **Eager bundle 224 bytes over budget after the merge.** `openProject` moved to the lazy half of the desktop bridge (all its callers are lazy). Budget not raised.
4. **Help popover lost focus:** "Full help" then Escape left focus on the page body. Focus now returns to the "?".
5. **Help popover and Tab:** Tab past the last button went to the top of the page and left the popover open. It now closes and returns to the "?".
6. **F1 in a text box** opened the browser's own help tab. It still runs no command, and the browser tab no longer opens.
7. **Ctrl+Shift+C in a worksheet grid** did nothing and let the browser's inspector open. It still does nothing, without the inspector.
8. **Status text** said "Opened x.dwk only" before the replace question was answered. Now "Opening".
9. **The lane's spec was flaky on WebKit** (5 of 10): Escape was sent before the dialog had taken focus. It now waits on focus state.
10. A bridge test expected the lane's old parameter shape; corrected and extended for `append` and `data`.

## Findings not fixed

- **Ctrl+O with a data file of an unknown extension** (for example `.asc`) says "open failed: not a valid project file". Import data also refuses that file (with a hint to "Import with options"), so no data path was lost, but the Open message is less helpful. Routing it properly needs a content check; left for step 3.4.
- **Ctrl+D with several datasets selected** duplicates only the active one. This is the existing "Duplicate dataset" command.
- **Behind a modal dialog** the new keys do nothing in the app and the browser's own default runs (for example Ctrl+D bookmarks). Same as Ctrl+O before this lane.
- **A popover does not follow its "?"** if the window is resized or the panel scrolls; it stays until closed.
- **`keyboard-only.spec.ts` "import via the Command Palette" fails on Firefox and WebKit** here (the file chooser event never arrives). On `origin/main` it fails the same way on Firefox (5 of 6 runs; WebKit was not run on main), and the lane does not touch that path. Not changed.
- **Two pytest failures** (`test_write_refuses_a_symlinked_payload_declared_source`, `test_an_opened_project_that_cannot_be_written_says_so_at_save[file]`) also fail on `origin/main` in this container, which runs as root.

## Known limits

- Not run in a real pywebview or Tauri window, nor on macOS (Cmd keys are bound by the same code path).
- Ctrl+N as New project changes an old habit (it was New workbook). It asks first with Cancel focused and is undoable; "What moved" and the changelog say so.
- Per-parameter "typical values" in the popovers are not built.

## Attribution check

`git log origin/main..HEAD`: all lane and review commits are authored and committed as the repository owner; none carries AI attribution.

## Test counts on the final head

- Unit (`npm test`, whole suite): 4,089 files passed, 5 skipped; 41,896 tests passed, 2 expected failures, 9 skipped; 0 failed.
- `npx tsc -b --force`: clean. `npx eslint` on changed files: clean. `npm run build`: passes, eager 796.8 kB of 796.9 kB.
- Browser, Chromium 100 %: the lane spec plus the existing keyboard, dialog, reopen and worksheet specs the lane touched or could affect: 137 passed, 1 skipped, 0 failed. Lane spec at 125 and 200 %: 4 of 4.
- Browser, Firefox and WebKit, cross-browser set: 36 passed, 2 failed (the `keyboard-only` test above, one per engine).
- Backend: `ruff` clean, `mypy` clean; `tests/test_desktop_bridge.py`, `test_desktop_project_open.py`, `test_openapi_snapshot.py`: 113 passed, 3 skipped, 2 failed (both also on main, see above).
