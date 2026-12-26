# Review report: step 6.7, icons (`claude/reviewed-redesign-icons`)

Reviewed `claude/redesign-icons` (10 commits) merged with `origin/main` at `03c9c498`.

## Verdict

Ready to merge. The lane does what the brief asks; the faults found are fixed
on this branch and each has a test. The four browser tests that failed in the
whole-suite run pass when run alone (see "Test counts").

## What a user sees

- Buttons, disclosure arrows, menu check marks, dock tabs and tool window
  headers show drawn icons in place of text characters; they are sharp at
  100, 125 and 200 % and take the text colour in dark, light, more-contrast
  and forced-colours modes.
- A cross only closes or dismisses. Removing a row from a list is a minus,
  deleting an object is a bin, and "back to automatic" for a colour is an
  "Auto" button.
- Some buttons lost a symbol from their wording ("Next", "Export…",
  "Add layer"). A screen reader still hears the word the symbol carried:
  "Add condition", "To Library", "Group up".
- The plot toolbar's overflow dots and the arrows beside the drawing-tool and
  Export buttons are drawn too.
- Nothing moved: every control of the title bar, Action bar, Library head,
  dock tabs, tool header, status bar and View menu is within 0.5 px of where
  it is on main.

## Eager bundle (`npm run build`)

| Build | Eager line |
|---|---|
| `origin/main` (clean worktree) | `793.9 kB  eager total (budget 796.9 kB)`, 812,915 B |
| Author's head merged with main | `795.7 kB`, +1.8 kB |
| Final head | `795.7 kB  eager total (budget 796.9 kB)`, 814,842 B, +1,927 B |

The budget was not raised.

## Findings fixed

1. **Action bar buttons moved.** A drawn dropdown arrow was one em wide; the
   character took half. "Measure" grew 32.5 to 37 px and everything after it
   shifted by up to 13 px; "New", "Layout" and the technique chip grew too. The
   lane's spec compared row heights only. Fix: the arrow sits in a half-em
   `qzk-caret`; `icon-boxes.spec.ts` now checks the width.
2. **Two buttons with one name.** "Group ▲" and "Group ▼" of a repeat group
   were both named "Group". Fix: `Icon` takes a `label`; the buttons are
   "Group up" and "Group down" (test in `ModelPane.repeat.test.tsx`).
3. **Names that lost their verb.** "+ condition", "+ Step", "+ Data set",
   "+ Quantity", "+ Window", "+ Ring", "+ Layer in the period" became the bare
   noun, and "→ Library", "→ λ", "→ X", "→ Y", "→ X-ray", "→ SLD", "→ Crystal",
   "→ Reflectivity", "→ Spectrum" the bare target. Fix: the plus is labelled
   "Add" and the arrow "To"; nine tests and one browser helper name them so.
4. **Lost spaces on the Figure Page.** The icon touched the name in the map
   and chart source rows, the data set rows and the slot labels, and
   "missing:" ran into the name. The source list also still drew the four
   kinds as characters while the slots drew icons. Fixed, drawn everywhere.
5. **Weakened test.** Two `PlotLegend` tests no longer checked which rows carry
   the reorder buttons ("A▲▼" had become "A"). They check the drawn arrows now.
6. **Export controls (point 5).** `PlotToolbar.tsx` (chooser arrow, overflow
   dots) and `ExportAsButton.tsx` (arrow) converted. Importing the dots from
   the lazy table pulled all of it into the startup bundle (797.9 kB, over
   budget), so that one mark moved to the startup table. `fileCommands.ts` and
   `figureLifecycleUi.ts` hold only shortcut text and "Edit ▸ Undo" prose,
   which stay text.
7. **Bundle.** With the fixes the growth was 2,086 B, over the 2.0 kB limit;
   the icon's stroke settings moved from attributes to `.qzk-icon` in
   `shell.css`.
8. **Ratchet.** Pin 38 to 35, the real count. Checked by putting one "✕" back
   in `StatusBar.tsx`: the test failed with "over the pin" (36).
9. **Git identity.** This container's global git identity is "Claude"; the
   repository had none of its own. Set locally to the owner's, as in the
   author's commits. No commit on the branch carries AI attribution.

## Checked and found sound

- Accessibility tree, tooltips and boxes of the six surfaces, main against
  head, dark and light, 100/125/200 %: names and tooltips identical; the only
  text differences are the removed characters.
- Hit targets: the controls under 24 px (the 16 px split-button arrows, the
  22 px Library collapse button, the 20 px technique chip) are the same size
  on main. Focus styles: no focus rule changed; ring seen in forced colours.
- Content text: no maths, unit, degree sign, "3 × 4", shortcut or Help prose
  was converted; Help files are untouched. Nothing to restore.
- Browser tests the author changed (17 files): each new locator is as strict
  as the old one or stricter; none dropped an assertion.
- Unit tests the author changed (53 files): only the `PlotLegend` pair lost a
  check.
- "Columns ▾" in the Library details view is now named "Choose columns". Kept:
  bare "Columns" would collide with the reflectivity workspace's button.

## Known limits, not fixed

- The ratchet does not see a character held in a constant and rendered by
  name; it counts literals in controls only.
- Left as characters: the "+ columns" button of `HistColumnsPicker.tsx`, the
  shape glyph `PlotToolbar.tsx` passes to the toolbar icon set, disclosure
  arrows drawn by CSS `content`, native dropdown options, on-canvas labels.
- A disclosure chevron inside wrapping text (the Peaks "Input:" summary) is
  one em wide, wider than the old triangle; that summary wraps one word
  earlier than on main.
- The changelog's "a cross only closes" rule has no test of its own.
- The 250-odd panels were read in the diff, not each opened in a browser.
  Not seen in Firefox, WebKit or a desktop window.
- Old character widths were measured with this container's fallback font; on
  Windows the old arrow may have had another width.

## Test counts (final head)

- `npx tsc -b --force`: clean. `eslint` on the 296 changed files: clean.
- `npm test`: 4130 files passed, 6 skipped; 42,304 tests passed, 2 expected
  fail, 11 skipped; 0 failed.
- `npm run build`: passes, eager 795.7 kB.
- Whole browser suite (917 tests, 2 workers, Chromium at 100/125/200 %):
  904 passed, 9 skipped, 4 failed: `figure-page-fits` (1280x640),
  `figure-page-text-notes`, `fit-over-excluded-rows`,
  `refl-workspace-groups-dream-check`. Two showed another test's project in
  the page; one ran 3.3 minutes under load. Re-run alone with one worker: all
  6 tests of those four files passed. The server was a long-lived one reused
  across runs, and this container has no ffmpeg, so video was off.
- `icon-boxes.spec.ts`: 15 passed (5 tests at 3 scales).
- Backend: no backend change in the lane.
