# Review report: step 3.6 Export (`claude/redesign-export`)

Reviewed on `claude/reviewed-redesign-export` = the lane + `origin/main` (a246ccfe5) merged + two review fixes.

## Verdict

**Ready to merge**, with the limits below. No blocking fault found. Two small faults fixed here.

## What a user sees

- File > **Export data…** (Ctrl+Shift+E) is one dialog: What (worksheet, active / selected / all datasets, the graph's curves as plotted, waterfall stack), Format, the options that apply, a line saying what will be written, then Cancel / Export.
- The old data commands (Export XRD CSV…, Export HDF5…, Export worksheet…, Export consolidated CSV…) are still in the command search and open that dialog on their own choice. Waterfall data export… still opens the waterfall tool.
- **Export figure…** is the one name. "Publication preview", "Quick export figure" and "Export PDF/SVG/PNG" typed in the command search lead to Export figure….
- The arrow beside Export (Action bar, and the classic plot toolbar) lists Export figure…, Export figure again, As PDF… / As SVG… / As PNG… (the settings-only dialog), Export data….
- **Export figure again as PDF** (File menu, Export arrow, command search) repeats the graph's last export with no dialog.
- File > Export is grouped Figure / Data / Project.
- The Export figure window always shows Cancel, Apply to plot, Export. Closing with changes asks Cancel / Discard / Keep; Keep is one undo step.
- The worksheet bar's Copy and Export have menus.

## Checks asked for

1. **Main merged; Open… kept.** `openWorkspaceCommand.ts` and the open-workspace parts of `fileCommands.ts` are identical to main. One conflict (`plans/GUI_REDESIGN_PLAN.md`): main's text kept, the lane's Completed line added after it.
2. **Browser failures, each run alone.** Whole suite on the final code: 859 passed, 4 failed, 9 skipped (872). Each failure was then run alone 3 times on a clean build of `origin/main` and on the branch:

   | Test | main alone | branch alone | Whose |
   |---|---|---|---|
   | `layout-fit.spec.ts:437` import toast never covers the plot stage | fails 3/3 | fails 3/3 | main's: a real failure there |
   | `signal-excluded-rows.spec.ts:19` derivative leaves an excluded spike out | passes 3/3, then fails 6/12 | fails 2/3, then 10/12 | flaky on main; not the export surface (see limits) |
   | `figure-page-text-notes.spec.ts:23` | passes 3/3 | passes 3/3 | load flake in the full run only |
   | `refl-workspace-sharing.spec.ts:76` | passes 3/3 | passes 3/3 | load flake in the full run only |

   None fails only on the branch. A second copy of the suite overlapped the first minutes of the full run (extra load).
3. **Old ids.** All still registered and runnable by id (menus, shortcuts, the Export arrow). In the command search: `export-csv`, `export-hdf5`, `export-worksheet`, `export-consolidated`, `waterfall-export` are listed and work; `figure-builder`, `export-figure-quick`, `export-pdf`, `export-svg`, `export-png` are deliberately NOT listed (the brief: one name) and their old names find Export figure…. The backend, `tools/`, `tests/` and `docs/` hold none of these ids; `qz run` recipes replay pipeline steps, not command ids (`recipe_run.py`), so no recipe or script can break. No file under `src/`, `tests/` or `tools/` differs from main: goldens `258 passed, 14 skipped`; export tests `2190 passed, 23 skipped`. Origin export path untouched.
4. **Bundle.** `793.4 kB eager total (budget 796.9 kB)`, 3.5 kB under (main: 791.1). The Export data dialog is its own lazy chunk (`exportData-*.js`, 26 kB).

## Findings fixed

- The Export figure window's note and its Help topic still spoke of a "Close" button and a plain discard confirmation; the footer is always Cancel and the question is keep or discard. Reworded (test first).
- A failed "Export figure again" said "Could not load the Exporting figure" and left an unhandled rejection. It now reports "export failed: …" (test first).
- Changelog: says what a repeat after a window export reuses.

## Findings not fixed (known limits)

- **Old figure names are not rows in the command search.** A user who typed "Quick export figure" gets Export figure… (the window); the settings-only dialog is now only under the Export arrow (As PDF…). This is the brief's design; say so if it should be listed again.
- **"Again" after an export from the Export figure window is not byte-for-byte the same request**: it goes through the settings-dialog path with the same format, style and resolution, and sends the legend's on-screen corner where the window sent "auto". The two paths differ the same way on main. Changelog says so.
- The command search shows "Export figure again" without the format (the search does not use dynamic labels for any command); menus show it.
- After exporting from the window with unapplied changes, Cancel closes without asking (as on main: the work reached a file). "Again" then asks before exporting without them.
- `signal-excluded-rows.spec.ts:19` is a race on main (6 of 12 fail alone there). Not fixed: outside this lane, and a flake fix needs a forced race.
- `layout-fit.spec.ts:437` fails on main.
- Not checked: real pywebview / Tauri windows, Firefox, WebKit.
- The lane's own left-overs: Export map stays its own dialog; no Copy menu on the map bar; "again" is remembered for the session only.

## Commit hygiene

All lane commits and review commits: author and committer Paige, no AI attribution.

## Test counts on the final head

- `npx tsc -b --force`: exit 0. `npx eslint` on changed files: exit 0.
- `npm test`: Test Files 4123 passed, 6 skipped (4129); Tests 42251 passed, 2 expected fail, 11 skipped (42264).
- `npm run build`: 793.4 kB eager, budget 796.9 kB.
- Browser suite (`--trace off`, whole): 859 passed, 4 failed, 9 skipped (872); the 4 are the table above.
- Backend: goldens 258 passed, 14 skipped; export tests 2190 passed, 23 skipped.
