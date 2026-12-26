# Review report: step 6.5, Format tab order

Lane branch `claude/redesign-format-order` (one commit, `c4b3a41b6`), reviewed on
`claude/reviewed-redesign-format-order` with `origin/main` (`613d4c73d`) merged in. Date: 2026-12-26.

## Verdict

Ready to merge, with the two fixes below. The author's session had not finished its browser suite; the whole suite,
run here, found two real faults that the lane caused. Both are fixed, each with a failing test first.

## What a user sees

- The Format panel's cards stay in one order whatever is selected or loaded: Axes, (2-D map), Plot objects, Series
  style, Point labels, Channels, Titles & labels, Legend, Fit overlays, Reference lines, Region shades, Annotations,
  Shapes, then under "Data": Notes, Error columns, Corrections, Channel statistics and the rest.
- Selecting a curve, axis, note or shape opens its card where it is and scrolls the panel to it; nothing jumps to the top.
- Axes and Plot objects start open, the others closed; a card you open or close stays that way after a reload.
- The legend's on/off and position are in their own Legend card (they were in Axes).
- In the window layout the panel no longer repeats the window's "Format" title; the classic column keeps one heading.
- The folded panel's icon strip gained Legend and Point labels icons, in the same order.
- A right-click menu no longer closes when some other part of the window scrolls (review fix).

## Checked, and how

- Walked in a real browser against a real build (Playwright, the tests' own harness), window and classic layout, dark
  and light, 1360x900 and 1088 wide, with screenshots: card order for a plot, a stacked plot, a map and the Worksheet
  tab; curve, axis and note selection; the icon strip (Legend, Shapes, Selection, Data) and Escape; keyboard focus on
  a card header (visible ring), Enter to open, Tab into the card; the Legend checkbox is one undo step; no horizontal
  overflow in the panel.
- Each changed test compared with its old version: the "selected card is first" checks became "order unchanged and
  the card is open", which is the new design; the popup-mode check that an axis selection does not reopen a closed
  Axes card is kept. No check was lost.
- No saved project field was added (open/closed state uses the existing per-user store). `Inspector.tsx` is 215
  lines, `ContextMenu.tsx` 398. No hard-coded colours. Eager bundle unchanged at 789.1 kB (budget 796.9 kB).
- Author's commit carries the owner's identity and no AI attribution. This container's global git identity was not
  the owner's; the repository-local identity was set to the owner's before any commit was made here.

## Findings fixed

1. **A right-click menu closed as soon as it opened (blocking).** Right-clicking a shape or note selects it; since
   cards no longer move, the panel scrolls to that object's card, and any scroll closed the context menu. Seen as
   `context-menus.spec.ts` "plot objects" failing at 100%, 125% and 200% in the full run and again alone. Fix: a menu
   closes on a scroll of the region it was opened over, or of the page; a scroll elsewhere leaves it open
   (`overlays/menuScroll.ts`, unit test in `ContextMenu.fit.test.tsx`).
2. **Contrast failure in the light theme (blocking for CI).** With Axes open by default its Tick format buttons are on
   screen at start; the active one measured 4.46:1 against the 4.5:1 rule (`a11y-axe.spec.ts`, three tests). Fix: on a
   card the active button's text is mixed 20% toward the text colour (`styles/components.css`).
3. Merge with `main`: `plans/GUI_REDESIGN_PLAN.md` conflict resolved keeping main's text, this step's row and its
   Completed line.

## Findings not fixed

- **A selected curve's settings are not at the top of the panel.** The brief puts the selected object's live controls
  first. For an axis and the legend they are in the Selection section at the top; for a curve they are the Series
  style card, which the panel scrolls to (the Selection section then scrolls out of view). Moving them would be a
  new design, so it is left and recorded in the plan row.
- **Window layout, map window focused:** the curve-only cards (Series style, Point labels, Fit overlays) are hidden
  only on the classic Map tab; in the window layout they still show for a map window. This was so before the lane
  (same condition); read from the code, not walked.
- At 1088 px wide the window layout shows no Format window until it is opened; unchanged by this lane.
- Open/closed choices are remembered per stage tab, as before.
- Not seen in a real desktop (pywebview) window, Firefox or WebKit.

## Test counts on the final head

- `npx tsc -b --force`: clean. `npx eslint` on changed files: clean. `npm run build`: passes, 789.1 kB eager.
- Whole unit suite (`npm test`): 4102 files passed, 5 skipped; 42017 tests passed, 2 expected failures, 9 skipped, 0 failed.
- Whole browser suite (865 tests, 2 workers, Chromium at 100/125/200%): 853 passed, 9 skipped, 3 failed in the full
  run, none in files this lane touches:
  - `figure-page-text-notes.spec.ts:23` and `regression-matrix-screen.spec.ts:248`: passed 3 of 3 when run alone.
  - `refl-workspace-groups-dream-check.spec.ts:40` (a sampler with a 180 s bound): passed alone with one worker
    (1.2 min); failed 2 of 3 when three copies ran side by side on this 4-core machine.
  These look like load on this machine; they were not compared with a full run of `main`.
- Lane and brief specs after the fixes (`format-tab-order`, `select-curve-inspector`, `mini-bars`, `context-menus`,
  `a11y-axe`, `a11y-axe-targets`): 76 passed, 0 failed; all of them also passed in the final full run.
- The browser here is the container's Chromium build 1243, not the build 1260 the pinned Playwright asks for.
