# GUI_REDESIGN_PLAN — menus, toolbars, context menus and buttons

**Status:** ACTIVE (owner 2026-12-24: "nothing is locked in stone", "don't ask me, just go"). Produced by a
seven-surface usability review of the running app (162 findings, 158 kept after each was re-observed), three
independent redesign proposals and a judged synthesis. The open owner decisions at the end are taken at their
recommended defaults unless the owner says otherwise.

**Caveat:** three of the seven surface reviews (Library, dialogs and flows, tool windows) and the journey
review ran against a stale v0.39 bundle; their findings were cross-checked against the current source where
they shaped this plan, and each implementation step must confirm the problem on the current build first.

## Status (2026-12-25)

"Merged" means on `main`. A pull request may cover only part of a step; what is left is named in its row.

| Step | State |
|---|---|
| 1.1 Build honesty | merged (PR #2038); the re-check of the stale-bundle findings is not recorded |
| 1.2 Menu bugs and enablement | merged (PR #2037) |
| 1.3 Library bugs | merged (PR #2044) |
| 1.4 Button bugs | merged (PR #2043) |
| 1.5 Missing feedback and copy | merged (PR #2038); the toast on undo and redo came with PR #2077, the Undo toast on a workbook delete with the one delete path (PR #2044) |
| 1.6 Paste intake | merged (PR #2038) |
| 1.7 Label pass 1 | merged (PR #2067) |
| 1.8 Toolbar order | merged (PR #2067) |
| 1.9 Tool-window basics | merged (PR #2038) |
| 2.1 Menu engine | merged (PR #2037) |
| 2.2 State rows | merged (PR #2037) |
| 2.3 Button v2 and ratchets | merged (PR #2043) |
| 2.4 Dialog footer | merged (PR #2043) |
| 2.5 Tool frame | merged (PR #2057) |
| 3.1 Vocabulary pass 2 | merged (PR #2067) |
| 3.2 Menu tree | merged (PR #2067) |
| 3.3 Context menus | merged (PR #2078). Left from section 5: Import into this folder…, Sort by, Outside right in the legend's Position list, and the 14-row cap for a docked window's menu |
| 3.4 Project model | merged (PR #2094): New > Project, Close project, Save / Don't save / Cancel before New, Open, Open recent, Close and a dropped project, restore notice, saved versus autosaved, first-Save naming where there is no picker. Left: Open… taking data files and Ctrl+O / Ctrl+I / Ctrl+N (step 6.6), Delete all… kept rather than replaced by Close project, Save as… still does not ask a name where there is no picker |
| 3.5 Delete model | merged (PR #2044) |
| 3.6 Export | merged (PR #2110). Left: Export map stays its own dialog; no Copy menu on the map bar; "again" is kept per graph for the session only |
| 4.1 Action bar | merged (PR #2052) |
| 4.2 Window title bar | merged (PR #2052) |
| 4.3 Status bar | merged (PR #2052) |
| 4.4 Right dock tabs | merged (PR #2057) |
| 4.5 Results tab | merged (PR #2057) |
| 4.6 Top bar merge | being tried (optional). It must fit in 0.8 kB of startup bundle and pass the layout gate at 1088 px, or it is dropped |
| 5.1 Axis drag and wheel | merged (PR #2046) |
| 5.2 Legend and title | merged (PR #2046) |
| 5.3 Mini-bars and live Format | merged (PR #2091): popup footer, live Format panel, curve and axis mini-bars, new text typed in place. Left: no mini-bar for the legend or an extra Y3+ axis, nor in stacked, faceted, statistics and imported-page views (they have no on-plot selection); the note and shape strip keeps its fixed corner |
| 5.4 Undo reaches the view step | merged (PR #2077); the model is written in `store/undoRoute.ts` |
| 5.5 Library | merged (PRs #2082, #2090): the column is the Tree only, Browse opens a table or tiles in the stage, graphs listed as graphs. Left: saved sort and filter; no graph is visible as a drop target while the browser is open |
| 6.1 Palette | merged (PR #2039) |
| 6.2 Curve fit model picker | merged (PR #2039) |
| 6.3 Technique guidance | merged (PR #2092). Left: recent files and working paths stay in the empty Library; no chip on each graph window; a link is offered for three blocked reasons only |
| 6.4 Import surfaces | merged (PR #2093). Left: the problems card cannot be moved and has no shortcut |
| 6.5 Format tab order | merged (PR #2105): one fixed card order, Axes and Plot objects open, a Legend card, one heading in the panel layout. Left: a selected curve's settings are the Series style card the panel scrolls to, not at the top; in the window layout the curve-only cards still show for a map window; not seen in a real desktop window, Firefox or WebKit |
| 6.6 Shortcuts, Help, Preferences | merged (PR #2097). Left: not run in a real desktop window or on macOS; Ctrl+O on a data file with an unknown extension gives the project error |
| 6.7 Icons | merged (PR #2113). Left: the shape glyph `PlotToolbar.tsx` passes to its toolbar icons; disclosure arrows drawn by CSS `content`; marks inside text strings outside controls (native dropdown options, on-canvas labels, status and badge text). Not seen in Firefox, WebKit or a real desktop window |

## Design decision

Basis: three proposals, the verified problem list, and a read-only check of `frontend/src` at HEAD `01a6eede4`. Nothing was run, built or edited. Click counts after the change are design targets, not measurements.

Two facts from the source check shape the plan:

- **Several reviews were made on a stale bundle.** The tool-window and dialog reviews show the pre-rework menu tree, and the dialog review's own diagnostics read v0.39.0, 2026-11-21. The recorded "float below 340 px" decision is dated 2026-11-25, so the "docked tools squeezed to 250 px" finding is probably already fixed. Findings to re-verify on a fresh build before any work: dock squeeze, flat Library row menus, the missing Library background menu, the File Save split, the Preferences tabs, the import-wizard hint, and the tool eviction behaviour in the windows layout (it was only observed in Classic).
- **Much of the target already exists.** Menu placement is a 182-line data table (`Shell/appMenuPlacement.ts`). The windows layout already has an Analysis window with technique, steps, tool list and search (`workshops/windowlayout/Analysis*.tsx`). `ToolWindow` already takes `dockable` and `busy` props. Dropping a Library row on a plot window already adds curves (`windows/PlotWindowFrame.dropAdd.test.tsx`). Vite already stamps `__BUILD_SHA__`.

## 1. Summary: what changes for the user

- **Eight menus instead of ten**, in today's order: File, Edit, Data, Plot, Analyze, View, Window, Help. Insert folds into Plot, Tools into Analyze. One command has one name and one home; old names still work in search.
- **State is shown as state.** Check marks and radio groups replace every "Toggle…", "Cycle…" and "(now …)" row. Flyouts stop closing on diagonal mouse moves. Disabled rows say why, in the app, at once.
- **One fixed Action bar** under the menu bar replaces the Window bar and the toolbar inside the focused window. Plots stop jumping, and the first data pixel moves from y=219 to about y=140. Copy and Export are labelled buttons that never overflow.
- **A real project.** File has New, Open, Open recent, Save, Save as, Close project. The title bar shows the project name and an unsaved dot. The word "workspace" goes.
- **One Delete.** For 1 or N items, by key or menu: to Trash, with an Undo toast and a Trash row in the Library. Red filled buttons appear only for actions that cannot be undone.
- **Tools are tabs beside Format** in the right dock. They never replace the style panel, never throw each other over the plot, and all share one footer with one primary button.
- **Right-click menus hold only the clicked object's commands**, at most 14 rows. A multi-selection gets its own short bulk menu. "Add to current graph" exists.
- **One button system**: one filled primary per surface, always last on the right; one verb glossary; every disabled button gives its reason; one tooltip system.

## 2. Principles

1. **One command, one name, one home.** Label, tooltip, aria-label, palette row and tool title come from the command registry. No cross-listing, except the generated "Recent and suggested" flyout.
2. **State is shown, not cycled.** Booleans are check items named for the thing. Multi-value settings are radio groups. Toggle and Cycle commands survive only in the palette and as shortcuts.
3. **Enabled means it works now.** Otherwise the row is disabled with a reason drawn by the app, or hidden when this platform can never do it.
4. **Chrome never moves under the cursor.** The Action bar changes with the focused window's type (graph, worksheet, map), never with selection. The right dock has one remembered width.
5. **Act where you look.** Right-click shows only that object's commands. Direct manipulation finishes the common case; the full editor stays behind "Format <object>…".
6. **One primary per surface, bottom right.** Primary never means "selected".
7. **Reversible beats confirmed.** Dialogs are for actions that cannot be undone.
8. **Relearning is rationed.** Command ids, menu order, the name Plot and every existing shortcut stay. Names change before places; each PR moves one menu.
9. **Structure is data and is ratcheted.** Placement tables, label lints, raw-button counts and menu size caps are tests that only tighten.

Size caps (replacing the 360 px pixel assertion): menu root at most 16 rows; flyout at most 14 rows, with header rows above 8; context menu at most 14 rows; rows never shrink, they scroll.

Ellipsis rule: a trailing "…" if and only if the command opens a dialog, sheet or tool in which the user must give input or confirm before anything happens. Viewers (Keyboard shortcuts, About, Notifications, All analyses), toggles and in-place edits take none.

## 3. The new shell (regions)

| # | Region | Height | Contents | Changes from today |
|---|---|---|---|---|
| 1 | Title bar | 38 px | Logo. `<project> · <active item>` with unsaved dot. Right: Calculators, Appearance (gear popover, kept), Library toggle, Format-panel toggle | Project name replaces dataset name. Separate Theme button removed. Toggles get `aria-pressed` and the app tooltip |
| 2 | Menu bar | 30 px | File, Edit, Data, Plot, Analyze, View, Window, Help. Right: "Search commands… Ctrl+K" | 8 menus. 12.5 px text, opaque popups, hover intent, leading check/radio gutter |
| 3 | Action bar | 36 px | Fixed row acting on the focused window. Left: Undo, Redo, then the set for the window type. Right, never overflowed: Copy (split), Export (split), Layout (menu) | Replaces the "Window" row and the per-window floating toolbar. Keeps the Window row's rule that a notice or move banner takes over the row |
| 4 | Library | 260 px default | Header: labelled Import (split) and New (menu). Tree. Pinned bottom: selection bar, Trash row | No reflow on multi-select. Plotted row has its own marker |
| 5 | Stage | rest | Docked windows as today. Window title bar: name, unsaved dot, window menu, Maximize, Close | Dock buttons and cycle buttons move into the window menu (owner decision 4) |
| 6 | Right dock | 340 px default, resizable, remembered | Tab strip: Format, Data, Analysis, then one tab per open tool, then Results. Past four tabs, inactive tool tabs collapse into "More" | Tools no longer stack or float by default. "Inspector" and "Style" become one name, Format |
| 7 | Status bar | 24 px | Left: last action with Undo link. Middle: cursor x, y and nearest curve. Right: selection, `N data · M graphs`, Autosaved / Saved, connection dot | Gray-excluded-rows toggle moves to View. "Plot view changed" removed |

Chrome above the plot: 38 + 30 + 36 + 28 = 132 px (183 px plus margins today). Last and optional: merge rows 1 and 2 into one 38 px top bar for another 30 px.

Action bar by window type:

- **Graph:** Undo, Redo | Pointer, Pan, Data cursor | Measure (menu: Distance, Slope, Angle, Region statistics, Integrate, Peak width) | Select (menu: Rows, Lasso, Pick points) | Annotate (split, last shape) | Autoscale, Previous view, Log X, Log Y (pressed state) | View as: Overlay, Stacked, Polar, Statistics (segmented; a menu button when narrow) | Fit (menu: recent and suggested models, Curve fit…), Peaks || Copy, Export, Layout.
- **Worksheet:** Undo, Redo | formula field | Add column, Insert rows, Delete rows | Sort, Filter | Set as (menu) | Statistics | Columns (menu) || Plot (split), Copy, Export, Layout.
- **Map:** the existing map tools in the same row, with the same right cluster.

Rules: labels on Fit, Peaks, Copy, Export above 1200 px. The Zoom button goes (Pointer already zooms on drag; Z still arms a zoom box). Smart auto-scale goes (Log X and Log Y show state; one click is one undo step). Overflow order: Measure and Select first, then View as, then Annotate. Never overflowed: Pointer, Pan, Autoscale, Undo, Redo, Fit, Copy, Export. The bar is identical in all four view modes, and Esc with no armed tool returns to Overlay.

## 4. Menu bar: before and after

Legend: `{shortcut}`, `[x]` check, `(o)` radio, `>` flyout, `---` separator, `[H: …]` header row, `(cond)` shown only when it can apply. BEFORE is the HEAD tree from the menu-bar inventory.

### File

**Before**
- New workbook {Ctrl+N (desktop app)}
- Import data… {Ctrl+O}
- Open workspace (.dwk)… | Save workspace {Ctrl+S} | Save workspace as… {Ctrl+Shift+S}
- Preferences… {Ctrl+,}
- Import > 7 items, three of them sample data under different names
- Project > 11 items (New note, Trash, Paste workbook, lock recovery, Clear autosaved workspace…)
- Export > 24 rows in 5 unlabelled groups, eight ways to export a figure
- Remove all… (red)
- Recent > "Import again: …" | Manage recent > "Remove …"

**After (14 rows)**
- New > Project {Ctrl+N, desktop} | Workbook | Graph window | Note | Folder
- Open… {Ctrl+O} (project, Origin project or data files; data files import into the current project)
- Open recent > [H: Projects] … | [H: Data files] … | --- | Clear recent (hover x removes one row)
- ---
- Save {Ctrl+S} | Save as… {Ctrl+Shift+S}
- ---
- Import data… {Ctrl+I}
- Import > With options… | As sheets of one workbook… | Append as one dataset… | --- | Origin template… | From SQLite database… | --- | Sample data…
- ---
- Export figure… {Ctrl+E}
- Export figure again as PDF {Ctrl+Shift+E}
- Export data…
- Export > [H: Figure] Multi-panel figure… | Animation… | Add figure to report | [H: Origin] Origin script (.ogs)… | Origin project (.opj)… | Send to Origin (cond) | [H: Other] Imported Origin page… (cond) | Convert files…
- ---
- Project > Properties… | Append project… | Open without window layout… | Relink sources… | Pack project… (desktop) | --- | Trash… | Take over editing (cond) | Open as copy (cond)
- Preferences… {Ctrl+,}
- ---
- Close project

### Edit

**Before**
- Undo, Redo {Ctrl+Shift+Z, Ctrl+Y}
- Cut, Copy (disabled on a plot), Paste data
- Select all datasets | Find in project… | Rename dataset… | Copy figure {Ctrl+J} | Repeat last action | Repeat last action, inputs reversed | Reopen last dialog
- Command palette…
- Undo history >
- Delete

**After (15 rows)**
- Undo <action> {Ctrl+Z} | Redo <action> {Ctrl+Shift+Z} | History >
- ---
- Cut {Ctrl+X}
- Copy <figure / cells / dataset> {Ctrl+C}
- Copy as > Figure, vector | Figure, image {Ctrl+Shift+C} | Screen image | Data, tab-separated | Format
- Paste {Ctrl+V}
- Paste special > As new dataset… | Format | Format, choose parts… | Format to other graphs… | Workbook
- Duplicate {Ctrl+D}
- Delete <N items> {Del}
- ---
- Select all {Ctrl+A} | Rename {F2} | Find… {Ctrl+F} | Find in project… {Ctrl+Shift+F}
- ---
- Repeat <last action> {Ctrl+Backspace}

### Data

**Before**
- Merge selected datasets | Duplicate active dataset | Re-import active dataset
- Combine & split > 7
- Columns > 7 (Transpose, Stack, Unstack, Z-score…, Add column, Set values, Mirror)
- Rows & summary > 7 (Sort and Filter are rows 6 and 7)
- Recalculation > 9 (six are not recalculation)

**After (9 rows; one banner row when no dataset is loaded)**
- Sort… | Filter…
- ---
- Columns > Add column | Set column values… | [H: Set as] (o) X (o) Y (o) Y error (o) Label (o) Disregard | Normalize columns… | Mirror column… | Column list… | Insert column into similar sheets…
- Rows > Remove duplicate rows… | Missing values…
- Reshape > Stack columns… | Unstack columns… | Pivot long to wide… | Transpose… | Split by column value…
- Combine > Merge selected datasets | Join by key… | Dataset math… | Resample to a common grid… | Combine scans… | Metadata to factors…
- Summarize > Tabulate… | Row statistics… | Frequency count…
- Worksheet > Named ranges… | [x] Show formulas | [x] Protect sheet | Re-import from source | Insert graph into sheet…
- Recalculate > Recalculate now | --- | (o) Automatic (o) Manual (o) Off | --- | Pipeline…

### Plot (absorbs Insert)

**Before (Plot: 70 commands; Insert: flat 14)**
- Autoscale / reset view {A, Ctrl+R} | Back to previous view | Forward to next view | Toggle grid lines | Toggle legend | Plot in new window
- Axes > 13 (four "Cycle … (now …)" rows, four unmarked Log / Linear rows)
- Templates & format > 8
- Curves & legend > 9 (Layer contents… and Add curve from… open the same dialog)
- Layout > 12 (waterfall, panel fit cycle, axis breaks, Argand, Nyquist)
- Browse > 6
- Create > 16
- Insert: Arrow, Line, Rectangle, Ellipse, Text box, Significance bracket, Inset graph…, Image…, Table…, Slope, Distance, Angle, Scale bar, Graph into sheet…

**After (16 rows)**
- Autoscale {A} | [x] Grid lines | [x] Legend
- ---
- New plot > [H: Basic] Line | Scatter | Line + symbol | Column | Area | Double Y | --- | Graph builder… | Function plot…
- More plot types > Waterfall… | Contour from XYZ… | Polar map… | Ternary… | Vector field… | Parallel coordinates… | Hexbin density… | 2-D density… | Pareto chart… | Bland-Altman… | Argand plot | Nyquist plot
- Panels and overlays > [H: Selected datasets] Overlay in one graph | Panels side by side | Panels stacked | Panel grid | Overlay with separate Y scales | --- | Facet by column… | Offset curves… | --- | Arrange panels… | Label panels… | [H: Panel fit] radios
- Change plot type… | Graph data… | Plot setup…
- ---
- Axes > [H: X axis] (o) Linear (o) Log (o) Reciprocal | [H: Y axis] same | --- | [x] Exchange X and Y axes | Break X axis at gaps… | Break Y axis… | Link X axis with… | Link Y axis with… | --- | Format axes… | Extra Y axes…
- Format > Format curves… | Format legend… | Color gradient… | Error bars…
- View > (o) Overlay (o) Stacked (o) Polar (o) Statistics | [x] Magnifier inset | --- | Previous view {Alt+Left} | Next view {Alt+Right} | --- | Next column {Alt+Down} | Previous column | Next sheet | Previous sheet | Column switcher… | Graph browser
- Templates > Apply template… | Apply template to graphs… | Save as template… | Set as default for new graphs… | --- | Save figure | Save figure as… | Save as plot recipe… | Recipe library
- ---
- Insert > [H: Annotations] Text | Arrow | Line | Rectangle | Ellipse | [H: Graph elements] Title | Reference line | Shaded region | Scale bar | Significance bracket | [H: Objects] Inset graph… | Image… | Table…
- Plot tools > every Action-bar tool with its icon and key: Pointer | Pan {H} | Zoom box {Z} | Data cursor {D} | --- | Distance {M} | Slope | Angle | Region statistics | Integrate {I} | Peak width {W} | Live fit | --- | Select rows | Lasso mask | Pick points

### Analyze (absorbs Tools)

**Before (63 commands; Tools: 2)**
- [Recent analyses] | Analysis Center… | Curve fit… {F} | Peak analyzer…
- Fit > 4 | Transform & signal > 5 ("Math extras…") | Spectroscopy & magnetometry > 5 (holds AFM and SIMS) | Peaks & baseline > 6 (opens with Map analysis) | XRD & reflectivity > 11 | Maps > 8 (7 repeats) | Statistics > 13 | Quality & reliability > 3 | Normalize > 5 presets of one panel
- Tools: Calculators… | Graph digitizer…

**After (13 rows)**
- Recent and suggested > [H: Recent] up to 3 | [H: For <technique>] up to 4 from `TECHNIQUE_WORKFLOWS` | --- | Set technique…
- All analyses {Ctrl+Shift+A} (opens the Analysis tab)
- ---
- Fit > Curve fit… {F} | Surface fit… | Ellipse fit…
- Peaks and baseline > Find peaks… {P} | Baseline… | Peak analyzer… | --- | Crossings and rise time…
- Signal processing > Smooth… | Differentiate… | Integrate… | Normalize… | FFT filter… | All operations… | --- | Average curves… | Area, interpolation and solver…
- Statistics > [H: Describe] Distribution… | Multivariate… | Variability chart… | Outlier screening… | Time series… | [H: Test and model] Statistical tests… | Fit Y by X… | Fit model… | Profiler… | [H: Plan] Power analysis… | Probability calculator… | Design of experiments…
- Quality > Control chart… | Process capability… | Life distribution…
- --- [H: Techniques]
- Magnetometry > Hysteresis analysis… {Y} | Background, units and Curie-Weiss… (the one two-item flyout)
- XRD > Reference pattern… | Williamson-Hall… | Pawley refinement… | Film thickness (FFT)… | RSM analysis…
- Reflectometry and SANS > Reflectometry workspace… | Reflectometry view… | Spin asymmetry… | Reflectivity FFT… | Detector map to reflectivity… | Small-angle scattering…
- Spectroscopy, SIMS and AFM > Optical gap (Tauc)… | Band deconvolution and 2-D correlation… | SIMS depth profile… | Force curve (AFM)…
- Maps > Map operations… | Map gridding… | Map analysis… | Map stack fit… | ROI cuts… (one banner row "Needs a 2-D map" for 1-D data)
- ---
- Utilities > Calculators… | Graph digitizer… | Macro recorder

### View

**Before**
- Library panel {Ctrl+[, Ctrl+B} | Inspector panel {Ctrl+], Ctrl+Alt+B} | Show worksheet | Show plot
- Appearance > Toggle theme | Cycle density (now regular) | Cycle accent color (now violet) | Grayed excluded rows | Classic look
- Panels & workspace > Panels: automatic | Column switcher… | Show workflow | Reset window positions | Window layout

**After (9 rows)**
- [x] Library {Ctrl+B} | [x] Format panel {Ctrl+Alt+B} | [x] Data panel | [x] Analysis panel
- ---
- Layout > (o) Docked windows (o) Classic single stage | --- | [x] Hide panels on small windows | Reset layout…
- Appearance > [H: Theme] (o) System (o) Light (o) Dark | [H: Density] (o) Compact (o) Regular (o) Comfortable | [x] Origin-style look | --- | More appearance…
- ---
- [x] Toolbar labels | [x] Gray excluded rows | Notifications

### Window

**Before**
- New graph window | Close window
- Create & open > 4 | Arrange > Tile windows, Cascade windows, Dock all, Float all, Tile all, Plot | Data side by side, Reset layout… | Active window > 4 (two cycles) | Navigate > 2 | Windows > Analysis window, Data window
- [Open windows] graph windows only

**After (9 rows plus the list)**
- New graph window {Ctrl+Shift+N, desktop} (plots the Library selection; with none, an empty window with a drop target) | Duplicate window {Ctrl+Shift+D} | Close window {Ctrl+Shift+W, desktop}
- ---
- Open in window > Worksheet | Map | Snapshot of this graph
- Arrange > Tile | Cascade | Graph and worksheet side by side {Ctrl+Alt+D} | Dock all | Float all
- This window > Change data… | [x] Pin | [H: Link group] (o) None (o) 1 (o) 2 (o) 3 | [H: Background] (o) Theme (o) Light (o) Dark | --- | Pop out to desktop window
- ---
- Next window {Ctrl+F6} | Previous window {Ctrl+Shift+F6} | Close all tool windows
- ---
- [H: Open windows] every graph, worksheet, map and tool window, focused one checked

### Help

**Before:** Help topics… | Keyboard shortcuts {?} | Text formatting | Copy diagnostics | What is this? | Show interaction hints | Recent hints… | Sample gallery… | Tip of the day… | Command palette… | About Quantized (opens GitHub)

**After (10 rows):** Help {F1} | Keyboard shortcuts {?} | Text formatting | What is this? {Shift+F1} | --- | Sample data… | Tip of the day… | Show interaction hints | --- | Report a problem… | Copy diagnostics | About Quantized (a dialog: version, build SHA, backend version, licences)

### Moved, renamed, removed

| Item today | Outcome | Where / new name |
|---|---|---|
| Insert menu | Removed as a root | Plot > Insert, Action bar Annotate. Slope, Distance, Angle: Plot > Plot tools and the Measure button. Graph into sheet: Data > Worksheet |
| Tools menu | Removed as a root | Analyze > Utilities |
| New workbook, New note | Moved | File > New, Library New button |
| Open workspace (.dwk)…, Save workspace, Save workspace as… | Renamed | Open…, Save, Save as… |
| Remove all… | Replaced | Close project and New > Project, with Save / Don't save / Cancel |
| Recent, Manage recent | Merged | Open recent (per-row remove, Clear recent) |
| Add demo dataset, Load sample dataset (bundled), Sample gallery… | Merged | Sample data… (File > Import and Help) |
| Import wizard… | Renamed | Import > With options… (opens the picker first) |
| Publication preview…, Export figure (quick dialog)… | Removed as names | Export figure…, Export figure again as <format> |
| Export PDF… / SVG… / PNG… | Moved | Export split button and palette |
| Export XRD CSV…, HDF5…, worksheet…, consolidated CSV…, Waterfall data export | Merged | Export data… (interim: an Export flyout group with a Data header) |
| Quick convert… | Renamed | Export > Convert files… |
| Save editable figure, … as…, Save as plot recipe…, Recipe library… | Moved, renamed | Plot > Templates: Save figure, Save figure as…, Save as plot recipe…, Recipe library |
| Trash (restore deleted datasets)… | Renamed, moved | Trash…, File > Project and the Library Trash row |
| Clear autosaved workspace… | Renamed, moved | Delete recovery copy… in Preferences > Data and files, with a confirm |
| Paste workbook | Moved | Edit > Paste special |
| Take over editing, Open as copy | Conditional | Shown only while a lock exists, and in the lock dialog |
| Command palette… (Edit, Help) | Removed from menus | The search box, Ctrl+K |
| Copy figure {Ctrl+J} | Merged | Edit > Copy on a graph; Ctrl+J keeps working |
| Copy format, Paste format (three variants) | Moved | Edit > Copy as, Paste special |
| Repeat with inputs reversed, Reopen last dialog | Palette only | Shortcuts keep working |
| Duplicate active dataset | Moved | Edit > Duplicate {Ctrl+D} |
| Sort worksheet…, Data filter… | Moved, renamed | Data root: Sort…, Filter… |
| Z-score / min-max / rank columns… | Renamed | Normalize columns… |
| Pivot by time and key…, Transpose… | Moved | Data > Reshape |
| Column list…, Insert column into similar sheets… | Moved | Data > Columns |
| Named ranges…, Show formulas, Protect or unprotect sheet | Moved | Data > Worksheet |
| Recalc mode (now auto) | Radio group | Data > Recalculate |
| Toggle grid lines, Toggle legend | Check items | Grid lines, Legend |
| Cycle X/Y axis scale, Log/Linear X/Y scale | Radio groups | Plot > Axes |
| Cycle X/Y tick format | Moved | Axis right-click menu and Format axes…; cycle stays in the palette |
| X axis settings… / Y axis settings… | Renamed | Format axes… / Extra Y axes… |
| Back / Forward view | Moved, renamed | Plot > View: Previous view, Next view; also an Action-bar button |
| Toggle stacked layout, Toggle statistics view, Polar plot button | Radio group | Plot > View and the View-as control |
| Layer contents…, Add curve from… | Merged | Graph data… |
| Plot type…, Stack curves… | Renamed | Change plot type…, Offset curves… |
| Plot in new window | Moved | Window > New graph window, Library row menu |
| Four "Panel:" rows, Overlay in one plot | Moved | Plot > Panels and overlays |
| Break x-axis at gaps…, Break y-axis… | Moved | Plot > Axes |
| Multi-panel fit (now frames) | Radio group | Panels and overlays > Panel fit |
| Analysis Center… | Renamed | All analyses |
| Curve fit…, Peak analyzer… at the Analyze root | Removed duplicates | Their flyouts, the Action bar, F and P |
| Normalize flyout (5 rows) | Merged | Signal processing > Normalize… (the five stay in the palette) |
| Math extras…, Spectroscopy extras…, Curve measurements…, Magnetometry tools… | Renamed | Area, interpolation and solver…; Band deconvolution and 2-D correlation…; Crossings and rise time…; Background, units and Curie-Weiss… |
| Optical gap, Force curve, SIMS | Moved | Spectroscopy, SIMS and AFM |
| Map repeats in Analyze > Maps | Removed | Surface fit in Fit; RSM in XRD; Polar map in More plot types |
| Detector map to reflectivity… | Moved | Reflectometry and SANS |
| Test chooser… | Merged, when the tool merge ships | First page of Statistical tests… |
| Toggle theme, Cycle density, Cycle accent color | Radio groups | View > Appearance; accent in Preferences |
| Classic look; Window layout and the "Classic layout" button | Renamed | Origin-style look; Layout: Docked windows / Classic single stage |
| Panels: automatic | Renamed | Hide panels on small windows |
| Reset window positions, Reset layout… | Merged | View > Layout > Reset layout… |
| Show workflow, Analysis window | Merged | View > Analysis panel |
| Tile windows, Tile all | Merged | Tile |
| Plot \| Data side by side | Renamed | Graph and worksheet side by side |
| Window background / Link window group / Pin window | Radio and check | Window > This window |
| Rebind window to another dataset | Renamed | Change data… |
| Windows flyout | Removed | View panel checks and the complete Open windows list |
| Recent hints… | Renamed, moved | View > Notifications; also by clicking the status-bar message |
| About Quantized (link) | Replaced | About dialog |

## 5. Context menus

Rules: only the clicked object's commands; at most 14 rows; shortcuts on the right; a disabled row shows its reason as a muted second line; commands that can never apply in this view are hidden; no "Help with …" row (F1 with a menu open). Right-click never navigates and keeps a multi-selection when the clicked row is in it.

### Library row, single item

**Before.** Served build: 27 flat rows. HEAD (`Library/datasetRowMenu.ts`): Plot, Plot in new window, Quick plot, Open > | Rename, Add tag, Copy / Duplicate | Source >, Move >, Derive and combine >, Properties | Remove or Delete, Delete permanently…. Capped at 16 by `rowMenuGroups.test.ts`.

**After (14 rows)**
- Plot {Enter}
- Add to current graph
- Plot in new window
- Open > Worksheet in window | Map | Technique workspace | Quick plot | Configure quick plot… | Source rows | Focus on this item
- ---
- Rename {F2} | Duplicate {Ctrl+D} | Tag…
- Move to > <folders> | Top level | New folder with this…
- ---
- Source > Re-import | Re-import all sheets (cond) | [x] Auto-update from source | Update now | Reveal source file | Relink…
- Derive > Create derived worksheet | Split by column value… | Metadata to factors… | Separate into new workbook… (cond) | Apply these corrections to…
- Export…
- Properties…
- ---
- Delete {Del}

Gone: "(make active)", Move up / Move down (drag, Alt+Up / Alt+Down), Browse outside the Library browser, the second and third re-import spellings, Delete permanently… (Trash view and Shift+Del only).

### Library, multi-selection

**Before.** Served build: 38 rows squeezed to 13 px. HEAD: the single-item menu plus an "N selected >" submenu, so Rename and Properties still act on one row while Merge acts on N. Three red verbs with different scopes.

**After (a different menu, 10 rows, no single-item command)**
- Overlay in one graph
- Panels > Side by side | Stacked | Grid | Overlay with separate Y scales
- Add N to current graph
- ---
- Merge into one dataset | Combine into one workbook… | Dataset math… (exactly 2)
- ---
- Tag… | Move N to > | Export N items…
- ---
- Delete N items {Del}

Other Library menus:
- **Folder:** New subfolder | Import into this folder… | --- | Rename | Select all in folder | Focus on this folder | --- | Export folder… | Properties… | --- | Delete folder.
- **Result row:** Open | [x] Show on graph | Show source | --- | Rename | Rerun as new | Add to report | --- | Delete. No placeholder rows.
- **Empty space:** Import data… | Paste | --- | New folder | New workbook | New note | --- | Sort by > | Expand all | Collapse all | --- | Select all | Trash….
- **Trash view:** Restore | Delete permanently…; background: Empty Trash….

### Plot

**Before.** Empty area: 19 rows, with Copy and Export near the bottom. Curve: about 34 rows, because the whole empty-area menu is appended. Axis: 4 own rows plus 13 appended; Log is three levels deep.

**After: empty area (14 rows)**
- Copy figure {Ctrl+Shift+C}
- Copy as > Vector | Image | Screen image | Data, tab-separated
- Export figure… {Ctrl+E}
- Add to report
- ---
- Autoscale {A} | Previous view {Alt+Left} (cond) | [x] Grid lines | [x] Legend
- ---
- Add text here
- Insert > Title | Reference line here | Shaded region | Arrow | Inset graph…
- Format > Format axes… | Format legend… | Color gradient… | [x] Exchange X and Y axes | Paste format
- Graph data…
- ---
- Analyze > Curve fit… | Find peaks… | Baseline… | Integrate | Region statistics

**After: curve (14 rows)**
- color swatch row
- Style > (o) Line (o) Scatter (o) Line + symbol | --- | Solid, Dashed, Dotted | Marker >
- Rename {F2} | Hide | [x] Right Y axis
- Order > Bring to front | Send to back | Forward | Backward
- Change data > Y | X | Worksheet
- ---
- Fit this curve… {F}
- ---
- Mask this point | Format this point…
- ---
- Format curve… | Remove from graph

**After: axis (10 rows)**
- (o) Linear (o) Log (o) Reciprocal
- ---
- Autoscale this axis | Set limits… | [x] Reverse
- Tick format > (o) Auto (o) Fixed (o) Scientific (o) Engineering
- Link with… | Break…
- ---
- Format axis…

Others:
- **Legend row:** Rename | Hide | [x] Right Y axis | Order > | --- | Move to window > | Copy to window > | Move to a new legend | --- | Format curve….
- **Legend box:** Position > (radio, including Outside right) | Hide legend | --- | Format legend….
- **Shape or text:** stroke swatches | Width > | Opacity > | [x] Dashed | [x] Pin to page | Order > | Duplicate | --- | Format shape… | Delete.
- **Window title bar and window-menu button (same list):** Save figure | Save figure as… | Duplicate window | Change data… | --- | Dock > (radio) | Pop out | Maximize | --- | [x] Pin | Link group > | Background > | --- | Close window.

## 6. Button system

### Variants

| Variant (doc name) | Code today | Look | Use |
|---|---|---|---|
| Primary | `primary` | Filled accent | Exactly one per dialog, tool footer or empty state. It is the Enter action. Never conditional |
| Secondary | `default` | Outlined | Everything else |
| Quiet | `ghost` | No border | Tertiary actions: Reset to defaults, Help |
| Danger | `danger` | Rest: danger text and border. Filled with white text only as the confirm of an irreversible action (owner decision 3) | Delete permanently, Empty Trash, Delete recovery copy, Discard changes |

The code prop values stay (`default | primary | ghost | danger`): renaming them would touch 793 call sites for no user benefit.

- **Sizes:** md 28 px (footers, labelled toolbar buttons), sm 24 px (dense rows; up from 22 for the hit target).
- **New props on `Button`:** `loading` (spinner, same label, width locked; a cancellable job reads "Cancel" with elapsed time), `disabledReason`.
- **`IconButton`:** a required `label` that feeds both aria-label and the app tooltip; `pressed` for toggles.
- **New primitives:** `SplitButton`, `MenuButton` (replaces every cycle button), `DialogFooter`, `ToolFooter`. Selection state uses `SegmentedControl` or a pressed button; the 12 sites that use primary for "selected" move over.
- **Disabled:** `aria-disabled` plus a click guard, never `pointer-events: none`. The reason shows in the app tooltip on hover and focus. A primary also prints its reason beside it. A disabled control without a reason fails a test.
- **Tooltips:** one system (`overlays/TooltipLayer.tsx`, `data-tip`): name, shortcut, one-line description; 400 ms on hover, at once on keyboard focus. `title=` stays only for truncated text.
- **Glyphs:** one Close mark, for dismissing chrome only. Minus for removing a row from a list. Trash for deleting an object. An "Auto" chip for "reset to automatic". Three dots always open a menu. Chrome icons extend the existing inline SVG set (`Stage/ToolbarIcons.tsx`) through `lib/glyphs.ts`; no icon dependency is added until the bundle budget is checked.

### The one-primary rule

- A surface has at most one filled button, last in a right-aligned cluster.
- The primary is the verb of the surface, never OK or Continue.
- A live tool has no primary; it says "Updates as you edit" in that place.
- A non-modal tool has no Cancel; it is closed from its title bar.

### Dialog button order

`[tertiary, left: Reset to defaults, Help]  ……  [Cancel] [Primary]` — right-aligned, 8 px gap, natural widths. Enter is the primary, Esc is Cancel.

- **Irreversible confirm:** [Cancel] [Delete permanently]. Cancel has focus and a bare Enter never confirms (recorded P3.3 behaviour, kept).
- **Reversible delete:** no dialog; toast "Deleted 2 datasets · Undo" for about 8 s (owner decision 3).
- **Unsaved project:** [Don't save] …… [Cancel] [Save], asked before the file picker (Open… asks after the pick: decision 8) and only when edited.
- **Figure popups (Axis, Format curve, Legend):** unchanged (OK, Cancel, Apply) until owner decision 5; then [Apply] …… [Cancel] [OK].
- **Dismiss-only:** "Close" for viewers, "Done" for apply-immediately dialogs. Never "Got it".
- **Export figure window:** always [Cancel] [Apply to plot] [Export PDF…]. No button relabels itself. Closing with changes asks "Keep these changes on the plot?" [Discard] [Keep].

### Vocabulary (old to new)

| Meaning | Old | New |
|---|---|---|
| To Trash, restorable | Remove, Remove N selected, Move to trash | Delete, Delete N items |
| No restore | Delete permanently… in row menus | Delete permanently… only in Trash and on Shift+Del |
| Take out of a container | Delete marks, x on a tag / break / layer, Hide series (when removing) | Remove <thing>, Remove from graph |
| Empty a field or list | Clear, Clear all | Clear <thing>; "Clear all (shapes)" becomes Delete all shapes |
| Back to default | Defaults, Reset, x meaning "series color" | Reset to defaults; the "Auto" chip |
| Drop unsaved edits | Discard unpublished publication changes? | Discard export changes? |
| The document | workspace, session, Untitled workspace | project, Untitled project |
| Start over | Remove all… | Close project, New > Project |
| Compute | Compute, Calculate, "=", Go, Run test | Run (domain verb if one exists: Fit, Find peaks, Integrate, Convert, Refine). Calculators compute live |
| Fit | Fit all together, Re-fit, Fit globally | Fit peaks, Refit, Fit |
| Make an object | Create new worksheet, Apply → new dataset, Subtract → new worksheet, Apply −BG | Create worksheet, Create dataset, Subtract baseline |
| Batch | Apply to selected sheets… | Create for N selected sheets… (in the split menu) |
| Write settings | Apply (Corrections), Update statistics | Apply corrections, Recalculate |
| Keep a result | Commit, Publish to peak table, Write to worksheet | Add to results, Save to peak table, Add to worksheet |
| Hand-off | → Report, Send to report, +rpt, → Library | Add to report, Add to Library |
| Write a file | Save PNG, Save as PNG, Download CSV / JSON / .py | Export PNG, Export CSV, Export JSON, Export script |
| Clipboard | Copy, Copy TSV, Copy MD, Copy parameters | Copy table (menu: TSV, Markdown, CSV) |
| Fit to data | Autoscale / reset view, Reset zoom (autoscale), Reset view, Reset to autoscale, Auto-scale | Autoscale, Autoscale this axis |
| Open an object's settings | Plot Details…, X axis settings…, Properties…, Format…, Edit… | Format curve…, Format axis…, Format legend…, Format title…, Format shape… |
| Which curves are plotted | Layer Contents…, Add curve from… | Graph data… |
| The right panel | Inspector, Style | Format |
| Noun and verb | plot and graph mixed | "graph" is the object and its window; "plot" is the verb, the menu and "plot type" |
| Re-read the source | Reimport All, Reimport Available Sources, Re-import from file… | Re-import all sheets, Re-import available, Re-import |
| Bare labels in panels | Add, Apply, Reset, Clear | Add line, Add shaded region, Add error column, Clear macro |
| Busy | about 120 hand-written "…ing" labels | The `loading` prop |
| Tool titles | "Peaks" (opened by Find peaks…) | Title equals the command: Find peaks |
| Statistics wording | Channel, alpha, "lam must be positive", solver text in backticks | Column, Significance level α, the field's own label, "Converged" plus Details |

Casing and spelling: sentence case everywhere; "Re-import"; "Autoscale"; no parentheses or ticket ids in labels; every toast starts with a capital and pluralises correctly.

## 7. Tool windows: what changes

- **One chrome:** `Title … Help | Dock or Float | Collapse (floating only) | Close`. Close is a 24 px X at the right with the tooltip "Close (Esc)". The unlabelled left dot goes.
- **One placement:** every tool opens as a tab of the right dock group next to Format. Floating is by choice (drag the tab out, or Float). Floated windows cascade by 24 px, never cover the Action bar, and are clamped so the title bar and 200 px of body stay on the stage. Open tabs and the active one come back after a reload and are listed in the Window menu. Statistics tools become dockable (the `dockable` prop already exists).
- **One anatomy, top to bottom:**
  1. Data chip, one line: `<file> · <Y> vs <X> · N rows`, expanding to the existing Review inputs block.
  2. Parameters, validated on input: red outline, message in the field's own words, primary disabled with that reason.
  3. Results section in the same place in every tool, with the same actions: Copy table | Export CSV | Add to report | Save result. Destructive actions sit in a More menu.
  4. Sticky footer: a status line that wraps to two lines, then secondary actions and one 28 px primary on the right.
- **Keyboard:** focus lands on the first meaningful field. Enter in a field and Ctrl+Enter anywhere run the primary. Focus stays on the primary after a run.
- **Busy:** the primary becomes "Cancel" with a spinner and elapsed time, for every job-queue job.
- **Help:** "?" opens an anchored, non-modal popover (what the tool does, each parameter with typical values, "Full help").
- **Overlays** are named by owner and model ("Linear fit", "ALS baseline"). Closing a tool removes its unsaved previews; saved results stay. Fitting no longer restyles the data curve.
- **Results:** "Create worksheet" keeps the tool open, selects and plots the new sheet, and toasts "Created <name> · Show details · Undo". Result and report windows become the Results tab.

| Tool | Primary | Other changes |
|---|---|---|
| Curve fit | Fit, then Refit | Model picker becomes one searchable combobox (Recent, Common, categories; Origin names as aliases). Status wraps. Results split into Parameters and Output |
| Find peaks | Find peaks, then Fit peaks | Click the plot to add a peak, click a marker to remove. One stable action row before and after fitting. Find again sits beside Sensitivity |
| Baseline | Estimate, then Subtract baseline | One label in every method; the disabled reason is shown |
| Signal processing | Create worksheet (split: Create for N selected sheets…) | Cancel removed. Save as recipe… moves to the tab menu. Intro text uses the button's words |
| Peak analyzer | Next on steps 1-3, Fit on 4, Save to peak table on 5, plus Done | All five step labels visible. Wizard and Batch use the tab component |
| Statistical tests | Run test (chooser page: Run recommended test) | Test chooser becomes page 1 |
| Distribution, Fit Y by X, Outlier screening | "Updates as you edit" | Save result as secondary. Help on all of them |
| Calculators | none (live) | The 25 "=" buttons go |

## 8. Journeys: click counts

Counting rule: one count per click or key chord inside the app; typing text and OS file dialogs are not counted. "Before" is HEAD as described in the inventories.

| Journey | Before | After | What makes the difference |
|---|---|---|---|
| 1. Import, style, export a publication figure | 11 to 13 actions, 2 extra surfaces (Plot details modal, Export window) | 9 the first time (one export sheet), 6 for every later export, no extra surface. Without owner decision 5: 10 and 7 | Export button on the Action bar that remembers format and preset; curve mini-bar; in-place title |
| 2. Fit, then reuse the result | 8 by menu (7 with F): open the tool, open the model list, choose, Fit, Results tab, expand Output, Write to worksheet. A second tool evicts the first | 3: Fit menu on the Action bar, pick a recent or suggested model (runs the fit), Add to worksheet. With F and the combobox: 4 | Fit menu with recents; Results in the same tab with fixed actions; tools as tabs |
| 3. Compare three datasets, save | 3 to 5 to overlay and save, but the project is silently named after a dataset and "Graph1" is counted as a dataset. Adding a fourth curve later: 5 | 3 to 5, with a named project and a graph listed as a graph. Adding a fourth curve: 1 (drag the row onto the graph, or the row's "+") | Add to current graph; project naming on first save; bulk menu and selection bar |

Journey 3's first pass does not get shorter; its outcome gets correct and the follow-up drops from 5 to 1.

## 9. Phased plan

Effort: S under 2 days, M 3 to 6 days, L 1 to 2 weeks. Every step is its own PR (or a few) and ships alone. The frontend gate (`npm test`, `npx tsc -b --force`, `npm run build`, bundle budget) applies to every step and is not repeated below.

### Phase 1: quick wins, no owner decision

| Step | Scope | Files / areas | Effort | Risk | Verified by |
|---|---|---|---|---|---|
| 1.1 Build honesty | Vite writes a stamp file beside the bundle. `qz` compares it with the checkout HEAD at startup and prints a loud warning. Real About dialog. Rebuild `web/`, then re-verify the stale-build findings listed at the top | `frontend/vite.config.ts`, `frontend/src/lib/buildInfo.ts`, `src/quantized/cli.py`, `server_launch.py`, `app.py`, `Shell/MenuBar.tsx`, new `overlays/AboutDialog.tsx` | S | Low | pytest with a fake stamp; vitest for the dialog; a re-verification checklist |
| 1.2 Menu bugs and enablement | Second click on a menu title closes it. Commands that fail after the click get `disabledReason` (Normalize rows, Next / Previous column and sheet, Arrange panels, Show formulas, Resample…, Graph into sheet…, Dock / Float / Tile all, Relink sources…). Platform-impossible rows are hidden. Remove Edit's Command palette row and "Add curve from…" (both stay in the palette) | `Shell/MenuBar.tsx`, `overlays/ContextMenu.tsx`, `commands/menuAvailability.ts`, `commands/*.ts`, `Shell/appMenuPlacement.ts` | S | Low | `MenuBar.test.tsx` click-twice test; `lib/disabledReasons.test.ts` walker; menu model tests |
| 1.3 Library bugs | F2 targets the focused item of any kind. New folder opens in rename mode. Details "Rows × cols" sorts numerically. Columns popup closes on Esc and outside click. Right-click and Ctrl-click on a tile do not navigate. Dead placeholder rows hidden. Move up / down carry reasons. Esc clears the filter | `Library/LibraryTree.tsx`, `FolderRow.tsx`, `folderOps.ts`, `LibraryDetailsColumnsMenu.tsx`, `LibraryTile.tsx`, `ArtifactMenuView.tsx` | S each | Low | One vitest per bug; `details-keyboard.spec.ts`, `folder-organize.spec.ts` |
| 1.4 Button bugs | Fix the three dead-class sites. Danger gets a resting style (danger text and border). One `:focus-visible` ring for buttons; none on programmatically focused containers. Tooltip, aria-label and menu name made identical for the title-bar buttons and "Draw shape". Tooltips for Pointer and the legend swatch | `Library/OriginFidelitySection.tsx:72`, `Library/FigureRow.tsx:236`, `workshops/reflworkspace/RunBar.tsx:12`, `styles/components.css`, `styles/shell.css`, `Shell/TitleBar.tsx`, `lib/plotToolbarDefs.ts` | S | Low | New test: no `qz-` class absent from every stylesheet; accessible-name tests; one before/after screenshot of a danger confirm |
| 1.5 Missing feedback and copy | Every export ends with the same toast. Every undo and redo toasts what it did. A toast follows a confirmed single delete. The status-bar import error is short and clears on the next success. "Nothing to show in this view" card with Back and Show all data. "Clear autosaved workspace…" confirms. Fix: Remove all tooltip versus dialog, plurals, "lam must be positive", solver backticks, "Publication Preview" in the discard prompt | `store/history.ts`, `overlays/Toaster.tsx`, `Shell/StatusBar.tsx`, `lib/importFailureToast.ts`, `Stage/RangeHiddenNotice.tsx`, `commands/fileCommandsLazy.ts`, `windows/figureLifecycleUi.ts`, the baseline and peak-analyzer workshops | S each | Low | vitest per message; `import-failure-ux.spec.ts`, `export-roundtrip.spec.ts` |
| 1.6 Paste intake | No numeric cell: create nothing, toast "Clipboard has no numeric table". One numeric column: row index as X. Correct column counts and plurals | `store/pasteDataRun.ts`, `store/dataIntake.ts` | S | Low | vitest table of clipboard inputs |
| 1.7 Label pass 1 | No moves. Sentence case for the remaining Title Case strings. "Re-import". One "Autoscale". "Export PNG" for the three PNG names. "Add to report" for the six report spellings. "Export" for "Download". Remaining parentheticals move to descriptions. Ellipsis fixed where it contradicts behaviour. Old labels added as palette aliases | `commands/*.ts`, `commands/legacyLabels.ts`, `lib/plotMenu.ts`, `lib/plotToolbarLabels.ts`, Library menu builders, about 40 button strings | M | Low to medium (many tests pin strings) | New string-lint test (casing, banned spellings, parentheses, ticket ids); `menuModel.ux10.test.tsx` |
| 1.8 Toolbar order | The Export group never goes into overflow. The overflow list uses the bar's SVG icons. Quick export dialog: upper-case formats, DPI disabled for vector, placeholders | `Stage/PlotToolbar.tsx`, `Stage/PlotToolbarGroup.tsx`, `lib/plotToolbarDefs.ts`, the quick-export ParamDialog | S | Low | `plotToolbarDefs.test.ts`; `layout-fit.spec.ts` at 1088 px |
| 1.9 Tool-window basics | Statistics tools get `dockable`. Help on Distribution and Fit Y by X. New floating windows cascade instead of stacking at one spot | The statistics workshops, `overlays/useNewToolPlacement.ts`, `lib/workshopHelp.ts` | S | Low | `ToolWindowHelp.test.tsx`; a placement unit test |

### Phase 2: engines and primitives (no placement change)

| Step | Scope | Files / areas | Effort | Risk | Verified by |
|---|---|---|---|---|---|
| 2.1 Menu engine | Hover intent (safe triangle, 250 ms grace, 120 ms open delay). Leading check / radio gutter and a `radio` item type. Disabled reason as a second line, toast on click or Enter, one banner row for a whole menu. Esc closes one level; Tab closes. Mnemonic underlines while Alt is held. One chord per row and no prose in the shortcut column. Opaque popups, 12.5 px | `overlays/ContextMenu.tsx` (375 lines: split first into an aim hook and a row component), `contextMenuTypes.ts`, `Shell/MenuBar.tsx`, `Shell/appMenuModel.ts`, `useGlobalShortcuts.ts`, styles | M | Medium (keyboard behaviour is pinned by tests) | Pure-function tests of the aim geometry; `MenuBar.keyboard.test.tsx`; new Playwright spec moving diagonally from File > Export to its last row; roles test for `menuitemradio` |
| 2.2 State rows | Every Toggle and Cycle menu row becomes a check or radio row. Cycle commands stay in the palette | `commands/menuState.ts`, `plotCommands.ts`, `uiCommands.ts`, `Shell/appMenuModel.ts` | M | Low | `menuModel.uxm.test.tsx`; lint: no menu label starts with Toggle or Cycle |
| 2.3 Button v2 and ratchets | `loading`, `disabledReason`, required IconButton `label`, `SplitButton`, `MenuButton`, all button tooltips through `TooltipLayer`. Ratchets that only go down: raw `<button>` count, hand-typed `qz-btn` strings, conditional primary, disabled without reason. Convert the worst files first | `primitives/ButtonSelect.tsx`, `IconButton.tsx`, new primitives, new `buttonRatchets.test.ts`; then `Stage/worksheet/WorksheetToolbar.tsx`, `windowlayout/LayoutToolbar.tsx`, `Stage/MapToolbar.tsx`, `reflworkspace/LayerCheckPanel.tsx`, `figuredialogs/LayerContentsDialog.tsx` | L (first PR M, then S per directory) | Medium (accessible names change) | Ratchet counts; the accessible-names audit run per directory; bundle budget |
| 2.4 Dialog footer | `DialogFooter` used by confirm and parameter dialogs: right-aligned cluster, Cancel then primary. Figure popups untouched | `overlays/ConfirmDialogBody.tsx`, `ParamDialogBody.tsx`, new `primitives/DialogFooter.tsx` | S | Low | Existing P3.3 focus tests stay green; screenshots of three dialogs |
| 2.5 Tool frame | Close X on the right, one title-button set, `ToolFooter`. Then one PR per tool for primary verb, Enter and Ctrl+Enter, validation, busy state: Curve fit, Find peaks, Baseline, Signal processing, Peak analyzer, Statistical tests | `overlays/ToolWindowTitleButtons.tsx`, `ToolWindowFrameBody.tsx` (394 lines: split), each workshop | M, then S per tool | Medium | `ToolWindowKeyboard.test.tsx`; `curve-fit-workflow.spec.ts`; a label test over tool primaries |

### Phase 3: names and places (needs owner decisions 1 to 3)

| Step | Scope | Files / areas | Effort | Risk | Verified by |
|---|---|---|---|---|---|
| 3.1 Vocabulary pass 2 | project, the Delete family, Format <object>…, the graph / plot rule; aliases for every old label | `commands/*.ts`, `legacyLabels.ts`, dialogs, toasts | M | Medium (string churn) | String lint extended with the banned words |
| 3.2 Menu tree | One PR per menu: File, Edit, Data, Plot (with Insert), Analyze (with Tools), View, Window, Help. Replace the 360 px assertions with row caps. Palette shows each command's menu path. Help topic "What moved" | `Shell/appMenuPlacement.ts`, `appMenuModel.ts`, `MenuBar.tsx`, `e2e/specs/layout-fit.spec.ts` (lines 49 and 417) | S to M per menu | Medium (relearning; test churn) | Menu model snapshots per menu; row-cap test; the `@core` e2e at 1360 and 1088 |
| 3.3 Context menus | Library single, bulk, folder, result, background; plot empty, curve, axis, legend, shape. Cap 14. "Add to current graph" | `Library/datasetRowMenu.ts`, `rowMenuGroups.ts`, `folderRowMenu.ts`, `libraryTileMenu.ts`, `lib/datasetContextActions.ts`, `lib/plotMenu.ts` (421 lines), `Stage/objectMenus.tsx` | M (three PRs) | Medium | `rowMenuGroups.test.ts` with the cap at 14; a test that the curve menu holds no plot-level item; e2e right-click at 700 px height |
| 3.4 Project model | File > New, Open…, Open recent, Save naming once, title-bar name and dot, Close project, save prompt before the picker and only when edited, restore banner, Autosaved versus Saved | `commands/fileCommands.ts`, `fileCommandsLazy.ts`, `store/workspaceIO.ts`, `store/browserSave.ts`, `Shell/TitleBar.tsx`, `StatusBar.tsx`, `autosaveStartupRestore.ts` | M | Medium (data safety) | vitest for the dirty flag and prompt order; e2e: save, open, close project |
| 3.5 Delete model | One path for 1 and N with an Undo toast. Trash row in the Library. Delete permanently… only in Trash. `confirmRemove` honoured on both paths | `lib/datasetRemoval.ts`, `workbookContextActions.ts`, `datasetContextActions.ts`, `Library/Library.tsx` | M | Medium | `useGlobalShortcuts.deleteTarget.test.ts`; e2e delete and undo for 1 and 3 rows |
| 3.6 Export | Copy and Export split buttons, pinned. Export figure… as the one name. Export figure again. Export flyout with headers; then the Export data… dialog. Fixed Export-window footer and prompt | `commands/fileCommands.ts`, `Stage/PlotToolbar.tsx`, `windows/figureLifecycleUi.ts`, new `ExportDataDialog` | M | Medium | `export-preview-view.spec.ts`, `export-roundtrip.spec.ts`; `tools/gate.py --origin` only if the Origin export path is touched |

### Phase 4: shell (needs owner decision 4)

| Step | Scope | Files / areas | Effort | Risk | Verified by |
|---|---|---|---|---|---|
| 4.1 Action bar | Move the toolbar out of the focused window into the workspace row. Fold in the Window row and keep its take-over notices. Undo, Redo, Previous view, Log X, Log Y. Measure, Select and Annotate menus. View-as control kept in every mode. Worksheet and map sets | `Stage/PlotToolbar.tsx` (359 lines), `PlotStageOverlays.tsx`, `useDockClearance.ts`, `windowlayout/LayoutToolbar.tsx`, `Stage/MultiPanelStage.tsx`, `PolarStage.tsx`, `StatStage.tsx`, `worksheet/WorksheetToolbar.tsx`, `MapToolbar.tsx` | L | High (many e2e locate the floating toolbar) | New e2e: two tiled plots have equal frame rects before and after a focus change; the toolbar is present in all four view modes; Esc returns to Overlay; screenshots at 1440 and 1100 |
| 4.2 Window title bar | Name, unsaved dot, window menu, Maximize, Close. Double-click maximizes | `windowlayout/DockButtons.tsx`, `LayoutWindowFrame.tsx`, `windows/WindowTitleButtons.tsx`, `WindowTitleMenu.tsx` | M | Medium | `LayoutHost.test.tsx`, `DockAll.test.tsx`; a keyboard path to every dock target |
| 4.3 Status bar | Cursor x, y. Last action with Undo link. Job progress with Cancel. Notifications. Gray excluded rows moves to View | `Shell/StatusBar.tsx`, `ExcludedRowsToggle.tsx` | S | Low | `StatusBar.test.tsx` |
| 4.4 Right dock tabs | A dock slot shows its windows as tabs; drag a tab out to stack or float. One remembered width. Restore on reload. Float all cascades. Floats are clamped. Window menu lists everything | `windowlayout/DockRegion.tsx`, `LayoutHost.tsx`, `lib/windowLayout/types`, `store/windowLayoutActions`, `Shell/appMenuModel.ts` | L | High (persisted layouts need a migration) | `DockRegion.shares.test.tsx`, `RememberLayout.test.tsx`; migration test with a saved v-current layout; e2e: open three tools, the plot rect is unchanged |
| 4.5 Results tab | Result and report windows become the Results tab. Overlay naming and cleanup | `overlays/ResultsWindow.tsx`, the analysis-results workshop, the fit overlay stores | M | Medium | `fit-curve-record-reopen.spec.ts`; a legend-name test |
| 4.6 Top bar merge (optional, last) | Title bar and menu bar in one 38 px row | `Shell/TitleBar.tsx`, `MenuBar.tsx` | M | Medium | `layout-fit.spec.ts` at 1088 px; drop the step if it fails |

### Phase 5: direct manipulation (5.1 and 5.2 need no decision; the rest need 5, 6, 7)

| Step | Scope | Files / areas | Effort | Risk | Verified by |
|---|---|---|---|---|---|
| 5.1 Axis drag and wheel | On the tick area: drag pans that axis, wheel zooms about the cursor, the end third stretches. Resize cursors. Double-click keeps opening the popup | The Stage axis gesture hooks | M | Medium (clash with `channel-axis-drag.spec.ts`) | New gesture e2e; existing axis specs |
| 5.2 Legend and title | Drag anywhere on the legend. Drag rows to reorder. One tab stop with arrow keys. "Add title" placeholder | `Stage/useLegendBox.ts`, `windows/legendPressFocus.ts`, the legend components | M | Low | `legend-edge-resize.spec.ts`, `keyboard-only.spec.ts`, `inplace-text.spec.ts` |
| 5.3 Mini-bars and live Format | Curve and axis mini-bars. Live controls in the Format tab. Figure popup footer. Add text in place | The Inspector, the selection mini-toolbar, `figuredialogs/ApplyButtons.tsx`, `AnnotationTextDialog.tsx` | L | High | `curve-restyle.spec.ts`; one undo step per edit |
| 5.4 Undo reaches the view step | Ctrl+Z undoes a view change when that was the last action in the focused graph; a wheel burst is one step; a multi-file import is one step | `store/history.ts` (499 lines: add a routing module), `useGlobalShortcuts.ts` | M | High | A unit test that fails if "add dataset" is undone while newer view steps exist |
| 5.5 Library | Whole-row drag with insertion line. Row "+" for Add to current graph. Plotted-row marker. Selection bar pinned at the bottom. Labelled Import and New. Library browser (Tiles and Details in the stage). Graphs listed as graphs | `Library/dnd.ts`, `DatasetRow.tsx`, `MultiSelectBar.tsx`, `Library.tsx`, `LibraryWorkspace.tsx`, `LibraryDetails.tsx` | L (five PRs) | Medium | `PlotWindowFrame.dropAdd.test.tsx`, `library-search.spec.ts`, `layout-library-collapse.spec.ts` |

### Phase 6: depth (independent, any order after Phase 2)

| Step | Scope | Effort | Risk | Verified by |
|---|---|---|---|---|
| 6.1 Palette | Recent and suggestions; hide unavailable; ranking; aliases; each header once; menu path; "@" for datasets and graphs; footer hints | M | Low | Ranking table test ("settings" finds Preferences) |
| 6.2 Curve fit model combobox | One searchable popover with recents, categories, formula per row; reused for "Add a model" | M | Low | `curve-fit-workflow.spec.ts` |
| 6.3 Technique guidance | Technique chip. "What is this?" banner for uncertain imports (never a silent guess). Recent and suggested flyout. Disabled reasons that link to the fix. Start page | M | Medium | `first-run-home.spec.ts`, `arbitrary-data-journey.spec.ts` |
| 6.4 Import surfaces | Import with options as a sheet with a sticky footer. Paste preview. One error card with the answer buttons | M | Low | `import-failure-ux.spec.ts` |
| 6.5 Format tab order | Fixed card order, Axes and Series open by default, no duplicate axis card | M | Low | Inspector tests |
| 6.6 Shortcuts, Help, Preferences | F1, Ctrl+F, Ctrl+Shift+F, Ctrl+E, Ctrl+Shift+E, Ctrl+I, Ctrl+D, Ctrl+A, Ctrl+Shift+C checked in Chrome, Firefox and pywebview before they are printed. Help popovers. One shortcut sheet | S to M | Low | `useGlobalShortcuts.test.ts`; manual browser matrix |
| 6.7 Icons | The remaining Unicode chrome glyphs become SVG through `lib/glyphs.ts`; lint against literal glyphs in buttons; update the design guide | L | Medium (bundle) | Bundle budget after `npm ci`; glyph-injectivity test |

## 10. What we are deliberately not changing, and why

- **The menu order and the name Plot.** Six of eight titles stay where they are with their Alt mnemonics.
- **Command ids and existing shortcuts.** F, P, Y, A, D, M, I, W, H, Z, Ctrl+O, Ctrl+S, Ctrl+K, Ctrl+J, Ctrl+R keep working. New chords are additions.
- **Analyze stays one menu.** Baseline and Signal processing do not move to a "Prepare" stage. The five-stage menu bar is rejected.
- **Single click selects, double click plots (L0.25).** The plotted-row marker fixes the confusion.
- **One file is one workbook (L0.1, L0.2).** Single-sheet workbooks are only presented as one object.
- **No silent technique guess (L0.8).** The banner asks.
- **A bare Enter never confirms an irreversible dialog (P3.3), and the inert-background modality.** Both were deliberate and are test-pinned.
- **Every panel and tool is a window that can float or pop out (D1, D7); the Library stays a fixed left column (D9).** Only the default arrangement changes.
- **The gear keeps its Appearance popover** (PREFS_AUDIT P1-6). Only the separate Theme button goes.
- **Double-click on a tick label opens the axis popup** (owner decision 2026-12-06).
- **Pointer zooms on drag.** It is established behaviour; the redundant Zoom button is what goes.
- **uPlot on screen, matplotlib for export.** A true-size page mode on the stage is a separate project. The Export window keeps its style rail until the live Format tab exists.
- **Button prop names and CSS class names.**
- **Tile thumbnails (L0.18, L0.19), flat search results (L0.26), result placement in the tree (L0.21).** Only their bugs are fixed.
- **No icon library dependency** until the bundle budget is checked.
- **Classic layout gets no new work** (see decision 4).

## 11. Open owner decisions (ten)

1. **Menu bar shape.** Eight menus (Insert into Plot, Tools into Analyze); one home per command (no Maps cross-listing, one Normalize…); the 360 px pixel budget replaced by row caps (root 16, flyout 14). Recommended: yes. Fallback: keep ten menus and apply only the regrouping inside them.
2. **Project and file shortcuts.** "project" replaces "workspace". Ctrl+O is Open… and accepts data files; Ctrl+I is Import data…; Ctrl+N is New project in the desktop app; Ctrl+F finds in the focused sheet, otherwise in the project. Recommended: yes.
3. **Delete model.** The verb is Delete (as confirmed in L0.22, not the later provisional "Move to trash"). Reversible deletes of 1 or N show no dialog, only an Undo toast. Filled red only for irreversible confirms. Recommended: yes, with "Confirm before deleting" kept as a preference.
4. **One window system.** Docked windows is the only layout that gets new work and Classic is frozen and removed after two releases. Tools on the same edge become tabs instead of stacking (amends D3). The title-bar dock buttons move into a window menu (amends D2). Recommended: yes to all three. If Classic must stay, add about one week for a tab strip in `store/toolDock.ts`.
5. **Editing objects.** Curve and axis mini-bars and live controls in the Format tab, with the popup kept as "Format <object>…" (revisits OG23, E1, E2). Figure popups reorder to [Apply] …… [Cancel] [OK] (changes item 44, answers OG24). New text is typed in place. Recommended: yes. Without it Phase 5.3 is skipped and everything else still ships.
6. **Ctrl+Z and view changes.** Ctrl+Z undoes a zoom or pan when that was the last thing done in the focused graph; the two histories stay separate internally. Recommended: yes. Minimum if refused: Ctrl+Z never undoes an import while newer view steps exist, and Previous view is a visible button.
7. **Library interaction.** The whole row is draggable (reverses "the grip is the only draggable element"); Details moves into the stage with Tiles as one Library browser (changes L0.56). Recommended: yes to both.

8. **Open… and the save question (new, 2026-12-25).** Decided 2026-12-26 by the owner: ask after picking. The picker
   comes first; Save / Don't save / Cancel is asked only when a project file was picked; data files are imported with no
   question; New, Close, Open recent and a dropped project still ask first.

9. **An edit made while the window is closing (BUG-053, new 2026-12-26).** After Save or Don't save the page can
   take up to about 20 s to stop jobs and store recovery data; an edit made in that time is closed over without a
   question. Options: keep as is; block edits with a "Closing…" overlay (recommended); re-check before anything
   irreversible. Open, waiting for the owner.
10. **Startup bundle headroom (new 2026-12-26).** After steps 3.6 and 6.7 the eager bundle is 795.7 kB of the
   796.9 kB budget: 1.2 kB is left. Any further feature that loads at startup needs a second round of trimming
   (PR #2095 freed 6 kB) or an owner decision on the budget. Open, waiting for the owner.
11. **Old figure-export names in command search (new 2026-12-26).** Step 3.6 lists one "Export figure…"; "Quick
   export figure" and "Export PDF/SVG/PNG" are no longer separate rows (typing them finds Export figure…, and the
   settings-only dialog is under the Export arrow). Shipped as: one name. Say so if the old rows are wanted back.

**Decided by default 2026-12-24, owner may revise** (the recommended defaults the implementation took):

- Tools on the same edge become tabs (decision 4). On the tool-windows branch, not yet on `main`.
- One Delete to a session Trash (decision 3). On the Library branch, not yet on `main`.
- Ctrl+Z undoes a zoom or pan when that was the last thing done (decision 6). It replaces "Ctrl+Z never undoes a zoom"
  of the 2026-07-19 undo scopes; the two histories stay separate stacks. On the undo branch, not yet on `main`.
- Statistics tools open docked beside the plot on a wide screen; Float takes them out. On `main` (PR #2038).
- Escape closes a docked tool, but never mid-job (it cancels the running job instead). On the tool-windows
  branch, not yet on `main`.
- Send to Origin is listed in File > Export only when the backend reports COM available; the palette keeps it.
  On `main` (PR #2037).

## Known limits

- The Trash is session-only: deleted items are gone when the app closes (Library branch behaviour, not yet on
  `main`). Options: save the Trash with the project, or warn on close when it is not empty.
- The eager bundle budget was raised once for this redesign, 816,042 to 817,905 B, for the menu engine plus the quick wins
  (PR #2038). PR #2040 (open) proposes to take the raise back.

## Quick wins (phase 1, no owner decision needed)

- [x] **Warn when the served bundle is stale** (S): Have the Vite build write a stamp file (build SHA and time) next to the bundle. At startup qz reads it, compares it with the checkout HEAD when running from a git checkout, and prints a loud one-line warning with the two SHAs when they differ. Rebuild src/quantized/web afterwards and re-verify the findings that were observed on the 2026-11-21 bundle before working on them (dock squeeze below 340 px, flat Library row menus, missing Library background menu, File Save split, Preferences tabs, import-wizard hint). Files: frontend/vite.config.ts, frontend/src/lib/buildInfo.ts, src/quantized/cli.py, src/quantized/server_launch.py, src/quantized/app.py Done: PR #2038 (the re-check of old findings is not recorded).
- [x] **Real About dialog** (S): Replace Help > 'About Quantized' (opens GitHub in a new tab) with a dialog showing version, build SHA, backend version, licence and the repository link, plus a 'Copy version' button. Add 'about' and 'version' as palette aliases. Files: frontend/src/components/Shell/MenuBar.tsx (line ~121), new frontend/src/components/overlays/AboutDialog.tsx, frontend/src/commands/legacyLabels.ts Done: PR #2038.
- [x] **Clicking an open menu title closes it** (S): Treat pointerdown on the owning menu title as inside the menu in the outside-click handler, so the title's click handler toggles the menu closed. Add a test that clicks the same title twice and asserts aria-expanded is false. Files: frontend/src/components/Shell/MenuBar.tsx, frontend/src/components/overlays/ContextMenu.tsx, frontend/src/components/Shell/MenuBar.test.tsx Done: PR #2037.
- [x] **Disable commands that fail after the click** (S): Give the same disabled / disabledReason treatment the neighbours have to: the five Normalize rows, Next / Previous column and sheet, Arrange panels and Arrange panels in a grid…, Show formulas, Resample…, Graph into sheet…, Dock all / Float all / Tile all, Relink sources…, Save with nothing loaded. Hide platform-impossible rows: Send to Origin off Windows or without COM, Pack project / Take over editing / Open as copy in a browser or with no lock. Files: frontend/src/commands/menuAvailability.ts, frontend/src/commands/*.ts, frontend/src/lib/disabledReasons.test.ts Done: PR #2037.
- [x] **Remove two duplicate menu rows** (S): Remove 'Command palette…' from the Edit menu (the search box and Ctrl+K remain) and remove 'Add curve from…' from Plot > Curves & legend (it opens the same dialog as 'Layer contents…' two rows above). Keep both as palette aliases so nothing is lost. Files: frontend/src/components/Shell/appMenuPlacement.ts, frontend/src/commands/plotCommands.ts, frontend/src/commands/legacyLabels.ts Done: PR #2037 (both stay in the palette).
- [ ] **F2 renames the focused Library item, whatever its kind** (S): The F2 handler must target the focused tree item (folder, workbook, worksheet, result) instead of the active dataset. Test: focus a folder, press F2, assert the inline editor's aria-label names the folder. Files: frontend/src/components/Library/LibraryTree.tsx, frontend/src/components/Library/FolderRow.tsx, frontend/src/useGlobalShortcuts.library.test.ts
- [ ] **New folder opens in rename mode** (S): Create the folder next to the current selection (inside a selected folder), immediately in inline rename with the text selected; Esc cancels the creation. Stops repeated clicks from producing several folders all called 'New Folder'. Files: frontend/src/components/Library/Library.tsx, frontend/src/components/Library/folderOps.ts
- [ ] **Details view: numeric sort and a dismissable Columns popup** (S): Sort 'Rows × cols' on the numeric row count, then the column count (today 8,000 sorts before 10). Make the Columns popup close on Esc and on an outside click by building it on the shared menu/popover. Files: frontend/src/components/Library/LibraryDetails.tsx (sort comparator), frontend/src/components/Library/LibraryDetailsColumnsMenu.tsx
- [ ] **Tiles: right-click and Ctrl-click must not navigate** (S): Right-click on a workbook tile only selects and opens the menu; Ctrl / Shift-click extend the selection. Navigate on double-click only. Files: frontend/src/components/Library/LibraryTile.tsx, frontend/src/components/Library/libraryTileMenu.ts
- [ ] **Remove dead and unexplained Library menu rows** (S): Hide the two permanently disabled result-row items whose tooltips are developer notes ('artifact properties arrive with the unified Properties panel', 'use Rerun as New…'). Give 'Move up' / 'Move down' a reason when disabled. Make Esc in the Library filter clear the text, then blur. Files: frontend/src/components/Library/ArtifactMenuView.tsx, frontend/src/lib/datasetContextActions.ts, frontend/src/components/Library/Library.tsx
- [ ] **Fix the three buttons that use classes that do not exist** (S): 'qz-btn-primary' and 'qz-btn-sm' are defined in no stylesheet, so the reflectivity 'Run' button and the Origin 'Recover…' / 'Review import…' buttons render as plain defaults. Switch them to the Button primitive (variant primary, size sm) and add a test that fails on any qz- class absent from every stylesheet. Files: frontend/src/components/Library/OriginFidelitySection.tsx:72, frontend/src/components/Library/FigureRow.tsx:236, frontend/src/components/workshops/reflworkspace/RunBar.tsx:12
- [ ] **Give the danger button a resting style** (S): Today only '.qz-btn.qz-danger:hover' exists, so a destructive confirm looks identical to Cancel until hovered. Add a resting rule: danger-coloured text and border. This stays inside the design guide's 'one word of red' rule; a filled red button is a separate owner decision. Files: frontend/src/styles/components.css (line ~49)
- [ ] **One focus ring, and none on focused containers** (S): Give .qz-btn and .qz-icon-btn the same 2 px accent :focus-visible ring the tabs and menus have. Remove the outline from programmatically focused containers (the heavy black box around docked Peaks / Signal processing / Peak analyzer and the Analysis heading). Files: frontend/src/styles/components.css, frontend/src/styles/shell.css
- [ ] **Make names agree on the title bar and toolbar** (S): Use one string for aria-label, tooltip and menu name: 'Library panel', 'Inspector panel', 'Calculators'. Fix 'Draw Arrow' (aria) versus 'Draw Shape' (tooltip). Add the missing tooltip on the Pointer tool ('Select objects. Drag an empty area to zoom') and on the legend swatch ('Click to hide. Double-click to format'). Add aria-pressed to the two panel toggles. Files: frontend/src/components/Shell/TitleBar.tsx, frontend/src/lib/plotToolbarDefs.ts, frontend/src/lib/plotToolbarLabels.ts, the legend row component under frontend/src/components/Stage
- [ ] **Every undo, redo, delete and export says what happened** (S): Toast every undo and redo with the action name ('Undid: import dataset-b.csv'). Show the same 'Deleted … · Undo' toast after a confirmed single delete that multi-delete already shows. End every data export (XRD CSV, HDF5, consolidated CSV, Origin .ogs) with the same 'Exported <file>' toast the PDF and .opj exports have. Files: frontend/src/store/history.ts, frontend/src/lib/workbookContextActions.ts, frontend/src/lib/datasetRemoval.ts, frontend/src/commands/fileCommandsLazy.ts, frontend/src/components/overlays/Toaster.tsx Partly done (PR #2038): exports, plot-object, result and dataset deletes toast. Undo and redo report on the status line only; a workbook delete toasts with no Undo.
- [x] **Short status-bar import error that clears** (S): Replace the full raw import error in the status bar with 'Import failed: 1 file' and clear it on the next successful import. Drop the unconditional 'try the Import wizard' suffix when the wizard cannot read the file. Files: frontend/src/components/Shell/StatusBar.tsx, frontend/src/lib/importFailureToast.ts, frontend/src/lib/importFailureHint.ts Done: PR #2038.
- [x] **Readable 'empty view' card** (S): Replace 'No curve of this graph is inside the fixed axis range (X -2573.663749712116 to …)' with 'Nothing to show in this view.' and two buttons: 'Back' (previous view) and 'Show all data'. If numbers stay, format them with the axis tick formatter. Files: frontend/src/components/Stage/RangeHiddenNotice.tsx, frontend/src/components/Stage/PanelRangeNotice.tsx Done: PR #2038.
- [x] **Copy fixes in confirms, tools and prompts** (S): 'Remove all…' description says 'Permanently clear' while the dialog says it can be undone: make both say 'Removes everything from this project. Undo with Ctrl+Z until you close the app.' Fix plurals ('all 1 dataset', '1 rows · 1 columns'). Baseline: 'lam must be positive' becomes 'Smoothness λ must be greater than 0'. Peak analyzer: replace the solver string with backticks by 'Converged' plus a Details disclosure. Export window discard prompt: 'Publication Preview' becomes 'Export figure'. Files: frontend/src/commands/commandDocs.ts, frontend/src/components/overlays/ConfirmDialogBody.tsx call sites, frontend/src/components/workshops/baseline, the peak-analyzer workshop, frontend/src/components/windows/figureLifecycleUi.ts Done: PR #2038.
- [x] **'Clear autosaved workspace…' must confirm** (S): The label ends in an ellipsis but the command deletes the recovery snapshot at once with only a status-bar line. Add the confirm the ellipsis promises: 'Delete the recovery copy? Your open project is not affected.' [Cancel] [Delete recovery copy]. Files: frontend/src/commands/fileCommandsLazy.ts (runClearAutosave) Done: PR #2038.
- [x] **Paste: no junk datasets, single columns accepted** (S): If no pasted cell parses as a number, create nothing and toast 'Clipboard has no numeric table'. For one numeric column use the row index as X instead of refusing with 'no y/error columns…'. Count columns the way the user does (2, not 1) and fix '1 rows'. Files: frontend/src/store/pasteDataRun.ts, frontend/src/store/dataIntake.ts Done: PR #2038.
- [ ] **Label pass 1: one spelling and one name per action, no moves** (M): Sentence case for the remaining Title Case strings (Library row 'Reimport All', 'Reveal Source', 'Create Derived Worksheet'; toolbar 'More Tools', 'Toolbar Options'; 'Plot Details…', 'Peak Fitting'). 'Re-import' everywhere. 'Autoscale' for the six autoscale / reset names. 'Export PNG' for 'Save PNG' / 'Save as PNG'. 'Add to report' for '→ Report', 'Send to report', '+rpt'. 'Export CSV / JSON / script' for the three 'Download' buttons. Move remaining parenthetical explanations into the description. Add the ellipsis to 'Save editable figure' (it opens a Name dialog). Register every old label as a palette alias and add a string-lint test. Files: frontend/src/commands/*.ts, frontend/src/commands/legacyLabels.ts, frontend/src/lib/plotMenu.ts, frontend/src/lib/plotToolbarLabels.ts, frontend/src/components/Library/*Menu*.ts, frontend/src/components/overlays/ResultsWindow.tsx, frontend/src/components/Inspector/MacroCard.tsx, frontend/src/components/Stage/MapToolbar.tsx
- [ ] **Export never hides in the toolbar overflow** (S): Change the overflow priority so the Export group (Copy figure, Copy data, Export PNG) is the last to collapse and the least-used groups go first. Draw the overflow list with the same SVG icons as the bar instead of the old Unicode glyphs. Files: frontend/src/components/Stage/PlotToolbar.tsx, frontend/src/components/Stage/PlotToolbarGroup.tsx, frontend/src/lib/plotToolbarDefs.ts
- [ ] **Quick export dialog tidy-up** (S): Upper-case format names (PDF, SVG, EPS, PNG, TIFF). Disable 'DPI (raster)' while a vector format is selected. Add placeholders 'auto' / '(none)' to Title, X label and Y label. Show one unit that follows the selected style. Files: The quick-export parameter dialog called from frontend/src/commands/fileCommandsLazy.ts, frontend/src/components/overlays/ParamFields.tsx
- [x] **Statistics tools: dockable, with Help, not stacked** (S): Pass the existing 'dockable' prop to Distribution, Fit Y by X, Test chooser, Statistical tests and Outlier screening so they get the Dock button every other tool has. Add the missing Help '?' to Distribution and Fit Y by X. Offset each new floating window by 24 px so they stop opening exactly on top of each other at x=238, y=90. Files: The five statistics workshops under frontend/src/components/workshops, frontend/src/lib/workshopHelp.ts, frontend/src/components/overlays/useNewToolPlacement.ts Done: PR #2038 (they now open docked on a wide screen).

## Owner decisions, taken at the recommended default

1. Menu bar shape: go from ten menus to eight (Insert folds into Plot, Tools into Analyze > Utilities), give every command one home (no Analyze > Maps cross-listing, one 'Normalize…' instead of five rows), and replace the 360 px root-height budget with row caps (root at most 16 rows, flyout at most 14)? Recommended: yes. Fallback if you prefer ten menus: keep the roots and apply only the regrouping inside them.
2. Project and file shortcuts: call the document a 'project' everywhere (replacing 'workspace' and 'session', including 'Untitled project'); make Ctrl+O 'Open…' that accepts project and data files, add Ctrl+I for 'Import data…', make Ctrl+N 'New project' in the desktop app, and bind Ctrl+F to find in the focused worksheet, otherwise in the project? Recommended: yes to all four.
3. Delete model: use the single verb 'Delete' (your confirmed L0.22, not the later provisional 'Move to trash'); let reversible deletes of 1 or N items go to Trash with an Undo toast and no dialog; allow a filled red button only on confirms that cannot be undone (an amendment to the design guide's 'color is rationed')? Recommended: yes, keeping 'Confirm before deleting' as a preference that applies equally to 1 and N.
4. One window system: make Docked windows the only layout that gets new work and freeze Classic (remove it after two releases); show tools docked on the same edge as tabs instead of stacking them (amends D3); move the four title-bar dock buttons into a window menu (amends D2)? Recommended: yes to all three. If Classic must stay, tool tabs need about one more week of work in the classic tool dock.
5. Editing objects: add small mini-bars beside a selected curve or axis and live controls in the Format tab, keeping the popup as the full 'Format <object>…' editor (revisits OG23 / E1 / E2); reorder figure popups to [Apply] …… [Cancel] [OK] so the primary is last like every other dialog (changes item 44, answers OG24); type new text in place instead of in a dialog? Recommended: yes. Without it that step is skipped and everything else still ships.
6. Ctrl+Z and view changes: should Ctrl+Z undo a zoom or pan when that was the last thing done in the focused graph (a wheel burst counts as one step), with the two histories kept separate internally? Recommended: yes. If no, the minimum is that Ctrl+Z never undoes an import while newer view steps exist, and 'Previous view' becomes a visible toolbar button.
7. Library interaction: make the whole row draggable with an insertion line for reordering (reverses 'the grip is the only draggable element'), and move Details into the stage beside Tiles as one Library browser so its columns have room (changes L0.56)? Recommended: yes to both.

## Completed

- 2026-12-26 **Open decision 8**: Open… shows the picker first and asks Save / Don't save / Cancel only for a picked
  project.
- 2026-12-24 **Steps 1.2, 2.1, 2.2** (PR #2037): submenus survive a diagonal move, menu-bar keyboard mechanics,
  a second click on a title closes it, check and radio rows replace Toggle and Cycle rows, rows that cannot act
  are disabled with a reason, row caps replace the pixel-height guard. Not exercised: a pop-out window.
- 2026-12-24 **Steps 1.1, 1.6, 1.9, and 1.5 in part** (PR #2038): stale-bundle warning and About dialog; paste
  refuses text with no number and takes a single column; statistics tools dock and new tool windows cascade;
  exports, deletes and failed imports say what happened. Left from 1.5: see the quick-wins list.
- 2026-12-25 **Step 5.3** (reviewed independently before its pull request): figure popups read [Apply] …… [Cancel] [OK]
  through the shared footer; the Format panel edits the selected object live, one undo step per completed edit
  (`store/liveEditRun.ts`); a mini-bar beside a selected curve or axis (`Stage/minibar/`), placed off the object; new text
  is typed at the click. Decided on the way: where no free spot exists the bar goes over the title or the axis numbers, and
  a graph with no room shows none; More… on an empty text box opens the old dialog, which has the symbol palette.
  Review: text typed at a click by the graph's edge now keeps its box
  and More… inside that graph; a browser test holds the plot's own gestures with a bar up (data cursor, double-click,
  right-click, legend drag onto the bar, click on empty plot). Known limits: on a graph full of curve the bar lies over
  the X axis numbers, so that part of the axis is not draggable until Escape; a range typed end by end from automatic
  is two view steps (each end is a completed edit).
- 2026-12-25 **Step 5.5, the remaining part** (reviewed independently before its pull request). Decisions taken:
  search results in the column stay the flat table (L0.26); the browser starts closed each launch and an old Tiles or
  Details preference only picks its layout; "Rows and columns" stays one saved column choice shown as two columns;
  "Technique" is the old Data type column renamed; a sorted or filtered table only moves items into folders; Delete on
  a folder or workbook row in the table now deletes it, as in the Tree.
- 2026-12-25 **Step 6.4** (reviewed independently before its pull request): Import with options opens the file picker
  first and keeps Import in a sticky footer; pastes over 10 lines are previewed; failed imports are one card with
  Import with options…, Try as text, Skip and Skip all. Decisions: the "sheet" stays the existing tool window (it
  can still dock); the card is not modal; Cancel stays in the footer.
- 2026-12-25 **Step 3.4** (reviewed independently before its pull request): project model. What counts as an
  edit is written in `store/autosaveTrigger.ts`; unsaved means a named project with edits, or an unnamed one
  holding anything (`lib/saveGuard.ts`). The Preferences switch "Confirm before replacing the project" still
  turns the question off for opens, never for New or Close. The autosave and recovery storage is unchanged, so the
  limits of BUG-051 are as before.
  Review: the question is shared with the
  window-close guard (`UnsavedCloseDialog`), a Save still waiting always asks, and the eager bundle fits its
  budget again. Known limits: bringing back recovered work from the status bar still asks "Replace the current
  project?"; the restore notice floats over the top of the stage until dismissed; in a browser tab, undoing an
  Open keeps the opened file's name in the title bar (older than this step).
- 2026-12-25 **Step 6.3** (reviewed independently before its pull request): status-bar technique chip, "What is this?"
  row, Recent and suggested (five recent, Set technique), links on disabled commands, start page. Decided: the
  correction is the existing `technique_override` (guide and suggestions only, no plot defaults); the quick
  examples moved into Sample data; "file kind" doubts are covered through the technique suggestions.
- 2026-12-25 **Step 6.6** (reviewed independently before its pull request): F1, Ctrl+O/I/N/E/Shift+E/D/A/F/
  Shift+F/Shift+C from one table (`lib/chords.ts`) that also generates the sheet rows; searchable shortcut sheet; "?"
  popovers. Decisions: Ctrl+Shift+E is Export worksheet (the step's "Export data…"), not "Export figure again as PDF";
  Ctrl+N runs step 3.4's New project (Save / Don't save / Cancel when work is unsaved); Ctrl+A selects datasets only
  from the Library or the empty page; only Ctrl+N is hidden in a browser tab. The journey passes in
  Chromium, Firefox and WebKit under Playwright. Left: real pywebview, Tauri and macOS windows; per-parameter "typical
  values" in the popovers.
- 2026-12-25 **Wave 6 landed:** steps 3.4, 5.3, 5.5 (browser), 6.3, 6.4 and 6.6 are on `main` (PRs #2090 to #2094 and
  #2097), each written by one session, reviewed by another, checked again and then run through CI. CI caught four
  things the lane checks had missed: three tests elsewhere that still expected the old design or a repository rule,
  and one race in an existing recalculation test. Lesson for the next steps: authors and reviewers run the whole unit
  suite (the root rule tests included) and the whole browser suite. PR #2095 freed 6 kB of the startup bundle.
  Left: 3.6 Export, 4.6 top bar (optional), 6.5 Format tab order, 6.7 icons, and UX-022.
- 2026-12-26 **Step 6.5**: the Format panel's cards keep one order
  (`lib/inspectorSections.ts`, `INSPECTOR_ORDER`); a selection or a strip icon opens its card and scrolls to it instead
  of hoisting it. Decided on the way: "Series" is Plot objects, Series style, Point labels and Channels, of which only
  Plot objects starts open; the map card sits after Axes; the legend's controls moved from the Axes card to a Legend
  card; Point labels is now left out off the graph and map tabs, like the other plot cards; the inner "Format panel"
  title is hidden only inside a layout window, the classic column keeps it as its one heading. Review found and
  fixed two things the whole browser suite caught: the panel's scroll to a card closed the right-click menu the same
  click had opened (a menu now closes only on a scroll of the region it was opened over), and the now-open Axes card
  showed a 4.46:1 active button in the light theme.
- 2026-12-26 **UX-022**: menus and the command palette return focus
  to where the user was; the Delete key removes datasets only from the Library.
- 2026-12-26 **Step 3.6**: one Export data… dialog (old data ids open it on their preset); "Export figure…" the one
  name, with the old figure ids still runnable but no longer listed; Export figure again; File > Export grouped
  Figure / Data / Project; shared footer and [Cancel] [Discard] [Keep] prompt in the Export figure window. Decisions:
  Ctrl+Shift+E opens Export data on the worksheet (what it did before); the waterfall choice opens the waterfall
  tool (offsets and 3-D stay there); the format rows of the Export button keep the settings-only dialog.
- 2026-12-26 **Quick export** (owner decision, replaces 3.6's format rows and Export figure again): two ways to export
  a figure, Quick export (one click, a once-chosen format) and Export figure…; desktop writes go through the bridge,
  which only creates new files in folders already granted (docs/api_auth.md).
- 2026-12-26 **Step 6.7**: chrome icons are SVG (`lib/Icon.tsx`, drawings in `lib/glyphPaths*.ts`). Decided: a new
  path module rather than a bigger `lib/glyphs.ts`, so lazy-only drawings stay out of the startup bundle
  (+1.9 kB, 791.4 to 793.3 kB); Close only dismisses, Minus removes a row, Trash deletes an object, "Auto" resets a
  colour; a leading or trailing arrow or plus left the button's name ("Next", "Add layer"); the Details column
  picker is named "Choose columns"; `iconRatchets.test.ts` pins the literal icon characters left in controls.
- 2026-12-26 **Wave 7 landed:** steps 3.6 (PR #2110), 6.5 (PR #2105) and 6.7 (PR #2113) and UX-022 (PR #2106) are on
  `main`, each written by one session, reviewed by another, checked again and run through CI. The reviews changed
  each of them: a right-click menu that closed at once and a contrast failure (6.5); a Delete regression after
  typing a note (UX-022); Action bar buttons that had moved by up to 13 px, two buttons with one name and names
  that had lost their verb (6.7). Bugs found on the way and fixed: an axis bar that stayed on top of a curve
  (PR #2109); a worksheet selected right after Create in Signal processing or "Rerun as new" being undone
  (PR #2111, with five browser tests that now wait on the right state); a close pressed again during Cancel being
  dropped in the desktop app (BUG-052, PR #2112: numbered close requests in the page and both shells). Open after
  this wave: decisions 9 to 11 above; step 4.6 (optional); one browser test recorded as intermittent and
  unexplained (`layout-fit.spec.ts`, the active-tool HUD).
