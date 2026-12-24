# Multi-window plan: a window of the app in a desktop window of its own

Status: **direction signed off 2026-12-22**. Steps 0 to 4 are built (see
"Done"); steps 5 to 9 are not started. This is the plan behind decision **D11**
of [WORKSPACE_LAYOUT_PLAN.md](WORKSPACE_LAYOUT_PLAN.md) ("OS pop-out"), which
had no design. It supersedes the sketch of one "second webview" there.

## Why, and what the owner asked for

Owner, 2026-12-22: "We shouldn't think of this as a one off for multi monitor
support and be thoughtful in ways that scale to the rest of the app." The
owner works mostly in the installed Windows app (Tauri) and wants, on a second
monitor, all of:

1. a worksheet beside its plot, with linked points and rows;
2. several plots at once;
3. fitting tools: the plot on one screen, the controls and results on the other;
4. the Library and Style panels.

So the third place (a desktop window) belongs to **every window kind from the
start**, not tool by tool, and "several windows inside one desktop window" is
needed early (1 and 2 both rely on it).

## Idea

Today a window (a plot, Data, Analysis, Style, any tool) is in one of two
places: floating or docked inside the main window. Add a **third place: a
desktop window of its own**. It is a property of the window system, not of one
tool.

## Principles (as corrected by the spike)

1. **One app, one state, one JavaScript realm, many documents.** A desktop
   window shows part of the same running app. Undo, selection, linked rows,
   busy jobs and saving stay single, with nothing to synchronise. What is NOT
   shared is the DOM: every listener, observer, overlay, measurement and canvas
   scale must be bound to the document that shows the element.
2. **Built in the shared frame.** Every window uses the common frames
   (`ToolWindowFrame`, the window-layout frame, `PlotWindowFrame`), so each
   gets "Move to its own window" and "Bring back" from one place: title-bar
   button, Window menu, keyboard. The frame gives the window; the content must
   be safe in a second document first. Do not add the button to a frame whose
   content still has an unfixed trap (a uPlot plot crashes, see traps).
3. **A desktop window holds one or more app windows**, with the same docking
   rules inside (dock, stack, tile).
4. **Parts.** A tool made of a control side and a plot side can offer the plot
   side as a window of its own (Reflectometry first; Curve fit, Peaks, map cuts
   later). A part is an ordinary window with its own identity, so it docks,
   floats and moves out like any other.
5. **Nothing gets lost.** Closing a desktop window brings its contents back to
   where they were. Unplugging a monitor, or opening a project on another
   computer, puts everything inside the main window. Closing the main window
   closes all.
6. **Remembered.** Which windows were out, on which monitor and how large,
   comes back with the layout; named layouts (D12) include it.
7. **Same everywhere.** Menus, tooltips, shortcuts, theme, zoom, drag and drop,
   screen readers and different display scaling work in every desktop window.
   Where a platform cannot open one, the command is absent, not broken.

## How it works (proven on Windows, Tauri 2.13, WebView2)

The main page calls `window.open("")`. The shell answers with an `about:blank`
window that has the opener's **environment** (WebView2) or configuration
(WebKit), so `win.opener === window`, objects made in the main page are `===`
in the pop-out and the same Zustand store is read from both. The host renders
the window's content into that document with `createPortal`. React 19 attaches
its events to the portal container, so click, double-click, typing and drop
work with no extra code. Stylesheets are cloned by absolute `href` (the server's
CSP `style-src 'self'` allows it) and `<html>` attributes (theme) are mirrored.

Rejected: a second webview with its own React root and a channel. It needs a
patch protocol for every store slice (undo history, jobs, selection, pending
edits), doubles every store test, and is rewrite-sized. The evidence says it is
unnecessary on Windows; decide again only on evidence from another platform.

## Owner decisions

| Date | Decision |
|---|---|
| 2026-11-23 | **D11** (WORKSPACE_LAYOUT_PLAN): an OS pop-out is wanted, as a late phase after the in-app windows work |
| 2026-12-22 | It is an app-wide property of the window system, not a one-off for one tool |
| 2026-12-22 | Wanted on a second monitor: worksheet beside its plot (linked), several plots, fitting tools (plot on one screen, controls and results on the other), Library and Style panels |
| 2026-12-22 | Order after the groundwork: tool windows and Style (shared frame), then worksheet and plots with linked selection, then several windows per desktop window, then parts (Reflectometry, Curve fit, Peaks), then Library |
| 2026-12-22 | **Open:** D9 keeps the Library a fixed left column, not a window. Moving it out changes D9. Treat the Library as movable to a desktop window while its fixed column stays the default; confirm with the owner before step 9 |

Technical decisions taken in this plan (owner may overrule):

- Keyboard: the shortcut registry registers on each document; nothing is
  forwarded between windows. A key pressed in a pop-out keeps its real target,
  so the editable-target guard still works (a forwarded Delete with the main
  document as target would delete the active dataset while the user types in a
  pop-out field).
- Modal dialogs and the command palette appear in the window that was focused
  when they opened; every other document is inert while one is open.
- Escape order: one stack per document; across documents, the window focused last.
- A pop-out cannot open pop-outs. Only the main window may.

## Steps

Each ships by itself. Sizes: S under a day, M a few days, L about a week or more.

| # | Piece | Needs | Size / risk |
|---|---|---|---|
| 0 | **Shell** (done): main window built in code with a new-window handler; pop-out close semantics | a new installer, so it rides a release; invisible to users | S-M / medium |
| 1 | **Helper and ratchet** (done): `lib/ownDocument.ts`, `src/ownDocument.ratchet.test.ts`; two Library hooks as a proof | nothing | S / low |
| 2 | **Migrate the crash class** (done): a `mountUPlot` helper for the 10 `new uPlot` sites, `observeResize` for the ResizeObserver sites, `isElement` for the `instanceof` sites, `pxRatioOf` for devicePixelRatio. Also a jsdom test per migrated area that renders into a second document | step 1; start after the lanes that touch the same files have merged | M / low-medium (mechanical, the existing tests cover most) |
| 3 | **Migrate gestures and overlays** (done): the uPlot tool modules, legend/panel/inset drags, `ContextMenu*`, `TooltipLayer`, `SymbolPalette`, `IconSelect`, `SizeCombo`, `useDialogFocus`, `modalInert`, `escapeStack`, shortcuts per document. Pins drop each time | step 2; 4 or 5 PRs | L / medium: dialog focus and Escape order are the delicate part (intent, exact provenance, side effects of unmount) |
| 4 | **Pop-out host and tool windows**: a lazy chunk with window open, style and theme mirror, lifecycle contract, per-document tooltip, menu and shortcut roots, inert-while-modal; an eager store and button; the Window menu entry; Style | steps 2 and 3 for the content it moves; the 5 kB of eager headroom (host lazy; eager part under about 1 kB) | M / medium. First visible step. **Done** |
| 5 | **Worksheet and plot windows** (Data, Analysis, plots), linked selection across windows; DPR re-render when a window moves to another monitor | step 4 | M / medium |
| 6 | **Several windows in one desktop window**, with docking inside it | step 5 in use; the layout engine takes a second root | L / high |
| 7 | **Remember**: geometry and monitor in the layout, monitor-loss clamp, named layouts (D12) | step 5 | M / low |
| 8 | **Parts**: Reflectometry plot side first, then Curve fit, Peaks, map cuts | step 6; Reflectometry's plot side is built as a self-contained part meanwhile | M each |
| 9 | **Library** as a movable window; fixed column stays the default | owner confirms the D9 change | M / low |

Steps 2 and 3 are the price of admission and make the app correct under a second
document even without the feature (for example the Origin Student export preview
and `OriginRecoveryWindow` portals already assume one document).

### Done

**Step 0, shell (`src-tauri`).**

- The main window is built in `setup` from its `tauri.conf.json` entry
  (`"create": false`), because only a window made in code can carry the
  new-window handler. Loading page, size, colour, icon, tray, `--calc`
  (retitle and resize), updater and restart are unchanged.
- The handler (`src-tauri/src/popout.rs`) accepts a request only when it comes
  from the main window, asks for exactly `about:blank`, and fewer than 16
  pop-outs exist. Everything else (`https://...`, a same-origin URL, `file:`,
  `javascript:`, `target=_blank`) stays refused, as before. Unit tests pin the
  filter.
- A pop-out is built with `disable_drag_drop_handler()`: a window made from
  config keeps Tauri's native drag-drop handler, which on Windows replaces the
  HTML5 drop target, so a grip or file dragged onto it never arrives. Title
  follows `document.title`; default size 960x680, minimum 360x240; the same
  background colour as main; the app icon; label `popout-N`.
- The server stops only when the MAIN window closes. Closing a pop-out leaves
  everything running. Closing main, or main starting any page load (reload,
  restore, "Retry workspace view"), destroys every pop-out, so none is left
  blank with a dead opener.
- Nothing in the frontend calls `window.open` for a pop-out yet.

**Step 1, helper (`frontend/src/lib/ownDocument.ts`).** `ownerDoc`, `ownerWin`,
`isElement`, `pxRatioOf`, `listen` (returns the disposer), `observeResize`
(creates the observer in the owner's realm; one observer for a list of
elements; no-op disposer where there is no `ResizeObserver`). In one window each
returns exactly what the direct call did (the main document maps to the global
`window`). Tests render against a real second window (a separate jsdom window
with its own classes). `useListVirtualization` and `useTileVirtualization` use
it; eager chunk 809,874 to 809,873 B (no change), eager total 791.5 kB.

**Step 2, the crash class.** `lib/mountUPlot.ts` builds every uPlot (10 sites);
`observeResize` replaced 36 of 38 `new ResizeObserver` (the 2 left are in
`reflworkspace/`); `isElement`/`isHtml` replaced the `instanceof` checks outside
gestures and overlays (about 25 are left for step 3); `pxRatioOf` is used by the
16 canvases the app draws itself. Pins 752 to 677. A plot in a `window.open("")`
window draws, zooms and resizes in Chromium (`e2e/specs/popout-plot.spec.ts`,
through a test-only seam). Not checked in the Tauri shell or on two monitors.

**Found:** uPlot 1.6.32 keeps ONE pixel ratio for all its plots, that of the main
window, with no option per plot. A uPlot on a monitor with another scaling will
draw at the main window's ratio (blurred or oversampled, not misplaced) until
step 5 solves it; about 55 reads inside uPlot hooks deliberately follow uPlot's
value.

**Step 3, gestures, overlays, dialogs, shortcuts.** Drags listen in the document
of the pressed element. `lib/focusedDoc.ts` keeps the list of tracked documents
and which was used last; menus, the symbol palette and dialogs (`DialogSurface`,
21 dialogs) open there. `escapeStack` keeps one stack per document, `modalInert`
marks every other tracked document inert, and shortcuts register on each
document (nothing is forwarded). Pins 677 to 377; eager 793.0 kB. The e2e spec
drives a drag, a right-click menu, a dialog, Escape and a shortcut in a
`window.open("")` window. Still on the main document: `WhatIsThis`,
`PlotSelectionLayer`, the Library listeners, HTML5 drag-end sites, `floatingX`
and `ToolWindowFrame`.

### Step 5, the rules (written before the code)

Step 5 ships in two parts: **5a** the Data window and the Analysis window go out like
Style and the tools (the same mechanism, step 4); **5b** plot windows.

**Which plot is meant when plots live in several documents.** There is exactly ONE
focused plot in the app (`focusedWindowId`), whichever document shows it, and it is the
one thing every plot-directed action reads: the Data window (unless pinned), a tool
that follows the plot, the menu and palette commands, the toolbar of the interactive
stage, and every export. Rules:

1. A press (pointer or focus) inside a plot window, in any document, focuses that plot.
   The frame's own React handlers do this, and they run in every document.
2. The *focused document* (`lib/focusedDoc`) is a different thing and decides only where
   menus, dialogs and key events go; it never changes which plot is meant. A menu
   command run from the main window acts on the focused plot even when that plot is in a
   window of its own, and a dialog it opens appears in the document focused when it was
   asked for.
3. Data follows the focused plot or its pin, as in one window; so does Analysis.
   Selection, brushing, row exclusion and the active dataset live in the store, so a
   change in any window shows in all of them at once; nothing is copied between windows.
4. A plot out in its own window stays in the layout: the layout is not touched while it
   is out (the same rule as Style, step 4), so a save, the autosave and Undo keep its
   place, and closing the main window closes every window.
5. Exports render from the plot's state, never from the window that shows it: the
   same plot exports the same bytes in either place.

**Step 5a, Data and Analysis out.** The Data window (the worksheet) and the Analysis window
go out like Style: one list of one-of-a-kind windows (`isSingleWindow`), the same button,
Window menu command and "Bring back".

**5b, the pass on what the pixel proof named (hidpi).** Shapes, measures, notes with a halo or a box, their handles and
selection outlines, dash patterns and reference-line labels were sized in canvas pixels, so on a 125/150/200 % screen they
were small and thin in the main window too. They are sized in CSS px through `plotRatio(u)`: `scaledShapeStyle` (width, dash,
head size) for shapes, the measure's own scaling, the annotation plugin's font and `size` (the geometry stays canvas px),
the frame's pad and line, and the patched uPlot now scales a series' or grid's dash like its width. The y-axis size reads
THIS plot's ratio when it is laid out (it used the ratio of whichever plot drew last). A window moved to another monitor
also tells the canvas stages (`observeResize` observes again on `qz-pxratio`). `popout-pixel-ratio-objects.spec.ts`: notes with
halo and box, one of every shape and measure with handles, bubbles, a map with its colour bar, and the Reflectometry R,
residual and SLD plots with the strip and the SLD handles, each at 1, 1.5, 2 in a window with the main window at 1 and at 2, and
the main window itself at 1, 1.25, 1.5, 2 and back. Besides the picture, a spy on the canvas records every text size, line
width and dash it was told to draw: in CSS px they are the same set at every ratio (this fails on the old code: a 14 px note was
9.3 px at 1.5). Not changed: the lasso and the statistics stages (their own scaling), the gaps of a few px between a note and its dot. The layout is untouched while they are out
(`isShown`), the float layer draws the frame that moves, and the X out there closes the
window. Shown in e2e (`popout-data.spec.ts`): the Data window out beside its plot, a row
masked there is masked in the plot window at once, a second dataset chosen in the main
window's Library shows in the Data window out there, the layout keeps the window's place,
and closing the window docks it back. **Drag and drop between windows works**, proven with
a real OS drag in the debug shell: the header of a column dragged from the Data window onto
the plot in the main window added the channel (`yKeys [0]` to `[0,1]`), and onto a plot
that already had it the app's own "nothing added" notice appeared; there is nothing to
refuse. Eager unchanged at 793.4 kB. 5b (plot windows, the pixel ratio per window, export
parity) follows.

**Step 5b, plot windows out.** Any plot window can go out (`isSingleWindow` covers `plot:<id>`;
`PoppedPlot` in `FloatLayer` is the frame that moves), several at once, with the worksheet and
the Reflectometry workspace out too (`popout-plots.spec.ts`: two plots, Data and Reflectometry,
four windows beside the main one; a press in a plot in any window makes it THE focused plot;
closing them all puts every window back). **Notices** show in the window in use only
(`useFocusedDoc`; the stack of a window of its own is a strip under its content, so a notice is
never over data) and move with the focus; the store holds the queue, so none is lost, and only
one live region speaks. **Pixel ratio per window:** uPlot 1.6.32 keeps one module-wide ratio, so
`scripts/uplotPerWindowRatio.mjs` (a build-time transform, every edit asserted to match once) gives
each plot its own: `opts.pxRatio`, read live from the window its host is in; the pop-out host
redraws that window's plots when its resolution query changes (`lib/followMonitor.ts`). Pinned in
`lib/mountUPlot.pxRatio.test.ts` (canvas at 2x, hit-test, move 1 to 2 to 1.5 to 1) and e2e with a
controllable ratio. Floating plot windows in the layout have a floor of 330px and drop their
secondary title-bar buttons when narrow, so no button leaves the frame (`plot-window-titlebar.spec.ts`).

**5b, the pixel ratio, done properly.** A plot's ratio is read in ONE place, `lib/plotRatio.ts`
(`plotRatio(u)`, or `plotRatio()` inside one of its draw hooks or pointer handlers: the patched uPlot
sets the plot's ratio as ambient on every entry: construct, `calcSize`, `initAxis`, commit, pointer move,
`posToVal`). About 60 places had read the main window's `devicePixelRatio` or the static `uPlot.pxRatio`;
they all ask the helper now, and `ownDocument.ratchet.test.ts` refuses a new direct read (the few that
stay say why: diagnostics, a build-time line-width floor, the helper). A ratio change runs uPlot's own
`syncPxRatio` (fonts again, size forced), which the patch exposes as `u.syncPxRatio()`. Error bars were
drawn in device pixels and now scale. Proof by pixels, not by eye only (`popout-pixel-ratio.spec.ts`):
six plots (log axis with legend, error bars, symbols and dashes; error bars on a decay; point labels;
bars; a map file; peaks) at 1, 1.5, 2 and back in a window, with the main window at 1 and at 2: the plot
area to 1 px, the ink box to 1 px (2 at 1.5), the ink of every column and row lines up with the 1x
picture, the amount of ink agrees, and the cursor finds the same point at the same CSS position.
Not covered by a picture yet: annotations with a halo, shapes and measures (drawn in device pixels with
a literal width or font, so they do not scale on a denser screen in ANY window; the same on the main
window before this work), bubble sizes, a real colour-bar map, the Reflectometry R and SLD plots.
**Export parity:** Copy figure from a popped plot sends the same request and gets the same picture
(`popout-export-parity.spec.ts`; it found `withLiveLegendCorner` reading the legend corner from the
MAIN document, now every tracked document). The empty desk says "1 plot is in its own window" with
"Bring back".

**Step 4, the pop-out host and tool windows.** Every tool window (`ToolWindowFrame`,
which also draws the layout's floating tools and the floating Style) and the layout's
docked tool windows and Style have "Move to its own window" (a title-bar button with a
tooltip, the Window menu and palette entry "Move this tool to its own window", acting on
the tool last worked in) and, once out, "Bring back" (the same button, the same
command). Plots, Data, Analysis and the Library do not offer it (steps 5 and 9).

- **No remount.** The frame is drawn into ONE stable host element (`usePopOutFrame`):
  right after an empty anchor, in place, while in the main window; in the new window's
  `<body>` while out. Moving that element keeps every React tree and every typed value
  (a half-filled form comes back as the same element with its value). The anchor comes
  before the portal in the same fragment, so its ref puts the host in the page before the
  frame's layout effects run and the frame mounts in the same commit as its caller. (A first
  cut mounted the frame one commit later, which reordered the effects of tools against the
  hooks of their callers and broke the Baseline range replay; a test now guards that order.)

- **Layout tools** (Curve fit, Peaks, ..., `tool:*`): `LayoutToolWindow` unregisters
  from the layout registry while out, so the layout window closes and its placement is
  remembered exactly as when the tool closes, and the classic frame (adopting the same
  header and body nodes) is drawn in the window. Back, it registers again and the
  layout host opens the window where it was (docked or floating). **Style**: the layout is
  never touched. `isShown` says Style is not shown while it is out, so the dock draws
  nothing, and the float layer draws its frame (which is what moves out); a project
  saved, the autosave and Undo all see Style docked where it comes back, and a floating
  Style simply stays floating. **A classic-layout tool docked in the side column** leaves
  it when it goes out and docks again when it returns (`useRedockOnReturn`). A **collapsed**
  tool is drawn open while out (the stored state is untouched) and is collapsed again back.
- **Window size:** it opens at the size the tool has on screen (floor 480 x 360, ceiling the
  screen's available size; the reflectometry workspace asks for at least 1200 x 800).
- **The X of a tool out there closes the tool and the window** (its tooltip says "Close
  <name> and this window."); Style has the same X out there and closes Style.
- **The host** (`components/overlays/popOutHost.tsx`, a lazy chunk): `window.open("")`,
  accepted only when it answers with `about:blank` (otherwise it closes it, says "This
  version cannot open a separate window; update the app to use this." and the buttons
  go); the title follows the tool's name; `<html>` and `<body>` attributes (theme,
  density, accent, zoom, font) are mirrored live; the page's stylesheets are cloned by
  `href`, including those lazy chunks add later; a `TooltipLayer` and a `Toaster` of its
  own, so tips, toasts and busy or error messages show where the user looks; the
  document is tracked (`trackDocument`). It closes on the window's `pagehide` (the X), a
  500 ms `closed` check, the main page's `pagehide`, and when the frame unmounts (the
  tool closed while out). A window that draws nothing within 5 s is taken back; a veil in the page colour hides it until its stylesheets are in.
- **Closing with a dialog up** (`releaseDocumentSurfaces`, `dropDocumentModals`): every
  Escape surface that stands in the document is offered an Escape innermost first, so
  each takes its normal cancel path (a confirm resolves false), then the document's
  entries and modal marks are dropped; the main window is not left inert and keeps its
  shortcuts. `modalInert` also walks again when a document is tracked or dropped.
- **Escape.** Surfaces register in the document of the surface (`SurfaceDoc` context,
  or the document focused at the time) and register again after a move. Escape in a
  window of its own never closes the tool or the window (the frame declines while out).
- **Other leftovers:** the title bar's re-clamp and `floatingX` are main-only on purpose
  (marked); `Toaster` and `WhatIsThis` use the owner document; the HTML5 drag-end
  listeners of the fit table and column drags run on every tracked document; file
  pickers, downloads and the save picker are made in the document focused when they were
  asked for (a picker needs that window's user gesture).
- **Decided, owner may change:** Escape never closes a tool that is out; the popped
  frame keeps a slim title bar (the name, Help, Close and the way back) with no drag
  or resize grip and no move hint; a second toast area exists in the window (screen
  readers may hear a toast twice); a tool's layout window is closed (placement kept) in a
  project saved while it is out, as when the tool is closed.
- **Realm trap found by the reflectometry run:** an element built while its tool was out
  has the other window's classes; moved back to the main document it fails the main
  window's `instanceof HTMLElement`, which uPlot tests. `mountUPlot` decides by the class,
  not the document. The same holds for any `instanceof` left on a moved element.
- **Reflectometry workspace** (`tool:refl-workspace`): out, fits, plots (hover, resize),
  divider, Undo and close all work (`e2e/specs/popout-refl.spec.ts`). Two ResizeObservers
  of `reflworkspace/` (`usePaneBox`, `LayerTable`) were the main window's and are now
  `observeResize`: the smallest change there.
- **Not done then:** a window out was not remembered across restarts (step 7, part below).
- Texts: tooltip "Show this tool in a separate desktop window, for example on a second monitor." and, out, "Put this tool back in the main window, where it was."; command "Show the tool you are working in as a separate desktop window, for example on a second monitor; the same command brings it back where it was."; refusal "This version cannot open a separate window; update the app to use this." (`docs/window-notes.md` follows `lib/windowHelp.ts` only, which did not change.)
- **Real shell** (debug build, own identifier, scratch folders, CDP): out by the button gives a real OS window titled with the tool; a field typed there reads back; the X (WM_CLOSE) brings the tool back with the value; a reload of main with one out closes it; closing main with one out ends the shell and the server. Found there: a new window from the shell is a different target for Playwright until you reconnect, and its first blank document can be swapped, so the host waits for it to settle.
- Eager 793.4 kB (+0.4 kB; the budget is 796.9). Pins 377 to 351.

**The ratchet** (`src/ownDocument.ratchet.test.ts`) counts, per file, direct
`document`/`window` listeners and lookups, `window.innerWidth/innerHeight`,
`devicePixelRatio`, `new ResizeObserver`, `instanceof <DOM class>` and
`new uPlot(`. 752 uses in 249 files at the start, 351 after step 4, pinned. A file may not exceed its
pin; a lower count fails until the pin is lowered; a file at zero leaves the
map; a new file starts at zero; the message names the helper. A use that is
main-window-only on purpose carries `// own-document: main-only (reason)` on
its line. Regenerate with `QZ_PRINT_OWN_DOC_PINS=<file>`, lower pins only.

**Step 7, first part: a window opens where it was left** (`popout_place.rs`, `lib/popoutPlace.ts`;
Preferences ▸ Interaction ▸ "Open separate windows where you left them", on by default). Reopening windows
by itself at start, the layout, named layouts and project files are not part of it.

- **Shell to page:** after a move, resize, scale change or focus (one write per 150 ms; nothing while
  minimised; maximised keeps the last normal rectangle and sets `max`) the shell writes `window.__qzFrame`
  into the pop-out's own page: x, y outer position in physical pixels, w, h inner size in logical ones.
- **Page to shell:** not through the `window.open` position. WebView2's `Left` and `Top` are `u32`
  (webview2-com-sys), and wry hands them on as logical pixels, so a screen left of or above the main one
  cannot be said there, nor can "maximised". The features carry `left=0,top=0` only as a marker (the window
  is built hidden) and the page sets the title `qz-place:x,y,w,h,max` once; the shell parses whole numbers
  only, places the window, shows it and sets `__qzPlaced`. A hidden window is shown after 2 s in any case.
- **Clamp** (`popout_place::clamp`, unit-tested): at least 120 px of title bar in some monitor's work area,
  else centred on the main window's monitor; a size over the work area shrinks to it.
- **Store:** `qz.windowPlaces.v1`, at most 40 entries, in `localStorage` and in this computer's preferences
  file (so a launch on another port still has it); never in a project file. Tools, Style, Data
  and Analysis by their id; plots and notes by their id and, for a new one, the last place any plot (note)
  was moved to. Written only when the place changes, so a window that was never moved, or was pulled off a
  missing monitor, does not replace it. A second window at the same spot steps 32 px down and right.
- **No "Reset window places":** the similar reset (View ▸ Reset window positions) is in the eager bundle,
  which is full; a lost window is caught by the clamp, and the setting turns the feature off.

## Trap list (each reproduced in the spike; each has a fix)

In order of damage:

| Trap | What happens | Fix |
|---|---|---|
| uPlot constructor | `new uPlot(opts, data, hostInPopout)` throws (`then is not a function`): it tests the host with `instanceof HTMLElement` of the main realm. The error boundary blanks the workspace. 10 sites | the callback form `new uPlot(opts, data, (u, init) => { host.appendChild(u.root); init(); })`, wrapped in `mountUPlot` (step 2) |
| ResizeObserver | one made by the main page NEVER fires for an element of the pop-out, not even once: no resize, wrong canvas size. About 40 sites | `observeResize` |
| Drag end | uPlot and many drags listen for `mouseup` on the MAIN `document`: a zoom box in a pop-out never ends. Listeners on `document`/`window` for pointer moves and ups | `listen(ownerDoc(el), ...)` |
| Overlays | a context menu right-clicked in a pop-out opens in the main window, placed with pop-out coordinates; Escape in the pop-out does not close it | portal target `ownerDoc(anchor).body` |
| Tooltips | `TooltipLayer` delegates `mouseover` from the main document: no tips in a pop-out | one delegate per document, mounted by the host |
| Escape, shortcuts | `escapeStack` and the global shortcuts are main-`window` keydown listeners: Escape, Ctrl+K and Ctrl+Z do nothing in a pop-out | register per document (decision above) |
| Modal dialogs | `modalInert` marks only the main document inert, so a click in a pop-out is accepted while a modal is open | the host marks pop-outs inert too |
| Device pixel ratio | canvases stay 1:1 on a 2x monitor: blurry; uPlot reads the ratio once, on the main window. 41 reads | own canvases: `pxRatioOf(canvas)` (done). uPlot 1.6.32 has only a module-wide ratio, no per-plot option: step 5 needs a patched uPlot or its own answer, and a redraw on a `matchMedia` change of that window |
| `instanceof` | `popEl instanceof HTMLElement` is false; events from the pop-out are not `MouseEvent` of the main realm. 38 sites | `isElement`, or `ownerWin(el).HTMLElement` |
| Orphans | after a main reload, or when the content's frame unmounts, a pop-out stays open and blank | shell destroys on page load (step 0, done); the host closes on `pagehide` and on slot unmount |
| Drag and drop | a window made from config swallows HTML5 drops on Windows | built in code without the drag-drop handler (step 0, done) |
| External windows | an allow-all handler would open arbitrary sites as in-app windows | `about:blank` from main only (step 0, done) |
| Server lifetime | the old handler stopped the server on ANY window's close request | main only (step 0, done) |
| Native controls | `<select>` and `<input type=color>` anchor correctly in a pop-out | none |
| Debug port | a remote-debugging port is for local testing only and must never be in a release build | env var on a debug run only |

## Eager bundle

The eager budget is 796.9 kB; main stands at 791.5 kB, 5.4 kB of headroom. The
host module is about 2.7 kB minified, so: **eager** = a small store (a set of
window ids, `usePopped(id)`, a `canPopOut()` feature check) and the title-bar
button (about 0.6 to 1 kB together); **lazy** = window creation, style and theme
mirroring, lifecycle, the portal slot, per-document tooltip/menu/shortcut roots,
inert handling, loaded on the first click. The frames must not import the lazy
module statically (`lazyImportGuard.test.ts`). `listen` replaces add/remove
pairs and should be byte-neutral or smaller (measured on two callers: -1 B). If
a migration PR ends over the pin, move logic out of the eager chunk first.

## Testing with two windows

**In Playwright (Chromium, no shell needed).** Same app code; a pop-out is an
ordinary `Page`:

```ts
const [popup] = await Promise.all([
  ctx.waitForEvent("page"),
  page.locator('[data-popout-button="plot:<id>"]').click(),   // a user gesture
]);
await popup.waitForSelector(".qz-popped-root");
await popup.setViewportSize({ width: 900, height: 640 });      // a popup opens with a default viewport
expect(await popup.opener()).toBe(page);
```

- Assert state through the main page: `page.evaluate(() => window.__qz.useApp.getState()...)`.
  The pop-out has no scripts of its own; inside `popup.evaluate`, `window.opener`
  is the main window.
- A pop-out is `about:blank`: find it by a `data-popout-*` hook, not by title.
- `popup.close()` must return the content to the main window; check it.
- Open a pop-out only from a click or key (the popup blocker applies otherwise).
  Do not use `noopener`.
- Seen once: `dblclick()` on a grid cell in the pop-out failed the actionability
  check ("another cell intercepts pointer events") until `{ force: true }`;
  find out why before relying on it.
- Fail the spec on any console error in either page.
- For each migrated helper add a jsdom test that renders into a second document
  (see `ownDocument.test.ts`, which builds a second window).

**Against the real shell (not for CI).** Debug build with its own identifier (own
WebView2 profile), `QZ_CONFIG_DIR`, `QZ_TRANSFER_DIR` and `QZ_UPLOAD_CACHE_DIR` on a
scratch folder, and `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=N`,
then `chromium.connectOverCDP`. Pitfalls found: select the main page by URL, never
`pages()[0]` (a pop-out is listed too, and a `window.open` run from a pop-out is
refused, which looks like a bug); a pop-out opened AFTER connecting is not listed
until you reconnect; real OS drags and window closes need `SendInput` and
`WM_CLOSE` (the Playwright close of a page is not the title-bar X). Kill only the
processes you started, by exact PID, never the installed app.

Step 0 was exercised this way: normal start, loading page, `window.open` from the
console (default size, requested size, title following, minimum size by a real
corner drag), closing a pop-out (server answers), closing main (all pop-outs, the
shell and the server gone, port free), reload (pop-outs gone), `pushState`
(pop-outs stay), `--calc` (title and 600x860), refusal of an external URL, a
same-origin URL and a request from a pop-out, and a real mouse HTML5 drag inside
main (dragstart to drop) as before.

## Other platforms (from sources and docs; not run)

- **macOS (WKWebView):** the new-window delegate passes the opener's
  configuration, which keeps `window.opener`; expect the same shared realm and a
  different pixel ratio per monitor.
- **Linux (WebKitGTK):** the new webview must be related to the opener's, which
  `window_features` does. Wayland cannot place windows from the app, so
  remembered geometry is best-effort there.
- **`qz --desktop` (pywebview):** believed to send new windows to the system
  browser, so no opener-linked window. Feature-detect (`window.open` returns
  `null` or a window that is not `about:blank`), close it at once, and hide the
  command.
- **Plain browsers:** `window.open("", name, "popup=yes,...")` from a user
  gesture works in Chromium; Firefox and Safari open a window or tab and keep
  `opener`.
- **Old shell, new frontend:** they ship in one installer, but still
  feature-detect and say "This version cannot open a separate window".

## Security

- The pop-out is the same origin and realm as main and can reach exactly what
  the main page can; it has no address bar and runs only the app's scripts.
- CSP comes from the server header; an `about:blank` pop-out inherits its
  opener's. Cloning `<link href>` is allowed; cloning inline `<style>` would be
  blocked in both documents alike.
- The token cookie is `HttpOnly` and shared by origin; all `fetch` calls run in
  the main realm anyway. A launch URL with `?token=` is never used for a pop-out.
- No Tauri capability file exists, so no Tauri command is exposed to either
  window.

## Run on two real monitors (2026-12-23, v0.60.0 release build, 100 % and 150 %)

Worked: pop-outs in a release build; moving a plot and Style between the screens (canvas ratio 1.0 and 1.5, size returns
exactly, no drift); maximised on the 4K screen; theme and Style changes while the main window is minimised (no debugger
attached); the X on a pop-out; the X on main.

Found and fixed: (1) `win.close()` left the desktop frame open and blank, because wry's `WindowCloseRequested` handler destroys only
its own child window; a leftover frame then kept the shell alive after main closed (`close_with_page` in `popout.rs`; Windows only,
macOS and Linux not checked). Closing by the X never showed it. (2) `useDialogFit` used the main window's height. (3) The in-place text
box opened in the main window.

**Second pass (same day, from the code, against a second jsdom window):** the pinned files whose content can stand
in another window were fixed as a class (worksheet keys, clipboard and scrolling; plot selection, double-click and
legend drags; map and statistics gestures; Style, Analysis and tool windows; page export). A frame can move between
windows without mounting again, so a listener bound at mount uses `listenEachDocument` / `listenEachWindow`, or reads
`SurfaceDoc` to bind again. Every clipboard call asks the window in use (`clipboardHere`). Not run on a real desktop.

**Remembered places, run on the two screens (2026-12-23, debug shell):** a window reopens at the same physical position and
size on the 150 % screen, also after a restart, five times in a row without drift, and after its X; a maximised one comes back
maximised there and restores to its old rectangle; one lying across both screens keeps its place; a place on a screen that is
gone opens centred on the main window's screen; the setting off opens as before. Click to filled window: 0.4 to 0.7 s.
Not seen on real screens: two windows given the same place (unit tests only), an unplugged screen (a stored place off every
screen stood in for it).

Open: the remaining pins in
`ownDocument.ratchet.test.ts` are the main window's own surfaces (shell, library, layout host, session), and these
known gaps: a file dropped on a pop-out elsewhere than Quick convert is not imported; the server's plot thinning is
sized by the main window's width, so a much wider pop-out gets fewer points than it could show; the statistics tool
tray folds by the main window's height when it first opens.

## What is untested

- macOS, Linux, `qz --desktop`, Firefox and Safari.
- A real file dragged from Explorer onto the main window or a pop-out (only the
  HTML5 drag inside main was driven by the real mouse; the drop target of a
  pop-out was proven in the spike for a drag from main).
- The installer itself, the updater and its restart, and the tray.
- Real focus and Escape order across windows; printing from a pop-out; whether a
  minimised main window pauses main-realm `requestAnimationFrame` for a pop-out.
- Monitor unplug; dragging a title bar across screens with the real mouse
  (windows were moved by the Windows API).
- Remembered geometry on macOS and Linux.
