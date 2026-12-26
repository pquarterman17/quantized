# Changelog

All notable changes to this project are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); this
project does not (yet) commit to Semantic Versioning guarantees pre-1.0.

## [Unreleased]

### Changed: icons

- **Buttons, disclosure arrows and tool windows use drawn icons instead of text characters**, so they look the same on every computer. A cross now only closes or dismisses something; removing a row from a list is a minus, deleting an object is a bin, and returning a colour to automatic is an "Auto" button. A few buttons lost the arrow or symbol from their wording (for example "Next" and "Export…"). Where the symbol was part of the meaning, a screen reader still says it ("Add condition", "To Library", "Group up").

### Recheck results made with earlier versions

- **Some Origin graphs drew the wrong columns.** In an `.opju` project whose workbook windows were all deleted, curves could be drawn from other columns than Origin plots. Where two layers on one frame have different X ranges, the upper layer's curves could be drawn against the lower layer's X column, and an export could draw some curves of an overlay against a wrong X. Import such a project again and recheck values read from these graphs. (#2101)

### Added

- **A small bar beside the curve or axis you click.** A curve's bar sets its colour, line or symbols and line width, hides it, fits it, or opens Format curve…; an axis's bar sets linear or log and the range, autoscales it, or opens Format axis…. It stays off the curve or the axis numbers, follows zoom and pan, and closes with Escape. A graph too small for it shows none.
- **New text is typed on the graph itself.** Add text here, the text box tool and a double-click on a map open a box where you clicked: Enter or a click elsewhere keeps the text, Escape or an empty box adds nothing, and More… opens its font, colour and frame.
- **Library browser.** Browse in the Library header (or View > Library browser) opens the whole project in the main area as a table (name, kind, technique, rows, columns, modified, tags, folder and more) or as tiles. Sort by any column, filter by name, tag or kind, select several rows, drag them, add them to the current graph or delete them. It replaces the Tree / Tiles / Details switch: the Library column is now always the tree, and Esc returns to the plot.
- **One project model.** File > New > Project starts an empty project and File > Close project returns to the welcome screen; both are one undo step. Opening another project (Open…, Open recent, a dropped .dwk), New and Close now ask **Save, Don't save or Cancel**, and only when there is unsaved work (Open… asks once you have picked a project, the others before anything else); this replaces the "Replace the current project?" question on those paths (bringing back recovered work from the status bar still asks it). Opening asks nothing after a save. In the installed app, Save writes the project's own file before going on, and cancelling the Save dialog keeps the project open. Preferences > General > "Confirm before replacing the project" still turns the question off for opening; New and Close project always ask.
- The status bar says **saved** only when a project file holds every change, and **autosaved** when only the recovery copy does. A project reopened automatically from the autosave (Preferences > General > On startup = Reopen last project) shows a notice that it is the recovery copy, with Save as… and Close project.
- Selecting Library rows and opening folders no longer marks the project as changed (they are still kept).
- In a browser without a save dialog (Firefox, Safari), the first Save asks what to call the project.
- File > Open project… is now **File > Open…**.
- **Technique guidance.** The status bar names what the shown dataset is taken to be (XRD, Magnetometry, Reflectivity, Unknown and so on); press it for the tools that fit, the general tools, and to correct it. The correction is saved with the project. When an import does not say what the data is but its columns suggest a technique, a "What is this?" row asks about data you imported or pasted, never about a data set the app made; nothing is guessed for you.
- **Analyze > Recent and suggested** lists your last five tools, the tools for the data's technique, and Set technique.
- A menu row, Action bar button or command-search row that cannot act links to the step that fixes it, where one step does (Import data, Select a dataset, Open a graph). With several datasets, Select a dataset takes you to the Library to choose; it does not choose for you.
- **A simpler start page:** Open, Import data, Sample data and your recent projects. The quick examples are now under Sample data; Paste and Import with options stay in the menus.
- **More keyboard shortcuts.** F1 Help, Ctrl+E Export figure, Ctrl+Shift+E export the worksheet's data, Ctrl+D duplicate the selected dataset, Ctrl+A select every dataset, Ctrl+F find (in the worksheet you are in, otherwise in the whole project), Ctrl+Shift+F find in project, Ctrl+Shift+C Copy as…, and in the desktop app Ctrl+N New project (with unsaved work it asks Save, Don't save or Cancel first, and Undo brings the old project back). They do nothing while you type in a box or a cell. The browser's own help tab (F1) and Open File window (Ctrl+O) no longer appear over the app.
- The keyboard shortcut sheet (press ?) can be searched by key or by action.
- The "?" on a tool or panel opens a short explanation beside it, with "Full help" for the rest; Escape closes it, and so does Tab past its last button.
- **Export figure again as PDF** (or whatever you used last): File menu, the Export button's arrow or the command search repeats the last export of that graph, with the graph as it is now, without any dialog. After an export from the Export figure window it reuses the format, style and resolution, and puts the legend where it is on screen.
- The graph's curves can be saved as a CSV or TSV file exactly as plotted (Export data…), and the worksheet toolbar's Copy and Export buttons have menus.

### Changed

- **The Format panel's cards keep one order**, whatever is selected or loaded: Axes, the plotted series (Plot objects, Series style, Point labels, Channels), Titles & labels, Legend, fit overlays, reference lines, region shades, annotations, shapes, then Data (notes, error columns, corrections, channel statistics and the rest). Selecting something opens its card and scrolls to it instead of moving it to the top. Axes and Plot objects start open; your own open and closed choices are remembered. The legend's on/off and position moved from the Axes card to its own Legend card.
- In the panel layout the window's "Format" title is no longer repeated inside it.
- The legend menu's "Static (Origin) legend" is now called "Leave out hidden curves"; it works as before. Shapes are called "rectangle" instead of "rect" in menus, the Format panel and Figure Builder.
- **The Format panel changes the graph as you edit.** With a curve, an axis or the legend selected, its settings are in the panel and act at once; a typed value or a dragged colour is one undo step. The full popup is still there: Format curve…, Format axis… and Format legend… (was Edit…), or a double-click.
- The buttons of the graph popups (axis, curve, legend and the others) now read Apply on the left, then Cancel and OK on the right. When a value cannot be used, OK and Apply say why.
- **Import problems are one card.** Files that cannot be imported are listed together with the reason for each, in place of notifications that went away. Each file offers what applies to it: Import with options…, Try as text (reads it as a delimited table and says what it noted, such as a decimal comma; nothing is added if it holds no numbers) or Skip. Hide (or Escape) collapses the card without answering it.
- **Paste shows a preview first** when the pasted block is more than about ten lines: the first rows, the columns, the delimiter, the decimal separator and the header row, with Import and Cancel. Smaller pastes are added at once, as before.
- **Import with options… asks for the file first**, and its Import button stays at the bottom of the window however far you scroll.
- **Ctrl+O is now "Open…" and Ctrl+I is "Import data…".** Open… (was "Open project…") takes a project or data files. It shows the file picker first. A data file you pick is added to the open project, with no question. If you pick a project and there is unsaved work, it then asks Save, Don't save or Cancel before replacing anything. Ctrl+N in the desktop app used to make a new workbook; that is now File > New > Workbook.
- **One "Export data…" dialog.** XRD CSV, HDF5, worksheet, consolidated CSV and waterfall data are now one dialog (File > Export data…, Ctrl+Shift+E): choose what (worksheet, active, selected or all datasets, the curves on the graph as plotted, or a waterfall stack), the format and the options; it says what will be written before you press Export. The old command names still work in the command search.
- **"Export figure…" is the one name** for figure export (was also "Publication preview…" and "Export figure (quick dialog)…"). Formats are chosen in the window, or from the arrow beside the Export button. The File > Export submenu is grouped under Figure, Data and Project.
- The Export figure window's buttons are always Cancel, Apply to plot, Export. Closing it with changes asks **Keep these changes on the graph?** (Cancel, Discard, Keep).

### Fixed

- **R² is no longer reported as 1 (or too high) for noisy data in small units** in the Hall sweep analysis and the multi-peak fit.
- **The t-test no longer reports p = 0 for constant data.** Data with no spread is now refused with a message (before: a significant result even on the wrong tail, or "float division by zero"). A tiny constant such as 1e-20 is no longer taken for zero.
- **Linear regression (Fit Y by X) reports the right R², F and p for data in small units.** Noise of size 1e-9 could show R² near 1, and a good line could show p near 1. For a constant Y, R², F and p are now left blank.
- **Peak fits on data in small units (emu, A, F) no longer return your starting guess as a converged fit.** Multi-peak, model and map peak fits now give the same answer whatever unit Y is in. Recheck such fits made with earlier versions.
- **Small exports of pages with several panels keep their axis titles and numbers.** Where the panels stand too close for their text, all text of the page is made smaller by one factor, down to about 5 pt, instead of axis titles or whole rows of numbers being dropped; if that is not enough, the plots of an Origin page give up a little width or height. Panels you placed yourself stay exactly where they are. Bar charts keep more of their category names whole. A page whose text fits keeps its text size and its panels where they are. (#2108)
- What a small page still has to leave out is said after the export, with the size that has room for it, for example "They fit at 7 in." (#2108)
- Multi-panel figure: where panels you placed lie on each other, a message names them if their text touches or is covered, and the legend of the lower panel is put where the upper one does not hide it. (#2108)
- Export: an axis title that ran off the edge of a page of panels is moved, put on two lines or made smaller, so that it is shown whole. A title that had to be cut short is named after the export. (#2108)
- Export: an axis on a page of panels no longer misses one number in the middle although there was room for it. (#2108)
- Export: a note beside a panel is no longer moved next to another panel, where it said something false. (#2108)
- On screen, axis titles on a page of panels no longer run across the panel below; they are made smaller first. (#2108)
- Export: a logarithmic axis with a "Divide by" factor writes its tick numbers again; they could all come out blank. (#2108)
- Export: a tick number lying under a text note of an Origin graph is no longer printed twice, which made it look bold. (#2108)
- Polar plot export: radius numbers no longer print over each other (only where the numbers themselves touch does one go, and the rest keep an even step from the rim), and the centre number stands beside the centre instead of on the lines. (#2108)
- A long axis title is written on two lines on screen where there is room, and pointing at a title shows it in full. (#2108)
- The Format panel no longer squeezes the folder path of an Origin graph until it cannot be read. (#2108)
- **A plot title can have two lines.** While typing it on the graph, Shift+Enter starts a new line and Enter keeps the text; the box grows so a long title is seen whole. The Format panel's title field, the Export figure dialog, Smith and radar charts and the exported figure keep the line breaks. On export no line you typed is dropped: a title too large for the page is made smaller. Only a figure page panel with no room even for small text leaves out the last lines. (#2107)
- After a fit on a log axis, the count of hidden non-positive points counts your data only, not the fit, background or peak curves. (#2107)
- In the desktop app, pressing the window's close button again right after choosing Cancel on "Save changes?" now asks again. Before, that press could do nothing until you pressed close once more. One new rule: straight after "Don't save", a second close of the same unchanged project does not ask again. A few seconds later, after any change to the project, or after Cancel or Keep open, it asks.
- Tick labels typed by hand in Origin (for example 0.5 to 2.5 written over the values 0.002 to 0.01) now show on imported graphs, on screen and in exports, over the axis's own ticks, so a zoomed axis keeps its numbers. Where quantized cannot draw them as Origin does, the import's list of what is missing names the axis (.opju projects). (#2103)
- An exported figure with ticks you typed on a log axis no longer adds numbers on the small ticks between them; it now matches the screen. (#2103)
- Some imported Origin graphs wrote their axis numbers as percent (such as 100 % and 8000 %) where Origin shows plain numbers (1.0 and 80). An axis is now written in percent only when the file says so, and the right axis no longer copies the left axis' percent. Where an Origin axis has a custom number format that quantized does not draw, the import's list of what is missing now says so. Check any figure you exported from such a graph (#2103).
- The small bar of axis controls no longer stays on top of a curve in the middle of the plot when there is a clear place for it.
- Export figure: the preview shows a legend you moved or resized as the file has it. It could have other line breaks, width and text size. Clicking a legend, title or note in the preview now hits it where it is drawn. (#2104)
- **Origin graphs: curves that were missing are drawn (#2101).** Layers that share one frame and the same axes show all their curves, where only the last layer showed before. Function plots, an X column plotted as Y, a column plotted against two X columns, layers with two minor ticks on Y, and fit curves on sheets that were not recognised are also drawn.
- **Origin graphs: what is not drawn is named (#2101).** A message names each layer that could not be read, has more Y axes than the view can show, or holds only text labels, and each color map that could not be read. A color map on a page of panels no longer stops the other panels from opening; its panel says how to open it.
- Origin graphs: tiny symbols that only carry text labels are no longer drawn as dots. (#2101)
- Origin graphs: a single point that has its own symbol on a line is drawn. On other plots such a point keeps the look of its curve, and the import report says so. (#2101)
- Opening a large Origin graph keeps the "Opening page" sign until its own curves are drawn; for a few seconds the previous graph's curve stood in the new axes. (#2101)
- Origin graphs: grouped bars drawn with wide lines have their own color, not the black of their end marks. (#2101)
- Origin graphs: error bars that pass through open symbols are drawn; they were listed as left out. (#2101)
- Origin graphs: on a page with a second X axis on the top or a second Y axis on the right, the lines, notes and shades of the upper layer stand where Origin draws them. (#2101)
- Figure export: error bars no longer fade out on a curve that shares its graph with curves of many more points. (#2101)
- Origin graphs: opening a graph again from the row of another of its layers asks before your row exclusions, formulas or corrections on its shared sheet are discarded. (#2101)
- Reflectivity "Do I need this?": a fit that ran out of steps is now carried on to its end. Before, the answer could be "can't tell" although the data clearly needed the layer; seen with Python 3.11. (#2089)
- The legend showed the peak markers as a line although the plot draws dots; its sample is now a dot.
- **A legend you resize shows every name whole.** Long names were cut with "..." after two lines; they now take as many lines as they need, and the box stops at the size its names need. Made narrower, it gets higher. (#2099)
- **A resized legend is exported as you see it:** same place, same width and height beside the plot, names broken over lines. On a small page, where the text is larger beside the plot, the box may be larger, or get other columns, smaller text or a place nearby, so that as many names as possible stay on the page. (#2099)
- In a right-click menu with a title, the keyboard focus ring of the first row no longer touches the title.
- **Equation system solver:** fewer false "dependent" warnings for systems whose equations or unknowns differ greatly in size (for example `1e-9*(a+b) = 3e-9` with `1e6*(a-b) = 1e6`). Rounding and tangent or double roots can still decide the verdict: a tangent or product root of a badly scaled system may go unwarned (for example `1e-9*x^2 + 1e-9*y^2 = 2e-9` with `1e6*x + 1e6*y = 2e6`), as may a dependent system whose solve did not converge.
- **Origin import: one graph after another.** Opening a graph no longer keeps the title, legend corner or number format of the graph that was open before it. Opening the same graph again brings back its own title in place of one you typed (Undo returns yours) and keeps what only you can have added: inset graphs, pictures, tables, notes, fonts of the axis titles and the legend, marks of a statistics plot. A graph that holds such things is never replaced from the Library by another one, also after the project was saved and opened again: the other graph gets its own window. Restore still replaces it, and a message then says what was taken off. (#2096)
- **Statistics plots: captions above the graph.** A caption that an imported Origin graph types above a statistics plot was in the export but off the screen. The plot now leaves room for it. (#2096)
- **Origin import: see-through symbols.** A faint, transparent symbol from Origin no longer gets a solid dark outline, so light grey points stay light. (#2096)
- **Origin import: legend text.** A legend with a heading, a line under the entries (such as "P = 1 kN") or a two-line caption now shows the text typed in Origin instead of column names. A line that Origin draws under the entries appears above them. (#2096)
- **Origin import: graph titles.** The title Origin shows above a graph in an `.opju` project now opens as the plot title, at its size beside the tick numbers. On a page of panels each panel has its own title above it, on screen and in the export: the page makes room, and a title that is too long is wrapped, made smaller or shortened (point at it to read it whole). A panel with no room for its title shows none. The export names the panels whose title was left off or shortened. A title that prints the name of a curve stays in the list of texts not shown. (#2096)
- **Long graph titles on screen.** A graph title that wraps, typed or imported, gets the height it needs, so the X axis title below is no longer cut off in a narrow window. It takes at most half of the graph; past that its text gets smaller. A line break in a title is now kept on screen, as in the export. (#2096)
- **Origin import: legends on pages of panels.** The rows stand in Origin's order, and a legend in the corner of its panel keeps that place. (#2096)
- **Delete no longer removes data by surprise.** After a menu or command-search command, the keyboard goes back to where you were (the graph, the worksheet or the Library row) instead of to the page. A safety change: the Delete and Backspace keys now remove datasets only while the Library has the keyboard. On a graph, a worksheet or the Format panel they remove only the selected object or cells, and anywhere else they remove nothing and say so. After you type a note on a graph and press Enter, the keyboard is back on that graph, so Delete removes the note you just made. Edit > Delete works as before.
- Signal processing: if you picked another worksheet just as a new one was being made (Create worksheet, or Rerun as new on a result), the app could jump back to the new one, and your next tool ran on it. Your pick now stays.

## [0.62.0-rc1] - 2026-12-25

### Added

- **Reflectivity uncertainty says when the model does not fit:** if even the best sample is far from the data (reduced χ² above 4), or many samples are far worse than the best one, the panel, the notes and the report say so beside the convergence statement. When another orientation of the magnetic angles predicts the same data (30° and 150° with spin-flip data alone), the result names it.
- **Reflectometry: a second magnetic domain with its own magnetic profile.** The second domain can stay a scaled copy of the first (the default) or take a magnetic SLD and angle per magnetic layer, with the structure shared. (#2065)
- **Identify phases (XRD search/match).** Analyze > Identify phases matches observed peaks against the built-in phases, your CIF files and reference patterns, using intensities computed from the structure. It handles mixtures, textured films on a substrate and a sample shift, says how far the evidence goes and what else fits, and saves the result with labeled peaks.
- **Installed app: asks before closing with unsaved changes.** Closing the window, Quit from the tray and Update & Restart offer Save, Don't save or Cancel when the project has unsaved changes; a project that has no name yet asks only if it changed since it was restored or opened. If the page does not answer, the app offers to close anyway.
- Kiessig thickness card: enter two fringe positions (Q1, Q2), the number of fringes between them and the SLD to get a refraction-corrected thickness, shown beside the uncorrected value (FEATURE-003).
- **Installed app: native file dialogs and real file paths.** The installed Windows, macOS and Linux app now opens and saves through the system dialogs: Save writes in place (Ctrl+S, no download), re-import reads the original file again, relink and Pack Project work, and a project open in two windows is locked. Until now only `qz --desktop` had this. Set `QZ_NATIVE_BRIDGE=0` to switch it off. Copying a figure as a vector graphic is still `qz --desktop` only.
- **`qz --desktop` asks before closing with unsaved changes**, with the same Save, Don't save or Cancel choices as the installed app. It needs pywebview 5.4 or later.
- **Origin projects: reference lines.** The lines an Origin graph draws across a plot at a fixed X or Y value (Axis dialog, Reference Lines) now open with the graph, with their colour, width and dash, on single graphs and on every panel of a page, on screen and in the export. An axis begin or end line stays on the frame when the range changes, and a line outside the shown range is silent. A line's label, a line that Origin places by a formula, a filled band between two lines and the lines of a layer the plot cannot carry (a third Y axis, a second X axis on top, X and Y exchanged) are not drawn yet; you are told (#2051).
- **Peak tracking** follows one peak through a series of scans and adds its position, width, height and area per scan to the Library. A linear baseline through each search window's ends is subtracted by default, and a width that stops at the window limit is flagged.
- **Relaxation time fits** compare the Arrhenius and Vogel-Fulcher-Tammann laws on temperature and relaxation-time columns.
- **Tied curve-fit parameters.** A parameter can be tied to others with an expression (Start values & bounds > Ties).
- **Error propagation** combines quantities with uncertainties through an expression and shows each input's contribution. Inputs are treated as independent; combining two parameters of one fit shows a warning that their correlation is ignored.
- **Curve-fit posterior sampling** (MCMC) gives parameter intervals, traces, correlations and warnings about the chain.
- **Ctrl+Z also undoes zooms and pans.** It takes back whichever came last, an edit or a view change of the graph in front, and an import, delete or data edit is never undone while a newer zoom exists. A wheel burst, a drag or a range typed in the Format panel is one step. Zooms inside stacked, facet and break plots count too, until those panels are drawn again. When the last zoom was on another graph, Ctrl+Z leaves your data alone and says where the zoom is. Previous view and Next view work as before, now for each graph separately.
- Undo and redo name view changes too ("Undid: zoom"), and a run of presses shows one notice.
- Importing several files at once is one undo step, and so is an Origin project with the graph it opens.
- Smart autoscale is one undo step that also brings back the previous limits.
- **Add to current graph** in the Library: a **+** on each dataset and workbook row (on hover or keyboard focus), a dataset's right-click menu and the selection bar's **Add to graph** button add the data to the current graph, or say why they cannot.
- Restoring from the Trash puts items back in their original order, reconnects the formulas, figures, graphs and reports that used the restored data, and brings back the empty workbooks of a folder deleted with its datasets.
- **Gestures on the plot's axes.** Drag an axis to pan it, drag its end to stretch it, and use the mouse wheel over it to zoom. Each axis can also be focused and driven with the arrow keys, +, - and Home.
- Tools docked on the same side are tabs beside Format instead of squeezing each other, and they come back after reopening the project. A tab closes with a middle click.
- Analysis results and reports open as tabs beside the plot, and a docked window can be shown alongside that edge's tabs.
- Help has a new "What moved" topic that shows where every renamed or moved menu command is now, and command search shows each command's menu path.
- **Shorter right-click menus.** Each lists only the clicked object's commands: the graph, a curve, an axis, the legend, a legend row, a shape or note, a window title bar, and in the Library a row, a selection, a folder, empty space and the Trash. Axis commands are on the axis, point commands under Points, and Delete, Rename and other keys are shown beside their rows. Axis scale, tick format, link group and similar rows show the current choice.
- A curve's menu can draw it as line, scatter or line + symbol, fit that curve, and remove it from the graph; Shift+F10 opens it for the selected curve. A legend and empty Library space have their own menus, and Trash rows offer Restore and Delete permanently.
- The command palette gained Distance, Peak width and Live fit, which left the graph's right-click menu.
- A dataset's right-click menu in the Library has Export as CSV, which saves that dataset under its own name, and the Library's empty-space menu has Select all, which takes only the datasets the list shows.
- Help > About Quantized shows the version and build, and `qz` warns when a source checkout may serve an out-of-date interface.
- A graph with no data in view offers Back and Show all data.
- Modified-polynomial baseline: a "Fit against X" option (off by default) for unevenly spaced X.

### Recheck results made with earlier versions

- **Reflectivity uncertainty with a free magnetic angle** could report the wrong orientation (for example 0° for an antiparallel layer) as converged. Re-estimate the uncertainty of fits that have a free angle, and check that the fit's own χ² is good: the least-squares fit can stop at the wrong orientation too. From a start far from any solution, or with a model far from the data, a run can still end in a wrong orientation; it then normally warns that the draws or the best fit are far from the data. A run with a free angle now shows one of several orientations that predict the same data instead of a mix of them, so its median and intervals can differ from before.
- ARIMA could stop short of the best fit, sometimes without a warning: with d of 1 or 2 on a trending or drifting series (for example an innovation variance of 30 instead of 1.3), with d = 2 or several AR and MA terms on any series, and with d = 0 on a clean ramp or another smooth series (variance 0.93 instead of 0.02). Parameters, forecasts and limits change. Refit differenced models, and undifferenced ones of a series with a strong trend.
- Kaplan-Meier median (the Kaplan-Meier test and Life distribution) was one failure time too late for many samples whose survival reaches exactly one half, for example 11 instead of 10 for 20 units failing at 1 to 20. Recheck reported medians. Where the curve stays at one half, the median is the start of that interval.
- Stationarity (KPSS): the verdict at alpha = 0.01 no longer says "not rejected" for a statistic beyond the 1% critical value, and an alpha above 0.10 no longer rejects every series. Where the published table cannot decide (alpha below 0.01 or above 0.10) the verdict now says so.
- DOE effects (Pareto / half-normal): an incomplete two-level design whose factor columns are still balanced but no longer orthogonal is refused, as are partly aliased terms in a complete Plackett-Burman design. Its "effects" were differences of means that mixed several factors.
- Life distributions (right-censored, interval-censored and Fit Life by X): standard errors and Wald intervals were wrong when the fitted sigma is small against the location: a steep Weibull (shape above about 10), a tight lognormal or loglogistic, or a smallest-extreme-value fit far from zero. Interval-censored fits were the worst (under 1% at Weibull shape 10, several times too large or small at shape 100); right-censored and by-X fits needed far steeper data (for times near 5e5: up to several percent at shape 3000, and from under 1% to over 100% at shape 10000, depending on the sample), and by-X fits were also affected when the regressor is far from zero against its range (several percent or more for levels such as 2000 to 2009). Smallest-extreme-value estimates themselves were wrong for some data with very large times (about 1e11); other estimates and log-likelihoods did not change.
- Blocked factorials: the standard block generators of 2^(8-1), 2^(8-2), 2^(9-2), 2^(9-3), 2^(10-3) and 2^(11-4) in 16 blocks and of 2^(9-3) in 8 blocks confounded one or two more two-factor interactions with blocks than necessary. Regenerate such a design to get the better split; existing worksheets keep their blocks.
- Curve and global fits of very small or very large data (y varying by less than about 1e-4 or more than 1e5, x below 0.01 or above 1e5) could stop away from the best fit and still say converged, use up their evaluations at the right answer, or fail with a math range error. They now fit about as well as data of ordinary size; start values many decades from the answer can still end elsewhere, so check R². Between those limits the fitted values are unchanged, except for the polynomials named below.
- Parameter errors and confidence bands were wrong or missing for a narrow peak far from zero, a small peak on a large baseline (above about 1000 times its height) and fits against epoch seconds. They now match the exact values. SRichards1 errors with d within about 1e-4 of 1 were 1000 times too small and more; they now have the right order of magnitude, but can still be up to 4 times too small. Where double precision cannot give a band, as for most polynomials on epoch seconds, the whole band is blank and says why. The errors of parameters that cannot be told apart are blank; so are the optional Hessian errors of a narrow peak on a sloped background very far from zero.
- R² of fits to data varying by less than about 1e-8 (or as small once multiplied by their weights) was wrong, and a fit worse than a constant was not reported there.
- **Histograms of data with one far value.** An automatic bin rule that asked for more than 10,000 bins now uses 10,000, so the bars differ from earlier versions; a note under the plot and in the export says so.
- **Fit curves of some Origin `.opj` graphs were data columns.** Where a graph plots columns of a second or later sheet of a workbook (fit curves, for one), earlier versions drew the same column of the first sheet, or nothing: a graph's "fit" could be a data column. Such curves are now drawn from the sheet the graph names, with their own X, error bars and names, and no longer ask you to check them; where that sheet's columns were not imported, the curve stays as before and the import note says so. Open the graph again from a new import and recheck values read from it. (#2064)
- **RSM relaxation** is now defined on lattice parameters, (a_film − a_sub)/(a_bulk − a_sub); it was linear in Qx, which was right only at 0 and 1 (the gap grows with the mismatch). Only values from the API or library are affected: the RSM panel sends no bulk position.
- **R-centred cells** (plane spacing table, Pawley): reflections are indexed in the standard obverse setting, so sapphire's 25.6° line reads (012), not (102). d and 2θ are unchanged for hexagonal-axes cells.
- **Q in 1/nm written other than as `1/nm`, `nm^-1` or `nm⁻¹`** (for example `1/nanometre`, `nm^{-1}`, `1 / nm` or `rad/nm`) could be read as 1/Å, ten times off in Q. Check reflectivity fits made without choosing Q (nm⁻¹), SANS results made without choosing 1/nm, and reflectivity FFT thicknesses with Neutron (x is Q) ticked. A reference pattern from a file headed `Q (1/nm)` or `Q (nm^-1)`, whose second column was not named as an intensity, was imported as 2θ. Combine scans and the technique suggestion now recognize a Q axis in all of these spellings of 1/nm too, and Combine scans no longer takes a bare Å (a length) for Q.
- **Plane spacing table, hexagonal cells (γ = 120° or 60°):** multiplicities at the edge of the Max hkl range, such as (330) at Max hkl 5, missed symmetry-equivalent planes. Pawley peak multiplicities from the API were short too when hkl_max was set below a/d_min.
- The integration centroid is unbiased and no longer noisy or blank for weak peaks.
- RSM peak widths in Qx and Qz are correct for peaks aligned with the Q axes, not only with the scan angles.
- The MCMC effective sample size was several times too small.
- Python library only (`quantized.calc.fit_constraints.apply_constraints`; the app did not use it): constrained fit parameters could be computed from the wrong free parameter.
- Surface fit R² read close to 1 for any fit of data with very small z values; recheck R² on such fits.
- Plane, paraboloid and polynomial surface fits could return wrong coefficients, fitted surface and errors when x or y was far from zero or in very small units. Recheck the errors of such fits even where the surface looked right.
- Peak and decay surface fit standard errors were wrong or missing for x, y smaller than about 1e-4.
- The in-plane lattice net (and the mismatch from it) could be wrong for very skewed input cells.
- On I-MR charts, moving-range point numbers were one lower than the observation that ends the range. They now match, and the I-MR figure export works.
- Control charts of a constant column could flag every point because of rounding, and capability from constant subgroups could report an enormous index. The chart is now drawn flat with a warning that its limits mean nothing; capability is refused.
- The CUSUM "probably starting at point" could be too early with decimal data.
- Control charts: a value exactly on a control limit or center line could be flagged, or counted in a run on one side of the center line (WE4), because of rounding, above all on data with a large offset. A value on a limit is no longer flagged, and one on the center line counts on neither side.
- Math extras box minimise/maximise could stop near its starting point on very small-magnitude expressions or variables and report convergence.
- Constrained minimise/maximise could return the starting values as the solution, or treat a violated small constraint as satisfied, for very small-magnitude problems.
- Constrained minimise/maximise could label a slack constraint ACTIVE when another unknown was large.
- The equation-system solver could report a solution while an equation was unsatisfied.
- Root finding could report a pole as a root, miss very small-magnitude roots, or silently list only the first 50.
- Enclosed area did not warn for a curve crossing itself at a sampled point.
- B-spline resampling with repeated X gave a wrong residual and under-weighted repeated points when smoothing. A smoothing below the scatter among repeated X alone, which no curve can reach, is now refused.
- Ternary scatter export accepted rows of all-negative components and plotted them as positive. Negative rows are now refused, and the ternary window and its export say when rows were rescaled from a sum other than 1 or 100.
- Histograms on a log X axis could leave the smallest or largest value out of every bin. Recheck counts, percentages and fits from log-X histograms.
- On a log X axis, a fitted curve over a count, percent or probability histogram was drawn at the wrong height.
- The Q-Q statistics box on a log axis tested the raw values for normality instead of ln(value). Recheck A-D and p read from those plots.
- Fit diagnostics were wrong for small-magnitude data; R² and the F-test now follow the fit's weights.
- The coincidence-lattice search no longer misses matches whose mismatch is mostly in the cell angle.
- Natural-neighbour (and 'cubic') gridding is now accurate for maps with large axis offsets or very small axis spans.
- RSM relaxation is left blank when the reflection cannot measure in-plane strain.
- Small-angle power-law worksheets and figures of slit- or pinhole-smeared data drew the unsmeared law; they now draw the fitted, smeared curve.
- Small-angle batch: a worksheet's own slit column (dQl) was ignored if the first sheet had none, so slit data were run as not smeared. A Guinier row is now refused and a power law is smeared.
- Curve Fit with a small-angle model on Q in 1/nm fitted it as 1/Å (radius ten times too small under an Å label). It is now refused; use the Small-angle scattering window.
- Map stack fit: a hyphen in a file name such as film-10K was read as a minus sign in the guessed layer values, and T_1.5K was read as 1. V-5, V0, V5 still reads as -5, 0, 5; a series with only negative values (V-5, V-3, V-1) reads as positive, so check the guess.
- Map stack fit: error maps for names ending in a decimal (T_1.5_err) were not paired and were ticked as data layers.
- Continuous wavelet transform (Morlet) with a centre frequency other than 1: PyWavelets rounds it to a multiple of 1/16, so the frequency axis was out (4 % at C = 0.3, 25 % at C = 0.1, far more for very small or large C). The chosen value is now used.
- Transition temperatures with a hand-set window narrower than 7 points: the stated error of the steepest slope could be too small. The window used is now that floor, with a note.
- Transition temperatures: two similar transitions close together were reported as one of them, at random, with a small error. They are now refused as two features, with both temperatures.
- Transition temperatures (susceptibility and Fisher peaks): a single bad reading on a paramagnet gave a confident Néel temperature. Auto can still report the steepest slope at such a reading.
- Transition temperatures on rounded or coarsely digitised data: a smooth background or flat trace could return a confident transition temperature. On such data the noise is now at least the rounding itself, so other temperatures can move within their error.
- **Compare models, the model scan, the standard curve and the Bumps fit ignored the panel's Fit range** (and picked rows) and used every row. They now use the same rows as the Fit button.
- **Confidence and prediction bands** were wrong when a fitted parameter was very small in its units, such as a lifetime of nanoseconds in seconds (up to 36 % off).
- **Compare models** fitted registry models differently from the Fit button (no retry from the default start, no default holds) and ranked fits that had not converged, with ΔAICc and F-test p-values. It now fits them as Fit does and marks unconverged ones, which get neither.
- **`qz run` did not report fits that failed.** A fit step that did not converge, or whose peak was not where the data are, was listed as ok with its parameters in the summary; `run-report.json` and the console now say so.
- **Fit report statistics** from the API or library could read RSS 0 and R² 1 when a residual was not a number, and R² of about −1e15 for constant data; both are now left blank.
- **Quadratic standard curve that turns within the standards**: a response outside their range is reached on both sides; it is now reported as ambiguous instead of as one of the two, marked only "extrapolated". When one side is more than ten times nearer the standards than the other, that one is still read and marked "extrapolated".
- **4-parameter logistic standard curve**: when the standards do not determine a parameter (it stops on the fit's limit), the interval and standard errors are no longer given; they described the limit, not the data.
- **Standard curve with flat standards** (every response equal) is refused; it could report a concentration such as 5e16, or 0 for the constant itself.
- **Standard curve in small or large units.** A 4-parameter logistic on very small numbers (picomolar concentrations in mol/L, or responses near 1e-8) stopped on its start values and read unknowns off that curve.
- **Better starting values for hysteresis loops, approach to saturation, delayed rises and sawtooth waves.** The automatic guess for Tanh Hysteresis, Two-Component (F+P), Approach to Saturation and Langevin + Background was the same fixed numbers for any data, and for ExpAssocDelay1 and SawtoothWave it could miss the onset or the period, so a fit could stop on a wrong curve and still report success.
- **Several automatic fits that came back as the wrong curve now find the right one.** When the automatic start and the model's default start both fit poorly, a third start derived from the data is tried (exponentials, peaks, power laws, sigmoids, Langevin, two delayed rises) and used when it fits at least twice as well, or when the earlier fit had not converged and it fits no worse; a warning says so. Examples that returned a wrong curve, sometimes marked converged: a rising exponential decay (negative amplitude), a Tanh on x near 1000, a peak or dip at the edge of the range. Refit results from such data.
- **Automatic starting values no longer depend on the row order.** For the built-in line, decay, sigmoid, peak and power models the guess read the first and last rows as the ends of the x axis, so a sweep recorded from high to low x, or unsorted data, could start from nonsense (a negative Gaussian width, a fit to the wrong slope).
- Quantile regression standard errors at quantiles other than 0.5 can differ from earlier versions (coefficients do not): the points the line passes through were given an arbitrary sign by rounding, and are now treated as zero residuals, as documented.
- Curve Fit's Advanced tab: the ODR/York, robust/quantile and piecewise/convolution/ODE fits ignored the panel's Fit range (and a curve's own row limit) and fitted every row. They now read the same rows as the Fit button.
- Piecewise-linear fits could place two breakpoints with no data between them and report a slope for that empty segment (common with 2 or 3 breakpoints on noisy data). Every segment now holds at least two X values; fixed breakpoints that cannot satisfy this are refused.
- Convolution fits with a measured resolution column could shift fitted peak positions by up to 1/16 of the X step when the profile's centre fell between data points.
- Find X from Y on an X axis with very small values (e.g. seconds around 1e-12) returned an inaccurate crossing: the root finder's tolerance was a fixed 2e-12.
- Geometric ellipse fits of very small-valued points (around 1e-13) returned the quick algebraic fit unrefined while reporting it as the orthogonal-distance fit.
- Convolution fits of very small Y values (around 1e-13) returned the starting guess as the fitted parameters.
- Piecewise-linear fits with very small Y values (around 1e-9) left the breakpoint at its coarse starting position (6.50 instead of 6.30 on a test line) with a tenfold larger uncertainty.
- Tukey bisquare fits depended on the data's magnitude: with Y around 1e-9 the iteration stopped early (not the converged robust line), and around 1e-13 the fit was refused.
- Robust-loss fits (soft-L1, Huber, Cauchy) depended on the size of the Y values: around 1e-9 the solver stopped near its starting values, and around 1e9 a parameter that started at 0 stayed there, and both were reported as the fit.
- Quantile regression depended on the size of the Y values: around 1e-9 it returned coefficients of zero. Ordinary data give the same coefficients.
- **PearsonVII with m at or below 0.5** (reachable only with the bounds removed) reported an area for a shape that has none; it is now undefined.
- **Giddings at x = 0** was undefined (NaN), so a fit to a trace starting at time zero failed; it now takes the function's limit there.
- **SANS cylinder at negative Q** returned the zero-angle intensity; it now gives the value at |Q|, as the sphere and shell do.
- **Weibull3 with w2 below 1** drew a flat line at y0 (or an unrelated curve at w2 = 0.5) although the function is undefined there; it is now reported as undefined.
- Pixel extraction across maps in different units (V and mV, um and nm) put them in one column under the first map's unit. It is now refused unless "Allow maps with different units" is ticked. A column that mixes units then carries none.
- Gap masking: a complete image with pixels much longer than wide lost most of its cells (70 % at ten times longer).
- Small-angle model fit with a contrast given by hand: the automatic start scale ignored it and the fit could settle far from the answer (for example a radius of about 230 instead of 100 Å) with no warning.
- Small-angle model fit with an error column: points at or below zero were silently dropped, which biased the background upwards (0.013 instead of 0 on a background-subtracted sphere). They are now fitted; without errors they are still left out, with a warning that counts them.
- Map peak fit: a peak too broad for its fit window could be reported as a good fit with the background stopped at a hidden limit (for a 100-pixel sigma: background 75 instead of 5, volume 8 % of the true value). Such a peak is now reported as not fitted, with the reason.
- Map volume, pixel rule, computed directly on an unevenly spaced grid: every pixel was given the median step's area. Each pixel now has its own width. The app refuses such maps, as before.
- Map volume with "skip empty cells" and an automatic background: cells around a hole inside the region counted as its border, so the background was read off the peak and the volume could come out negative.
- Fits stacked across a map: with the layers listed in any order but ascending X (a cooling series, or files named 10, 100, 20) the automatic start values were wrong and the pixel fits could end far from the data while reading as converged. Layers are now sorted by their X value first.
- `/api/spectral/fft` read unevenly spaced X (random sampling, a gap) as evenly spaced, so peaks came out at the wrong frequency and amplitude with no warning. It now uses the same rule as the plot's FFT gadget: jittered or rounded X is read at the mean step, anything less even is refused (about 15 % jitter, a drifting step or one missing row included: interpolate first).
- A 2-D map (image, RSM or gridded data) whose worksheet had been sorted was redrawn from the row order: the axes and the pixels were scrambled with no error. The grid is now rebuilt from the X and Y values.
- Small-angle model fit: data with Q in 1/nm were fitted as if Q were in 1/Å, so the radius came back ten times too small under its Å label and the scale a thousand times too large. Q, dQ, the slit length and the range are now converted first.
- Small-angle sphere with a spread of radii: the size average used too few points once particle size, spread and Q were large together, and could be out by up to about 75 % (radius 500 Å, 10 % wide, Q to 0.5 Å⁻¹; radius 1000 Å, 10 %, to 0.3 Å⁻¹). Recheck any such curve or fit; small particles (for example 100 Å to 0.3 Å⁻¹) are unchanged.
- Small-angle power law without an error column: one point at or below zero decided the whole fit (a clean Q⁻⁴ curve could read an exponent above 20). Such points are now left out of that fit, with a warning that counts them.
- RSM peak positions, widths and the strain derived from them are no longer quantised to pixels or biased in Q space.
- Line cuts, box integrals and projections of snapshot/coupled RSMs, and Q-space projections of any RSM, now put intensity at the right position.
- Pawley refinement no longer produces absurd intensities and R_wp for nearly degenerate reflections (e.g. c/a within 1e-4 of 1).
- Simultaneous peak fit reported Split Pearson VII and TCH-pV areas (and their errors) about 20 % too large.
- **Force-curve header numbers with a comma between digits** ("5,339 N/m") were cut at the comma and used (5 N/m). They are now not read: type the value.
- **SIMS files with two isotopes of one element** (10B and 11B, 28Si and 30Si), or an atom and its molecule (O and O2), imported both under one name ("B" and "B (2)"), so comparing or aligning files by species name could put one against the other. Such columns now keep their numbers; other names are unchanged. Re-import such files.
- **SIMS depth unit from a file banner:** with a depth header that named no unit, a banner line such as "Raster size: 250 um" made the depth axis µm (1000× on every depth and dose). Other lengths in a banner, such as a wafer thickness, still can: check the unit after import. A "Depth (m)" or "(pm)" header read as nm. Re-import such files.
- **Force curves from a WSxM file whose two directions keep different Z arrays:** the force-curve window read both lines against one Z. Each line is now read against its own.
- **Force-curve units:** a deflection in N, µN or mN was analysed as volts, and a Z in pm or mm as nm; choosing another Z or deflection column kept the previous column's unit, and "Analyse all pairs" read every pair in the picked pair's unit. Each column's own unit is now used (a unit you corrected stays for columns that state the same one). A unit the tool cannot read, or an approach and a retract in different units, is refused.
- **Force-curve modulus with a deepest indentation set:** the limit was judged from the first guess of the contact point and allowed 20 % over, so points far beyond it could be fitted (on a soft sample that stiffens past the limit, 42 MPa where the answer is 20 MPa). The limit now applies to the indentation past the fitted contact point. Where no part of the curve inside the limit is enough to determine a modulus, none is given: raise the limit.
- **Instrument files that could be read wrong.** XRDML scans could get the wrong axis; NetCDF files ignored CF packing (scale, offset, fill values); JCAMP-DX files with scale factors could be mis-scaled; OPUS spectra could lose their y scaling factor; ORSO files mixing Q units were not converted; a SIMS depth header in ångström was read as nm; NCNR cross-section columns could be misnamed. Re-import files of these kinds if the numbers matter.
- The Hall sweep card now states field in T and R_xy in ohm. Recheck any result made from Oe data: R_H and mobility were 1e4 too small and n (and the sheet density) 1e4 too large.
- FFT notch filter previously removed only about a third of the target line at the default width: recheck any hum-removed data.
- FFT band-pass attenuated the passband (a 10 percent wide band kept 36 percent of the amplitude): recheck amplitudes measured after band-pass.
- FFT high-pass and band-pass added the DC offset and linear drift back to the output: recheck baselines and integrals from high-passed data.
- Converting between Hz or rpm and rad/s (or deg/s) now includes 2 pi (60 rpm = 6.283 rad/s, was 1), also for prefixed units (krad/s, Mrad/s, urad/s, mdeg/s, krpm). Converting an angular rate to or from photon energy or wavelength now uses h-bar. Recheck any such conversion.
- Ion projected range and straggle (Thin Film calculator) were wrong by many orders of magnitude (2e-5 nm instead of about 100 nm for 100 keV Ar in Si): recheck any Rp, straggle or peak concentration derived from them.
- Hall sweep without a film thickness no longer reports R_H or mobility (they silently assumed 1 cm) and reports sheet carrier density instead: recheck any R_H or mobility taken with the thickness blank.
- Vogel-Fulcher fits of data reaching below about 10 K had T0 limits that were too tight, and below 1 K forced T0 negative: refit low-temperature relaxation data.
- **Recipes saved after a unit-converting correction** recorded the converted units, so Batch and `qz run` refused the very file they were recorded on. They now record the file's own units; save such a recipe again.
- **Batch and replay of a filter or resample run on hand-picked rows**: the same row numbers were read on every other file. Such a step now fails on any worksheet but the one it was recorded on (or, for a step on a derived sheet, the same sheet made again from it).
- **Recorded fits on a longer file**: a fit of the whole data keeps the X extent of the file it was recorded on, so a replay elsewhere can leave points out. The numbers are unchanged, but the app's run log, `qz run` and the exported script now say how many.
- **Blank cells in formula columns and Clean data**: a blank cell from an imported or corrected file was read as 0 by formula columns, and Fill missing and Standardize did not treat it as a gap. It is now missing in both: formulas give a blank, Fill fills it, Standardize leaves it out.
- **Exported pipeline scripts** run on another file read columns by position without checking them, so a reordered file gave wrong values with no error. The script now stops unless the recorded columns are there by name and unit (`--match position` ignores names). Export the script again.
- **Batch and Repeat last action** with Fill missing values, Standardize, Remove duplicates or an inverse FFT, on a file whose columns are in another order: they read by position, so another quantity could be processed without a message. Batch now matches those columns by name; Repeat refuses. The same held for a step after a resample or one of these (a fit of the resampled sheet, say): its columns are now matched too. Save such a recipe again.
- **Batch, folder run and Apply recipe**: after a step failed on a file, the later steps still ran, so a summary row could hold a fit of uncorrected data. The file now stops at the failed step, keeps nothing and reports no values. A batch that included the background file itself "subtracted" nothing from it and reported success; it now fails that file, in Run pipeline and `qz run` too.
- **Recipes in `qz run`**: a correction setting saved as empty failed the file (the app treats it as not set); a correction, filter or resample setting from a newer version was silently ignored and now refuses the recipe; a fit on a different number of points from the recorded one now says so.
- **Range-limited filters and resampling, replayed by `qz run` or the exported script**: the recorded range was ignored, so they ran on every row and gave different numbers from the app. A recorded X unit was not checked either.
- **Recipes with a step that reads a column they add, run on a file with a different number of columns** (Batch, folder run, Apply recipe, `qz run` and exported scripts): the step could read one of the file's own columns, or another added one, and give wrong values. Such a file is now laid out like the recording one, on a copy without its extra columns. A recipe saved earlier did not record the number of columns: it is refused where the number is wrong, and also where it could be wrong, unless you match columns by position. Save the recipe again.
- NbN preset thermodynamic critical field corrected from 80 kOe to 2.33 kOe: recheck any NbN Hc or depairing-current result (about 34x too high).
- Critical fields with your own Tc on a preset material now use it for Hc1 and Hc2: recheck those values.
- **Field converted to tesla or millitesla in Corrections.** Oe or A/m to T or mT came out 1000 times too large (1000 Oe gave 100 T). Re-apply any correction that converted the field to T or mT.
- **Depairing current density** (Superconductor) was about 7.96 times too high.
- **Single-point Hall** (Electrical): the Hall coefficient was 10⁴ too small and the carrier density 10⁴ too large. The field-sweep Hall analysis was already right for field in T with the thickness given; for Oe data or a blank thickness, see the Hall sweep entries in this section.
- **Kiessig thickness with an SLD entered** (Thin Film) applied a refraction "correction" that could inflate the thickness several times over. It now returns 2π/ΔQ and says so; a proper correction needs the two fringe positions.
- **Thermal-mismatch strain and stress** (Thin Film) had the wrong sign: a film that should be in tension was reported compressive.
- **Polynomial curve fits and regression, polynomial baselines, detrending and polynomial surface fits on large or offset X** (years, timestamps) could be wrong without warning. Recheck such results.
- **Paired t-test with missing values** dropped them per column, so the remaining values were paired with the wrong partners. Whole pairs are now dropped.
- **ROC AUC with tied scores** depended on row order.
- **Statistics on degenerate data.** Constant columns report zero spread and undefined tests say so (they returned noise p-values); ANOVA no longer reports "significant" for data with no scatter; regression and partial correlation refuse collinear or constant columns; logistic and Poisson regression refuse separated data and honour the chosen confidence level; small-df 99.9 % t intervals are corrected.
- Survival, ROC, regression and life tests no longer use a text column's level codes as numbers, and DOE effects honour excluded runs.
- Paired tests from the test chooser (paired t-test and signed-rank, and the test it recommends), and paired nonparametric tests, now drop a whole pair when either value is missing. Before, a gap could shift one column against the other.
- Variance components for unbalanced nested designs are now exact ANOVA estimates; Dunnett's test gives the same p-values every run; stepwise selection no longer adds a noise predictor to an exact fit.
- Projections of a reciprocal space map in Q are now the mean intensity per bin; the summed version carried the scan's point density as a sawtooth.
- Material presets had wrong SLDs. X-ray SLD and absorption now follow formula and density: the X-ray SLD of Al2O3, quartz, Si3N4, TiN, HfO2, TiO2, Pt, Ta, Ti, Pd and others was too low (Al2O3 24.5 instead of 33.4e-6), and absorption was zero or far too small for nearly every material. Neutron values for Si3N4 (3.27 to 6.79e-6), TiN (-0.48 to 3.01e-6), gold (4.46 to 4.51e-6), TiO2, HfO2 and polyethylene follow the Sears/NIST table. Recheck fits and simulations that used these presets.
- A fit equation holding a negative number to a fractional power, such as `(-8)^(1/3)`, is now rejected with the term named; it silently used the real part of a complex root.
- Hysteresis: a loop measured 0 -> -H -> +H could have its initial (virgin) curve read as a branch, giving about half the true Hc. Where the data shows that curve, Hc, Mr and loop area are now left blank, because one branch cannot give them; add the return sweep.
- Hysteresis background subtraction could remove a wrong slope when one field end held only a single point, or readings all at one field. An end whose readings span less than 1 % of the tail window now gives no slope; if neither end does, only the vertical offset is removed (nothing if the two ends sit at different fields). Lower the high-field fraction to fit a slope.
- Curie-Weiss: switching files could leave the previous file's sample mass or molar mass in the form, and a mass you typed could be replaced by the file header's after a fit.
- Curie-Weiss batch ignored "Also fit χ₀" and reported the plain fit.
- Curie-Weiss with "Also fit χ₀": the R² shown was that of the plain 1/χ line, not of the fit reported beside it.
- Magnetometry Units: a unit declared for a column with no unit stayed selected on the next worksheet.
- Figures made from an Origin `.opju` graph that has two Y scales in one layer: the curves of the second scale were drawn against the first, so values read off that axis were wrong.
- Combine scans: the footprint correction on Q data in nm⁻¹ used the wrong incidence angle (about 10 times too large), leaving low-Q points under-corrected. Combine such scans again. A Q axis in any unit other than Å⁻¹ or nm⁻¹ is now refused rather than read as Å⁻¹.
- DREAM magnetisation-angle bands of a layer tilted far from the guide field, antiparallel included (in a model with another tilted layer), could be far too wide or centred near 0°. This error was in the drawn bands, not in the parameter table (for the table's values, see the entry on reflectivity uncertainty with a free magnetic angle). The table now warns when an angle's draws wrap past ±180°.
- The Baseline window's SNIP "Window" value was never sent to the calculation, which always used 2 (in X units). Recheck any SNIP baseline where you had typed another value. Saved Baseline presets and last-used settings with a SNIP window other than 2 now use that window, so they give a different baseline than before.
- The FFT filter with the flat-top window returned wrong values (by several times the signal); it is now refused.
- The FFT filter with the Hann or Blackman window pulled roughly the first and last 3 to 5 % of rows towards the mean or trend. Recheck those rows; they are now left blank.
- The plot's FFT gadget could report shifted frequencies or reduced amplitudes on unevenly spaced X. Small jitter and rounded X are now transformed on an even grid with the mean step; a gap or larger unevenness is refused.
- A spectrogram added after changing the signal range held the previous rows while recording the new range.
- **Polynomials of degree 4 and above fitted with Curve Fit** could stop short of the best fit, sometimes while marked converged, even on ordinary X ranges such as 20 to 80: refit them.
- **Region stats, Integrate and FWHM on plots of more than 10,000 points** read a thinned copy of the data. They now use every point, on linear and log axes (a 100,000-point exponential: mean 2.42 was really 0.997, area 242.9 was 99.7).
- Integrate, FWHM and region statistics on waterfall or offset curves report the data's values, not the shifted ones (decade ×10^n offsets too), and the FWHM marker stays on the measured curve after a rename.
- Append and Dataset math leave out excluded and filtered rows (a step recorded in a pipeline before this replays with every row, as recorded).
- Remove duplicates no longer drops rows that differ only in a text column or an imaginary part; Append by name keeps imaginary parts, text, masks and notes with the right column; Fill right no longer writes category codes as numbers.
- Derivative and integral units of `a/b` and `a*b` columns (such as `emu/g`) are now correct; units with brackets are unchanged.
- Derivative and log-log derivative with repeated X values (also log-spaced ones, and a sweep turning on a repeated X), and reference-background subtraction with descending X, gave wrong values. Clearly different X values, such as a short run plus one distant point, are no longer averaged together as repeats. Nor are scans made of a few narrow windows of about 20 points or fewer, whose slopes could be 50% off.
- Torr and psi conversion factors now match the NIST definitions (101325/760 Pa and 6894.757293 Pa).
- Savitzky-Golay smoothing with wide windows or high orders returned wrong values.
- A histogram bin width that divides the range exactly could drop the maximum, add an empty bin or refuse the histogram.
- Formulas: `between()` with infinite bounds returns 1/0; a long name no longer replaces a `let()` name or fit parameter; `str(v, "%d")` rounds negative ties away from zero; a distribution that does not converge is blank instead of wrong; gamma, chi-square and Poisson CDFs and the gamma/chi-square inverses stay accurate at huge shapes; an edit that makes a column complex blanks all of it; Recalculate follows cell formulas that read other worksheets; exported scripts compute `gcd`/`lcm` correctly for huge numbers.
- Export: Excel keeps full precision and date columns with blanks, CSV/TSV keep microseconds, and consolidated CSV no longer merges close timestamps.
- `qz run` and exported scripts reused the counting time of the recording file for a √Y error column. Recheck error bars (and anything weighted by them) made from files counted for a different time.
- `qz run` and exported scripts did not try the app's fallback start after a poor automatic guess, so they could land on different fit parameters. Re-run headless fits that used automatic starts.
- Unticking a model's default Hold was not saved or sent, so the parameter was still held. Re-run fits where you freed one.
- **Polynomial baselines, detrending and Quadratic or Cubic curve fits with X far from zero** (years, timestamps) could be off by several percent of the data range or more. Recalculate polynomial baselines and detrending of degree 2 and above on timestamps, and Quadratic, Cubic and Parabola curve fits on years or timestamps.

### Changed

- Desktop window: the first Ctrl+S on a project opened from disk now saves to that file, with no Save dialog. A file you imported data from is never saved over. (#2071)
- Browser Save As: the app now warns that the browser empties a file as soon as you choose it, says when that happened, and refuses the names of imported files. Imported originals are fully protected only in the desktop app. (#2071)
- `qz` now stops quickly only when you close the last tab or quit the browser. A tab the browser put to sleep or discarded, a crash, or a suspended computer no longer stops the server: it waits 24 hours of awake time (`QZ_AUTO_SHUTDOWN_IDLE_HOURS`), so the server also stays that long if you close an already discarded tab. Reloading a crashed tab no longer opens it read-only. Checked in Chromium browsers, not yet in Firefox. If a new launch finds port 8000 still taken, the page now says why its autosave is empty.
- **Combine scans of a polarized measurement uses one scale per scan for all cross sections** ("One scale for all cross sections", on for ++/-- and the like; untick it for one per column). Saved steps keep the scales they were made with. A project saved with the option on opens only in this version or later. (#2068)
- Editing and moving around a large worksheet is much faster (cell edits about 3-4x faster at 1M rows x 7).
- Editing large worksheets uses far less memory (heap growth over repeated cell edits is about 3-4x lower).
- The import wizard previews large numeric files about 35% faster (1M x 8 CSV: preview 11.7 s -> 7.3 s, guess 5.6 s -> 3.7 s; 100k x 8: 1.19 s -> 0.80 s).
- Projected ion range shows its accuracy caveat beside the result and says when an input is outside the range it was checked for (light ions, light targets, energies outside 10 to 200 keV), where it can be wrong by several times.
- `qz convert`, `qz run` and table export with overwrite write through a link to its target and refuse to replace a read-only file.
- The Distribution histogram has titled, ticked count and value axes.
- Normality for more than 5000 values runs Anderson-Darling and says why, instead of offering nothing.
- The Peak analyzer states convergence in plain words (the solver's own text is under "Solver message"), says "no background", and names every step.
- The Library's view switch, row menu, drag grip and collapse arrow have 24 px click targets, and the row's add button reads "+ tag".
- **Analysis tools act on the plotted dataset.** Opening a tool from the menu or toolbar while another Library row is highlighted no longer moves the plot to that row and analyses it.
- **Desktop window (`qz --desktop`): one native file bridge.** It now uses the same bridge as the installed app. `QZ_NATIVE_BRIDGE=0` switches it off, and it is off when the server is reachable from other machines.
- **Menus show the current setting** with check marks and radio choices instead of "Toggle…" and "Cycle…" rows, and each row shows a single shortcut.
- Menu items that would have done nothing are greyed out with the reason, and items that cannot work on your computer are no longer shown.
- Submenus no longer close while you move diagonally toward them; clicking an open menu title closes it, Escape backs out one level, and Alt underlines the menu letters where Alt shortcuts work.
- Exports and deletes say what was written or removed (deletes with Undo), a failed import leaves a short status line, and clearing the autosave asks first.
- Fit Y by X, the test chooser, Statistical tests and Outlier screening can be docked, and now open docked beside the plot on a wide screen; Float takes them out.
- New floating tool windows cascade instead of opening on top of each other.
- A single pasted column imports with the row number as X, taken from its place in the copied block, and the paste message counts rows and columns correctly.
- Signal Processing (FFT, filter, correlation) and the spectrogram accept X that is only jittered or rounded (every row within a fifth of a step of an even grid) without ticking Resample, as the plot's FFT gadget does. Equal steps and a ticked Resample give the same numbers as before.
- Transition temperature: when a smoothing window set by hand moves the onset, the 10 % and 90 % points or the width by more than their stated error, the result row says so. The numbers are not changed.
- The command palette now opens on your recent and suggested commands, shows where each command sits in the menus, finds things by nicknames ("settings", "save as png", "vsm"), searches your data with "@" and help with "?", and keeps a second command ready with Ctrl+Enter. Commands that cannot run now are listed on request, and one you name stays in view with the reason.
- Choosing a fit model is now one searchable list: recently used models first, each with its formula and number of parameters; type "gauss", "exp decay" or part of a formula to find it.
- Accessibility: clearer keyboard focus on fields, screen readers get a summary of what a plot shows, and Windows High Contrast keeps toggle and selection states.
- Many greyed-out buttons now tell you why when you hover, focus or click them, selected options look selected instead of looking like the main action, and button tooltips all use the same style.
- Delete and other destructive buttons now look destructive before you hover them, every button shows the same keyboard focus ring, and the title-bar and legend-swatch tooltips match the control's name.
- The force-curve window says that its modulus assumes a rigid tip.
- Confirm and settings dialogs now end with Cancel followed by the action button on the right, and pressing Enter while Cancel is focused cancels instead of confirming.
- **One Delete, with Undo.** Deleting one item or many from the Library moves it to the Trash with no confirmation (unless "Confirm before deleting" is on), and a Trash row in the Library restores it to where it was. "Remove all" is now "Delete all" and its items go to the Trash too. The Trash belongs to the open project and is emptied when you close it.
- The Trash keeps the last 200 deletes (for up to 7 days and 128 MiB), drops a whole delete at once, and says when items leave it.
- Drag the legend from anywhere on it, including its rows, to move it; drag a row onto another to reorder. A row dropped on an axis edge still re-plots its curve: the lit edge says which axis, and the status line says what the drop did. From the keyboard the legend is one tab stop: arrows walk the rows, Space shows or hides the curve, Enter renames it (it used to show or hide it), Ctrl+Up/Down reorders (the reorder buttons are no longer tab stops) and Shift+arrows move the legend. A graph without a title offers "Add title".
- **One Action bar for every window.** The tools for the graph, worksheet or map you are working on now sit in one fixed row under the menu bar, with Undo, Copy, Export and Layout always in reach (docked window layout), so graphs are taller and no longer jump when you switch windows. Window title bars have one menu for docking, floating and tiling, and double-click maximizes. The status bar shows the cursor position and an Undo link for your last edit.
- The Gray excluded rows toggle moved from the status bar to the View menu, in the classic layout too.
- Smart autoscale moved from the plot toolbar to the Plot menu and the command palette (docked window layout).
- Double-clicking a floating graph's title now maximizes it; Rename is in the window's menu.
- The Measure and Select tools sit in two Action bar menus, Snapshot and Inset in the Layout menu, Save as PNG under Export and Copy data under Copy.
- Escape with no tool armed returns a Stacked, Polar or Statistics graph to Overlay, with an Undo notice. Facet grids, axis breaks and multi-panel pages are left as they are.
- Tool windows share one title bar (Close is on the right) and close with Escape. From a field of a docked tool the first Escape steps out to the title bar, and a tool stays open while it runs a job that has no Cancel.
- Each tool's main button is bottom right and runs on Enter: Curve fit (Refit once fitted), Find peaks then Fit peaks, Baseline (Estimate then Subtract baseline, saying why when it is off), Statistical tests, Surface fit, Optical gap, Small-angle scattering, Curve measurements and Math extras. Signal processing, RSM analysis and the test chooser put theirs there too.
- Signal processing and Math extras show Cancel only while running.
- Peak analyzer: Back, Next, Fit and Add to report are in one footer; the peak table button reads Save to peak table.
- Distribution, Fit Y by X and Outlier screening have no run button: they say "Updates as you edit" in its place.
- In `quantized.api.apply_corrections` and `POST /api/corrections/apply`, a mass or volume normalisation now converts only moment columns (emu or A·m² units, or a blank unit under a Moment/Magnetization label), no longer temperature, field or other columns. A new `momentColumns` parameter chooses: `moment` (the default), `all` (the old behaviour) or `recorded` (replays a correction saved before the choice existed). Columns left unscaled that might have been expected are named in the result's `correction_notes` metadata. Corrections sent by the app and every `qz run` recipe keep the old every-column rule unless the step sets `momentColumns`.
- The ECS fit model now says that, with Origin's definition, the peak area is A(1 + a4/4) rather than A.
- A `.csv` with no number, date or time in any cell (prose, junk, a list of words) is refused instead of imported as categories. Numbers written with units or symbols keep the file, and the same words in a `.txt` still open.
- The document is now called a "project" everywhere, the right panel is "Format", and "graph" names the graph itself. Old names still work in search.
- Save messages, file dialogs and desktop refusals say project; a first save suggests project.dwk.
- Menu, toolbar and button names are now consistent (Autoscale, Export PNG, Add to report, Re-import), without bracketed explanations; "…" now means a command will ask for something first. Old names still work in search.
- The File menu is reorganised: New and Open recent flyouts, one Export data group, and project actions under Project.
- The Edit menu has Copy as and Paste special (format painter, workbook) and Duplicate.
- The Data menu is reorganised into Columns, Rows, Reshape, Combine, Summarize, Worksheet and Recalculate, with Sort and Filter at the top.
- The Library header has labelled **Import** (with import as sheets, import & append and the import wizard) and **New** (folder, workbook, note) buttons, and the selection bar is pinned at the bottom, so selecting rows no longer moves the list. In that bar **Plot** is now **Overlay**, as the command is called elsewhere, and a button that cannot act says why.
- Library rows whose data is on the focused graph carry a ◉ mark.
- Dropping Library rows on the main graph now works in the stacked, polar and statistics views too; a map view or frozen graph says why it cannot take them.
- **Library rows drag from anywhere in the row**, not only the grip. A line and a label show where the drop will land: reorder folders, workbooks and sheets, move into a folder or out again. Selected datasets drag together, Alt+Up and Alt+Down move the focused row, and each move is one undo step. Clicks and row buttons never start a drag.
- The Insert menu is now inside Plot, which is regrouped (Plot type, New plot, Axes, Templates, Plot tools and more); plot tools and basic plot types are searchable commands.
- The Analyze menu is reorganised: recent and suggested tools first, general maths, then one group per technique; Calculators and the digitizer moved here from Tools.
- The View menu is reorganised around panels, Layout and Appearance; Recent hints is now View > Notifications.
- In the docked window layout, Reset layout now also puts the tool windows back in their default places.
- The Window menu is shorter: opening, arranging and per-window settings each have their own submenu, and open windows are listed at the bottom.
- Hints, tips and docs name the current menu places.
- In the classic layout, and in a graph shown in a separate window of its own, Export PNG, Copy data and Copy figure stay on the plot toolbar however narrow the graph is. The quick export dialog greys DPI for vector formats.
- On plots of more than 20,000 rows, region statistics are computed when you release the drag, not while you drag.

### Fixed

- **A legend you place by hand exports where it stands on screen (#2080).** It used to land in the wrong place on every kind of plot. The box now stays whole on the plot window and on the exported page, and off the numbers, axis titles and angle labels, unless the list is too long for the page even at the smallest text size. A long list is laid out in columns, then its text is made smaller. The export starts from the columns you see. Where names wrap on screen it makes the text up to 20% smaller to come close to that width. The exported page has its own size and fonts and wraps no name, so it may lay out long names differently. A box you drop stays where you let it go; if it would cover one of those texts there, it moves to the nearest free spot. Where the exported page has no room at that place, the box takes the nearest free one; on a polar plot, whose exported labels are larger than on screen, that is common.
- **Origin import: a legend that Origin draws above the plot stays above it (#2080).** It was moved into a corner of the plot, where it could cover curves and labels. The plot makes room for it, on screen and in every export, and a legend that Origin writes in several columns keeps them. Where there is no room above, it takes fewer columns or smaller text, or stands inside the plot. It no longer makes the plot's numbers smaller or runs over the next panel.
- Polar export: a long radial axis title no longer prints over the 180° label (#2080).
- **Origin `.opj` pages: panel letters outside a plot stay beside their own panel (#2080).** Some appeared inside a neighbouring panel.
- An exported Origin page keeps a panel letter that would have fallen off its edge (#2080).
- On a multi-panel page in a narrow window, a panel's legend in columns takes fewer columns rather than run past its frame (#2080).
- On a multi-panel page in a narrow window, a panel no longer loses its Y axis numbers while there is room for them (#2080).
- In an exported graph with two Y axes, a shaded region of the right axis no longer covers the curves of the left one (#2080).
- Export: the automatic place of a reference-line label keeps off the curves of every Y axis, not only its own, as on screen. (#2068)
- Export: a region shade on the right axis lies under the left axis' curves too, as on screen. (#2068)
- Detector map to reflectivity: saving a second curve no longer repeats a name in the Library; the new one is named by what differs (sample, map file or setting), or numbered. (#2068)
- Reflectometry: after Restore setup the status chip says "Starting values" instead of repeating the saved fit's verdict; it shows a verdict only while the table holds the fitted values. (#2068)
- Polarized reflectivity text and CSV files: `dR++`, `dR--`, `dR+-`, `dR-+` (and pp/mm or up/down spellings) open as the error bars of their own R column. When the name does not single out one column, none is chosen. (#2068)
- Formulas accept function names typed as Excel writes them (`=SUM(A)`, `Sqrt(A)`); they are stored in the app's own spelling. Column names, units and constants keep their exact case. A function that answers differently in Excel (`LOG`, `ATAN2`, `ROUND` and others) is refused with what to type instead, and so are extra arguments, which used to be ignored. (#2068)
- **Reflectometry: Undo works while a second magnetic domain is on.** It did nothing for an edit of the sample, such as a typed thickness. (#2065)
- Fit Life by X no longer fails with "did not converge" when the stress values are far from zero compared with their range (for example a linear fit on 2000 to 2009) or span thousands of units.
- Interval-censored life fits whose data cannot determine the spread (for example every unit inspected once, at the same time) are refused with that reason; they failed with "float division by zero", or returned a sigma with an enormous error.
- ACF/PACF and ARIMA refuse a constant series such as 0.1 repeated, which was analysed as rounding noise.
- Interval-censored lognormal life fits work with times below 1e-12.
- Smallest-extreme-value life fits no longer refuse data because of its unit of time (microseconds, or 1e9 cycles); a smallest-extreme-value fit whose scale is too small against its location for reliable standard errors is refused with that reason.
- Blocking a large fractional factorial (for example 2^(9-4) or 2^(11-4) in 16 blocks) no longer hangs.
- **Origin graphs: open symbols.** An open symbol is drawn as Origin draws it: white inside where its fill colour is automatic, in its fill colour where it has one, and empty only where the fill is None or the symbol is hollow. Hollow and dot-centre symbols were drawn solid, and an open symbol let the line show through. The symbol's own edge thickness is drawn too. (#2051)
- **Origin graphs: several column plots in one layer.** Column plots that share a layer with each other or with line plots are drawn as bars, a plot group side by side, or stacked where Origin stacks the layer. They were drawn as lines through the bar tops. (#2051)
- **Origin graphs: a histogram with a line over it** opens as the histogram, and the list of what was left out names the line. Such a page showed the line alone. (#2051)
- **Origin graphs: one panel of a page of several, opened on its own, exports as it looks on screen** (#2051). Its figure export was a small plot in a corner of an empty page, with the titles and notes printed over it. It now fills the figure, at the text and symbol sizes the screen shows. The size dialog opens at the preset's size, not the whole Origin page's. A page that is one graph, and a page exported whole, are unchanged. A project saved by 0.61.0 with such a panel open keeps the old export until the panel is opened again from the Library.
- Exported figures no longer depend on a `figure.dpi` set in the computer's matplotlib configuration file, which could move ticks, legends and tables in the output.
- A file dropped on the window while the app is still loading no longer opens in the browser in place of the app; it is imported once the app is ready.
- An Origin graph opened in a window that showed a page of several panels before it is exported at its own page size and shape. It kept the earlier page's, so the same graph could export differently depending on what had been open (#2051).
- **X and Y exchanged, or horizontal bars: symbols and lines are drawn where the data is** (#2051). Square, triangle, diamond, plus, cross and star symbols, Origin's other symbol shapes, steps with the riser at the midpoint, spline and other connect lines, doubled lines and lines with a gap at the symbols, stacked areas and histogram bars were drawn mirrored on a turned plot, so the screen differed from the export and symbols fell outside a small window. Circles, plain lines and bars were already right.
- **Origin `.opj` import: more legends are read.** A legend Origin keeps in a text box (not the object named Legend) now captions its curves instead of leaving column letters, and formatting that wraps several entries no longer leaves a bracket or a code on a caption. (#2064)
- **Origin `.opju` import: curves on a second Y axis read right (#2048).** When one Origin layer held two Y scales, every curve was drawn on the first one, so the values of the attached curves read wrong. Each curve now has its own scale and axis title, on screen and in exports. Where the second scale cannot be read, or the layer cannot be shown with two scales (for example bars over text categories, or stacks on both sides), those curves stay on the first scale and the import note says so. The legend lists the curves of the right-hand axis last. Older `.opj` files are not covered.
- Rise/fall time no longer fails when a given reference level is reached but never passed.
- Profiler desirability limits no longer collapse for a large response with a small spread.
- A reflectivity uncertainty run with a fixed seed no longer stops with a numba error in a script that imported bumps before quantized.
- Curve intersection now says when the two curves' units differ.
- SPC point tables show the worksheet row of each point when rows are skipped.
- Math extras result cards are removed when their input data changes.
- Math extras no longer calls filled outside points blank.
- The ternary scatter colour bar names the colour column.
- Figure labels taken from the X column include its unit.
- A histogram with a fitted curve now shows density bars on screen, as the exported figure does.
- Exporting a violin plot that is shown as box plots now exports box plots.
- The Distribution tool no longer cuts a fitted curve flat at the tallest bar.
- Corner and scatter-matrix figures no longer run out of memory when one far value stretches the Freedman-Diaconis bin rule.
- **Origin import: two layers on small-number or log axes are paired (#2048).** On graphs with more than two layers, or with the two layers drawn from different books, two layers on one frame whose Y ranges were both very small, or the same limits with one of them log, were taken for one scale, and one panel covered the other. They are now drawn as a left and a right axis.
- **Origin projects: legend text.** A legend that names only some of a graph's plots (for example the bars but not their error bars) now shows the text typed in Origin for those plots and no row for the others; before, every plot got a row with its column name. A column plotted twice in one graph, or a plot Origin hides, no longer moves the following captions to the wrong curves (#2051).
- Desktop window (`qz --desktop`): Save As no longer overwrites a project that another window has saved and still has open. A fresh lock was read as abandoned because its time was sent in seconds. A window that only opened a project does not hold it. (#2040)
- Desktop window: a project is saved without asking only if this window wrote it and the file has not changed since. Before, undoing back to a project could let Ctrl+S overwrite what another window had saved there. (#2040)
- Small-angle fits (power law and models) of background-subtracted data with errors: a correct fit could be reported as not describing the data, with no curve drawn.
- The dimensionless Kratky worksheet no longer gets a bogus unit.
- The Sobel filter now says its values are 8 times the change per pixel.
- Transition temperature, batch table: the notes on a row with a number (such as a smoothing window too wide for the step) were dropped; they are now in the table's warnings.
- Local-overlap map correlation refused maps sitting on a large constant offset ("no offset has enough valid overlap").
- Interpolated map arithmetic: one blank cell in B also blanked neighbouring points that did not use it.
- Small-angle model fit: when no Guinier region gives a start size, the result now says the fit began at the model's default size and asks for a start radius.
- Desktop window (`qz --desktop`): a save that could not write the file you chose now says so. Before, it could report "saved workspace" after writing only a download. (#2040)
- Desktop window (`qz --desktop`): Save As onto the project you already have open writes it. Before, it was refused as locked by another instance. (#2040)
- Desktop window (`qz --desktop`): Ctrl+S on a project you opened now asks for the file in the Save dialog and writes it. Before, it refused and said another instance had the project open. (#2040)
- Desktop window (`qz --desktop`): re-import works after you reopen a project. Before, a file outside your home folder was refused. (#2040)
- Desktop window: after a project's folder was deleted or renamed, Ctrl+S says the folder is gone and opens Save As at once. Before, it said the project lock was lost and asked only on the next Ctrl+S. (#2071)
- Desktop window: while a network drive is slow to answer, the status line says "Checking the drive…" after one second, for saving, opening, importing and reopening a recent project. Before, nothing showed for up to 40 seconds. (#2071)
- Desktop window: if the Save dialog cannot open, the app says so and names the copy it downloaded. Before, it said "saved workspace" and showed the copy's name as the project. (#2071)
- Desktop window: a save that fails says why: the file is read-only, another program has it open, the drive is full, or the path is too long. (#2071)
- Desktop window: a project file that another program holds open is no longer reported as "changed by another window or program". (#2071)
- Desktop window: Save As into a folder that takes no new files says so. Before, it said the project was open for editing in another instance. (#2071)
- Desktop window: file dialogs open in the nearest folder that still exists when the remembered folder is gone. (#2071)
- `qz` shows its launch link at once when its output is sent to a file or another program. Before, the link appeared only when the server stopped. (#2071)
- Desktop window: opening another project while a large save is still running no longer loses that save. Before, the save was refused with "the project lock was lost". (#2071)
- `qz --desktop`: a second window always gets its own server and its own native file features. When port 8000 is taken it starts on a free port and says which. Before, a second launch could open a window that overwrote a project the first window had locked, closed without asking about unsaved work, and stopped working when the first window closed. (#2071)
- `qz --desktop --port N` with a port that is taken now stops at once with a plain message. Before, it took up to 40 seconds to say so. (#2071)
- `qz --desktop`: after the window closes, the program waits for a project save that is still running and then ends within a few seconds. Before, a slow save could be cut off without a word. A normal close no longer prints error tracebacks. (#2071)
- Desktop window: closing while a job is running (a Convert files batch, a fit, sampling) asks first, also when the project is saved. Keep open leaves the job running; Close anyway stops it. Before, the installed app cut it off without a word. (#2071)
- `qz convert --gui --desktop` ends soon after its window closes, like `qz --desktop`. (#2071)
- Desktop window: “Checking the drive…” stays for as long as the save or open is still waiting for the drive. Before, it faded after 15 seconds. (#2071)
- Desktop window: a failed save gives the reason first and the file’s name; the whole path is in the tooltip. The message also stays as a notice for 10 seconds. (#2071)
- Desktop window: after the other window that had a project open is closed, Ctrl+S saves it at once if the file has not changed. If it has changed, the app says so and opens Save As. (#2071)
- Desktop window: a second Ctrl+S that is still waiting counts as unsaved work when you open another project, and if it is cancelled the status line says that the earlier save was written and the later changes were not. (#2071)
- Desktop window: Save As that waited on a slow drive no longer offers or writes over a project opened in the meantime. (#2071)
- Desktop window: Save As says the project is saved as soon as the file is written, even while the old drive is still not answering. (#2071)
- Desktop window: Ctrl+S right after opening a project no longer says another instance has it open while the previous save is finishing. (#2071)
- Desktop window: if the Open dialog fails, or the chosen project cannot be read, the app says so before showing the basic file picker. (#2071)
- `qz --desktop` on Windows no longer takes a port that another program serves on all network addresses, and `--host ::1` works. A second window uses port 8001 to 8009 when one is free, so its autosave is offered again next time. (#2071)
- Fixed a memory leak that kept every closed or rebuilt plot alive, so memory no longer climbs as plots are opened and closed.
- A Split Pearson VII fit with very heavy tails reports the area inside its fit window, marked as such, instead of an enormous or infinite number.
- The joint peak fit's curve and background are drawn correctly for data far from x = 0 with a high background degree, also after reopening a project.
- Batch integration leaves a spectrum unshifted, and says it is not aligned, when no feature matching the reference can be found.
- The GaussMod model no longer turns undefined on data far to the right of the peak.
- Opening another project now asks first when the open one holds only notes, results log entries, collections, recipes, templates, sample profiles or recode mappings.
- Opening a project with damaged figures, pages, reports, analysis results, collections, smart folders, saved graphs, plot recipes, sample profiles, recode mappings or notes now says what could not be read, before a save would remove it. A file from a newer release is named as such.
- Append Project keeps a derived or new-version worksheet linked to its own source; before, a renumbered source could leave it pointing at a different open worksheet.
- Analysis results with more than 10,000 rows or values no longer lose their saved settings and tables when a project is reopened; settings or tables that cannot be read are now reported.
- Crash recovery: a previous session still waiting for an answer is no longer deleted by further work, age or size limits, by restoring a newer one, or by choosing Keep or Cancel; it stays behind the status bar's label. At most three sessions wait: the oldest and the two newest. An autosave this version cannot read is kept and reported once (the browser's one-slot fallback storage cannot keep it).
- Pack Project now keeps the focused window's latest remembered view for its technique, as Save does.
- A packed project opened without its folder (browser file picker, drag and drop, crash recovery) no longer loses the links to its source files when saved again.
- ODE model fits of very small signals stopped short of the optimum while reporting success.
- A surface fit could silently leave a parameter at its start value when the start lay midway between its bounds.
- A linear standard curve whose responses average zero has its standard errors and intervals; they were blank with no reason given.
- Curve fit: **Logistic (Origin)** and **Logistic5** now fit data that includes x = 0 (a zero-dose control); before, the model was undefined there and the fit stayed at its start values with a warning.
- Find Y from X now says when the fitted curve has no finite value at that X, instead of showing nothing.
- Piecewise fit: a trailing comma in 'Fixed at' no longer adds a breakpoint held at x = 0.
- York regression no longer fails with 'did not converge' on some data whose point errors differ by orders of magnitude; it now finds the minimum directly when the published iteration cycles.
- A straight line fitted to exact data from typed start values was marked as not converged ('the fit stalled'), although it lies on the data.
- Orthogonal (Deming) regression now refuses non-finite data and Y errors that average zero, instead of returning blank results or silently fitting a different model.
- Find X from Y no longer reports a pole (1/x, tan x) as a place where the curve reaches Y.
- Curve Fit states the units the Brillouin (field in tesla) and Debye / Einstein (mJ/(mol K)) models assume.
- Curve Fit now shows the Beta and Weibull3 note that data outside the peak's support stay in the fit, unlike Origin.
- Gridding merged maps with slightly offset motor positions now uses every point.
- Box statistics of a rotated or 0/360-wrapping ROI now give peak and centroid positions on the map's own axes.
- SNIP background and peak search now work on traces where most x values repeat (stacked scans): the background came out equal to the data and no peaks were listed. In Python, `quantized.api.find_peaks_robust` no longer returns no peaks and an empty background when a single row is blank (NaN).
- The first-derivative peak finder no longer misses obvious peaks in densely sampled, noisy data.
- Joint peak fit results and errors no longer depend on where the x axis sits; high background degrees no longer diverge at large x.
- A rare case on network shares where two copies of the app could both take the lock on the same project.
- Converting or saving on some network and virtual drives was refused with "is an input, never written" for every output.
- Windows: a refused overwrite of a read-only file no longer leaves a hidden temporary file beside it.
- Large batch conversions spend much less time checking that outputs do not overwrite inputs.
- Damaged or cut-off BRML, Bruker `.raw`, SPC, OPUS, MAT and CIF files now fail with a message that names the problem instead of importing partial or wrong data.
- Excel import keeps time cells and text first columns, reads elapsed-time columns that run past 24 hours, and reports formulas that have no saved result.
- Lake Shore, Quantum Design and refl1d files with commas or prose in their preamble find the right column row.
- Igor wave units and notes are decoded as UTF-8 first.
- XRD CSV export treats a "counts per second" channel as a rate.
- CSV exports report completion on the status line.
- The Import Wizard says a binary file is not a text file instead of previewing garbage.
- A long dataset name in the status bar truncates instead of hiding the message.
- Calculator history for Langevin and domain wall showed the wrong units (mu_B/T, SI); the inputs were always emu/Oe and erg, so results are unchanged.
- Renaming a worksheet or workbook in the Library keeps the row height, so the list no longer jumps.
- **Move for several selected Library rows really moves them.** The selection bar said "moved" and left the rows where they were. It now also lists nested folders, tells two folders of one name apart, and one Undo takes the whole move back (also from the right-click menu).
- Dropping a workbook or folder on a folder in the Tiles or Details view moves it; the folder lit up but nothing happened. Several selected rows can be dropped there together.
- Undefined results (critical fields, critical angle, sputter yield, mismatch stress) now read as not available.
- FFT spectra with an odd zero-padded length read the highest-frequency bin at half its amplitude or power.
- Silver anode K-beta wavelength corrected to K-beta1, 0.497069 A (was 0.497685); only K-beta satellite flagging for Ag-source scans is affected.
- Optical abs_length was half the absorption length 1/alpha; it now equals the penetration depth.
- The mobility model refuses non-Si materials instead of returning silicon values.
- Fresnel rejects angles above 90 degrees; dielectric-to-refractive rejects negative eps2.
- YBCO and MgB2 no longer report Hc = 0 Oe or Jd = 0; the preset has no Hc0, so enter one.
- Depairing current uses your Hc0 and lambda0 when a material is also named (API).
- A kappa below 0.707 entered directly is now labelled type I.
- An interrupted qz convert or qz run overwrite no longer leaves a truncated output file.
- Cancelled or failed uploads no longer leave temporary files behind, and damaged cache files no longer stop the upload cache or workbook paste.
- The Python .dwk reader now reports partly unreadable category levels and repeated dataset ids, reads files with a byte order mark, and rejects oversized numbers with a clear error.
- Project save and Pack Project keep normal file permissions; received bundles cannot reference files outside their own folder; damaged project or bundle files are reported cleanly.
- A project could stay read-only permanently after a crash or full disk while its lock file was being created.
- **Saved Fit Y by X polynomial curves are correct for X far from zero** (years, timestamps); you are warned when the powers-of-x coefficients cannot reproduce the curve, and the coefficients are then also given in a centred, scaled variable.
- **A save that finishes after you open another project no longer changes that project**, and Ctrl+S can no longer write a newly opened project into the old project's file.
- Switching datasets while a book is still loading no longer starts a fit on the wrong dataset (ODR, robust, model scan, compare, custom equation, standard curve, surface, ellipse, optical gap).
- A hysteresis background subtraction is no longer lost if you switch datasets while it runs.
- Math extras no longer shows another dataset's result after you switch datasets.
- A corrections apply replaced by a newer one is no longer reported as refused or failed.
- Re-import no longer says your changes were replaced when you had only changed corrections, which are kept.
- The app no longer shuts itself down while a fit, bootstrap or import job is still queued or running.
- DREAM settings now have upper limits, and finished job results are no longer kept indefinitely (a result is dropped after an hour, or sooner when many or large ones pile up).
- Origin template import by path uses the same allowed-folder list as other imports.
- MCMC posterior intervals are correct when parameters differ greatly in scale, and a chain that fails to mix is flagged instead of reporting a zero-width interval.
- A field-unit conversion in Corrections now relabels X uncertainty columns too.
- Re-importing a file no longer mixes old and new data if you apply corrections or edit cells while it is loading.
- Apply corrections no longer overwrites a cell edit or re-import made while it was running.
- Saving or deleting an analysis template no longer erases templates written by a newer version.
- Changes made while a project is being saved now stay marked as unsaved.
- **Desktop window (`qz --desktop`): stricter file access.** A project saved during a session can no longer make files readable that you had not already opened, picked or relinked. Re-import, relink and Pack Project work as before.
- A slow result or error from one dataset no longer shows up after you switch to another (Find X/Y, peak fit, integration and labels, hysteresis background subtraction, and several fit tools).
- Corrections: after a magnetometry conversion the unit labels now match the values, and an unsupported moment unit is refused instead of ignored.
- The Friedman test skips incomplete blocks instead of returning NaN.
- Pipe-delimited files with thousands separators (`1,234.5`) import as numbers.
- **Desktop: every workbook of an Origin project picked from a network share or another drive loads**, not just the first.
- Saved import filters are no longer lost after an interrupted write or simultaneous saves; a damaged file is kept aside.
- Editing or replacing an Origin project no longer serves its old workbooks, and a rare server error on loading a workbook is gone.
- **`qz` no longer hands its launch link to another server on the requested port.** A server already on that port is reused only if it proves it was started with the same token; `qz --dev` serves and links the UI on `127.0.0.1:5173` (not `localhost`), releases the link only when its own Vite holds that port, and opens the browser once the API is answering. The browser no longer opens "anyway" after 30 s.
- The app stays responsive while large imports and statistical or map figure exports are uploaded.
- A box centroid on a phi axis that starts slightly below zero is no longer reported 360 degrees away, and cuts on sparse or single-frame maps return the nearest line, marked as such.
- The test chooser no longer fails on two-level or tied data; backward stepwise regression with redundant predictors runs and lists the columns it excluded; outlier screening works on columns with blank cells; Dixon's Q flags an outlier when the other values are tied.
- For a constant column the normality line reads "undefined, every value is the same", and distribution fitting says why it cannot fit.
- Box plots no longer draw a whisker end inside the box on small samples.
- Exported figures match the plot on reciprocal and log axes: the same range, markers at the ends of a reciprocal axis not cut by the frame, no minor grid lines or ticks the plot does not show, and the minor ticks option works on an axis with a break.
- Text that a spreadsheet could read as a formula is prefixed on export and copy by one rule shared by every path; numbers (negative, signed, scientific) are never prefixed, and pasting the app's own output back removes the prefix.
- Documents built from your data and served by the app (HTML reports, previews) now load under a strict, sandboxed content policy.
- **Desktop window (`qz --desktop`).** Exports and other downloads are no longer silently dropped.
- **Installed app, Linux.** Closing the app no longer leaves a frozen window while the local server stops.
- Pasting text with no numbers no longer creates a dataset.
- `qz run` refuses a recipe whose fit, correction or formula step has a parameter it cannot replay, instead of ignoring it.
- `qz run`, exported scripts, fit templates and re-runs match the app for automatic start values and smeared fits.
- Accessibility: form fields are named for screen readers, small buttons have larger click areas, and light-theme accent text meets contrast.
- Accessibility: reflectometry workspace fields now show a focus outline from the keyboard.
- Accessibility: the file name under a selected row in the Library's Details view meets contrast in the dark theme.
- A typed Curie-Weiss fit range is no longer reset by renaming the worksheet or excluding rows; another X column or new temperatures still start from the default range.
- The transition tab's smoothed curves worksheet now holds every temperature sweep, not only the first.
- The series comparison summary is withdrawn when a source worksheet's data changes.
- F2 renames the focused Library folder or item, and New folder opens ready to rename.
- The Library's Details view sorts "Rows x cols" and dates by value, Escape or an outside click closes its Columns popup, Escape clears the Library filter, and Ctrl-click or Shift-click on a tile selects it instead of opening it.
- Delete pressed on a button or dialog outside the Library no longer deletes data.
- The SLD depth profile of a stack whose repeat block has a thickness or roughness drift failed with a server error. A roughness drift larger than its layers can take is refused there, as in the fit.
- The fit just run in the reflectivity workspace, if it uses sample broadening, is now marked out of date when the beam divergence changes.
- Restoring a saved reflectivity fit keeps the separate values a data set had before it shared another's.
- The reflectivity Simulate pane says when the magnetic SLD or a second stack is not in its curves.
- The reflectivity workspace's angle plot draws the best-fit angle beside its DREAM band, not 360° away from it.
- Pausing in the middle of a drag on a reflectometry plot, layer strip or slider no longer splits it into two Undo steps.
- The data-cursor readout no longer disappears when the plot is redrawn under a resting pointer (after a window resize, for example). Plots in the tool windows, such as the reflectometry workspace, keep their crosshair too.
- SNIP now refuses a trace with negative values and none above zero instead of returning a baseline equal to the data.
- Spectroscopy extras, FFT gadget and batch peak-trend worksheets now carry their units; the baseline fields name their units (SNIP window in X units, rolling-ball radius in points).
- The only graph's close button, which is off, no longer has a dashed box around it.
- Deleting a fit result takes its curve off the plot, also after switching datasets, and Undo brings both back. The worksheet keeps its saved fit.
- Curve Fit, Equation fit and Surface fit now show when the listed parameters cannot rebuild the curve, with a centred form that can.
- A polynomial that the X values cannot fully determine says so in Fit Y by X and Baseline, and reports no F or p.
- A Linear fit on timestamp X now reports standard errors.
- A dataset no longer stays marked out of date after your newer corrections replace a running recalculation.
- Exported date, time and probability axes put their ticks where the plot shows them (from the plot window's own export; a smaller export page may label fewer date ticks).
- Exports of an axis with a divide-by factor pad their labels as the plot does (2.5, 5.0) and write large values out (25000000, not 2.5e+07).
- A shaded error band now widens the exported axis range as it does on screen, and turns with the plot when X and Y are exchanged.
- Exports now report points a log axis cannot draw in the same words as the plot, counting each point once (line and symbol series).
- A log or reciprocal X axis whose data reach zero or below no longer leaves the plot blank.
- An export of a log X plot whose data reach zero or below now takes the plot's Y range, also with X and Y exchanged.
- A fill under a curve no longer disappears from the plot when a fill between curves uses the same curve.
- NetCDF import skips variable-length array variables, and classic files have the same variable-count limit as NetCDF-4. A classic file whose variables fit within its own size is read whole; otherwise they share the NetCDF-4 read budget, and a negative declared size is refused.
- MATLAB v5 import limits the total cell and struct entries in one file, and no longer reads top-level variables it does not import (cells, text, sparse matrices, objects, struct arrays), which makes such files faster to import.
- Excel import checks the size of every part that is read whole, and no longer loads external-link data.
- Exported figure width and height are limited to 100 inches and RSM profile bins to 1,000,000.
- Very large request settings are now refused with a message instead of tying up the app: confidence-band points (500,000), curve search grid (1,000,000), FFT zero padding (4,194,304), baseline iterations (10,000), typed histogram bin counts in a drawn figure (10,000), median filter windows that would take about a minute or 512 MB, uniform filter windows over twice the map size, Gaussian sigma (1,000 pixels), equation length (2,000 characters), figure preview size (400 megapixels) and dataset metadata nesting (100 levels).
- The API schema and documentation pages now require the session token, like the rest of the API.
- Deeply nested request bodies and preference values are refused with a message instead of failing with a server error.
- Cancelling a job that has not started yet now releases it at once.
- On Windows, network (UNC) and device paths sent to the data import, search and source-watch routes are refused before the system resolves them, unless picked in a file dialog or inside an allowed network folder. The desktop app's own file bridge still resolves the locations you pick, so it can report an offline share.
- HDF5/NeXus and MATLAB v7.3 import refuses an external link without opening the file it points to.
- Quick Convert asks for an output folder when an input is in a folder outside your data folders.
- A working directory that is a drive or filesystem root no longer counts as a data folder.
- SQLite import limits one value or row to 64 MiB, or to 256 MiB divided by the number of result columns if that is less (never under 1 MiB). The limit is 1 MiB for a query that searches or rewrites text with functions such as instr or replace, or that reads a virtual table, a table with a virtual computed column, or an integrity check; JSON reading functions and LIKE filters keep the large limit, and a LIKE or GLOB pattern may be 100 bytes long. A result is limited to 256 MiB of text. The message says what to change when a value is too large, and a slow query is also interrupted from a timer.
- **Import limits hold per file, not per part.** The sheets of one workbook share a budget of blank cells, and a sheet over a limit is reported as too large instead of as having no data; NetCDF-4 datasets share one read budget and are limited in number; JCAMP records share one ordinate budget; Bruker force files are limited to 256 channels and a total sample count (never below what their data blocks hold); MATLAB v5 cell, struct and char arrays may not declare far more entries than their bytes hold; XML documents have an element limit; in `.xlsx` only worksheet parts skip the part-size limit.
- Very long text cells, column headers and header lines (including those in ORSO, refl1d, EMSA and Nanonis files), accounting-style cells and wrapped ORSO header values no longer make import or export slow; a wrapped ORSO header value is limited to 1 million characters.
- A deeply nested recipe file, or a damaged `.xlsx` that raised an internal type error, is reported as a readable error.
- Set Column Values preview matches Apply, and a cell formula such as `log10 (A1)` evaluates.
- CSV/TSV re-import keeps rows and headers starting with `#` or `%` and blank TSV rows; a one-column sheet without a comment now has one `Name (unit)` header row (CSV, XLSX), so ordinary names and units survive re-import, and one-column Excel sheets with at least three values import, reading a unit row as the unit. Excel import now reads a date column with blank cells as a date channel, listed after the other channels so their positions do not change.
- Excel import names the sparse columns it leaves out; file conversion keeps text columns.
- Append warns when category names are lost or a dataset contributes no rows; stack, unstack and join keep the X axis name and unit (pipelines recorded earlier replay as before, also across the new spelling of derived units).
- Unknown interpolation method names are refused instead of silently running another method.
- Stepwise regression that keeps no predictor showed no result; it now shows the intercept-only model.
- A missing sample mass or volume in an `emu/g`, `emu/cm³` or `kA/m` conversion is refused by `quantized.api.apply_corrections` and `POST /api/corrections/apply`, and reported as a warning by `qz run`, instead of silently doing nothing.
- The Import Wizard's guess for a large file with a text column no longer takes many seconds.

## [0.61.0] - 2026-12-24

### Fixed

- **Origin `.opju` heat maps: colours as Origin draws them (#2026).** More heat maps now open with Origin's own colour levels, including few, uneven and log levels, and the colours are drawn in bands on screen and in the export. Some heat maps that already opened in colour showed the top of the scale fading to white; that is fixed. Contour plots still use the app's colours and say so.
- **Desktop app, separate windows.** "Bring back" left an empty window on the screen, and closing Quantized after that left it running in the background (#2025).
- The axis popup and other object popups opened from a separate window were placed by the main window's height, so OK and Apply could lie below the edge (#2025).
- Double-clicking a title or label of a plot in a separate window opened the text box in the main window; it now opens over the text (#2025).
- **Combine scans** reads intensity units such as counts/sec, s⁻¹, Hz, kcps and counts/min with their factor, and no longer labels R as counts/s. Some of these scans were joined with a wrong scale or error bar (#2029).
- **Combine scans, points that were not saved (#2029).** With Overlap set to "Keep both", or when a scan measured the same x twice, the saved worksheet kept only one of the points at that x and its "Source scan" and "Points pooled" columns were out of step. Every point of the preview is now saved. **Please check again** worksheets saved this way.
- **Combine scans, units of another kind (#2029).** A background, or a scan with a typed scale, in percent, in R, or in counts without a count time was used beside another unit without a word: 0.1 % was subtracted from R as 0.1. Percent and R are now converted; other mixtures stop and name the data set, unless its scale is fitted or you typed one to bring them together. A scale or background factor goes on top of that conversion; a 100 or 0.01 recorded in an older step still counts as the conversion itself. **Please check again** such results.
- Combine scans: points joined at one x keep exactly that x, instead of a rounding step off such as 1.3000000000000003 (#2029).
- After two scans were appended and one was taken out again by a split or by excluding rows, Combine scans used the first scan's count times and attenuator factors for the second. Each part now keeps its own (#2029).
- Combine scans and Detector map to reflectivity name a typed value that cannot be used and wait, instead of quietly using another value (#2029).
- **Reflectometry.** Opening another project no longer leaves the old data, fit and Undo in the window. When the fitted data are deleted, the layers stay and the next file is loaded with them. Undo of the opening or the deletion brings the whole setup back (#2029).
- Reflectometry starts the scale at the level of the plateau, and fits it, for data in counts or counts per second; data in percent start at 100. It started at 1, fixed. A scale you hold with Fit off stays (#2029).
- A saved reflectivity fit keeps the names of the layers; after reopening a project they were Layer 1, Layer 2 (#2029).
- After a fit's curves are sent to a figure page, opening Reflectometry again loads the measured data, not the fit's depth profile (#2029).
- Text files that hold prose (a readme, a lab note) or only the settings of a PiFM scan opened as a table of word codes; they are now refused with the reason. A HyperSpy file with only 4-D data opened as a table of its clock time; it now says what it holds (#2028).
- An import message with a long file name ran out of its box (#2028).
- Files that Quantized does not read say what they are and where they belong: microscope and EDS files, ZIP archives, NT-MDT files, and `.raw` and `.spc` files of other programs. A JPK scan image is no longer called a force map (#2028).
- "Show formulas" given right after a worksheet appeared was refused with "isn't ready yet" (#2027).
- Row numbers of a sheet with 1,000 or more rows were cut off ("20…") (#2027).
- In a Data window of its own, the arrow keys, typing, Delete, copy and paste did nothing, and a long sheet showed only its first rows (#2027).
- Copy buttons and copy keys in any separate window reported that the clipboard was unavailable (#2027).
- In a plot window of its own, clicking did not select a curve, double-clicking a curve did not open Plot details, and a legend row could not be dragged to reorder or to another plot (#2027).
- In a separate map window, the Map tools menu did not close on a press outside it, Escape did not return to the 3D button, and Undo could drop a turn of the 3-D view that had not settled yet (#2027).
- In a separate window, Escape did not cancel a significance bracket, and a results table dragged from Curve fit landed away from the pointer (#2027).
- Number boxes in a separate window could rewrite what you were typing, and Enter in a many-line box closed the dialog (#2027).
- With Style or a tool in its own window, these did nothing or acted on the main window: the gear in Plot objects, "Error bars" and "Review column roles", histogram brushing, dropping a file on Quick convert, and the focused range in Analysis tools (#2027).
- Page export of a panel window standing in its own window did not use the axis ranges and grid shown on screen (#2027).
- **Rows that are not measurements were still counted in a few places (#2028).** Excluded rows, rows the filter hides and, in a SIMS depth profile, the values only filled between an element's own depths are now left out of: Channel statistics in the Inspector, the effects of a two-level design, the waterfall plot with its 3-D view and data exports, the Combine scans preview, contour plots made from scattered points, the point count and range check before a Pawley refinement, and the companion columns offered for a hysteresis trend. The counts and the group table under box, violin, strip and bar plots now leave out filled values, and count only the plot's own rows when it is limited to a range of rows. **Please check again** any of these results made from a sheet with excluded, filtered or filled rows.
- **Origin graphs look more like they do in Origin (#2030).** The plot box has only the sides Origin draws, layers hidden in Origin stay hidden, and more axis titles are filled in.
- Origin graphs with several panels: symbols and lines are drawn at Origin's size for each panel, so symbols no longer cover the curves (#2030).
- Origin `.opj` projects: empty rows at the end of a column were read as 0, which drew a line back to the origin of the plot (#2030).
- Origin `.opj` projects: internal text such as `146="Fitted Curve"` no longer appears on a graph (#2030).
- Figure export with a third Y axis: hiding the line of the second one no longer prints its numbers and the third's on top of each other. With X and Y exchanged, an axis moved outward leaves the box its line (#2030).
- Chinese and Japanese text in an exported figure is drawn instead of empty boxes, except in a label with `$...$` math, where the export now says that it cannot (#2030).
- **Origin imports with other numbers than before.** Numbers outside a column's displayed rows (Begin / End) were lost; they now come in as masked cells, left out of plots and analysis as in Origin (#2030).
- `.opj` projects: a sheet has the rows Origin shows. Some sheets had extra rows of zeros at the end (#2030).
- `.opju` projects: simple formula cells (arithmetic on cells of the same sheet) are calculated on import and come in as numbers, not as text. Formulas with functions stay text. This also brings back error bars that use such a column (#2030).
- `.opju` projects: some sheets had no column names, units or comments, or used the wrong column as X (#2030).
- Origin books are called by the title Origin shows. Many `.opju` books had only their short name, and a title of several lines was joined into one (#2030).
- Origin graphs: plots of a sheet with a data filter (above or below a value) are drawn with the rows the filter keeps; a column drawn against itself uses its real X column; a 3D scatter is no longer drawn flat but listed as left out (#2030).
- Export to `.opj`: Origin showed only the first 161 rows of a longer sheet. It now shows all (#2030).
- **Origin pages with a double-Y graph whose curves come from different books (#2031).** The left curve, its coloured regions, their names and the left axis were hidden behind the right-hand layer. Both are now drawn as one graph. The joined graph keeps both layers' fills, drawn lines and X title and leaves out the rows you excluded, and a saved page reopens even when a source sheet was deleted since. Projects saved before keep their two panels: open the graph again from the Origin list to get the new one.
- Origin pages: a panel lost its X numbers and X title when the panel below had the same X range, even with a wide gap between them. They are now shown wherever the gap has room for them; panels that touch, or stand too close, share the numbers of the panel below (#2031).
- When one layer of an Origin page still covers another, or a page label has no place in the graph, a notice says so (#2031).
- Origin text: arrows and signs typed in the Symbol font, such as the up and down arrows of spin states, are drawn instead of empty boxes. The Symbol letters f and j showed each other's form of phi, and \g( ) in a label you type now gives v, V and J the letters Origin gives them (#2031).
- Export of a page: the legend was crossed by the left curve of a double-Y panel, a legend in a corner covered notes (it now moves clear of them, to a place without curves where there is one), two notes could be printed on one another, and two panels on one place lost their tick numbers, also those of a right axis. A curve of a right axis no longer runs through a note, and two identical notes on one spot stay one, on screen and in the export. A label whose end ran into the next one, such as "Py" and "Ru", now steps aside. A note the import had to move inside its frame no longer lies on its neighbour; open the graph again to get this in a saved project (#2031).
- Export of an Origin graph at 150 dpi or more: a legend that touched something stood lower and further left than in Origin, over the axis numbers (#2031). A page's legend set outside the plot, touched by a note, could squeeze the plot to a strip, also in the PDF (#2031).
- Double-Y export: symbols coloured or sized by a column on the right axis no longer print over a note, and a typed $\varpi$ is drawn as the letter (#2031).
- With X and Y exchanged, an axis' own tick style, a crossing axis and the "x10" factor were drawn on the other axis (#2031).
- With X and Y exchanged or with horizontal bars, numbers and names were cut off or printed over the axis titles, and long titles were out of order or ran off the plot (#2031).
- On such a plot, titles keep their font, size and colour on screen as in the export. A title you moved on the upright plot starts from its usual place here, and moves again when you turn the plot back (#2031).
- Horizontal bars with a top X axis can be exported again, and that axis no longer covers its own title on screen (#2031).
- Export of a turned plot: the numbers on the opposite side are drawn, hidden numbers stay hidden, and the title of a second Y axis is readable (#2031).
- **Combine scans with a count time per point.** When a point was excluded, or rows were trimmed, sorted or deleted, the count times and attenuator factors no longer matched the rows and were ignored, so the scan was joined as if every point had been counted for one second, and with attenuators its error bars came out too small. They now follow their points (#2028). **Please check again** combined scans made after such a step.
- **Plots.** An automatic reference line label was printed over a label you had placed yourself; it now keeps off it, on screen and in the export. A Y axis of four or more unlike curves is titled with their unit alone, not "Value" (#2029).
- **Reflectometry.** The angle strip under the SLD profile opened below the edge of the window; it now fits, on the profile's own depth scale. The plots are drawn once after a fit, not two or three times (#2029).
- Long legend names take a second line instead of all ending in "…" at the same place. The recipe library's controls, a few captions and a few lists were cut and are now whole (#2029).

### Added

- **Grids of curves (#2028).** Nanonis grid spectroscopy (`.3ds`), WSxM force volumes (`.gsi`) and Igor waves with a spectrum at every pixel (`.ibw`) open as one table; filter on the Point column to see or analyse one curve. The first two also list their points with position, settings or height.
- **AFM-IR and EMSA spectra (#2028).** Anasys `.axz` files open with one dataset per infrared spectrum, and EMSA/MAS `.msa` files (EDS, EELS) open as a spectrum.
- **Desktop app, separate windows** open again on the same screen, at the same place and size as last time, also after a restart. Turn it off in Preferences, Interaction (#2027).

## [0.60.0] - 2026-12-23

### Recheck results made with earlier versions

- **Origin `.opju`: rows lost after a fit or another operation on a row range.** Origin can save that range in the column's header, and the import took it for the column's own: after a fit on rows 45 to 55, a 100-row column came in with 11 values and its plot drew only those. All rows now come in, as Origin shows them. Re-import a project whose columns or curves looked short (#2020).
- **X-bar control charts and grouped capability with a fixed subgroup size, where the sheet had blank, excluded or filtered rows.** The gaps were closed up before the subgroups were cut, so values from different batches could share a subgroup: `10, blank, 12 | 20, blank, 22 | 30, blank, 32` in threes gave two mixed subgroups instead of means 11, 21 and 31. Reopen the result and run it again; a note says where the grouping changed. Full data and subgroups named by a column are not affected (#2015).
- **Excel files exported with "Formulas instead of values".** A formula that used a time of day, a date, a category, a text column or a number such as `1E5` could show another number in Excel than in the worksheet. Export the file again (#2014).
- **Control charts judged against frozen limits.** Limits frozen for one column or unit could be used for another without a word. Run the chart again: it asks once which measurement the older limits belong to (#2018).

### Added

- **Detector map to reflectivity.** A low-angle 2θ-ω detector map becomes one reflectivity curve with dR and dQ: the background is read beside the beam at every angle, with the band and windows drawn on the map and draggable, checks that say Looks right, Check or Do not use, and the settings kept with the saved curve (right-click the map, Data menu, or the Reflectometry Data tab). A fit of a saved curve starts with the angle offset free within its error, so the SLD error includes it, and the window says when the offset may be off by more than that (asymmetric beam, bent sample) (#2021).
- **Reflectometry: "Do I need this layer?"** Click a layer and ask: the app fits the model again without it and answers Needed, Not needed or Can't tell, with both fits side by side and what changes without the layer. Remove it is one Undo step. Dead layers, a graded layer and a second domain can be asked about too, and Check thoroughly computes the evidence of both models. "Not needed" does not say the layer is absent: one thinner than about 10 Å is often beyond the data (#2012).
- **Reflectometry: compare saved fits** of the same data and see the simplest one the data support (#2012).

### Changed

- DREAM first checks that it starts from the chi-squared of the fit it is asked about, and says so if it cannot (#2012).

### Fixed

- An Origin workbook's later sheet goes by its tab name in a curve's legend key and in a batch conversion to Excel or CSV, where it used to be "Book@5" or "Sheet5" (#2020).
- An Origin workbook's other sheets are titled with their own tab names ("Book (Cooling)", not "Book (sheet 2)") in the library, the sheet tabs, the title and status bar, and an export to `.opj` keeps the names. "sheet N" stays only where the file does not give the name (#2019).
- A name with a decimal point, such as a fit's "R²=0.99986", is no longer cut there as if the digits were a file extension: in the library, in derived dataset names and in export file names (#2019).
- **Excel export with "Formulas instead of values" could write formulas that give other numbers than the worksheet.** A formula reading a time of day, a date, a category, a text column or a cell dropped by a merged block looked right but was computed by Excel from what the file holds: 3,600 s doubled came out as 0.083 instead of 7,200. Such a formula is now written as its value, and so is one whose stored result is out of date or that Excel may round differently. The message after the export counts live formulas and fixed values, with the reasons. If you exported a workbook with this option, export it again (#2014).
- The same export turned a number such as `1E5` in a formula into `1E6` or more, depending on the header rows above the data (#2014).
- **Frozen control limits stay with their measurement.** Limits frozen for a thickness in nm could be applied to a thickness in µm, or to another column, without a word. A frozen set now records the column, its unit, the data, the row range and the subgroups, and the panel shows them beside the current run. The same name and unit apply as before; another name (or a default one such as "Col2") waits until you confirm it is the same measurement; another unit has to be converted (the frozen values are kept) or needs a new baseline. The chart, its export, the tables and the report name the limits and say when they were matched or converted. Limits frozen earlier do not record their measurement, so a rerun asks you to confirm it once. Older versions show results with the new limits but do not offer to rerun them (#2018).
- **SPC subgroups of a fixed size follow the worksheet rows.** They are counted from the first row of the row range (row 1 without one); a blank, excluded, filtered or unselected row leaves a gap in its subgroup and moves nothing. The panel shows the gaps before the run, and the tables, chart, export and saved result name each point's own subgroup, worksheet rows and count. Subgroups with no usable value are left off and listed. Capability from subgroups that are no longer equal is refused, with the subgroups named and what to do. The old grouping is still there as "fixed size (consecutive usable rows)" and is saved with the analysis; analyses and presets saved before the choice existed use the worksheet rows. Older versions open a saved chart with such gaps but do not offer to rerun it (#2015).
- **Origin: a saved fit reopens on the worksheet it was fitted on.** A fit on a second or later sheet was not listed, and a renamed sheet could not be told apart. Most single fits now appear, with their rows, weights, held and bounded parameters; where the project does not prove the worksheet, the app says why and lets you choose (#2016).
- The help of the sample table described the marks that the checkboxes replaced in 0.59.0 (#2012).
- Combine scans dropped the x resolution (dQ) of its scans; it now keeps it, and leaves a column that has neither error bars nor a count time unticked instead of failing on it (#2021).

## [0.59.0] - 2026-12-23

### Recheck results made with earlier versions

- **Reflectivity fits with a value "at limit"** that you gave no limit. The window held such values inside a range around the starting value (thickness: half to one and a half times) without showing it, so the fit may have stopped short. Open the fit, widen the limits, which are now shown, and fit again (#2002).

### Added

- **Reflectometry: sliders and limits under the selected layer.** Click a layer and each value the fit moves gets one line: lower limit, a slider, upper limit and, with two or more data sets, how it is shared (Same, Per data set, Groups). The slider's ends are the limits the fit really uses (grey when none is typed), a fit that stops at one says "at limit 300" and offers Widen, and sliding is one Undo step that Escape cancels. The same line serves a data set's scale, background, angle offset and broadening and the second domain's share, moment and angle. (#2009)
- **Windows of their own.** Any plot, tool window, the worksheet (Data), Analysis and the Style panel have a button in the title bar that moves them to a separate desktop window, for example on a second monitor, and brings them back. Several plots can be out at once, each drawn sharp at its own monitor's scaling. There is one active plot, the one you clicked last in any window; menus, tools and exports act on it. A row excluded or a dataset picked in one window shows in the others at once, and columns can be dragged from the worksheet onto a plot in another window. What you typed, a running fit and Undo carry over, and closing a window puts it back where it was. Notifications show in the window in use (#1999, #2001, #2006).
- **Drag the selected layer** on the sample strip and on the SLD profile: an edge sideways for its thickness (the layers above move along, a neighbour never gives up thickness), a plateau up or down for its SLD or, for the chosen data set, its magnetic SLD, an interface's arrows for its roughness. A drag writes what typing the number would, is one Undo step, and Escape cancels it; every handle also moves with the arrow keys. A value a constraint sets, a graded SLD or a drifting period cannot be dragged and says why. The divider between R(Q) and the SLD profile moves, so the profile can have room to drag in. (#2002)
- **Combine scans.** Join scans of one sample taken with different count times, attenuators or monitors into one curve with error bars: each scan can have its own background scan, the footprint can be corrected (flat or Gaussian beam), and the scale between scans is fitted over their overlap or typed. ++ and -- are joined separately. It works for any data, also for one scan and a background. After a source changes, Recalculate brings the result up to date, and it goes to Reflectometry with one click. Find it under Data, or by right-clicking a selection in the Library (#2005).
- **Layer check in the API**: does the data need a layer, dead layers, a gradient or a second domain? It refits without the part and answers "supported", "not needed" or "cannot tell", with thresholds set from simulations (`docs/refl_layercheck.md`). The button in the window follows (#2007).

### Changed

- **Reflectometry: a checkbox by each number says whether the fit moves it.** The circle, dot, diamond and half-moon marks, their key and the Fixed / Fit menu are gone; sharing is a plain choice on the value's line and never changes fitted or fixed. A value set by a constraint shows an "=" with the formula on hover, and explanations moved from standing text to hover tips. (#2009)
- **Waterfall and Stack curves keep the cross sections of one measurement together.** The ++, --, +- and -+ curves of one reflectometry measurement share one offset; only different fields, temperatures or samples are stepped apart, on screen and in exports. Other data stack as before (#2000).
- **Waterfall on a log axis lifts by decades** instead of adding a constant, so every curve keeps its shape. Saved waterfalls with a log axis look different when reopened (#2000).
- **The reflectometry plots always show the values in the table.** Curves, residuals and the reduced chi-squared follow every edit as it is made (a typed value, a drag, Undo, a layer added or removed, a data set switched on or off); the fit's errors, bands and results are not drawn against edited values, and the status chip says the fit is out of date. Undo brings the fit and its curves back. A fit picked in "Saved fits" still shows as saved. (#2002)
- **Faster reflectivity fits.** The fit now works out exactly how every curve changes with every value instead of trying each value in turn. One film at eight fields with 38 fitted values takes about 1.2 s instead of 8.6 s, four spin-flip fields about 1.4 s instead of 3.2 s, and small fits gain less. The result is the same fit, with the same chi-squared and errors (#2004).

### Fixed

- **Limits nobody typed are shown.** A fitted value without limits of its own is still held inside a range around its starting value (thickness: half to one and a half times). The window did not say so; the limit boxes now show that range in grey, and "at limit" names the limit that stopped the fit (#2002).
- **Notes, shapes and measurements keep their size on a scaled screen.** On a 125, 150 or 200 % display (most Windows laptops) text notes, arrows, rectangles, measurements, their handles and selection outlines, dashed lines and reference-line labels were drawn small and thin; they are now the size they have at 100 %, in the main window and in a window of its own, and the export agrees at every scale. A window moved to a monitor of another scale draws its maps and plots again at once (#2008).
- "Copy figure" could place the legend by another window's plot (#2006).

## [0.58.0] - 2026-12-22

### Recheck results made with earlier versions

- **Reflectivity fits with a resolution, simulated curves and DREAM runs.** The resolution average was too coarse at a sharp critical edge: the curve was up to 1.4 % off in R on a nickelate film and 5 % on a Nb/Au polarised sample, chi-squared per point 2 % and 31 % too high, and fitted values up to 1.1 and 9.9 standard errors away. Curves without a sharp edge (X-ray films, thick or rough stacks) change by less than 1e-5. Refit, or re-run the DREAM, where the data start below the substrate's critical edge. The average is now the converged integral, with fewer evaluations than before on most data. Still approximate: thick stacks with very sharp guided-mode dips below the critical edge, where a point can be off by about 0.5 %, or 20 % in a weak spin-flip channel (#1993).
- **Reflectivity with an SLD other than 0 above the film** (a solid-liquid cell with the beam from the liquid, a beam through the substrate, any fronting medium that is not air or vacuum). Q is measured in the incident medium, so every wave number must use the SLD relative to it; the curves used the absolute SLD. Silicon / 300 Å film / D2O at Q = 0.008 gave R = 0.09 where it must be 1. Neutron and X-ray, unpolarised and polarised, simulated curves, fits and DREAM runs: all of them changed, so refit. Curves with air or vacuum above the film are unchanged to 1e-13. The absorption of the incident medium is ignored, as in refl1d (#1993).

### Added

- **A tool or the Style window in a desktop window of its own.** Every tool window and Style has a title-bar button, a Window menu entry and a palette command (Move this tool to its own window) that shows it in a separate window, for example on a second monitor; the same control brings it back where it was. What you typed stays, the window follows the theme and density, and closing it by its X puts the tool back (a dialog open in it is cancelled first). Plots, Data, Analysis and the Library are not offered yet (PR pending). The Data and Analysis windows can go out too: a worksheet beside its plot on a second monitor, a row masked in one window masked in the other, and a column dragged from one onto the plot in the other (PR pending).
- **Reflectometry workspace.** One screen for reflectivity replaces the old floating window: data and layer model on the left, R(Q) with residuals and the SLD profile always in view on the right. Find it in the command palette, or from the SLD calculator, film stack and Analysis Results. Saved fits open in it unchanged (#1967, #1969, #1972, #1975).
- **Fit several samples together** with shared layers, and a **constraints editor** that accepts expressions such as `2*Film.thickness` (#1965, #1966, #1968). Several data sets export as one figure, each offset by its own decade (#1972).
- **Superlattices.** Enter one period and a repeat count from "+ Add layer", or group layers you already have. The fit has one thickness, SLD and roughness per layer of the period, and can start the period from the fringes (#1977, #1980).
- **Superlattice drift.** Optionally let thickness and roughness change steadily from the first period to the last; off by default (#1984).
- **Spin-flip fits.** All four neutron cross sections (++, +-, -+, --) with an in-plane magnetisation angle per layer, checked against refl1d. Data must be polarisation-corrected (#1974, #1978).
- **Two magnetic domains with spin flip.** Choose "a magnetic domain" for the second stack: it is the first stack with its magnetisation scaled and turned as a whole, so it has three numbers: the share of the area, one moment factor from -1 to 1 (negative reverses it) and one angle from the field. The factor starts at 0.9 and is fitted; the angle starts at 90 degrees and is fixed. A fit says plainly when the data cannot tell the share, the factor and the angles apart. Graded layers work with spin flip too (#1979, #1982, #1988).
- **The model is drawn before you fit.** Every curve and SLD profile follows the layer table as you type, for polarised data, mixtures, graded layers and several samples too, with the starting model's reduced chi-squared. Fit messages name layers instead of `L1.roughness` (#1983).
- **Fit one film measured at several fields together**, up to 8 data sets of 4 cross sections: thickness, SLD and roughness shared, and per data set its own magnetism, second domain, scale, background, angle offset and sample broadening. X-ray and neutron data of one film can share a fit through the API; the window uses one radiation for all data sets (#1990).
- **Reflectometry (alpha): a new layout from data to finished fit.** It is testable, not final. Two tabs, Data and Sample, sit beside the plots; drag the divider or fold them away. (#1997)
  - **Data:** each field or sample is one data set with its cross sections under it. Switch a data set or a single curve off and on, give each curve its own Q range, and set scale, background, angle offset and broadening per data set.
  - **Sample:** the layer table and the fit results are one table. Click the mark beside a value to keep it fixed, fit one value for all data, fit one per data set, or fit it in groups.
  - **A fit writes its values into the table at once.** Undo goes back a step, Reset to before the first fit.
  - **Two domains** and **magnetic dead layers** (from "Columns") have the same choices, with several data sets too.
  - Magnetic SLD in scattering units, emu/cm3 or kA/m, and error bars scaled by chi-squared or as refl1d reports them.
  - Polarised data opens as neutron data when the file does not say.
- A reflectivity fit starts at the beam intensity written in a refl1d file; a scale you set yourself is kept (#1986).
- **Magnetic dead layers** in the calculation and API: `L{i}.dead_below` (substrate side) and `L{i}.dead_above` (surface side), in angstrom, are the part of a magnetic layer at its interfaces that keeps the layer's nuclear SLD and has no moment, as in refl1d's `Magnetism(dead_below=, dead_above=)`. They can be fixed, free, tied, an expression or one per data set, and work with repeats, a second domain, DREAM and the magnetic profiles. Checked against refl1d on nine stacks to 1e-8 of R (#1994).
- **A second stack of its own with several data sets** (engine): `S2.B.L1.sld` is data set S2's own value of the second stack, grouped or shared like any other value, together with each data set's own share, moment and angle. Checked against refl1d on a four-field two-domain case (#1994).
- **`stderr_unscaled`** beside `stderr` for every fitted value: the error without the reduced chi-squared factor, which is the number refl1d and bumps report. `stderr` keeps its meaning (#1994).
- A fit now computes its final model once on a grid four times finer and warns, with the number of points and the largest shift in error bars, when the resolution average moves by more than a tenth of an error bar anywhere (#1994).

### Changed

- **Reflectometry: depth is the distance from the substrate surface, everywhere.** The substrate is on the left of every SLD plot, worksheet, figure and report figure, the surface is 0, and the distance grows towards the ambient. Saved fits keep their numbers and open in the new direction; worksheets already in a project are not rewritten (their column says what it was). **Recheck** exported profiles you pasted into other tools: they run the other way round now (#1992).
- **Reflectometry (alpha): the plots.** Cross sections of one data set share one colour and decade and differ by mark (++ filled, -- open, +- and -+ triangles); each data set is named at its curves. The SLD plot has the magnetic SLD on its own right axis (10^-6 A^-2, emu/cm3 or kA/m) and a strip under it that draws the stack at true depth on the plot's own axis; clicking a layer selects it in strip, plot and table. The stack drawing beside the layer table is gone (#1992).
- The layer section is a slim stack drawing beside plain numbers, with a dot for free (filled) or fixed (hollow). The absorption column appears only when a layer uses it (#1976).
- A reflectivity fit is no longer drawn over the data's own plot window by itself; use "Overlay on data" (#1972).
- Changing the data while a reflectivity fit runs marks the result out of date instead of stopping the fit (#1972).
- Spin asymmetry has its own window (#1972).
- Reflectivity fits with several samples, constraints or repeats are saved in newer record versions. Quantized 0.57 and earlier skip those fits when they open the workspace file.

### Fixed

- **SIMS: recheck these.** Pie, ternary, polar and statistics plots, the worksheet statistics footer, frequency count, the FFT and Pawley tools, Reduce XY and old pipeline fit steps could count an element's filled rows, between its own depths, as measurements. Stacked, faceted, x-break, grouped and page plots drew them as points, and Tabulate, pivot and the sheet transforms carried them on. All now use only the measured points (#1985, #1987).
- A stacked plot could cut off the end points of a channel that reaches further than the first one (#1987).
- Narrow or short maps with equal axes are centred on the exported page, with a readable colour bar beside them (#1985).
- A note could ignore a drag made right after a double-click (#1985).

## [0.57.0] - 2026-12-21

This release covers PRs #1875 to #1962 since v0.56.1. It comes from a data pass over every instrument family in the test corpus, which found results that were wrong in earlier versions: please recheck the ones listed first. It also makes the side panels and window text much less intrusive. Workspace files are unchanged: this build reads and writes `.dwk` versions up to 13, like v0.56.1; a saved SIMS view from an earlier version gains its element markers on opening, with its own styling kept.

### Recheck results made with earlier versions

- **Batch and Pipeline Run results.** Pipeline > Batch and the Curve Fit, peak, integration and statistics batches could fit or measure another sheet's first channel when column names or units differed, with no flag. They now bind by name and unit and say when they cannot (#1880, #1888).
- **Reflectivity fit standard errors** on thick, rough films could be up to 3.6 times too small: resolution smearing stopped at 3σ. Refit for the right error bars (#1954). A near-zero roughness also inflated the other errors about fivefold, and refl1d spin states were read wrongly (#1890, #1926).
- **Film thickness from the FFT** was wrong on Q axes and could call a single film a superlattice (#1877, #1890, #1907).
- **Transition temperature error** from the window and reports could be far too wide (9.8 ± 8.8 K on one MPMS file; right: 9.84 ± 0.99 K) (#1945).
- **SIMS files.** Paired depths were resampled and surface points lost (one carbon dose was 18 % low): re-import SIMS files (#1887). Tools could also read an element's filled rows, between its own measured depths, as data (#1944, #1955).
- **Peak searches on FTIR and Raman spectra** found almost nothing: the width limit was a fixed 10 x-units, and transmittance dips were not searched (#1897). Find peaks found nothing when x was stored high to low (#1903).
- **XRD thickness, strain, crystallite size and their error bars** (#1922).
- **Coercive field (Hc)** of shifted or jittery loops; Ms and Hc now say when they are uncertain (#1894, #1927).
- **M(T) and M(H) background fits** included excluded rows (one test slope was 134 times off) (#1891).
- **The on-plot integral (∫)** over excluded or filtered-out rows dropped the segments next to each such row; it now integrates across them as the line is drawn (#1944).
- **Force curves on a wavy baseline**: contact point and adhesion are now found under a tilt-plus-wave baseline (#1942).

### Added

- **Side panels** fold to icon strips, with automatic defaults for a narrow window or nothing selected; your own pin or collapse wins. A Classic look is one switch away (#1949).
- **Reflectometry:** fit a mixture of two stacks, load layers from refl1d slabs, fringe-seeded start (on in the window), global search, spin bound from the file, DREAM uncertainty with a mixture (#1935, #1937, #1956).
- **Small-angle scattering:** resolution smearing (pinhole dQ and slit dQl) in the window and in Curve Fit's SANS models; canSAS files keep their Q, errors and resolution; 2-D maps open on a log colour scale (#1886, #1948, #1962).
- **Nanosurf `.nid` force spectroscopy** and thermal tunes import (#1961). Unread scanning-probe files say what they are and where they go (#1960).
- **Small-angle scattering window** (Guinier, power law, derived plots) and form-factor fit models (#1928).
- **AFM force curves** from deflection and Z to force-distance, adhesion and modulus (#1929).
- **Transition temperature** from M(T), with its error, marks, tables and batch (#1930).
- **Add to report** from the XRD and magnetometry windows (#1945).
- **Force curves:** wave baseline and DMT model options (#1942).
- **Peak labels with leader lines**, a peak marker option for exports (off by default), and a `review` column (#1904, #1905, #1916, #1917, #1921).
- Results tables go beside the plot in panel windows and on the Figure Page, and are drawn in stacked, broken and faceted views (#1876, #1883).
- Every JCAMP spectrum in a compound file becomes a sheet; WSxM `.curves` import (#1889, #1910).

### Changed

- **Window text** is one short sentence per note, with a (?) to the full help (#1941, #1950). Quick figure builder and Technique workspace gained their (?) (#1957).
- A plot with several Y channels names their shared quantity ("SLD (Å⁻²)", "R") instead of a count (#1959).
- Reference-line labels keep clear of ticks, curves and their own line; the automatic legend keeps off labels, short series and steep peak sides (#1908, #1918, #1933, #1943).
- Signal processing and background fits leave excluded rows out by default; the legend says what was left out (#1882, #1891, #1901, #1902).
- Quick fit names its parameters (m, b; A, μ, σ) instead of p0, p1 (#1957).
- Magnetometry: one-branch Mr/Ms, real reversals, Hc trend figure, Curie-Weiss checks (#1927, #1934). Reports match the window (#1936).
- About 12 minutes per CI run instead of 22 (#1938). Dependencies updated, including jsdom 31.3, mypy 2.5 and bumps 1.1.0 (#1940, #1946, #1947, #1744).

### Fixed

- A drag right after double-clicking an annotation was lost (#1958).
- Error bars and fit names survive derived data and reopening; fit curves cross excluded rows (#1878, #1879).
- Broad spectral bands are found, and noise at scan ends no longer makes false peaks (#1923, #1924).
- What you see right after opening a file: sensible first plot, layer tables, stacked views (#1892, #1893).
- A four-cross-section reflectivity file silently left out its spin-flip curves; the fit now says they are not fitted (#1956).
- A small-angle fit that does not describe the data is not drawn (#1948).
- Pipeline studio is found from the command palette; force-curve controls fit a narrow window (#1957).
- The armed-tool strip in a narrow plot wraps by words instead of one letter per line (#1949).
- Export colour bars inside one decade print their range (#1962).

## [0.56.1] - 2026-12-19

This release covers PRs #1868-#1873 since v0.56.0. It corrects a wrong slope in Deming fits, makes the joint peak fit converge on real powder scans, and keeps results that used to be lost on reopening or in corrections. **If you have Deming fits of data that decrease with x, run them again: versions up to 0.56.0 could report the wrong slope.** Workspace files are unchanged.

### Added

- **Results table beside the plot.** An automatically placed results table that finds no clear spot goes to the right of the plot, which narrows to make room, on screen and in export. A table you placed never moves (#1871).
- **Choose background degree from the data** for Fit all together, on by default; a degree you type is kept (#1872).
- **Weight by counting statistics** for Fit all together, off by default and recorded in the saved peak table (#1872).
- Pasting cells reads percent (12% is 0.12), currency, accounting negatives, spaced and apostrophe groups, and decimal commas. A cell whose meaning is ambiguous is skipped and listed in a notice that stays until dismissed (#1873).

### Changed

- **Fit all together** keeps every peak inside its own window, names the peaks that need review and says what to change when it does not converge (#1872).
- The Peak analyzer uses the XRD search of Find peaks on powder scans, keeps each peak in its window, and says when found peaks were left out of the fit. Limits you typed or saved in a recipe are unchanged (#1872).
- Curve fit starts from the plotted curve, and the robust fit estimates its scale from its own residuals (#1870).
- The XRD search finds more close weak neighbours and screens satellites by width (#1868).
- ODE and convolution fits are drawn smooth, and a headerless pasted table with grouped numbers is read (#1869).
- Page legend rows that share a colour or a name carry their panel letters (#1873).

### Fixed

- **Deming fit of decreasing data** returned the wrong slope (for example +0.5 for a true slope of -2). Vertical data now reports an undefined slope (#1870).
- Units and Background corrections in Magnetometry keep the bound error columns: scaled with the units, unchanged by a background subtraction (#1873).
- ODE, convolution, piecewise and global fits keep their name, parameters and smooth curve after saving and reopening (#1873).
- Shrinking a Figure Page grid rearranges the panels instead of dropping one (#1873).
- Editing the peak list while a peak search is still running keeps your edit (#1872).
- An X axis break draws on screen for data whose x is not strictly increasing, and a note says why when a break cannot be drawn (#1872).
- Export uses the screen's range for a log axis over such data (#1872).
- On a log axis a zero or negative point is a gap on screen, as in export (#1873).
- A peak table keeps its Kα doublet on reopen (#1868), and has no d-spacing column when the X-ray source is none (#1872).
- A zero-length error bar draws no caps, on screen and in export (#1870, #1871).
- Results table text is never clipped in export (#1871).

### Known issues

Both are in every earlier release and will be fixed next.

- **Film thickness (FFT)** under XRD & reflectivity reads x as 2θ in degrees. On data already in Q (such as `.refl` files) its thickness is wrong.
- **Reflectivity FFT** can report a single film as a superlattice, because the film's own harmonics look like repeats. The peak it ranks first can also change with the preprocessing option. Check a thickness against the fringe spacing (2π/ΔQ) before using it.

## [0.56.0] - 2026-12-19

This release covers PRs #1836-#1866 since v0.55.0. Fit curves now draw smooth on screen and in export and follow the axis of the curve they fit; the XRD peak search was rebuilt and checked against every 1-D scan in the test corpus; drag and drop reaches worksheets, legends, fit ranges and the Figure Page; and a batch of panel, legend and plot fixes. Workspace files are unchanged: this build reads and writes `.dwk` versions up to 13, like v0.55.0. One new optional key (`panel.cellChannels`) is written only when a panel window splits a sheet per channel, an option that is off by default; v0.55.0 and earlier ignore the key and draw every channel of such a cell on one axis.

### Added

- **Smooth fit curves.** Fitted models are drawn on a dense grid instead of joining the data points, on screen and in PNG/SVG/PDF export, for curve, equation, extended, global, peak, ODR, York and robust fits, including confidence and prediction bands and peak components (#1864, #1865).
- **XRD peak search** for powder 2θ scans: Kα1/Kα2 doublets fitted as tied pairs (on by default when the file declares both lines, with the Kα2 share measured per pattern and a single-peak fallback when it is absent); a broad low-angle hump treated as background; Kβ, tungsten L and harmonic satellites screened by Bragg's law; every rejected candidate listed under "Not listed" with its reason (#1861, #1866).
- **Assumed Cu Kα.** A 2θ scan that declares no wavelength is treated as Cu Kα and says so next to the option and in the d-spacing header; another anode (Co, Mo, Cr, Fe, Ag) or none can be picked (#1866).
- **Show peak components**: an option to draw each fitted peak and the baseline under the joint fit, on the plot and in export (#1856).
- **Drag and drop**: drag worksheet columns onto a graph, reorder columns, drop files onto a graph (#1846); drag legend rows to reorder, move or copy curves between windows, drop datasets on Figure Page slots (#1848); drag fit range handles and drop the results table on a graph (#1849); drop an error column on a graph to bind it as error bars (#1862).
- **Snap to** dropdown in the export dialog for standard aspect ratios and journal sizes (#1839).
- Curve fit weights by a bound Y uncertainty by default, global fit included; saved fits keep their own weighting (#1844, #1852).
- Peak review flags mark fits whose centre, width or height look doubtful, with a summary of which peaks need review (#1859).
- Panel windows can split a sheet into one cell per channel (off by default) (#1841, #1858).

### Changed

- A fit of a curve on the right (or a third) Y axis is drawn on that axis, on screen and in export, and moves with its curve when the curve changes axis (#1865).
- The XRD search no longer drops strong real peaks: its height and width floors are relative to the noise and the scan step, so weak film peaks beside a strong substrate peak and very narrow high-resolution peaks are found (#1866).
- Rocking curves get no Kα doublet and no d-spacing column; reflectivity and map scans get no d column; 2-D maps are refused by the peak search (#1866).
- Fit-each keeps each peak in its own window and never drops one (#1859).
- Series colours are more distinct; automatic axis titles no longer end in "…" (#1860).
- Panel recipes build a new window over the selection, in selection order; a Figure Page drop is one undo step (#1858).
- Narrow panel-window cells wrap into rows and scroll when short; the panel grid uses the window's height (#1854, #1862).
- Legends in narrow plots keep the swatch and text apart; tiny frames get a compact legend; an unplaced legend goes to the emptiest spot, and a placed one never moves (#1857, #1862).
- The fit label shows the equation and R² only when the results table is shown; the results table and legend stay off data and text (#1840, #1852).
- Faster startup: the template store, document windows and fit preview load on demand (#1847).

### Fixed

- A plain graph that becomes live keeps its Y2, Y3, log scales and typed titles (#1855, #1853).
- Files join the graph they are dropped on; docked tiles take drops; Esc clears drop highlights (#1851).
- Imports handle thousands separators and units rows; XRR scans are typed as reflectometry (#1841).
- Line and scatter usability at laptop sizes; pointer hover readout and log-axis hints (#1838, #1843).
- Panel cells draw like the single plot, and factors and titles never collide (#1845).
- Page units convert correctly; panel export titles name their channel (#1852, #1856).

## [0.55.0] - 2026-12-18

This release covers PRs #1817-#1834 since v0.54.0. Fitting now says when the data cannot determine a parameter and keeps its results readable on the figure; overlays keep their error bars; multi-panel figures gain shared axes and a page legend; analysis tools get room on small screens; and a batch of line, scatter and general usability fixes. Workspace files are unchanged: this build reads and writes `.dwk` versions up to 13, like v0.54.0. Two new optional page keys (`sharedAxes`, `pageLegend`) are written only when switched on; a release that does not know them draws the page with per-panel axes and legends.

### Added

- **Undetermined fit parameters are flagged.** A parameter the data cannot pin down (error far larger than its value) reads "(undetermined)" in the fit panel, status bar, graph label, results table and copied results, with a plain note suggesting a model with fewer parameters; strongly correlated pairs say they cannot be separated (#1833).
- **Overlays keep error bars.** "Overlay in one plot" carries each source curve's Y error bars, and they move with their curve when curves are added, removed or reordered. A pairing that cannot be proven draws no bars and says so (#1831).
- **Shared axes and a page legend for multi-panel figures.** Two page options, off by default: with linked axes, inner panels drop repeated tick numbers and titles; one legend below the page replaces per-panel legends (#1832).
- **Generic X-Y batch recipe.** Twenty plain CSVs become twenty figures in one click (#1834).
- "Bind as X error" for a column named after the X axis (such as `dq` beside `q`) (#1831); worksheet "Copy as > With column headers" (#1834); dropping a saved `.dwk` on the window opens it as a workspace (#1830).
- Origin pages: layers with two or three boxes per subgroup draw at Origin's box width (#1823); box Gap and Overlap set the drawn box width (#1819).

### Changed

- Every analysis tool, the Peak analyzer included, opens docked on the right with the larger share of the column; a tool opened beside other panels gets usable room at 1280x720. Saved layouts are unchanged (#1830, #1834).
- A CSV whose columns are all text takes its first row as the header when it clearly differs from the rows below (#1834).
- A repeated text category on X plots as symbols only, and category X axes keep half a step of room at both ends (#1834).
- Fit results on the graph wrap and sit in the emptiest corner of the data; a new results table is placed clear of the data, sizes its rows from its text, and in export moves only if it would sit on text; the export legend avoids labels and tables (#1829, #1833).
- The prediction band is drawn dotted so it differs from the dashed confidence band (#1833).
- Long similar file names in the library keep their distinguishing end visible (#1834).
- Panel letters of a multi-panel page keep one common position (#1832).

### Fixed

- A fit with five or more parameters put on the graph no longer shrinks the exported plot to a sliver (#1829).
- Pseudo-Voigt auto-guess no longer starts the mixing fraction at 0 and stalls the fit (#1829).
- Peak analyzer: publishing to the peak table with a baseline keeps the fit result (#1822).
- The recommended one-way ANOVA runs the Tukey post-hoc it promises (#1822).
- Ctrl+Z right after a curve fit undoes the fit, not the import before it (#1822).
- A mistyped variable in a user equation is named before and after the fit (#1833).
- Multi-panel grids keep every panel's Y title (#1832).
- Area normalisation of data with X running high to low is positive; dataset math results carry their operands' units (#1832).
- Zoom insets export on one opaque panel with their tick labels inside; masking points no longer draws ghost points at error values (#1831).
- XPS_in_situ Cl_2p shows all its peak labels: a backslash followed by a digit is drawn as typed, as Origin does (#1825).
- TEA Graph13 no longer crashes the workspace view; bar labels with no room outside a bar are written inside its end on small exports (#1827).
- Statistics exports at 3.5 in shrink lines and markers, keep significance stars outside their brackets and inside the frame, and fit long legends to the page (#1821, #1824, #1826, #1827).
- Back after zoom restores a page's typed tick steps (#1826).
- The docked Data window keeps its grid rows at 1280x720; dialog action buttons stay in view (#1830, #1834).
- Import notes no longer call parsed dates "missing" (#1830).

## [0.54.0] - 2026-12-17

This release covers PRs #1799-#1815 since v0.53.0. Imported Origin pages draw fill bands between curves of different workbooks, bars shaded by lightness, header bands and automatic whisker caps of Statistics pages, typed tick names and Pareto bar labels, and hide legends Origin does not show. Overlays warn before they grow too large to autosave. Workspace files are unchanged: this build reads and writes `.dwk` versions up to 13, like v0.53.0; two new optional saved keys (`dist2Extra.headerBand`, `dist2Extra.paretoBarValue`) are dropped by older releases, which draw the plainer page.

### Added

- **Fill bands between plots of different workbooks.** Origin pages that fill between curves from two books (the `sm_*` pages, trans `Figure`, XPS_in_situ) draw those bands on screen and in export. A band fills to the plot Origin names as its partner, row by row, so curves whose X turns back fill correctly (#1801, #1808).
- **Bars shaded by lightness.** Origin's lightness shading (mode 1) draws as a gradient on the bar, with any hatch drawn over it, and the legend swatch shows the same ramp (#1800, #1806).
- **Header band of Statistics pages.** Box pages whose top axis shows the column comments (mcm Graph124 and Graph125) draw Origin's light-blue band above the frame with one cell per group, on screen and in export. The colour is Origin's default; a page that sets a custom band colour still shows the default (#1814).
- **Automatic whisker caps as Origin draws them.** A box page whose caps are automatic draws them at Origin's length, a tenth of the page's box width setting times the category spacing (#1815).
- **Typed tick names and Pareto bar labels.** Axes whose tick labels come from a typed table read as in Origin (stun's 000 / 1ff / other), and Pareto charts of Origin pages print each bar's value (#1809).
- **Large overlay warning.** Building an overlay above about 300,000 rows warns that autosave may fail; when autosave does fail for size, the status bar says so and what to do (#1807).
- Overlays: 'Add all its Y columns' when adding a CSV; a graph whose last curve was removed says so (#1802).

### Changed

- A page whose only Origin legend is plain text opens without the app's automatic legend; the legend toggle brings it back (#1799). Pages with no Origin legend, or with a legend outside the page, open without one too (#1811).
- Duplicate long names print as Origin prints them ('After', not 'After (2)') (#1810).
- Line plots of Origin pages draw no symbols where Origin draws none, and an export legend keeps its size ratio to ticks that were shrunk to fit (#1804).
- Deleting a dataset that an overlay uses warns first (#1802).

### Fixed

- Sparse overlay curves (with gaps between points) are drawn instead of dropped (#1802).
- Notes above the plot frame show on screen (the Catchment title), and imported text stays readable on a dark theme (#1803).
- Data-attached notes sit where Origin places them (trans cell numbers centred, its title shown); the right title of double-Y pages reads Origin's text (#1811).
- A test that failed at random on CI (#1812).

## [0.53.0] - 2026-12-16

This release covers PRs #1764-#1791 since v0.52.0. Imported Origin pages draw their text at fixed sizes, show bar data labels, open paired before-after plots and pages with three or more Y axes. Two usability passes fixed import, export, Statistics stage and app-shell problems, and dense data with markers is readable by default. Workspace files are unchanged: this build reads and writes `.dwk` versions up to 13, like v0.52.0.

### Added

- **Bar data labels of Origin pages.** Column and horizontal-bar pages open with the labels Origin prints on each bar (TEA's `−16%` and `63%`, the counts of Fig2, the values of SOP and xgx), on screen and in an export. They stand where Origin puts them (at the end of the bar or centred, moved by its offsets), in Origin's text for the number (`#%` percent; `1.23456E-4` for a tiny value, with the true minus) and at Origin's size relative to the ticks. A label never touches another label, the legend or the frame; one that would is left out. A page whose labels cannot all be proven draws none. Bar charts of the Statistics stage draw them too (Pareto charts do not yet), and an export's legend moves off them before one is hidden (#1773, #1779).
- **Before-after pages of Origin.** A box layer that draws dots with a line per row (Connect Line on) opens as the paired plot, with each column's own marker shape, size and colour, the line's colour and width, a legend key, no X tick labels when Origin hides them, and Origin's automatic Y title. The Degree-of-impact Graph1 is the first such page; pages whose line colour is automatic or a colour map (Graph306 layer 1, Graph125) still open without it. Older releases ignore the saved look and draw the plain paired plot (#1774).
- **Three or more Y axes on Origin pages.** Pages with three or more coincident layers (TEP Graph3 and Graph4) draw a Y axis for each, on screen and in export, and the hover readout reports each layer's values in its own units (#1775).
- **Statistics stage axes as Origin draws them.** Imported statistics pages draw only the axis lines Origin draws and its fixed tick decimals (#1776).
- **Plot the X column as a group.** On a plain sheet, box, violin, strip, ridgeline, half violin and lollipop plots say when the first numeric column (the X column) is not drawn, with a button to plot it as a group. The choice is saved and can be undone (#1786, #1789).
- **Copy figure and Export figure on Statistics plots.** Right-click any Statistics plot, including one in a background window (#1786).
- One-column numeric files import as Y against the row number instead of being refused; files with ragged rows import with a note that short rows were padded (#1780).

### Changed

- **Fixed text sizes on imported Origin pages.** Every imported text element draws at a fixed size in proportion to Origin's tick size (clamped to 0.6-2.5 times the tick size), on screen and in export, instead of scaling with the page. Sizes you set are untouched, and callout arrows stay attached to their notes (#1771).
- **Dense data stays readable.** Default markers on Scatter and Line + markers traces, and markers next to a fit, shrink above 200 points (base x sqrt(200/n), never below 2 pt), on screen and in export alike. A size you set, or one an Origin page stores, never changes (#1787, #1791).
- Page panels (Figure Page, Origin page export, panel windows) give a legend a reading face when a curve passes under it, like single plots; a significance star with no free place may stand just past its bracket (#1770).
- Opening another graph from the Library after you edited the current page opens it in a new window instead of replacing your edited page; an untouched page is still replaced in place (#1785).
- Overlay auto Y titles drop the per-sheet prefix and repeated names: 'Book7: Magnetic, Book2: Magnetic (…)' reads 'Magnetic (…)'. A lone curve on a page that overlays several sheets drops its prefix too; typed titles are never changed (#1785, #1788).
- A Pareto of data that already holds totals (every category once) sums the numeric column, with a note and a 'Count rows' button; files saved earlier keep counting rows (#1786).
- Export figure with a Panel window in front runs that panel's Export page (#1780). Choosing a journal preset in Export figure resizes the page under it, Origin pages included (#1783).
- When the qz server stops answering, failed actions say so instead of 'Failed to fetch', and after 3 s the status bar reads 'server not responding — retrying' (#1781).
- Faster startup: about 8 kB less JavaScript loads before the app opens (#1784).

### Fixed

- A CSV whose text cells contain spaces (`Component misaligned,14.36`) is split on its commas, not on the spaces (#1782).
- A formula column with NaN or infinite values says how many and why (for example the log of values at or below zero) (#1780).
- Showing a multi-layer page after a pie page closes the pie page's window; typed and autoscaled axis ranges can be undone; an imported page's legend drags by its text, not only its frame; the import message counts graph layers (#1783).
- Nested group names on Statistics plots wrap instead of running into each other in a narrow window; stage notes sit below the plot instead of over category labels; dialogs open at their top; the first-run 'Compare groups' example no longer draws its group column as lines (#1781, #1786).
- Export legends of a small plot with three axes go below the plot; Y3+ axes and titles no longer overlap (#1775). Exported legends move off Origin bar labels (#1779).
- Pass 31 over v0.52.0: ordinal-page export bands, Export page refusals point to Export figure, SVG fonts fall back to a generic family (#1764); an unsaved Figure Page asks before Escape discards it, `.opju` workbook reading reports progress and cancels within a second, a truncated `.opju` is flagged (#1765); overlaid layers with hidden Y axes draw on the first layer's Y, Origin's open box mean symbol (#1766); box legend keys, summary control and panel notes (#1767); significance stars placed clear of lines and each other, single-layer violin X titles, an empty panel says why (#1768).
- Two tests that failed only on CI's Windows runner (a last-digit float difference and a test cleanup order) (#1777, #1778).

## [0.52.0] - 2026-12-15

This release covers PRs #1749-#1761 since v0.51.0. Exported legends are see-through, Origin project imports show progress, and exported text now measures the same as on screen. More of what imported Origin pages store now opens: top and right ticks, minor ticks, horizontal drop lines, side-by-side histograms, off-frame text notes, percent tick numbers and box-plot transparency.

### Added

- **Origin import progress.** Large `.opj`/`.opju` imports run as a job and show which stage they are on. Cancelling stops the import. Small files import as before (#1750).
- **Opening Origin pages.**
  - Ticks on the top and right axes, and minor ticks, as Origin draws them (#1753).
  - Horizontal drop lines. Drop-line width and colour now come from their own settings, so default sticks draw at Origin's 0.5 pt instead of 3 pt (#1755).
  - Pages with several grouped histogram columns open side by side or overlaid as in Origin, with Origin's bins (#1756).
  - Text notes placed outside the frame, such as TEA Graph9's caption, and percent tick numbers. A note that would land on tick numbers is left out of the drawing (#1758).
  - Box-plot outlier and extreme-point transparency (#1759).
- A Figure Page that is open but not yet made is saved in the `.dwk` and comes back on reopen. Older releases ignore it (#1749).

### Changed

- The exported legend's face is see-through (about 80 % clear), with an opaque frame and text. A legend that cannot avoid a curve keeps a mostly solid face. Legends with their own or an Origin-imported background keep it (#1751).
- Export figure saves a page that Origin stored without a layout at its on-screen proportions. Export page refuses such a page and points to Export figure (#1752).
- Exported text is no longer rounded to whole pixels per letter, so titles measure the same in the export as on screen. Before, exported titles ran 2-5 % wider (#1754).
- A long Y title on a short Stat Stage shrinks in steps before it is cut. Figure Page cell titles are measured, not estimated (#1749).

### Fixed

- Imported box pages whose Origin Outliers setting is off no longer show outlier dots (#1760).
- Two tests that failed intermittently in CI now wait for the page to update (#1760).

## [0.51.0] - 2026-12-14

This release covers PRs #1719-#1742 since v0.50.0. It adds Figure Page link groups and per-panel pinning, side-by-side histograms, before-after plots of more than two columns, signed stacking of mixed-sign bars, and more of what imported Origin pages store (drop lines, tick marks, hidden tick numbers and titles, text on newer `.opj` pages). It closes with five bug and usability passes over the app.

### Added

- **Figure Pages.** A panel on a grid page can be pinned to its own rectangle while the rest keep their cells. Each panel can join an X or Y link group, so the panels in a group share that axis. Panel letters run in reading order (#1724, #1732). Result charts on a page export with their captions, and plain figure blocks in a report show a preview (#1721).
- **Statistics plots.** Histograms of several columns can sit side by side, as well as overlaid or stacked (#1727). A before-after (paired) plot takes any number of columns, two or more (#1731).
- **Bars.** Bar charts have an "Include zero" axis option, on by default, on screen and in the export (#1723). Stacked bars with mixed signs stack positives up and negatives down, as Origin does. This is the "Stack negatives separately" option, on for new stacks and Origin stacked-bar imports (#1733). Two plain bar curves on one axis now sit side by side instead of hiding each other (#1737).
- **Ranges.** A two-source recipe's second sheet takes an X span and picked rows, not only a row window. Williamson-Hall presets and the batch comparison carry the 2θ window (#1719).
- **Opening Origin pages.**
  - Vertical drop lines ("sticks", as in XRD reference patterns) open from `.opj` and `.opju`, with stick legend swatches (#1722, #1726, #1735).
  - Tick-mark directions per axis (#1735). Tick numbers and axis titles that Origin hides per axis stay hidden (#1726, #1728, #1735).
  - Text objects on pages written by newer Origin versions keep their positions. Labels turned a quarter turn are placed on their centre. Legends without a swatch open as notes. Chinese code-page text reads correctly (#1725).
  - The TEA tornado page opens (#1733). 3D band pages say why they are not drawn (#1730).

### Changed

- **`.dwk` reader ceiling is now 13.** These projects are saved as version 13, which v0.50.0 and earlier refuse rather than open without the setting:
  - a Figure Page with a pinned panel or a link group;
  - a side-by-side histogram;
  - a before-after plot of more than two columns;
  - a signed stack whose data holds a negative value.

  Projects using none of these keep their version.
- Large `.opju` imports are much faster: Hc2 data.opju takes 12 s instead of 131 s, with identical results (#1736).
- A histogram of several columns is titled by their shared name and unit, and a paired or several-series bar plot by its joint title, instead of the first column or a bare "value" (#1727, #1737).
- A file that is not text (a NUL byte, or more than 5 % control bytes) is refused with a message instead of importing as noise. An empty column skipped on import is now noted (#1742).

### Fixed

- Imported stacked Origin pages export their panels from Export PDF / SVG, not one overlay (#1720).
- A linked Figure Page axis covers every panel's data, not only the first panel's, which left later panels blank (#1740).
- Panel letters move clear of legends, tick numbers and curves in page exports (#1732). Panel axis titles are measured, not estimated, so a title that fits is no longer cut (#1741).
- Log axes spanning hundreds of decades draw ticks, and the first-plot hint no longer reports "Infinity decades" (#1739, #1742).
- The Stat Stage mode strip wraps so every mode is reachable. The stat tray folds on short windows so the plot keeps at least half the stage. Mixed units on one stat value axis show a notice instead of a flattened plot (#1734, #1742).
- No ×10ⁿ multiplier over an axis whose tick numbers are hidden (#1734). Library folder and graph names stay readable in a narrow Library (#1734, #1737). The Figure Page dialog keeps its preview on screen (#1737). The peak analyzer shows one range (#1737).

## [0.50.0] - 2026-12-13

### Added

- **Statistics plots.** Box and violin plots can put some columns on a right-hand Y axis (own range, tick step and title; screen, export and saved view; a "Right axis" control in the tray, also in the Axis popup and on facet grids) (#1668, #1669). The Stat Pareto's cumulative line takes a dash, and its text sizes follow the page (#1658, #1672). The Stat Q-Q takes colour and dash controls and an opt-in legend (#1646, #1658). The marginal box strips take a quantile rule option, and each side of a marginal plot can use its own strip kind, including box plus histogram (#1640, #1647). A Pareto can keep the sheet's order, and its line sits on the bars with the right axis on top (#1656).
- **Opening Origin pages.** More Origin pages now open instead of being left out: violin and box pages with the right-hand Y (including the 15-violin `ZPL_violin` page) (#1668, #1667, #1670), box pages with each box in the author's own colours, line widths, symbol size and outlier symbol (#1637, #1659, #1660, #1665), stacked multi-column histograms (#1638), marginal pages with two box strips (#1642), grouped sideways bars (#1643), Q-Q pages with their statistics box (#1645), Stack Lines pages (#1650), fill-between-two-curves with one colour per side (#1663), FitLine and Hc2 pages (#1662, #1671, #1682), pages of plotted loose datasets in older `.opj` files and Origin 7/8-era column blocks (#1649, #1654, #1709), and box Extreme outliers with the Q-Q legend outside the frame (#1700). Note anchors, quarter turns, frames, fills and curved arrows on Origin pages are drawn (#1698). Complex worksheet columns keep their imaginary part when read from `.opju` (#1681).
- **Statistics tools.** X-bar charts with unequal subgroup sizes, and SPC Phase I / Phase II frozen limits (#1680).
- **Ranges.** A row range applies to every worksheet of a batch and to the shared Global fit range (#1708). A cross-worksheet correlation or other two-source recipe takes a row window per sheet, each following its own sheet's row edits (#1712). Williamson-Hall takes a 2θ window over its loaded peaks, recorded in the saved result ("peaks with 2θ in [a, b]: n of m") (#1712).
- **Figure Pages and reports.** A mixed-content publication page with graph, map and values table (#1686). Add a map or a saved-result chart to a report in one step (#1683). Result charts show in the report, can go on a Figure Page, and link back to their source (#1716). The Figure Page session has per-edit undo and optional free placement of panels (#1715). Notes and panel letters shrink with small multi-panel pages (#1713).
- **Search and navigation.** Search every tool and saved result from the Analysis Center, with synonyms and fits and report sheets found by name, one search in every Analysis window (#1677, #1688, #1711). The Origin migration review opens in a dockable window, and Dock all brings every floating window back (#1679, #1687, #1714). Map snapshots show when their data changed (#1711).
- **Data and export.** Filter on text columns such as a CSV Group column (#1693, #1696). Complex values carry through join, stack, unstack and transpose (#1684). A worksheet export states its row scope and asks before exporting a stale fit report (#1685, #1689). Open a file and see how its first plot was made, for as long as that is true (#1678).

### Changed

- **`.dwk` reader ceiling is now 12.** Projects that use a right-hand Y on a box or violin plot, SPC Phase I limits, mixed-content Figure Page blocks (including result-chart blocks), free placement on a Figure Page, a second-sheet row window on a two-source recipe, or a Williamson-Hall 2θ window are saved as version 12. Older releases refuse those files with a clear message instead of silently opening them without the setting. Projects that use none of these keep their version. Known gap: settings added between v0.47.0 and v0.49.0 are still dropped when the file is opened by v0.47.0 or v0.48.0.
- Fits on InvsPoly pick their start points about twice as fast, with the same result (#1704).

### Fixed

- A Pareto export draws its right axis at the page's tick-label and axis-title sizes instead of a fixed 10 px (#1658, #1672).
- Double-clicking a number on a third or later Y axis opens its tick-labels field (#1641). Whole Pareto table names show, and clicking its steps and bars works (#1697).
- Wrapped axis titles stay whole and clear of the strip below, and axis titles follow moved tick numbers (#1644, #1699, #1710).
- Picking viridis over an imported page's colours now takes over (#1703). Fit marks are settled for fits without recorded rows and on derived sheets (#1706). A second save of an overlay figure no longer gains an extra workbook (#1713).
- Worksheet export no longer drops unresolved sheets silently, and quick export writes the figure the dialog named (#1675, #1676). The profiler no longer applies a stale desirability result (#1674).
- Double-click in the library opens without renaming, held toasts still leave, new column windows open at a usable height, and many controls now have accessible names and a sensible tab order (#1687, #1690, #1691, #1692, #1694, #1695).

## [0.49.0] - 2026-12-07

### Added

- A Category scale on the third and further Y axes, each naming its own levels on screen and in the export, and a Category second Y axis that survives beside them; the fit preview, overlays and slicer read those levels (#1622, #1624).
- A typed top-axis From / To now works while the bottom X axis is autoscaled, on screen and in the export (#1626).
- Log value axis on a facet grid of histograms, on screen and in the export; a log-axis CDF is computed offline when the server is unreachable (#1625, #1623).
- A statistics figure placed on a Figure Page slot draws as its statistics plot in the preview, export and copy; a bar chart on a slot is refused with a reason (#1627).
- Facet panel titles and bar-chart legend rows on a statistics plot type in place on double-click, one undo step each (#1629).
- Export page draws pages whose layers stand partly over one another, later layers over earlier as on screen; nine corpus pages that were refused now export (#1630).
- Imported Origin box pages draw their maximum, minimum, 1 % and 99 % symbols from the file (#1628).

### Fixed

- Imported Origin axes that Origin shows without tick numbers no longer draw them (#1621).

## [0.48.0] - 2026-12-07

### Added

- Copying worksheet cells (Ctrl+C) also puts an HTML table with a header row on the clipboard, so a paste into Word or Excel arrives as a real table; the plain text is unchanged, so a paste back into Quantized still round-trips (#1617).

- Log value axes on violin, histogram, CDF and Q-Q statistics plots, on screen and in the export; values at or below zero are left out with a footnote (#1614). Range and reversal on marginal and lollipop plots (#1614).
- A top X axis for a curve with its own X data, a typed top From / To, a log top axis, and a Category scale on the second Y axis (#1613).
- Imported Origin box pages open in their author's look: box fill, border, transparency, whisker and median colours, the mean marker and the page title, where every part is read from the file and the same for all boxes (#1610).
- A double-click on a number tick label opens the Axis popup on its Labels tab (#1609). Frame titles and a frame round the plot area (#1607).
- In-place text editing on the Origin model: a double-click on an axis title, the plot title, a legend row, a note, a panel label or a text tick label types into it where it is drawn; Enter commits one undo step, Escape cancels, and Alt+double-click, right-click > Properties or More... open the full popup (#1599).
- More imported Origin pages open: ranged areas, histograms with Origin's bins, box pages, text-category bars and row windows, and fit-report FitLine pages whose curves are stored packed (#1595, #1597, #1600, #1601). An imported bar page draws its clusters at Origin's gap between bars (#1596).

### Fixed

- Exported Y tick numbers use their own size, legend rows keep Origin's row spacing, a clock legend row no longer shows raw seconds, and a small-multiples title clears the toolbar (#1616).
- Exported tick numbers of an imported Origin page use the size the page stores, and legend rows follow the order of Origin's legend text (#1612).
- A date or time axis starts at its From value, as in Origin, on screen and in export; a date tick label drops its time only when every tick is at midnight, so a noon tick no longer reads as a bare date (#1609).
- Exported legends anchored to the frame sit at their exact corner instead of being pushed in by the border pad; a further legend stays inside its frame, and symbols and size bubbles at the frame edge are drawn whole (#1608).
- The `.ogs` export set the wrong column formats for dates (a Date column opened in Origin as Time, a Time column as text); dates and times now open as dates and times in Origin, verified in Origin 2026b (#1596). v0.47.0 shipped the wrong formats.
- An `.opj` export writes Date and Time columns the way Origin writes them (#1596).
- Export page refuses a page whose layers stand partly over one another instead of drawing it wrongly (#1600).

## [0.47.0] - 2026-12-06

This release is mostly about the options of Origin's popups, brought to the plot, the worksheet and the statistics pages, and about how those figures leave the app. Imported Origin pages open with more of what the author set: automatic axis titles, legends, fills and patterns, dash kinds, symbol shapes, masked cells, date columns, text columns, virtual-matrix map pages and box settings. Every kind of plot gains popups (axes, ticks, titles, legends, notes, shapes, colour maps, pies, polar, radar and Smith charts), curves get their own rows, offsets, lists and colour by column, worksheets get column types, dates, complex columns, label rows, one filter, cell formatting and formulas typed into cells, statistics plots obey the axis settings and carry notes, shapes and hand-placed significance brackets, and the exported file is made to draw the same picture as the screen. Interface text is now set in Inter and figures in Arimo. It covers PRs #1445-#1593 since v0.46.0.

**Workspace files.** v0.46.0 reads and writes `.dwk` versions up to 10. This build reads and writes up to version 11: one new step was opened since v0.46.0 and no other. A workspace is written as version 11 only when it uses a feature that needs it: a curve with its own rows, a Category axis with something placed by level, a curve drawn on the second (top) X axis, a saved filter with conditions, a switched-off entry or OR groups, a radar chart, a polar plot in radians, a complex column, cell formatting (fills, fonts, alignment), merged cells, a formula typed into a cell, a graph placed over cells, or a data column that keeps its formula. Any other workspace keeps its old version, byte for byte. v0.46.0 and earlier refuse a version 11 file as unsupported instead of drawing it wrongly. A file that needs none of these still opens in v0.46.0, which silently drops display details it does not know, among them workbook short names and a saved fit's own recalculation mode. This build opens every file v0.46.0 saved.

### Added

**Origin import**

- **Titles, legends and names** (#1445, #1446, #1459, #1462, #1458, #1451)
  - A layer whose axis title is Origin's automatic one shows the name of its first drawn curve's column, with the unit, instead of a joined list of everything plotted. A legend Origin stores under another object name (copied from another graph) now shows, with its curves named.
  - A census against Origin's own lists recovered column labels and columns the import used to lose. Imported box, violin and column pages show the author's group names in full and the author's legend, and none of the app's working notes.
  - A sheet lists its number columns in the author's order, and a project saved before opens with the same numbers on the same curves. Text columns appear in the grid, in Copy and in Export where Origin has them.
- **Looks of curves and bars** (#1450, #1470, #1477, #1492, #1564, #1574, #1460, #1464)
  - Every member of a plot group is drawn in its own colour, shape and size, not the group's.
  - Column, bar and box pages open in the author's fill colours, borders, patterns and opacity. Origin's dash kinds draw at Origin's lengths. Symbols keep Origin's size per shape. A pie opens with its start angle and direction. Column charts of one category touch when Origin draws them touching.
  - Box pages open with the author's quartile and whisker rule, outliers and mean markers.
- **More pages open** (#1448, #1449, #1452, #1465, #1531)
  - Column charts over text categories, violin plots inside a page of several graphs, and map pages that plot a virtual matrix.
  - A page draws no point for a cell Origin masks (the worksheet keeps every value). A sheet's Date column opens as dates and a Time column as times of day, where the file proves it.
- **Page export and panels** (#1447, #1453, #1517, #1524, #1528, #1535, #1542, #1544, #1549, #1556, #1575)
  - "Export figure" of a single Origin page draws it at Origin's sizes: marks, lines and letters keep their size relative to the page, axes stand where Origin's frame stood, titles and legend are fitted. A page with violin plots exports as a page.
  - Each panel of an imported page has its own axes, curve and legend settings, applied to a row, a column or the whole page; axes of panels can follow each other (straight, or a factor and offset). Arrange panels places each panel, or lays them in a grid with spans and ratios. All panels can be labelled; page background, a frame per panel, and panel legends sized with the panel. One "Panels" window with Row range, Place and Grid tabs replaces three popups.
  - A panel whose X is a text column names its levels. A busy sign shows while a page opens (#1565).

**Figures and plots**

- **Axes, titles and legends** (#1473, #1479, #1497, #1500, #1502, #1512, #1519, #1525, #1547, #1591)
  - The axis popup gets Line & ticks and Labels tabs: axis line, tick direction, length and width, opposite side, grid look, tick label look and angle, special ticks. Every axis title and the plot title has its own font, colour, angle and place, and a selected part of it can take its own colour, size, font or underline (also in notes, the plot title and a legend row: #1507, #1558).
  - A table of breaks per axis with gap, share and own step, and a broken X axis. Probit and Logit axes, thousands, percent and pattern tick formats, Offset reciprocal, a Category axis on X and Y with tick labels from a column, date and time axes on Y, Y2 and further axes.
  - The second (top) X axis gets its own step, decimals and colour, and curves can be drawn against it.
  - One popup for the legend's box, text and rows; a second legend with rows of its own (#1493, #1508).
- **Curves** (#1468, #1485, #1489, #1496, #1501, #1505, #1510, #1511, #1514, #1518, #1521, #1526, #1529, #1538, #1576, #1578)
  - A curve's Line tab holds connect kinds (spline, monotone, B-spline, steps and more), transparency, dashes and double lines. Fill baselines, 100 % stacks, bars side by side, values on bars with their number format, place and look, a look for drop lines, labels per curve.
  - Origin's symbol shapes, a symbol's edge, inside (dot, plus, cross, halves) and text looks, and jitter. Vector plots from columns (XYXY and XYAM). An offset and factor per curve, stacked curves, a fill under waterfall and stacked curves.
  - Rows per curve: from row, to row, every n-th row, with lines joined across left-out rows. Colour, dash and symbol lists, colour and size by column with a fixed range, formatting of one point. Row number as X. A tick hides the rows the filter drops (#1513).
  - Icon dropdowns for symbol, dash, fill pattern and arrowhead; size and width boxes take a typed number or a pick from common values.
- **Notes, shapes and reference lines** (#1474, #1488, #1498, #1470)
  - One popup formats notes, shapes, reference lines and shaded regions. Lines take heads of another shape at both ends, reference lines can stand on the second Y axis, and polyline, polygon, curve and freehand shapes join the drawing tools.
- **More kinds of plot** (#1475, #1478, #1486, #1491, #1515, #1522, #1527, #1543)
  - A Colour map popup with 12 palettes, your own colours, colour bar look, and contour kinds, levels, lines and labels; maps from a worksheet range and true-colour pictures.
  - A Pie popup (slice colours, pull-out, labels). Polar options (direction, zero, spoke step, radius range, grid, curve styles, angles in radians). A radar chart and Smith charts for reflection and impedance data.
- **Looks of bars and areas** (#1470, #1485): fills, patterns and borders by hand.

**Statistics pages**

- **Axes and drawing** (#1484, #1490, #1509, #1546, #1516, #1563): statistics plots obey the page's axis settings on screen and in the export, with log axes, typed ranges and the same ticks in both. Notes, shapes and the other drawing tools stand over a statistics plot. Significance brackets can be placed by hand between two groups, and letters stand over their bars.
- **Looks** (#1464, #1476, #1523, #1532, #1534, #1541, #1555): box plots take a quartile and a whisker rule and a look for boxes, marks and points, connect lines and a distribution curve; violin, strip and paired plots get looks of their own; significance marks, the Q-Q statistics box and box percentiles have a look; histograms take fixed bins, heights, a cumulative line and more fitted curves; two-tier labels with group brackets, a CI level, bar width, density margins and a group table.

**Worksheets and projects**

- **Columns and cells** (#1471, #1487, #1520, #1533, #1536, #1545, #1539, #1480)
  - Mask cells, hide and freeze rows, column widths, formats and comments, Group and Subject designations. Date, time, month and weekday columns, and column types and missing-value codes. Complex number columns that combine and split. Fill, font colour, bold, italic and alignment for cells, columns and rows. Level order for any category, and merged cells.
  - Label rows under the column names (Long name, Units, F(x), Comments, parameters, Sparkline), shown, hidden and ordered per sheet, and a short name per column and per workbook.
- **Formulas and filter** (#1530, #1548, #1540): a data column can keep its formula and recalculate; typing `=` in a cell starts a formula (`=A1*2+sum(B1:B10)`, other sheets included) with errors that name their origin. The sheet filter bar and the Data filter window become one saved filter with conditions per column.
- **Graph in a sheet** (#1560): Insert > Graph into sheet places a graph over a block of cells.
- **Project notes and reports** (#1472, #1550): notes, a results log and project comments in the Library; Curve fit > Report sheet writes the report as a worksheet that says when its fit is out of date. Dates read the same on screen and in the exported file (#1552).

### Changed

- **Text and fonts** (#1466, #1588, #1590): the default axis text is larger on every plot kind and fitted to the plot's width. The interface uses Inter, bundled, with tabular digits and mono kept for code; figures use one bundled face, Arimo, on screen and in export, in place of DejaVu Sans.
- **Screen and export draw the same picture** (#1496, #1554, #1581): curves are painted in the order the screen does; six deliberate differences (for example the right Y title direction and weight of axis titles) are made equal.
- **Popups** (#1575, #1577): every popup with sections has one underlined tab row, and its footer stays in view.
- **Origin pages and colours** (#1481, #1458): grey and pale curves keep the colour they were given on the light canvas. Origin number columns are listed in the author's order.
- **Faster start** (#1463, #1495, #1551): less JavaScript is loaded at start.

### Fixed

- **Typing** (#1503): decimals and negative numbers can be typed key by key in every number field (`1.5` no longer becomes `15`).
- **Export** (#1561, #1562, #1566, #1571, #1573, #1579, #1585)
  - A symbol on the frame is drawn whole, long titles wrap and exported text stays whole and clear of other text, 3-D, polar and radar text stays clear, Y axes of split and greyed exports are titled as the window does, crossed imported notes get a paper halo, legend swatches align with the canvas, and a colour bar gets its label.
- **Statistics plots** (#1570, #1580, #1586, #1587, #1592): significance stars and letters clear caps, brackets, frames and legends, the Axis popup shows an imported page's own ranges and titles, values are written on bars (turned when wider than the bar), error bars stay seen on a bar of their own ink in the dark theme.
- **Plots on screen** (#1553, #1557, #1567, #1582, #1589, #1593)
  - Long titles wrap and automatic labels keep clear of each other; a multi-panel page opened first draws its dashed curves; notes and titles stay inside small imported panels; Origin date ticks start at the axis start; page labels stand clear of frame edges and axis titles; legend swatches and covered ticks are fixed.
- **Small windows** (#1584, #1593): a docked tool window no longer squeezes the plot to about 210 px, toasts stay off popups, and "Tile all" with a page open leaves the page room.
- **Large pages** (#1569): a page with over a million point markers settles in seconds instead of minutes, and its export no longer writes a file nobody can open.

## [0.46.0] - 2026-12-03

This is the final 0.46.0 release. It also contains everything described in the sections 0.46.0-rc1, 0.46.0-rc2 and 0.46.0-rc3 below, which users of the last stable release (v0.45.0) never saw: the window layout as the default and a welcome screen at start; many more of Origin's fit functions, clustering, wavelets and power analysis; new statistical plots (CDF, marginal, ridgeline, half violin, paired, Pareto, Q-Q and more); a subset range for Curve Fit and every analysis tool, named ranges and per-panel row windows; one popup that edits each axis, curve and legend; a much wider read of Origin `.opju` projects, including fit sessions; and a desktop installer that carries the analysis extras. Two changes alter what an update shows at first start or in old numbers: the window layout is now the default, and kurtosis is the bias-corrected excess kurtosis everywhere.

Since rc3 this release covers PRs #1368-#1443, almost all of them about Origin import: pages of several panels (histogram strips and insets, readable in small windows and in exports, panel labels, page sizes), box and violin pages with their group names, legend, significance stars and brackets, notes and legends drawn where Origin puts them, lines, arrows and shapes drawn on a page, dashed lines, open markers and smooth curves, heat map pages, reversed axes, hidden titles, and one Library row per Origin page. It also lets Time series and Fit model results replace themselves, reopens a Map analysis result on its saved polygon, and fixes several stale or wrong results found after rc3. Two fixes matter to everyone: the Delete key no longer removes a dataset while a note or shape is selected on the plot, and worksheet labels of Origin files are no longer lost when they hold three equal characters in a row.

**Workspace files.** v0.45.0 reads and writes `.dwk` versions up to 8. This build reads and writes up to version 10, exactly like v0.46.0-rc3: the version 10 step was closed after rc3 and nothing in this release opens version 11. A workspace is written as version 10 or 9 only when it uses a feature that needs it (for example ternary figures, the new statistical-plot options, plot row windows, cell notes, named ranges, a recorded subset range, picked rows in a recorded range, an X window on a Time series or Fit model result, the Pareto and Q-Q options); any other workspace is still written as an older version. v0.45.0 refuses a version 9 or 10 file as unsupported rather than silently losing those features. A file that needs neither still opens in v0.45.0, which silently drops display details it does not know, among them each window's saved Origin page layout (those windows reopen on the per-channel stack of their first sheet) and the corner placement of imported notes (they reopen as a dot with a label). v0.46.0-rc3 opens every file this build saves and refuses none. It drops, without a message and without changing any value or the rows used, only display details new in this release: an Origin Stat page's axis titles and Y range, the Pareto bar and line colours, the ridgeline value window, extension, opacity and outline, a box page's group names, colour legend, stars, brackets and X-column box, imported notes' corner placement, panel labels and a heat map page's axes and colours (the page then opens as before, plainer), the flag that keeps a layer parked off its page out of the panels, and a signal recipe's moved row range (it replays its recorded rows). Histogram strips drawn from Origin's bins open in rc3 as ordinary series of the raw values.

### Added

**Origin import**

- **Pages of several panels** (#1389, #1391, #1394, #1401, #1409, #1416, #1419, #1424, #1425, #1427, #1430)
  - A strip of histograms on a multi-layer page opens as bars drawn from Origin's own bin edges, in count, probability or density, cut at the panel's own axis. Small histograms placed inside a larger panel (insets) open in their place on top of it. On the large test project 225 of 252 histogram curves now draw (208 before the last step); layers whose bins the file does not prove stay out, each with its reason.
  - A layer that mixes histogram bars with a cumulative-percent step line draws its bars; the line is left out with a reason, because it needs a second axis.
  - Strips are readable: each panel's plot area is laid on the frame Origin saved, so short strips no longer collapse to a few pixels, and the page can be exported as one figure even when its size was never decoded.
  - In a small window or a default-size export the whole page is redrawn at one smaller scale, down to a readable floor: tick labels, titles and markers shrink together, a title that is too long is shortened, tick labels that touch are thinned, and a shared x axis prints once. The legend in a page export scales with the page.
  - Every graph page's size is now read, so "Export page" opens for pages that refused it before. "Export figure" keeps what the screen shows and uses the true page only when you set a page size or no frame is trusted. Wide pages export with at least 1.8 in of height per plot (up to 12 x 10 in); a size you type is never changed.
  - A layer a scientist dragged off its page is no longer drawn as a panel; it stays in the Library as its own row. A layer partly off the page is cut at the page edge, as in Origin. A multi-panel page whose size still cannot be read says why "Export page" is refused and points to "Export figure".
  - "Export page" and "Export figure" draw a page of several panels at Origin's sizes: markers, lines, notes, titles and legend keep their size relative to the page at any size you choose, and the dialog opens at the page's true size. Type the width alone and the height follows. Text that comes out under 5 pt is announced. A size you change yourself is drawn as typed. Single-panel pages and `.opj` files do not have this yet (#1440).
  - Pages whose curves plot only some rows of a column, or have no X column, open: against Origin's row numbers 1 to n, or against start + step when the column has a sampling interval (#1441). When one row range cannot serve every curve of a panel, the page says so and leaves them out.
  - Panel labels such as "a", "b" and "(c)" are drawn beside their panels on screen and in both exports. You can select, move, edit and delete one (one undo step each), and it is saved with the project.
- **Box, violin and bar pages** (#1399, #1403, #1417, #1431, #1434, #1439)
  - A box page shows Origin's group names (for example five clips of three boxes instead of fifteen boxes named B to P), their repeating colours and merged group labels, with the `n=` captions thinned so none touch.
  - The colour legend, the significance stars and the brackets over them are drawn on screen and in "Export figure". A star or bracket is drawn only while the plot still shows the columns it was written for; otherwise a short notice says why. You can hide or delete them (one undo step). The 286 stars of the test project were all judged equal to Origin's own text boxes.
  - Boxes stand at Origin's spacing inside a group, but only on a page whose own brackets prove it; any other plot keeps even slots.
  - A box page that plots the sheet's X column, or a Z column, as a box now draws it.
  - Axis titles and the Y range saved on the page are shown instead of the generic labels, for box, violin, strip, half violin, paired, histogram, ridgeline and bar pages. A title of several lines is joined into one.
  - Exported outliers and points are drawn at the same small size as on screen.
- **Ridgeline, Pareto and other Stat pages** (#1386, #1412, #1414)
  - A ridgeline page opens with Origin's fills, overlap, legend and x title, and with the value window saved on the page. A hidden legend on a ridgeline, marginal or Q-Q page stays hidden.
  - Ridgeline plots in the Stat workshop get an optional value window, density extension, fill opacity and outline (all off by default, refused with a reason beside the field when out of range).
  - Pareto bar and line colours can be chosen and are read from imported Pareto pages. Crowded category labels on every categorical Stat axis are thinned instead of overlapping, and the axis title says "1 in k labels shown".
- **Notes, legends and titles** (#1383, #1407, #1410, #1420, #1424, #1427, #1436)
  - Files saved by Origin 2026b keep axis titles, legend captions and text boxes in a form the importer did not read; they now open with their axis titles, legend captions and notes, and a hidden object stays hidden.
  - Legends and notes are drawn where Origin puts them: attached to the layer, to the page (inside a layer's frame) or to the data, with a top-left, top-centre or bottom-centre anchor. A note is drawn in its own colour and size (#1440).
  - Origin's maths titles (`\q(B_\text{E})` style: sub- and superscripts, `\text`, Greek letters, `\log` and similar) read as text instead of losing their formatting; any other macro is left as it was.
  - A legend that names its own layer's curves (`\l(1.1)`) now shows them.
- **Lines, arrows and shapes drawn on a page** (#1433): lines, arrows, rectangles and ellipses open at the place Origin put them, in its direction and style, as editable shapes (select, edit, delete, one undo step per apply), in single plots, double-Y plots, every panel and both exports.
- **Curve looks** (#1432, #1435, #1438)
  - Dashed and dotted lines open dashed and dotted; open (hollow) markers open open; marker opacity is read; a line + symbol curve whose line and symbol colours differ draws each in its own colour.
  - A curve joined by Origin's cubic spline opens smooth, on screen and in both exports; markers stay on the data points.
- **Column, area and step plots** (#1384, #1385)
  - A floating column plot of two or more plots draws its bars from one plot's Y to the next, on a one-layer upright page with uniform ascending X.
  - A line with Origin's centred step opens as a centred step (symbols draw on the steps for line + symbol plots), and a single stacked bar opens as a plain horizontal bar.
- **Heat map and contour map pages** (#1428): an Origin heat map page opens as ONE window, the map, with Origin's axis ends and direction, tick steps, axis titles, colour-bar title, notes and its own colour scale; cells are drawn as cells. The tools (readout, box, polygon, slice, labels, scale bar, contour lines) follow the page's frame, so a reversed Y is never mirrored. "Export map" draws the same page. A contour page keeps its contours and gains its titles and notes. A colour scale the file does not hold is not guessed (the app's colours stay, and the page says so).
- **Left out on purpose or not yet drawn** (#1384, #1385, #1386, #1409, #1431, #1433, #1434, #1435, #1436, #1438, #1439)
  - Waterfall plots (the offsets are decoded, but Origin draws a 3-D box the app does not); stacked curves with a per-curve Y offset such as the XRD stack (the offset is read and the page says it is not drawn); floating-bar fill colours, horizontal floating bars and XYAM vectors; arrowhead length, angle and open or closed (read, not drawn).
  - Smooth curves other than the cubic spline (the other kinds draw straight); dash-dot patterns draw dashed; a custom dash list draws solid.
  - Origin's box colours, mean marker and whether outliers show; a bracket's middle tick.
  - Notes anchored at other corners, rotated notes, notes that hang over the frame, objects in the page margin, double and curved arrows, drawn shapes on box pages and on the upper layer of a double-Y page.
  - A cumulative-percent line over histogram bars, Origin's violin tick labels from a text column, and mixed pages whose sheets are not proven. About 80 of 1,831 public pages still open nothing, and a column whose short name ends in a dot is not imported (curves that need it are left out with that reason).

**Results and reopening**

- **Reopen a Map analysis result** (#1374, #1396): a peaks or ROI-volume result has "Open in Map analysis" in the result workspace and the Library menu. A volume result over a drawn polygon reopens with exactly its recorded vertices ("Region: polygon of N vertices"), with Replace as the default so Apply re-runs on the same pixels. If the map in front has other channel names, axes or grid, the tool opens without the settings and says why. A result run with typed bounds and no column picks now records the columns the backend chose, so it reopens too.
- **Time series and Fit model can replace their output** (#1397, #1404): "Open in tool" on a Time series output or a Fit model "Save as worksheet" output offers Replace or Add as a new output, with the button label following your choice. A replaced output keeps its X window, and the Fit model "Save columns" options come back when the output is reopened.

### Changed

- **Replaying a saved X-window result** (#1372, #1373): "Go to source rows" and "Open in tool" refuse only when the window's own rows changed. An edit outside the window, an exclusion or a Data Filter change no longer refuses, and the Library's "Out of date" badge and menu follow the same rule as the result panel, so the two cannot disagree. Results saved without the record keep the old whole-view rule.
- **The Stat Export button opens File > Export** (#1402): the same dialog as Plot > Export figure, in place of an inline format list. The dialog's resolution defaults to 300, so a PNG at the defaults has more pixels than before; typing 200 gives the old PNG.
- **Imported Origin notes are plain text boxes at their corner** (#1420): no dot, the lines kept, positioned by the text's top-left corner. Notes you add and peak or point labels keep the dot.
- **One Library row per Origin page** (#1413, #1423): a page of two or more layers is one row named for the Origin window, with "N layers" and a caret that lists the layers; Details and Tiles do the same (one tile with Origin's saved picture), and "figures: N" counts pages. Single-layer pages are unchanged.
- **A row edit marks a saved fit out of date only when something it read changed** (#1418): an edit of another row or column, an insert or delete elsewhere, or excluding a row outside the fit leaves the fit Current. Any doubt keeps the mark.
- **Delete acts on what you selected** (#1443): a note or shape selected on the plot is deleted, with one undo step. With a curve, the legend or an axis selected nothing is removed and the status line says so. The Delete key and Edit > Delete follow the same rule, and the Library's datasets are removed only when you last worked in the Library or nothing is selected on the plot.
- **Applying an Origin page again keeps your own notes, shades, lines and reference lines** (#1443) when the window already shows that page. Over another page or plot they are cleared with the old plot; Undo brings them back.
- **Development tools updated** (#1368, #1378-#1380): npm packages cross-spawn, minimatch, ws and cookie.

### Fixed

- **Lost labels and data**
  - Columns of `.opju` files lost their long name, unit and comment when one of them held three equal characters in a row ("2000", "III", "mu = 0.000"): over the public test files 354 long names, 151 units and 40 comments are back, and a comment keeps all its lines (#1442).
  - The Delete key removed the whole dataset while a note or a shape was selected on the plot (#1443).
- **Wrong or stale results**
  - Compare datasets shows each fit's own warnings, and a fit that hit its iteration limit withholds the verdict and F-test instead of reporting a confident one (#1375).
  - A Peaks result's recorded inputs follow a row insert or delete (#1375). A signal-transform recipe saved on rows 11 to 40 keeps reading those same rows after rows are inserted above them; before, it silently read the new rows 11 to 40 (#1411).
  - Undo and redo of a row edit now put the Library's out-of-date mark back as it was (#1398).
  - A Curve Fit curve that clears after a row edit says why, and Undo draws it again; the same for a large fit's display curve (#1375, #1398).
  - Q-Q R-squared on a sample with no spread is blank with the reason "no spread", not NaN or 0 (#1400).
- **Plots**
  - Bars, stacked bars, steps and histograms vanished after a zoom on an unsorted x column, and the cursor readout and dots sat on the wrong row; both now follow the data (#1422). A window opened for an Origin page took that page's name for a typed title and kept it over the next page; it now follows what it shows (#1422).
  - A marker whose point lies outside the axis range was painted over the frame, ticks and labels (#1426). An exported centred step line lost its last half step, and on a log x axis the screen jumped at the wrong midpoint (#1426).
  - A double-click on a line between two markers reset the view; it now opens Plot details, as on a marker (#1443). A drawn shape whose fill is none or transparent could export solid black (#1443).
  - The Insert tools (arrow, line, text box and others) armed on pages they cannot draw on, and the drag then zoomed; they now refuse with the reason (#1443).
- **Stat plots** (#1376, #1400)
  - Comparison brackets on a box page with a fixed value range were drawn out of view; the axis now grows to fit them while they are on (#1443).
  - A marginal export said nothing about points below the bin start; it now carries the note, and a faceted marginal lists the facets with counts. The last marginal bin is drawn whole, on screen and in export.
  - A Pareto export centres its table cells and no longer clips the cumulative line's end markers. The Q-Q reference line stops at the data's range on screen as it did in export.
  - A faceted ridgeline draws one legend and one centred x title. A refusal reason clears when focus leaves the field. The marginal bin-rule label says which axis a width applies to.
  - Marginal and ridgeline exports are named from the plot kind and the column names, and a ridgeline name keeps the unit.
- **Origin import**
  - 26 layers that Origin draws with a reversed axis were mirrored (for example a State of charge axis running 100 to 0, an NMR ppm axis 13 to 3); they now run as Origin draws them and stay reversed through zoom, wheel, pan, Back, Autoscale and Reset (#1420). A stat page with a reversed axis says it draws forward.
  - Curves Origin draws as thin lines opened as thick bands of symbols, and some drew in the wrong colour (#1432). Two layers whose frames do not coincide were forced into one panel with a right axis; they now open as separate panels (#1406).
  - An axis title Origin hides was drawn as a column-name label, and a multi-line title was refused whole (#1415, #1417). Titles with maths such as `\q(B_\text{E})` read "B_text{E}" (#1410).
  - A heat map page opened as a zigzag line beside a map window (#1428). A violin page that plots a text column opened as a line plot of the other columns (#1399). A ridgeline page silently lost its second ridge in five variants (#1386).
  - Notes imported from the flat text of a file listed junk lines (axis object names, identifiers) that Origin does not draw; they are gone (#1407, #1410). A wrong-place class of notes (page and data notes read as layer positions, rotated notes) is now listed instead of drawn (#1424).
  - A quick double-click in the Library opened a source workbook instead of the page; a Library page that cannot open now sets the status line and a message instead of leaving the previous plot looking like it (#1413, #1430). Details and Tiles were unusable on a big project: the view switch was 2 px high, the Details columns 31 px wide, and a badge covered each tile's picture (#1423).
  - A multi-panel export printed the shared x numbers of upper panels, drew markers several times larger than on screen, and drew box outliers as blobs (#1416, #1419, #1434).

## [0.46.0-rc3] - 2026-12-01

This release covers PRs #1323-#1367: more Origin pages read on import (half violin, paired, ternary contour, marginal histogram, ridgeline, Q-Q and Pareto), new Pareto, Q-Q, marginal and ridgeline options on the Stat plots, ranges that follow row edits and can be dragged on the plot, an X window for Time series and Fit model results, each window's Origin page saved with the workspace, and hold control for global fits. It also fixes a run of wrong values and stale results found by acceptance passes 23-28.

**Workspace files.** v0.46.0-rc2 reads and writes `.dwk` version 9. This build writes version 10, but only when the workspace uses a feature that needs it: picked rows in a recorded range, a saved box on a plain map, a Time series or Fit model result that read an X window, the marginal bin width, the ridgeline colours, legend and x title, the Q-Q options, or the Pareto mode and its options. Any other workspace is still written as version 9. rc2 refuses a version 10 file as too new rather than silently losing those features. Each window's saved Origin page layout is the one exception: rc2 opens such a file and drops the saved page layouts, so those windows reopen on the per-channel stack of their first sheet.

### Added

**Origin import**

- **More Stat plots read from `.opju` files** (#1323, #1332, #1334, #1347, #1350, #1353, #1354, #1357, #1361)
  - Half violin and paired (before and after) pages open as the matching Stat plot. A paired page needs exactly two columns.
  - Scatter with marginal histograms opens as a marginal plot, with Origin's bin widths and axis titles when the file proves them.
  - Ridgeline pages open as a ridgeline, one ridge per plotted column. CDF pages carry their plot and axis titles, and a CDF page with its legend hidden stays hidden.
  - Normal Q-Q pages open as a Q-Q plot with Origin's reference line, confidence band, level and plot title.
  - Pareto pages open as a Pareto chart, with the plot title, the right axis title and the table when the file proves them.
- **Ternary contour maps** (#1324): a ternary map (contour) opens the Ternary workshop on the three composition columns, coloured by the value column and drawn as filled contour. Any other shape stays left out.
- **Left out on purpose** (#1323, #1324, #1334, #1354): the lollipop and the stacked histogram, because the file does not prove the figure and a mapping would draw a picture Origin does not; the split violin, which Origin draws as a full violin per column so no split is recorded; and the polar map, which keeps importing as an exact matrix heatmap because its radius is not a pole figure.

**Stat plots**

- **Pareto mode** (#1349, #1352, #1356, #1357): pick a category column and count its rows or sum a value column. Bars are sorted descending with a cumulative-percent line on a right axis and an optional Count / Percent / Cum % table. An opt-in cut-off reference (default 80 %) and a right axis title are available. Export to PDF, SVG and PNG draws the same chart, and the Stat Export button has a format choice.
- **Q-Q options** (#1353, #1361, #1363): put the theoretical quantiles or the sample on X; draw the least-squares, quartile or mean-and-SD line; add a confidence band at a chosen level, by order statistics or by normal theory.
- **Marginal bin width and ridgeline styling** (#1350, #1364): a fixed bin width and start for each marginal strip (points below a start are counted and reported), and per-ridge colours, a legend and an x title on ridgelines. Option fields refuse out-of-range values and say why.
- **Text category columns may have blanks** (#1354, #1363): a text column shorter than the sheet is offered as a category, facet or significance group; rows with no category are left out and counted.
- **Category insets** (#1326, #1338): box, violin and bar insets can window a run of whole categories, and the Stat toolbar has an inset button.

**Ranges**

- **Drag a range's edge on the plot** (#1341, #1342): the focused tool's X range lines can be grabbed and moved, with the same checks as typing, a status line saying what moved and an "Undo edge move" button.
- **Subset range in more tools** (#1329, #1343): Fit Y by X, Fit model, Variability, Tabulate and Time series get the shared range section. Fit model can take an X range on one chosen continuous predictor.
- **Saved results record the rows they read** (#1328, #1337, #1343): picked rows are kept, a Time series or Fit model result read over an X window can be saved and reopened, and Curve Fit reopens on its saved picked rows.
- **X-window outputs as worksheets** (#1366, #1367): Time series "Add as worksheet" and Fit model "Save as worksheet" now work under an X window, and "Open in Time series" and "Open in Fit model" reopen the tool on the recorded window.

**Windows and workspaces**

- **Each window's Origin page is kept and saved** (#1336, #1344): a window showing a multi-layer Origin graph keeps its page across focus switches and across save and open. A page that cannot come back leaves the window on its stack and says why.
- **Plain-map box and polygon** (#1340): a box drawn on a plain map can be saved under ROI cuts > Saved ROIs, and a drawn polygon is recorded in a captured selection with every vertex.
- **Library figure counts** (#1339): a collapsed folder or workbook row holding Origin graph pages shows a "figures: N" button that opens the rows down to the pages.

**Fitting and analysis**

- **Hold control in global fits** (#1346, #1351): a Hold column in the shared parameter table, a refusal when a free parameter has min equal to max, and a "did not converge" message that gives the optimizer's reason and the parameters that ended on a bound.
- **Wavelet denoise** (#1327): the threshold rule list offers `sqtwolog` (Origin's rule, needs the origin-periodic edge extension).

### Changed

- **Legends follow the legend setting** (#1326): the split histogram, split violin, paired and lollipop legends draw only while the plot's legend is on, on screen and in export.
- **Row edits keep ranges and saved fits in step** (#1328, #1331, #1348): inserting or deleting rows shifts every tool's range, including parked tools, saved fits and saved results. Undo and redo restore the ranges, and a drawn Curve Fit curve stays drawn across a row edit.
- **Savitzky-Golay windows longer than the data are refused** (#1333), in smoothing, macros, SIMS and hysteresis pre-smoothing.
- **Corrections half-window** (#1352): the field is labelled "Half-window" and shows its full window beside it.
- **Development tools updated** (#1358-#1360): the CodeQL action, frontend npm minor and patch updates, httpx 0.29 and platformdirs.

### Fixed

- **Wrong or stale results**
  - A saved Peaks result stays fresh across a row edit outside its rows (#1348).
  - Compare datasets withholds its verdict when a fit did not converge, instead of reporting p = 1 (#1348).
  - A held shared parameter whose typed starts differ between datasets is refused instead of holding their mean (#1351).
  - "Ended on a bound" is judged on the parameter's own scale (#1351).
  - Q-Q R-squared is that of the line drawn, a Q-Q band on a constant sample is refused, and a Pareto total past the float limit is refused (#1363).
- **Fits:** the InvsPoly start search is faster with identical fits, for example 24.6 s to 5.0 s on one smooth shape (#1335) and about 1.8 times faster again per start (#1365). A global fit mixing registry and equation models also tries the catalogue start (#1325).
- **Formulas:** a space before the bracket in `fit (...)` no longer skips the fit-reference refusal (#1333), and a `fit()` call in an untaken branch is refused (#1327).
- **Windows:** an Origin graph window lost its panels when another window took focus, and opening it again made a second window (#1336, #1342).
- **Stat:** the Pareto export no longer fails under the theme's colours, and "Sum of" no longer lists text columns (#1352); an inset window stays with its Stat kind (#1338, #1342); a saved view whose Y column no longer exists says so instead of drawing nothing, and a stale Y key no longer crashes the plot (#1361, #1364).
- **Origin import:** a Pareto page opens from the Library instead of doing nothing on double-click (#1356), and a ridgeline page no longer imports with every curve left out (#1334).

## [0.46.0-rc2] - 2026-11-30

This release covers PRs #1160-#1321: a subset range for Curve Fit and every analysis family, per-panel row windows, preset bars on every tool, more Origin plot types and fit sessions read on import, categorical colour and levels and a magnifier inset on statistics plots, interactions on turned plots, and a desktop installer that now carries the analysis extras. It also fixes several wrong values found by acceptance passes 8-22.

**Workspace files.** This build reads and writes `.dwk` version 9; v0.45.0 reads up to version 8. A workspace saved here with the new features (a subset range or recorded fit range, per-panel row windows, named ranges, the new statistical-plot options and similar fields) needs this version or later. v0.45.0 reports such a file as too new instead of silently dropping the fields.

### Added

**Subset range and row windows**

- **A subset range for Curve Fit and every analysis family** (#1292, #1301-#1305, #1314)
  - Curve Fit gets a collapsed "Fit range" section whose header always states the range ("Fit range: all data", "X 2.5 - 7 (dragged)", "rows 20 - 85"). Choose X values or source worksheet rows, drag on the plot, or press a button for the visible range, the live-fit band, the integration region or selected rows. Nothing is applied on its own.
  - Every fit mode reads it: library, own equation, global (one shared range, with optional per-series ranges), batch and by-factor fits. "Extend the curve across all the data" draws the fitted curve beyond the range.
  - The same shared section is in Peaks, the Peak analyzer, Baseline, Curve measurements, Hysteresis, optical gap, SIMS region, the signal transforms, Resample and the statistics tools. Each tool keeps its own range, starts on the whole data when opened, and shows its edge lines only while it has focus. New columns are filled on the range's rows and left blank elsewhere.
  - Saved results record the range, and "Edit / Re-fit" reopens the tool on it.
- **Per-panel row windows** (#1289, #1298, #1207, #1174, #1224, #1247)
  - On a page of panels from different sheets, double-click a panel to give it its own row window; a chip on each windowed panel shows it. Screen and "Export page" use the same rows.
  - Row windows also apply to polar, statistics, stack, overlay, facet, break, spatial, ternary and field plots. Rows can be selected on other sheets' panels, and a panel window can follow a named range.
- **Named ranges** (#1164, #1172, #1175, #1195, #1222)
  - A name box, a named-range manager, `rng()` references in formulas and a multi-line cell-note editor. Saved figures can follow a named range, results go out of date when it changes, and Restore re-reads it.
- **Preset bars on every tool** (#1160, #1169, #1170, #1176, #1181, #1184, #1191)
  - Peaks, baseline, multivariate, variability, tabulate, distribution, statistical tests, outliers, signal, time series, hysteresis, map operations, DOE, film thickness, simulations and the remaining tools get the same preset bar as Curve Fit. Presets can be exported, imported and found in the recipe library.

**Origin import**

- **More plot types and fit sessions** (#1285, #1318)
  - Stacked area, horizontal stacked bar, multi-column histogram and the vertical step line now import as the matching gallery plots. Split and half violin pages are left out rather than imported as a plain violin.
  - An imported `.opju` names the function of each fit saved in it, lists it on the Origin provenance card, and can reopen it in Curve Fit with its start values.

**Statistics plots**

- **Categorical colour and size, one colour per level** (#1290, #1297, #1266)
  - A text column chosen for colour or size on a marginal, box, violin or other statistics plot is treated as categories. A level keeps the same colour in every facet panel, even where it is absent. Results name text-group levels, and facet or recipe by a text column works.
- **Stat inset** (#1319): a magnifier inset on box, violin, histogram and bar plots. The toolbar's inset button turns it on; drag and resize it, and export matches the screen. Other plot types, facet grids and broken axes say why they are refused.
- **More statistics plot options** (#1183, #1201, #1223, #1231, #1235, #1251, #1260, #1269, #1279, #1310)
  - Violin mean and rain marks, paired direction and tolerance, dot chart, 100% and group-split stacks, significance marks from a post-hoc result or worksheet p-values, marginal plot per facet level, lollipop caps, ridgeline shared and per-ridge scale, y-axis breaks on violin, paired and lollipop plots, and fonts on flat statistics figures.

**Installer**

- **Analysis extras in the desktop installer** (#1309): the installer now includes the stats (GLM, survival, ARIMA/ADF), wavelets, bumps and office (Word and PowerPoint reports) extras, so none needs a pip command. The sidecar grows by about 27 MB, and a smoke test exercises each extra before release. If an extra is missing, the message now says "reinstall or update the desktop app" in the installed app.

**Plots and figures**

- **One popup edits each axis, curve and legend** (#1187-#1189, #1194, #1243)
  - Double-click opens the popup with Apply, OK and Cancel and a single undo step. The axis popup gains a title, Y2 following Y and X date modes; plot details is the whole curve editor. An outside click asks before discarding edits.
- **Turned plots** (#1225, #1262, #1265, #1278, #1286): box, lasso and pick, pan, measure, statistics, integrate, FWHM, live fit, wheel zoom, reference-line drag, fit markers, annotation drag, drawing, an object menu and page objects now work on turned plots.
- **Axis breaks** (#1236, #1281, #1288): row styles, colour, size and grey rows, the x-break legend and title, and a cut note on more plots.
- **Plot setup role grid and plot list** (#1182): designated-X plotting and a plot list.
- **Maps** (#1177, #1197, #1215, #1270, #1277, #1296): scale bar and angle arc; draw, edit, move, save and export polygon ROIs; per-pixel fit through a map stack, with weighted fits, equation models, saved equations and paired error maps.
- **Formats, fonts and gallery** (#1211, #1212, #1242, #1272, #1276): paste format by parts, themes by category, fonts on every layout, a freeze date, and the gallery grouped by family.
- **Learning aids** (#1218): a hint log, a sample gallery and a tip of the day.

**Fitting and analysis**

- **Standard-curve fit** (#1180) and **a model per dataset in global fit** with shared parameters (#1208).
- **Model ranking by category** with BIC, adjusted R-squared and convergence (#1193).
- **Equation systems, constrained minimisation and correlation options** in Math extras (#1192).
- **Seasonal Mann-Kendall, ANOVA effect sizes and binomial detectable effect** (#1161); **clustering** with given centres, two distances, variable clustering and a result book (#1200); **Origin's wavelet conventions** and 2-D map wavelets (#1199); **rise time on IEEE 181 state levels** (#1232).

**Worksheet and formulas**

- **Show formulas, column list, sheet protection, pivot and insert into similar sheets** (#1206, #1219).
- **New functions:** `savgol` (boundary modes and fill), `movmax`, `movmin`, `cummax`, `cummin`, `cumprod`, `percfilt`, FFT filters and `lowess` (#1209, #1246, #1259). Exported scripts carry complex formulas, propagated sigma, `fit()` and `fitval()` columns (#1190, #1271, #1308), and Argand and Nyquist are commands (#1202).
- **Writers:** SQLite, XML, NetCDF and worksheet PDF (#1180).

### Changed

- **Baseline always leaves excluded rows out** (#1305). Estimate reads only the chosen, non-excluded rows, and the baseline and the subtracted column are blank outside a chosen range.
- **Zoom no longer sets Curve Fit's range** (#1292). A fresh Curve Fit starts on all the data, and the range is only what you choose.
- **Kurtosis is now the bias-corrected excess kurtosis (G2) everywhere** (#1312, #1316). Descriptive statistics and the residual diagnostics of fits now agree with Excel `KURT`, Origin and `scipy.stats.kurtosis(bias=False)`, so reported values change (for example -0.28 becomes -0.18 on the acceptance sample).
- **Text-cell edits mark results out of date** (#1238, #1249, #1257): fits and outputs that depend on a text column go stale on any edit of it.
- **Statistics pickers offer CSV text columns** for group-by, split, tests and facet (#1237, #1248, #1263).
- **Formula argument errors are refused the same way everywhere** (#1271, #1280, #1283): constant argument errors, text and date arguments, and a constant non-leap 29 February.
- **Map tools act on the focused map window** in the window layout (#1253).

### Fixed

- **Excess kurtosis was wrong** (#1312, #1316): it used the sample standard deviation where the bias-corrected formula needs the population variance. See Changed.
- **Dhyperbl and other fits** (#1275, #1284, #1313, #1294): both poles of Dhyperbl are now found, InvsPoly starts away from its pole (its automatic start dropped from 14 s to 0.3 s on the acceptance data, #1320), ExpAssoc2 keeps signed time constants, and a stalled typed start is flagged instead of reported as a good fit.
- **Reopen on recorded rows** (#1320, #1165): "Edit / rerun" on a saved Fit Y by X, Variability, Fit Model or Time series result said it reopened on the recorded rows but used the live ones.
- **The Bar legend was never drawn on screen** (#1320) although export always drew one. Both now show it with more than one series.
- **Curve Fit reads the range it states** (#1300, #1287): untyped starts replay per sheet, a typed start is honoured, and compare warnings and the apply preflight are correct.
- **Other wrong values and wording found by acceptance passes 8-22** (#1162, #1178, #1185, #1205, #1220, #1227, #1234, #1240, #1252, #1261, #1268, #1299): tail p-values, review rows, field and variability defaults, p-value text columns, named-range fit, legend corners and double-click, date ticks, rise time on noisy data and grouping by text columns.
- **Maps:** natural neighbour interpolates linearly on hull edges (#1256), and ternary heatmap cells that straddle the hull edge are drawn (#1203).
- **Formulas:** `beta` and `lbeta` for negative arguments (#1168), `scv` and the bar (#1283), and moved text columns on reopen (#1280).
- **Imports:** CSV time-of-day columns, including AM/PM, read as a clock axis like the wizard does (#1214, #1250).
- **Other:** protected sheets lock structure (#1219); legends follow the subgroup size and text symbols are no longer clipped (#1163); the save-template dialog confirms with Save (#1216); the column-list draft no longer resets while typing (#1228, #1229); axis breaks share one Y range on screen and in export (#1267); recorded text splits run (#1274).

## [0.46.0-rc1] - 2026-11-27

This release covers PRs #1032–#1156: the window layout becomes the default and the app starts on the welcome screen; a large Origin-parity push (140 more built-in fit functions, clustering, wavelets, power analysis, new statistical plots, gridding methods, map and 3-D tools, many more worksheet formula functions); row ranges for plots and analysis; cell notes; named presets; and a long list of wrong-value and usability fixes. Several new fields are saved as workspace version 9, which v0.45.0 refuses to open rather than silently drop.

### Added

**Statistics**

- **Power and sample size, and a probability calculator** (#1091, #1105)
  - Analyze > Statistics > "Power analysis...": solve for power, sample size or detectable effect for one-, two-sample and paired t, one-way ANOVA, one and two proportions and one-sample variance; later PRs add more tests.
  - The probability calculator gives densities, cumulative values and inverses for the common distributions.
- **Row-wise t-tests, Steel-Dwass, Mann-Kendall and effect sizes** (#1093)
  - Statistical tests > Compare two > "Row-wise t-tests" tests every row on its own, with the worksheet row number shown; Steel-Dwass and effect sizes sit in Fit Y by X.
  - Distribution gains confidence intervals (mean, median, standard deviation, optional bootstrap) and adjusted row-wise p-values (#1105).
- **Clustering** (#1089)
  - Multivariate > Clustering tab: k-means (seeded, with restarts) and hierarchical clustering with a dendrogram. Also reachable from the command palette.

**Curve fitting**

- **140 more of Origin's built-in fit functions** (#1096, #1116)
  - They appear in Curve Fit's model picker under Origin's names and parameter order, with Origin's default bounds and an automatic starting guess; they also work in batch and global fits.
  - Poor automatic starts now retry from the model's catalogue start values and keep the better fit.
- **Sequential batch fit and York regression** (#1046)
  - Batch fits can start each fit from the previous result; the line fit with errors in X and Y can weight by per-point errors (York) instead of Deming.
- **Curve Fit preset bar** (#1124, #1104)
  - Curve Fit > Setup replaces the Templates section with a Presets bar over the same saved fit templates (nothing to migrate). Resample gets named presets and "last used" too.

**Plots and figures**

- **New statistical plots** (#1053, #1066, #1078, #1035)
  - CDF plot with an optional DKW band and rug marks; marginal scatter; ridgeline; half and split violin; paired; lollipop; stacked histogram.
  - The plot-type gallery gains variant presets such as "Box + data points", "Violin + median", "Histogram + normal fit" and "Step line".
  - Scatter group overlays: centroid, convex hull and mean confidence ellipse per group (#1109).
- **Ternary maps, lines and vectors** (#1051, #1090)
  - The ternary workshop can draw a filled contour or heatmap of a Z column, as well as line and vector plots.
- **Measurement annotations** (#1055)
  - Slope, distance, angle and scale-bar shapes (Annotate flyout and Insert menu) and cell-value labels on heatmaps.
- **Point labels** (#1039, #1075)
  - Opt-in overlap avoidance with leader lines, and labels taken from a text column by name.
- **Series styling** (#1041, #1081, #1073)
  - Gap between line and symbol, line over symbols, double line, text symbols, equal aspect, XY error boxes and stack totals.
  - Widths and sizes are labelled in points everywhere, matching the export.
- **Text symbols from a column, anchor ticks and subgroup styles** (#1156). A series' text symbol can come from a column, incremental letters or source row numbers, and the legend shows it. Axis > Ticks > "Anchor ticks at" places major ticks at an anchor value (linear axes). Preferences > Plot > "Subgroup size" changes colour per group of N series and the dash and marker within it. Older releases refuse files that use anchor ticks.
- **Curve right-click menu and Graph browser** (#1042, #1079, #1113)
  - Change X, Y or worksheet from a curve's menu, plus Hide others / Show all.
  - Plot > "Graph browser" steps a graph through columns and sheets; the Pick button marks picked points on the plot; the axis scroller works on log axes.
- **Slice data from a dragged box, browse several curves, scroll more axes** (#1154). After a Select rows drag, the plot menu offers Keep only, Extract to a new sheet and Use the box as a data filter. The Graph browser takes a "Curves per step" count, and the axis scroller works on reciprocal, Y2 and exchanged axes.
- **Plot a window of the sheet's rows** (#1136)
  - Select a contiguous block, then "Plot only these rows". A chip on the plot shows the window and clears it; screen and export match.
- **Curve measurements** (#1038, #1077, #1112)
  - Intersection of two curves, level crossings and rise/fall time, also as ROI gadget kinds with markers and settings.
- **Toolbar button labels** (#1147)
  - Preferences > Plot > "Toolbar button labels" adds a short caption beside each plot toolbar icon (off by default).

**Maps and 3-D**

- **Map tools** (#1049, #1052, #1064, #1059)
  - Modified Shepard, ordinary kriging and Renka-Cline gridding; 2-D peak fits and ROI volume on any map; the Box tool and Pick point on any map.
  - Math extras window (Analyze > Transform & signal): area enclosed by a curve, map surface area, interpolation, B-spline resampling, map correlation and a solver.
- **3-D bars, vectors and scatter extras** (#1098, #1106, #1128, #1143)
  - 3-D bars and vectors on screen and in export; scatter colour-by, groups, error bars and wall shadows; vector colour by length; bars coloured by a column or a text column.
- **More 3-D options** (#1153): vectors coloured by any column, bars split side by side by a category, and bar sizes in data units. The 3-D panel opens by itself when a setting in it is needed, and sits beside the scene in a wide window.

**Signal and peaks**

- **Wavelets and more signal operations** (#1095, #1048)
  - Wavelet transforms, smoothing and denoise (needs `pip install quantized-lab[wavelets]`). Also coherence, phase unwrap, anti-alias decimation, extrema envelope, percentile filter and binomial smoothing.
- **Peak tools** (#1040, #1062, #1076)
  - Derivative peak finder, tangent baseline for integration, and Peaks > "Align to peak..." with a minimum peak height and an option to follow each spectrum's peak.

**Worksheet**

- **Row ranges** (#1107, #1127)
  - "Use as row range" in the worksheet narrows fits and the statistics tools to those rows; the range is shown in each tool's input summary.
  - A result saved from a ranged tool records the range (#1150).
- **Cell notes** (#1133, #1140)
  - Right-click a cell > Add / Edit / Delete note. Notes follow their cell through sort, insert, delete and paste, and export to `.xlsx` as comments (CSV cannot carry them).
- **Mirror columns** (#1108, #1123, #1138)
  - Data > Columns > "Mirror column..." keeps a column in step with another sheet, with link status, Go to Source and Detach.
- **Formula functions** (#1043, #1047, #1063)
  - Moving-window, column-statistic, distribution (31 functions), date and lookup functions, plus `let(...)`. Some are app-only and refused by exported scripts.
- **Complex numbers in formulas** (#1155). `complex(a, b)`, `polar(r, θ)` and imaginary literals such as `2i` or `0.5j` work inside any formula, with `re`, `im`, `abs`, `arg`, `conj` and the complex `exp`, `log`, `sqrt` and trigonometric functions (`np.real` and the other numpy names too).
  - A cell stays a real number: wrap a complex result in `re()`, `im()`, `abs()` or `arg()`, or use Set Column Values' "Write the real and imaginary parts as two columns".
  - Existing formulas are unchanged: `sqrt(-1)` is still blank; complex arithmetic starts only from a complex value. Exported Python scripts do not reproduce complex formulas yet and say so.
- **Clipboard, fill and cleanup** (#1044, #1061, #1080)
  - Copy as Displayed or Table (Word/PowerPoint), paste with trimmed spaces, Text to columns, sort columns by label, Fill series (numbers and dates, step read from two cells).

**Window layout and UI**

- **Quick wins** (#1045, #1061)
  - Selection statistics in the status bar, Repeat last action (Ctrl/Cmd+Backspace), Reopen last dialog (Ctrl/Cmd+Shift+Backspace) and recent commands in menus.
- **"How this was imported" card** in the Inspector lists what an import decided (#1097).
- **Preferences: On startup** (#1033), with "Welcome screen" (default) or "Reopen last session".

**Import and export**

- **One import entry** for Ctrl/Cmd+O, the palette, File menu, welcome card and Library button (#1083). The quick export dialog names its target dataset.

### Changed

- **The window layout is now the default** (#1037; owner decision, provisional)
  - New users, and users who never chose a layout, start in the window layout. Switch back with "Window layout" in Preferences > Interaction, View > Panels & workspace, or the toolbar's "Classic layout" button.
  - Explicit choices are kept. An older saved "classic" cannot be told from the old default, so those users move to the window layout once; one click switches back and the choice then sticks.
- **Quantized starts on the welcome screen** with a "Restore last session" action (#1033). Before, the last session reopened on every launch. After a crash the session is still offered, never reopened silently.
- **Curve Fit docks in the right column after Style** (#1148; owner decision, provisional). Saved layouts are not rewritten; "Dock all" and "Reset layout" use the new placement.
- **The 3-D panel starts collapsed** and remembers whether you opened it (#1149).
- **Export acts on the window in front** (#1115). Export figure, quick export, Copy figure and Send to report use the front window. A map in front opens its own Export map dialog; with a worksheet, snapshot or panel window in front they refuse with a reason.
- **Fits with more free parameters than points are refused** (#1144). Exactly as many parameters as points fits with an "exactly determined" warning and no reduced chi-square.
- **Bare `dx` / `dy` columns no longer seed error bars** on import (#1144). `x_err`, `xerr`, `sigma_x`, `x_std` and similar still do, and "Detect from names" still offers `dx` / `dy`.
- **Saving a result from a ranged tool records the range** (#1150). Older versions refuse files that hold one. Same for row-range plot windows (#1136) and cell notes (#1122, #1133).
- **Older releases refuse files that use the new fields** (#1092, #1117). Version 9 files hold, for example, ternary figures, the new statistical-plot options, series line and symbol options, 3-D bars, vectors and scatter extras, plot row windows, cell notes and ranged results. v0.45.0 reports the file as too new instead of dropping them. A plain surface saves as before; 3-D settings only raise the version when the current kind reads them.
- **Plot menu is more compact** (#1099): Plot > Display and Charts merged into Plot > Create.
- **Extrema envelope ends changed** (#1065). The ends now follow the local extrema with a natural spline, which matches Origin; before, they collapsed toward zero at a zero crossing.
- **Date column with blank cells imports as dates** (#1103), and a timestamp X that is always midnight shows date-only ticks and cells (#1144).
- **Floating tool windows resize from every edge and clamp to the screen** (#1032). Stored sizes no longer exceed the viewport, and the title bar keeps its buttons at the minimum width.
- **Statistics defaults** (#1119): Mann-Kendall and the time-first survival tests take time from X when the file has a single Y channel.
- **Command search** ranks exact method launchers first ("fit life by x", "PLS", "LDA") and the Variability chart no longer claims to be a full gauge R&R (#1087).
- **Stale saved results** now offer "Review and rerun" only when it works, and the guidance text matches the button (#1085).
- **Worksheet opens** from the Library, Go to Source and result books keep the plot and tool input in the window layout (#1086).

### Fixed

- **Pulse and SchulzFlory now evaluate the way Origin does** (#1116, #1135). Pulse holds the baseline y0 below x0 instead of continuing its formula, and SchulzFlory treats x, xc and w as log10 values, so fits of the same data give Origin's parameters. Auto-guess also retries from the catalogue start when its first guess is poor. Standard errors for SchulzFlory xc and A still differ slightly from Origin.
- **Fit domain bounds are honoured on every fit path** (#1130). Pseudo-Voigt no longer fails with "eta must be in [0, 1]" on a real XRD peak, in single, batch, global, robust, convolution and bootstrap fits.
- **Curve Fit uses the range it states** (#1100). In the window layout the run cleared the visible range between the click and the request, so a fit labelled "60 of 101 rows" used all 101.
- **Outlier screening shows flagged rows 1-based** (#1141), matching the worksheet gutter. Before, worksheet row 33 read "32".
- **Cell notes survive every paste path** (#1140). Copy or cut then paste with a cell cursor used to lose the note, and a cut destroyed it.
- **Probability axis is identical on every Python version** (#1120). On Python 3.13 the lower tail lost precision; the fixture now holds the accurate 3.14 values.
- **Align to peak no longer reports noise as a peak** (#1069, #1082). A window needs a real peak, and a sloped baseline's edge is refused.
- **Map peak fit** no longer duplicates a hill or reads its volume low (#1067); heatmap cell values draw on a fine display grid (#1071).
- **Ctrl/Cmd+Backspace no longer deletes a Library dataset** (#1072); a modified Delete or Backspace is never read as delete.
- **A blank X no longer breaks plots** (#1125, #1139). A missing x anywhere draws and ranges nothing; the line breaks at the gap.
- **Error columns** read their axis from names (#1132), and bindings follow the column actually drawn (#1118).
- **Statistics** (#1119): X is kept out of row-test groups, and mixed text tables open as text.
- **Gadgets and legends** (#1121, #1131): cursor points are consistent, markers follow their curve's Y scale, and the overlay key is readable in dark mode.
- **Labels, export and presets** (#1068, #1070, #1084): every label is kept with overlap avoidance on, line-over-symbols reads correctly in export, and gallery presets give the same result from any sibling.
- **Mirror columns** refuse edits on every path with one reason, and the refusal names the source by label (#1123, #1138).
- **Fixes in Curve Fit and first-run flow** (#1126, #1134, #1144, #1152): fit failures show beside Fit, row-range fields stay on one line, preset bar status and "(edited)" are correct, and the line-fit note no longer flashes "Not fitted yet".
- **3-D and ternary** (#1117, #1118): arrow tips end at the vector end, numeric columns are the default picks, and "Open Map gridding" shows for a plain X, Y, Z CSV.
- **Smaller fixes** (#1101): stack total checkbox, "Add X error" button, and other cosmetic findings from acceptance passes.

### Development

- **CI** (#1050, #1056, #1102, #1145, #1146): pull requests run the Windows backend on Python 3.13 only, and Python 3.11 no longer runs on PRs. Main pushes and the nightly run 3.11 and 3.13; the nightly and manual runs add a Python 3.14 leg and the full OS matrix. Newer pushes to `main` cancel older runs. `backend (windows-latest, 3.11)` is no longer a required check.
- **Tooling** (#1137): `npm run lint` runs eslint under a 6 GB Node heap.
- **Tests and oracle fixtures** (#1036, #1060, #1088, #1094, #1110, #1111): an Origin oracle harness freezes Origin's own answers for analysis functions and compares 117 ported fit functions against Origin's fits.
- **Bundle** (#1058, #1129): about 17 kB of eager JavaScript moved to on-demand chunks with no user-visible change.

## [0.45.0] - 2026-11-25

This release covers PRs #993–#1030: new statistics, signal and spectroscopy tools; persistent row states; result-book support for Time series, DOE and Profiler; preferences that survive restarts, plus new plot, export, number and workflow preferences; and fixes from a usability audit and two bug hunts.

### Added

- **Numbers preferences reach the worksheet grid, axis ticks and readouts; display locale, date format and default alpha** (PREFS_AUDIT lane 3, P1-7 / P2-18 / P2-19; every default equals the old behaviour; all choices provisional, owner to confirm).
  - Preferences > Numbers adds: "Scientific below" / "Scientific from" (the 1e-3 / 1e5 Auto thresholds), "Decimal separator" (point or comma), "Digit grouping", "Worksheet cells follow these" (off: the grid's own 4 decimals rule), "Date format" (browser locale or ISO 8601), "Clock" (default, 24-hour, 12-hour) and "Default significance level (alpha)" (0.10, 0.05, 0.01).
  - **Display only:** a decimal comma or grouping changes worksheet cells, Auto axis tick labels, Inspector / grid-footer statistics and displayed counts, never CSV, TSV, the clipboard's data, Origin export, `.dwk` or an API payload (tests pin this). Scientific notation also reaches Auto axis ticks. Text that is saved (result tables, analysis result text) still uses `fmtNum` and never the locale.
  - The default alpha is the starting value in Statistical tests, Time series (correlogram, stationarity, ARIMA), Outlier screening, Profiler, and the confidence level of Fit output and the Curve Fit band / report (only when the list offers it). Fit Y by X, Distribution and Fit Model send no alpha and show a fixed 95 % label, so they are unchanged.
  - Not done: magnetometry unit defaults (P2-22) stay hardcoded (no clean fallback); worksheet user column formats, other bare `toLocaleString()` text builders and the Library / status bar stay in the browser locale.
- **Preferences: plot-style and export defaults** (PREFS_AUDIT lane 2, P1-4 / P1-5 / P1-6 / P2-11; every default is today's behaviour, so nothing changes until a pref is changed; all provisional, owner to confirm; the DPI rule is an owner decision 2026-11-25).
  - **Plot tab:** Series palette and Vary dash & marker (the same settings as the title-bar Appearance menu), Marker size (default 5 px), Font size (default 12 px, the Screen template only), Tick direction (Auto / Out / In / Both; new plots) and Legend position (new plots). Each reaches the canvas and the vector export: marker size is drawn and exported at the same size, tick direction and legend position seed the new plot's axis format and legend (which the export already carries), and a non-default font size is sent as `font_size` (10/12 pt per px, the default style's pairing). Reset tab restores them.
  - **Grid lines** now applies to every new plot (`defaultPlotView()` read the pref only at start-up before), and the first plot of a session picks up a value that arrives from the server's prefs file. A fix found on the way: a plot with the grid OFF used to export WITH a grid (matplotlib reads `grid(False, alpha=...)` as "turn on"); the export now draws none.
  - **New Export tab:** default format (PDF stays the default), default size (the style preset, which sets the figure size), raster DPI, transparent background and SVG text as paths. They seed the Publication preview, the quick Export dialog, the auxiliary figure panels (ternary, pie, polar map, plots, field) and the file export. **A style preset's calibrated DPI wins**: the DPI here applies to the Default preset (an uncalibrated baseline) and to a preset with no DPI of its own. Copy figure keeps its own transparency setting under Plot.
- **Workflow and safety preferences: General tab, two confirmations, fit limits** (PREFS_AUDIT lane 4, P1-8 / P1-9 / P1-10 / P2-17 / P2-20; the confirmations and fit limits are "Owner decision 2026-11-25", every default and range is provisional, owner to confirm).
  - **Warn before closing with unsaved changes** (owner decision, on by default): the browser asks before a close or reload while the project has unsaved edits (the title bar's dot), and never when the workspace is clean. **Confirm before replacing the workspace** (owner decision, on by default) gates the existing "Replace the current workspace?" prompt for Open, Open without layout, Recent projects and the crash-recovery Replace; an empty workspace never asks. Each can be turned off in Preferences ▸ General.
  - New **General** tab for values that were hidden: autosave delay (0.8 s), recovery copies kept (3) and their retention (30 days), undo steps (50), recent files / projects / folders kept (12 / 12 / 8) and the first-run hints card. Defaults equal the old values; out-of-range stored values are clamped (undo 10 to 200, copies 1 to 10, delay 0.4 to 10 s).
  - **Remember import wizard settings** (Data & files, off by default): the next wizard import starts with the last delimiter and header / units lines. Encoding is not remembered (the wizard has no encoding setting).
  - **Fitting** gains max iterations per parameter, function tolerance and parameter tolerance (defaults 5000, 1e-12, 1e-10: unchanged, so results and goldens are untouched). They are sent with single, batch, replayed and equation fits only when changed; `/fit` and `/equation/fit` accept `max_iter_per_param`, `tol_fun`, `tol_x` (422 outside the ranges).
- **Preferences survive a port change and desktop launches; Reset, search and last tab in Preferences** (PREFS_AUDIT lane 1, P0-1 / P1-3 / P2-12 / P2-14 / P2-15 / P2-16; owner decision 2026-11-25 for the storage, the rest provisional, owner to confirm).
  - Preferences are now also saved by the server, as `prefs.json` in the user config folder (`QZ_CONFIG_DIR` overrides it), through new `GET`/`PUT /api/prefs` routes (merge per slot, 256 KiB cap, a bad or oversized body is refused with 422; the API token and Origin checks apply). The browser's storage stays as a fast cache: on start the app takes the server's copy, falls back to the browser's when the server cannot be reached, and on the first run uploads the browser's prefs when the server file is empty, so no settings are lost. A corrupt file is moved aside (`prefs.json.corrupt-<time>`), never fatal. `qz --desktop` gives pywebview a persistent `storage_path` (and `private_mode=False`) so autosave and recents survive closing the window.
  - Preferences gains **Reset tab…** and **Reset all…** (each asks first; templates, recipes, recent files and data are never touched), a **search** box that narrows the tabs and rows, and it reopens on the **last tab** used. The toolbar group labels switch is mirrored in Plot; the sig-figs slider spans 1 to 12 like the formatter; hint copy for Grid lines, Excluded rows, Numbers and the footer says what each actually does.
  - For later lanes: `lib/prefSlots.ts` `definePrefSlot(key, defaults)` gives a synced, resettable slot with a `use()` hook; a new Preferences tab is one entry in `components/overlays/prefsTabs.tsx`.
- **UX follow-up to the 2026-11-25 usability audit** (lane `ux-follow`; the two owner decisions are marked "Owner decision 2026-11-25", the rest "provisional, owner to confirm").
  - **Dock policy (owner decision):** a docked tool window whose column would be narrower than 340 px now floats instead (at 1024x700 Signal processing and the IIR options are no longer cut off); at 1280x800 the dock is unchanged. It re-evaluates on window resize and when the Library collapses or is resized.
  - **File > Export > Export animation... (owner decision):** opens the same window as the Recipe library button, next to the other figure exports (also in the palette).
  - EWMA / CUSUM tables use words for the parameters (smoothing weight, limit width, ...) and drop the always-empty "rules" column. Time-series p-values below 1e-16 read "< 1e-16" instead of 0. D-optimal design shows one Seed field (it seeds the optimizer and the run-order shuffle) and hides the center-point paragraph. The new result is scrolled into view after Run in Statistical tests and Time series.
  - Isotherms: an unnormalized unit (such as emu) is refused in the browser with the place to set it (Magnetometry tools > Units), so no 422 is logged; "Maximum field(s)" starts at the largest field every isotherm reaches (when all share a field unit).
  - IIR filter: switching Method to IIR replaces the untouched default cutoffs (1, 2) with 0.2 and 0.6 of the data's Nyquist, and a cutoff at or above Nyquist is refused in the browser with the limit (no console 422s).
  - Older window titles are sentence case (Signal processing, Recipe library, Plot recipe manager, Pipeline studio, Pack project, Graph builder, Function plot, Fit model, Data filter, Batch figure builder; the header editor's "Long name").
- **Time series, DOE and Profiler results in the result book** (owner decision 2026-11-25, OPEN_ITEMS row 5; provisional choices, owner to confirm). Each tool now has **Save result**: Time series saves one result per Run (ACF/PACF, stationarity, decomposition, change points, ARIMA) with its tables and plots; DOE saves the generated design (settings and the seed used, summary, factors, aliases, model terms, runs) and, separately, the two-level effects analysis (Lenth); Profiler saves a profile of a saved Fit Model result. In the tool and in the Library each offers Copy table, Send to report, Open as worksheet, Open saved result and Reopen in tool (settings restored). Each records its source, channels, included rows, settings and algorithm version, and goes out of date when its source changes (a design only when a design column changes; a profile also when its Fit Model result changes, and reads "Source missing" when that result is deleted). Add as worksheet, design generation and existing projects are unchanged.
- **Persistent row states: colour and marker by row, shared by every graph** (G24; provisional, owner to confirm). Worksheet column menu ▸ "Color or mark by column…" gives every row a colour and/or marker from a column: each distinct level takes the theme's series colours and marker cycle in order (more than 64 levels is refused), or a numeric column gets a colormap gradient. "Row legend…" lists the level → colour mapping kept with the dataset; "Clear row colors/markers" removes it. The states are undoable, saved with the project (such a project needs this version or newer), and move with their rows through sort, insert and delete. Turn on **Use row states** in a series' style (Inspector) and the plot and its vector export draw each point in its row's colour and marker. Off by default for every figure; a series with colour-by or size-by, a grouped / encoded / faceted plot and the Graph Builder export do not use them yet. Lazy UI, no eager bundle growth beyond about 1 kB.
- **Multivariate ▸ PLS / LDA tab: PLS regression, spectra PCA and discriminant analysis** (G12; provisional, owner to confirm). PLS1/PLS2 calibration (columns as variables, or each column as one spectrum with a response typed per spectrum) with seeded k-fold cross-validation (RMSECV, PRESS, Q²), the component count chosen by smallest PRESS or fixed, scores, weights, loadings, coefficients, VIP, R²Y, and predicted-vs-measured; mean-centre, autoscale or none. PCA with each selected column as one spectrum (the server refuses spectra on different x grids unless resampling is asked for). Linear discriminant analysis with priors, scores, confusion matrix and stratified CV accuracy. numpy only; checked against scikit-learn `PLSRegression` / `LinearDiscriminantAnalysis` (added to the dev group only), PLS = OLS for one component and one predictor, and hand-computed identities. Each result table is added as a linked worksheet. New routes `/api/stats/pls`, `/api/stats/lda`, `/api/stats/pca-spectra`; existing PCA is unchanged. Shared small plots no longer shade the area under a markers-only series.
- **Spectroscopy extras workshop** (Analyze ▸ Peaks & baseline ▸ Spectroscopy extras…, GAP_AUDIT_9 G21). Provisional choices are marked "owner to confirm" in the docstrings:
  - Fourier self-deconvolution: removes an assumed Lorentzian HWHM and narrows every line K times, with triangular or Bessel-type apodization (checked against the analytic sinc² line shape, the 2·HWHM/K width and area conservation). Uneven X is refused.
  - 2-D correlation (Noda): synchronous and asynchronous maps of the ticked spectra in perturbation order, added as two map worksheets (checked against a loop transcription of the definition with the Hilbert-Noda matrix, Ψ = 0 for in-phase bands, and the sign rule for sequential bands).
  - Peak onset: baseline-tangent ∩ steepest-slope tangent and threshold-fraction onsets (checked on exact piecewise-linear and erf edges). New routes `/api/spectro/*`; lazy UI, no eager bundle growth.
- **One material record** (THIN_FILM_STACK_PLANNING_PLAN G2, OPEN_ITEMS #28; provisional, owner to confirm). `calc/material_record.py` is a frozen record holding the full cell (a, b, c, α, β, γ), crystal system, centering and space group, and optional CTE, density, permittivity and elastic constants (C11..C66 in GPa, E, ν), each with its unit and source. A record whose cell does not fit its system (cubic needs a = b = c and 90°, ...), whose centering is not a Bravais lattice of that system, or whose value has no source is refused with the reason. The 14 substrate rows are now built from records with their values unchanged; `GET /api/substrates` rows gain a `material` field, and Calculators ▸ Substrates shows a "Material record and sources" list (lazy). Every derived substrate value (table, Miller indices, surface net, mismatch, critical thickness) is pinned against a baseline frozen from the previous code.
- **Phase matching** (OPEN_ITEMS #20; provisional, owner to confirm). "Search phases" in the XRD reference-pattern section becomes "Match phases" and ranks the built-in phases and the reference stick patterns on the plot with a new backend matcher (`calc/phase_match.py`, `POST /api/reductions/xrd-match`). Figure of merit (this app's, documented in the docstring, not a published or MATLAB score): peaks explained x strong reference lines observed x mean of position agreement (and intensity agreement when both sides have intensities), with a chance guard. After the top phase is accepted its peaks are removed and the rest are matched again (multi-phase). The table shows FOM, matched peaks, the accepted phases with their matched peaks, the unexplained peaks, and per-candidate "Index" and "Show overlay" (the existing reference-stick path). Wavelength is required for 2theta and d input; no phases means a clear refusal. The `{hkl}`/`{phase}` peak-label tokens now use the same backend match instead of the nearest-stick rule (peaks go to the better-fitting pattern first). Synthetic tests recover the true phase and both phases of a two-phase mixture from the app's own pattern code with shift, noise and spurious peaks. Deferred: CIF import, intensity entry in the UI (the route accepts intensities), `matchPhases.m` parity.
- **Magnetometry ▸ Isotherms: ΔS_M(T) and Arrott plots with propagated M uncertainty** (OPEN_ITEMS row 36; provisional, owner to confirm). Select several M(H) worksheets in the Library (one isotherm each, one monotonic branch from zero field), enter or confirm each temperature, and create either the Maxwell-relation ΔS_M(T) worksheet (one column per maximum field, peak, half-maximum width and RCP in the readout) or the Arrott / Arrott-Noakes worksheet (field window, β and γ as inputs) with the Tc estimate. When every worksheet has one committed symmetric M uncertainty column, a ± is shown for ΔS (a Y-error column), the Arrott intercepts and Tc, as a first-order (linear) propagation (points independent, field and temperature exact; stated in the panel); otherwise no ± is shown, never a zero. Checked against a closed-form trapezoid variance, the textbook OLS intercept variance, finite differences and fixed-seed Monte-Carlo. The existing routes gain an optional `magnetization_error`; defaults are unchanged. Reopen for these results is not included yet.
- **Life data: likelihood-ratio intervals, interval / left censoring and Turnbull** (G8 leftovers; provisional, owner to confirm), in the Statistical tests workshop (Reliability group):
  - **Interval method** option on *Life distribution*: Wald (still the default) or likelihood-ratio (profile) limits for the distribution parameters and B-lives. Checked against a brute-force (mu, ln sigma) grid with the chi-square(1) cutoff.
  - New test **Life distribution, interval-censored (Turnbull)** (`POST /api/stats/life-interval`): a lower and an upper time column (lower = upper is an exact failure, lower = 0 is left-censored, a blank upper is right-censored), maximum-likelihood fits for the five families (matches lifelines `fit_interval_censoring`), the Turnbull nonparametric estimate (matches lifelines' Turnbull and reduces to Kaplan-Meier), AICc / BIC comparison, B-lives and a probability plot drawn from the Turnbull points. Refuses lower > upper, a dataset with no failure bound (all right-censored), and fewer than 2 failure bounds.
  - `POST /api/stats/life-figure` exports the censored probability plot as a vector figure (`calc/figure_lifeplot.py`); no workshop button yet.
- **Map crop from a drawn box, and polar map from a matrix worksheet.**
  - **Crop:** draw a box on the map with the Box tool, then press "Use box drawn on the map" in Map operations (Crop). The bounds fill in snapped to grid cells (each edge to the nearest cell centre) and go through the same crop operation as typed bounds. A box outside the map, or one that snaps to a single cell row or column, is refused with the reason.
  - **Polar map / pole figure:** new "Matrix worksheet" input (rows = one angle, columns = the other). Angles come from the X column and column headers, or from a start and step. Uneven, repeated, non-numeric or unchosen axes are refused with the reason. The figure is identical to the equivalent column input.
- **DOE: blocking and D-optimal designs** (GAP_AUDIT_9 J16 leftovers; provisional, owner to confirm). Two-level full and fractional factorials can be split into 2, 4, 8 or 16 blocks by confounding chosen interactions (standard generators computed by search, or your own); the confounded effects are listed, the worksheet gets a Block column, and Analyze design fits Block as a fixed effect. New "Custom: D-optimal" design picks runs that maximise det(X'X) for a main-effects, two-factor-interaction or quadratic model over continuous and categorical factors (coordinate or Fedorov exchange, optional candidate set, fixed seed) and reports the D-efficiency. Checked algebraically (blocks orthogonal to unconfounded effects), against a brute-force generator search, Hadamard's bound (100 % for main effects in 2^k runs) and exhaustive search on small candidate sets. Lazy UI, no eager bundle growth.
- **Live reports** (G19; provisional, owner to confirm). A report table, parameter or figure block can be linked to its source (a saved result table or an editable figure); snapshot stays the default and old reports load unchanged. A linked block shows a stale badge when its source changed (reusing the result lifecycle's freshness), "source missing" when the source is gone (the last snapshot is kept), and offers Refresh block / Refresh all; a stale source is never pulled until it is recomputed. Export uses what is shown; "Refresh linked blocks before export" is off by default. The link round-trips through save/load. A dashboard canvas is deferred.
- **Piecewise, convolution and ODE fits** (G11, completes it; provisional, owner to confirm), in Curve Fit ▸ Advanced ▸ "Piecewise, convolution and ODE fit". The ordinary Fit is unchanged.
  - Piecewise linear: continuous segments with 1-3 breakpoints estimated by least squares (grid search plus refinement), optionally some held fixed; reports each breakpoint with its SE and every segment slope. Exactly recovers synthetic breakpoints; SEs match `scipy.optimize.curve_fit` and the RSS is no worse than a fine grid profile.
  - Convolution: the selected model convolved with a Gaussian instrument (width held or fitted) or a measured resolution column (normalised, re-centred on its centroid). Gaussian with Gaussian adds in quadrature; Lorentzian with Gaussian matches `scipy.special.voigt_profile`.
  - ODE: built-in first-order decay, A to B to C and logistic growth through `solve_ivp`; nothing typed is evaluated. Curves match the closed forms.
- **Animation export** (G20; provisional, owner to confirm), "Export animation…" next to Batch figures. Steps a figure through its By levels or the selected datasets and downloads an animated GIF, APNG or a PNG-frame ZIP (Pillow, no ffmpeg), rendered by the same server-side renderer as the figure export. Options: frame duration, loop, a frame label drawn as the title, and fixed axes across frames (on by default). Refuses beyond 120 frames, per-frame and total pixel limits, and a 120 s render budget, with the reason.
- **2-D FFT, 2-D FFT filter and image filters on maps** (G22). Three new operations in Map operations (Analyze menu), each producing a new map dataset:
  - **2-D FFT:** centred magnitude, log10 magnitude, power or phase on frequency axes in cycles per axis unit (1/nm for nm), with optional Hann or Tukey window and mean removal. Uneven axes and blank cells are refused with the reason.
  - **2-D FFT filter:** low-pass, high-pass, band-pass and band-stop with radial cutoffs in the same reciprocal units and an optional Gaussian edge; refuses maps whose X and Y units differ.
  - **Image filters:** Gaussian, median, uniform, Sobel (magnitude, X or Y) and Laplacian, with explicit edge modes (reflect, nearest, mirror, wrap, constant).
- **Response screening** (G26; provisional, owner to confirm), a test in the Statistical tests workshop (group "Screening"). Pick many responses (Y) and factors (X); each pair is tested by modeling type (continuous X: regression slope with its interval and r; nominal X: pooled t-test for 2 levels, one-way ANOVA for 3 or more, with eta-squared), missing values dropped pairwise. A pair that cannot be tested (too few rows, a constant column, one level, a perfect fit) is listed with its reason, never dropped. All raw p-values are adjusted together (Benjamini-Hochberg by default; Benjamini-Yekutieli, Holm and Bonferroni optional). The result shows the adjusted-LogWorth bar chart and the p-value plot, a sortable table, and is saved as a result like any other test. Checked against scipy (`linregress`, `ttest_ind`, `f_oneway`, `false_discovery_control`) and statsmodels `multipletests`. P-value adjustment also gains `by`.
- **Time series workshop** (Analyze ▸ Statistics ▸ Time series…, GAP_AUDIT_9 G13), for drift in long logs (chamber pressure, temperature, cryostat stability). Provisional choices are marked "owner to confirm" in the docstrings:
  - ACF and PACF with Bartlett / white-noise confidence bands and Ljung-Box (checked against statsmodels to 1e-12 and a hand-computed series).
  - Stationarity: KPSS implemented here (Kwiatkowski et al. 1992 critical values, Hobijn et al. automatic lag; identical to statsmodels), ADF through statsmodels, read together as a verdict.
  - Classical seasonal decomposition, additive or multiplicative, with a user-given period (matches statsmodels `seasonal_decompose`).
  - Change points by PELT (exact: equals an O(n^2) dynamic-programming optimum in every test) or binary segmentation, on mean, variance or both, with BIC / AIC / modified-BIC / user penalty; the Nile series breaks at 1899.
  - ARIMA(p,d,q) fit and forecast with intervals (statsmodels, optional `[stats]` extra, no new dependency); fitted internally on a rescaled series so small physical units converge, with the rescaling checked as an exact change of variables.
  - Input is refused, not repaired: blank or non-finite rows and an unevenly spaced X are errors unless "Allow uneven spacing" is ticked. Each result can be added as a linked worksheet (one undo step, no duplicate on a repeat, stale when the source changes). New routes `/api/timeseries/*`; lazy UI, no eager bundle growth.
- **Find in project: "In folder…" scope** (G23). Searches a folder of saved projects (`.dwk`, sub-folders included) without opening them, for questions like "which project had the sample 2311-B fit?":
  - Covers dataset, column, unit and comment text, scalar metadata, notes, tags, computed-column formulas, source paths, folder, report, result, figure and page names, and figure titles.
  - Results are grouped by file with a snippet and location for each hit (for example `dataset "run.csv", column "Rxy"`), and **Open** reuses the Recent Projects reopen.
  - Read only: files are parsed as JSON and nothing in them is run. The folder is confined like the other path routes (allowed data roots or a folder chosen in the native dialog), symlinks are not followed, and limits cap file count, file size, depth and time.
  - Files that cannot be searched (unreadable, oversize, not a workspace, newer version) are listed as skipped with the reason. `POST /api/project-search/folder`. Limits and the synchronous (non-job) scan are provisional, owner to confirm.
- **"Open in" for five more results** (provisional, owner to confirm): Hysteresis background (Hysteresis opens on the source with the recorded channels plotted), Magnetometry Background (the Background tab opens on the recorded routine, M(T) or M(H), and its fraction), Gadget FFT (the plot gadget is re-armed with the recorded region on the recorded channel; Add makes a new spectrum, it never replaces), Resample (the dialog refills with the recorded grid, interpolation and options) and Average curves (Dataset math opens on Average N with the recorded worksheets and settings; it adds a new output, it does not replace). Results saved before this version that did not record their channels (the two background tools and Gadget FFT) say so and cannot be reopened; a moved channel, an incomplete record or a deleted source opens without settings (Gadget FFT does not change the plot), says why, and cannot replace. A Resample that matched another dataset's x has two sources and still does not reopen. Nothing changes until you choose "Open in".
- **Column spec limits and tags** (G27; provisional, owner to confirm). The column header editor (double-click a header, or Shift+F2) now has Tags and optional LSL / USL / Target. They are saved with the project, follow the column through insert, delete and move, and undo as one step. Process capability fills a blank LSL, USL or Target from the measurement column's spec limits, says which it filled, and a typed value always wins. Old projects load unchanged. Control charts do not take spec limits yet.
- **Statistical tests workshop, statistics leftovers** (all provisional defaults are marked "owner to confirm" in the docstrings):
  - Control chart: EWMA (exact time-varying limits, lambda 0.2 and L 3 by default) and tabular CUSUM (k 0.5, h 5 sigma by default, with signals and an estimated shift start), validated on the NIST e-Handbook 6.3.2.3 and 6.3.2.4 worked examples; Nelson-style run rules 5-8 (trend, alternating, stratification, mixture) as options, off by default.
  - Dunn-Šidák post hoc, Mood's median test, exact one- and two-sample Poisson rate tests (conditional binomial; checked against R's `poisson.test` examples) and distribution-free (Wilks) tolerance intervals (checked against the NIST 7.2.6.4 table).

### Changed

- **Eager JS trimmed by 4.3 kB, no behaviour change** (lane `bundle-trim`; 796.9 kB to 792.6 kB as `check-bundle-size.mjs` prints, budget pin untouched). Plot > Waterfall..., Plot > Plot in new window, Plot > Recipe library... and, inside the desktop app, the native half of File > Open / Append workspace now load when first used (the usual "Loading ..." busy entry, and the standard toast if the chunk cannot load). Twenty-nine lazy-only halves moved out of eager modules and are re-exported from them, so no import changed (`plans/BUNDLE_HEADROOM.md`, slice 34).
- **Smaller startup bundle** (no behaviour change): the help copy of the hook-published commands (Window, Undo history, project lock, relink, workbook paste), the old-name search synonyms, the Copy diagnostics, Load sample, Clear autosave and open-workspace confirm bodies, and the FFT gadget's Add now load on first use. Startup JavaScript is about 4.8 kB smaller; the budget is unchanged.
- **IIR filter design in Signal processing ▸ Frequency filter** (new "Method" option; the FFT-domain filter stays the default and recipes without it replay unchanged):
  - Butterworth, Chebyshev I and II, elliptic and Bessel; low-pass, high-pass, band-pass and band-stop; order 1 to 20 with pass-band ripple and stop-band attenuation where the family uses them. Designed as scipy second-order sections.
  - Causal (`sosfilt`) or zero-phase (`sosfiltfilt`). Irregular X spacing is refused unless "Resample" is ticked; cutoffs at or above Nyquist, missing or misplaced ripple/attenuation and over-short records are refused with a reason.
  - Live magnitude (dB) and phase preview of what is applied (squared magnitude, no phase for zero-phase). Oracles: `scipy.signal` directly, analytic Butterworth pole locations and the -3.0103 dB cutoff gain, and the Chebyshev I/II edge gains (-rp, -rs dB). Causal start from the first sample's steady state and the Bessel "phase" default are provisional, owner to confirm. Coherence and FIR decimation (optional extras) and wavelets (decision D8) are not part of this change.

### Fixed

- **Live bug hunt** (lane `bughunt-live`; details and the unfixed findings in `plans/BUGHUNT_LIVE.md`).
  - A CSV column holding only `NaN` words (alone, or beside an empty column) no longer fails with the internal "cat_levels[0] must be a non-empty tuple" message; the file is refused as "no valid data columns", or imports its other columns.
  - Descriptive statistics no longer answer "math range error" (422) for data reaching 1e308 (the Channel statistics card and Distribution tool).
  - A point with no finite neighbour (a one-row file, a value between Inf/NaN rows, a lone reading between gaps) is now drawn on the plot and in the PDF/SVG/PNG export; it used to vanish, so a one-row file plotted and exported as an empty frame. Lines and styled markers are unchanged.
  - Time series > stationarity (ADF) answers 422 "values are too large" instead of an unhandled 500 when first differences overflow.

### Security

- **`qz --host` refuses non-loopback addresses unless `--allow-remote` is also given.** A wildcard (`0.0.0.0`, `::`) or LAN address would expose the app to other machines, so it now fails closed with a message. The default `127.0.0.1` is unchanged. Resolves CodeQL alert `py/bind-socket-all-network-interfaces`. The opt-in flag name is provisional, owner to confirm.

## [0.44.0] - 2026-11-24

### Added

- **Fit Model** (#973), under Analyze ▸ Statistics:
  - Multi-factor least squares with categorical and continuous factors, crossed and polynomial terms, and JMP-style effect coding with Center polynomials.
  - Output includes whole-model ANOVA, parameter estimates, Type III effect tests, LS means, and residual plots.
  - Validated against NIST StRD (Longley, Pontius) and statsmodels.
- **Profiler** (#979):
  - Prediction traces per factor, with confidence bands and draggable settings, plus a contour profiler over two factors.
  - A single-response desirability search.
  - Opens from a Fit Model result.
- **Design of experiments** (#978):
  - Designs: full and fractional factorials (every NIST Table 3.17 design, with alias structure and resolution), Plackett-Burman, central composite and Box-Behnken.
  - An effects view with a half-normal plot.
  - "Analyze design" opens Fit Model prefilled with the design's model.
- **New tests in the Statistical tests workshop:**
  - Hypothesis tests (#971): Welch ANOVA; Games-Howell, Tukey, Scheffé and LSD post hoc; Bartlett, Levene and F variance tests; TOST equivalence; normal tolerance intervals; one- and two-proportion tests; Fisher 2×2.
  - SPC (#977): control charts (X̄-R, X̄-S, I-MR, P, NP, C, U) with optional Western Electric rules 1–4, and process capability (Cp, Cpk, Pp, Ppk, Cpm with CIs). Spec limits must be entered; there is no default.
  - Life data (#980): censored Weibull, lognormal, exponential, loglogistic and smallest-extreme-value fits, Kaplan-Meier, probability plots, B-lives, and Fit Life by X (Arrhenius, power law).
- **Robust and quantile fitting** (#981), in Curve Fit ▸ Advanced: soft-L1, Huber and Cauchy losses, Tukey bisquare, and quantile regression.
- **Map operations** (#972): crop, flip, rotate, transpose, plane level, and map arithmetic. Results are new datasets; the source is never changed.
- **Polar map / pole figure** (#975): a heatmap or contour of I(χ, φ). Equal-area (Schmidt) projection is the default, with stereographic (Wulff) as an option. Vector export is supported.
- **New plot types** (#982): parallel coordinates, hexbin, 2-D KDE density, Pareto and Bland-Altman.
- **Formula functions:**
  - Grouped aggregates (#976): `col_mean`, `col_sd`, `col_min`, `col_max`, `col_median`, `col_sum`, `col_count`, `col_rank` and `col_score`, each with optional by-columns.
  - Text and date/time functions (#983), e.g. `len`, `num`, `contains`, `regex_extract`, `parse_date`, `year`, `weekday` and `datediff`.

### Fixed

- **Counts ignore the Numbers preference (P0-2 of the prefs audit; lane `count-format`).** With Scientific / 3 sig figs, Channel statistics showed N = 201 as `2.01e+2`. Integer counts now go through a new `fmtCount` (plain integer, no grouping; a non-integer falls back to `fmtNum`, non-finite is an em-dash): the Channel statistics card, the worksheet stats footer (N, Missing), the Tabulate `count` stat and the ROI batch preview N column. `fmtNum` is unchanged for real values.
- **Closing a tool window returns focus to whatever opened it** (#974). Before, focus could land on a plot's title bar instead.
- **Code bug-hunt (lane `bughunt-code`; `plans/BUGHUNT_CODE.md`).**
  - Find in folder: one damaged `.dwk` with a wrongly typed field (a figure's `plot` as a string) aborted the whole scan with HTTP 500; it is now listed under `skipped` and the other files are still searched.
  - Animation export: a ZIP whose later frames were larger than frame 1 bypassed the per-frame and total pixel limits (only frame 1 was measured); every frame is now measured against the running total.
  - Row states: a stale row style (its arrays no longer matching the rows, e.g. after a correction trimmed rows) was re-aligned by sort / insert / delete and came out looking valid, with colours on the wrong rows; it is now dropped instead.

Many defaults in these features are marked provisional and listed in `plans/OPEN_ITEMS.md` and `plans/GAP_AUDIT_9.md` for the owner to confirm.

## [0.43.1] - 2026-11-24

### Changed

- **Number fields commit once per edit** (#966): values are saved on Enter or when you leave an edited field, so one edit is one undo step and plots no longer redraw on half-typed values. Esc reverts. Function Plot's fields still update live while you type.
- **Menus, labels and palette** (#967):
  - The plot menu's Legend item is a checkbox showing the real state, and View ▸ "Greyed excluded rows" is a checkbox too.
  - Commands with no data to act on (Exchange X–Y, Magnifier inset, Recalculate now) are disabled and say why.
  - File ▸ Export is grouped with separators.
  - New "Theme: Dark" and "Theme: Light" commands; searching "dark" no longer toggles a dark UI to light.
  - Window titles match their sentence-case menu labels, and palette categories follow where each command sits in the menus.
- **Palette-only commands get menu homes** (#968):
  - Export PDF/SVG/PNG under File ▸ Export.
  - Log and Linear X/Y scale under Plot ▸ Axes.
  - Analyze ▸ Normalize.
  - Provisional, owner to confirm.
- **Spelling:** user-visible text now uses American spelling (color, center, grayed), and the old spellings still find commands in the palette (#968).
- **Window chrome** (#965):
  - Graph windows get the same ✕ close button as tool windows, with a tooltip.
  - The title-bar and window icons are SVG, and the save button states "unsaved changes" in its accessible name.
  - "Grouped" on the home screen is a button.

### Fixed

- **Baseline input cards no longer contradict each other** (#964): the batch card states that it leaves out excluded rows, and the single path's card states that it uses every row. Results are unchanged; whether to unify the two is the owner's decision.
- **Distribution on more than 5,000 points** no longer logs a 422 error (#964): the Shapiro–Wilk limit is checked before the request is sent, and the existing note still explains it.
- **Several failed imports** now show every failure in one toast's Details, and the status bar counts them instead of repeating a file name (#964).
- **The tool hint and selection mini-toolbar no longer cover the y-axis exponent label** (#965).
- **Shapes card coordinates** fit at 1024 px and accept exact values. They show 5 significant digits only when you are not editing (#965).
- **Quick Convert** (#965, #968):
  - The "no output folder" message appears once.
  - `/convert` links back to the app.
  - Files that can't be converted are counted as skipped instead of being included.
  - The folder chooser opens near your files.

## [0.43.0] - 2026-11-24

### Added

- **Quick converter: `qz convert`** (#952) writes `.xy`, HDF5/NeXus (`.h5`/`.nxs`), MATLAB `.mat`, JSON and NumPy `.npz` as well as CSV and Excel; `--to auto` (now the default) guesses the format per input type (provisional, owner to confirm), `--guess` prints what is guessed, `--out` is optional (outputs go beside each input). Containers hold every dataset in one file, flat formats one file per dataset; a 2-D map written flat is a lossless long table and containers keep its 2-D shape; metadata goes in a `#` header (CSV/xy), native attributes (containers) or a `metadata` sheet (Excel). The JSON report gains a per-file `outcome` and `reason`. Outputs are written to a temp file and renamed, so a failure never leaves a partial file.
- **Quick Convert window and /convert page** (#954): File ▸ Export ▸ Quick Convert… and a standalone `/convert` page take the files, an output folder (default: beside each file) and a format ("Auto (guessed)" or any of eight), with per-file errors in plain words. `qz convert --gui [--desktop] [files…]` opens the page with the files filled in. `qz convert --install-context-menu` / `--uninstall-context-menu` add an opt-in right-click entry (Windows: current user only, no admin; Linux: Nautilus script and `.desktop` entry); the Windows entry shows for a single selected file (provisional, owner to confirm). Runs go through the job queue and can be cancelled between files; uploads are sanitised and staged safely.
- **Small owner decisions** (#951, provisional, owner to confirm): the XRD phase indexer asks you to confirm an unrecorded wavelength before indexing; Window layout binds Plot | Data side by side to Ctrl+Alt+D; a click on a map in the Library opens or focuses that map's own window; SIMS region measures report coverage and warn when a profile covers only part of the region; the orientation-aware mismatch card warns above 5 % mismatch that coherent growth is not physical.
- **Origin import: masked points are left out and filtered worksheets draw only the rows they keep** (#953; decode in #940): masked rows become row exclusions (a partly masked row removes the whole row: provisional, owner to confirm), and a curve of a filtered worksheet draws only the kept rows. The filter comparison is a strict "greater than", proven by a tie in the data. Curves are left out, never guessed, when a curve is re-pointed at another dataset without the same filter, sits on another sheet, is not an overlay, or has a text X column. Cross-book overlays still draw masked rows of unfiltered books (open).
- **Origin import: X-error bars from Text & Numeric X-error columns** (#941): eight X-error bars across the public corpus now attach to their plots instead of being dropped without a note. The worksheet filter condition and row masks are also kept as book metadata (#940).
- **UX audit 10: one command target** (#955): a command acts on the dataset you last pointed at (the highlighted Library row if it is not the plotted one, otherwise the focused plot's dataset). Analysis tools open on their input, and the input review says "Follows the focused plot (name)" or offers "Show it". Opening a tool may change the plotted dataset (provisional, owner to confirm).
- **UX audit 10: menus** (#956): commands with nothing to act on are disabled with the reason; Save and Save as are separate commands; shortcut hints show on more commands (Rename dataset is F2); menu labels are sentence case; a new Tools menu, View before Window, Window ▸ Arrange, and an open-window list in Window. Old names still find their command in the palette. The Tools menu, View-before-Window order and the moved items are provisional, owner to confirm.
- **UX audit 10: context menus and palette** (#958): a worksheet cell menu (Cut, Copy, Paste, Clear contents, Fill down), a "Grid lines" checkbox and one Copy submenu on the plot menu, Library row menus capped at 16 top-level entries with submenus, and palette aliases ("settings", "dark", "close"). Browse is hidden rather than disabled outside Tiles (provisional, owner to confirm).
- **UX audit 10: dialogs, window chrome and feedback** (#959): tool windows get a ✕ close and a `?` help button. Focus now returns to whatever opened a dialog, including confirms launched from a menu, and pressing Escape still closes the workshop first and then the Tiles workspace. Confirms are announced as alert dialogs, and the title bar shows "Untitled workspace •" when unsaved. The status bar shows "autosaved HH:MM", and other status text clears after 15 s. Harmless toasts are info, and two toasts of the same kind fold into one. Preferences gains a "Data & files" tab. Hysteresis states its 20-point minimum before running. Provisional, owner to confirm: the dockable Hysteresis, Distribution and Reductions windows; the "Untitled workspace" label; the new tab; and toast folding at two.
- **UX audit 10: plot surface polish** (#957): the plot toolbar and tool HUD use one SVG icon set, the cursor hint sits below the toolbar, axis-limit fields show 6 significant digits without rounding the stored limit on blur, and tiling at 1024 px uses a viewport-based size. Markers on sparse datasets are deferred (they change the default trace and the goldens).
- **Reflectivity: send the planned film stack as a new Parratt model** (#948): Film stack ▸ "→ Reflectivity" seeds air, the layers (nm to Å) and the substrate, with SLD computed only from each layer's formula and density. A missing SLD blocks Simulate and Fit; an edited model is replaced only after a confirm. The "Air / Vacuum" incident medium and default roughness fitting are provisional, owner to confirm.
- **Magnetometry: Compare and Derived tabs** (#949): Compare overlays Library-selected M(T) or M(H) worksheets in common units without resampling; Derived computes susceptibility χ = M/H (CGS or SI; volume, mass or molar basis, with propagated uncertainty) and moment per formula unit (μB/f.u.). Both refuse a basis change that needs an unsupplied density, mass, volume or molar mass.
- **XRD phase search/match** (#947): ranks the 45 built-in cubic and hexagonal phases against the found peaks (excess over chance) and hands the chosen phase to the indexer. It needs a wavelength the file recorded or you confirmed; the ranking order is provisional, owner to confirm.
- **Thin-film planning models** (#945, #946): CIF symmetry expansion to the full cell, (hkl) layers, terminations and Tasker polarity from supplied or CIF-recorded charges; People-Bean and Matthews-Blakeslee (slip system) critical thickness as labeled extensions, a Bauer growth-mode scan, and a Wulff construction (API only, no UI yet).
- **Cancel and progress** (#950): Cancel on workspace open, append and save, an upload percentage and parsing stage on import, one "Loading full data k/N" entry for lazy books, and Reflectivity fit and bootstrap as job-queue jobs with Cancel and progress. The bootstrap replicate cap is a setting (Preferences ▸ Fitting, default 10,000); the server ceiling of 1,000,000 is provisional, owner to confirm.
- **Result book for every statistics tool** (#942, #944): Variability, Outlier screening, Distribution, Fit Y by X, Multivariate and Statistical tests (including survival) show their results in one shared book with Copy table, Send to report and Open as worksheet on each table.
- **More results reopen in their tool** (#943): Baseline batch outputs, Spectrogram and Frequency count results reopen with their recorded settings (reopen tally 24 pass, 7 disabled with a reason, 7 worksheet-only).

### Changed

- **Extract rows** now commits through the shared result contract (#943): an identical repeat adds nothing.

### Fixed

- **Selection mini-toolbar buttons were unclickable** (#960): the HUD's pointer-events change made Delete, Edit text and Size miss clicks.
- **End-to-end specs repaired after the menu reorganisation, and File kept compact** (#961): the "Figures & recipes" flyout is folded into File ▸ Export (provisional, owner to confirm).

## [0.42.0] - 2026-11-24

### Added

- **Window layout (preview): map window and small screens** (#919): a map dataset opens in its own window, and Preferences ▸ Interaction gains a "Small screens" setting that tiles the windows below a chosen width instead of floating them.
- **Window layout (preview) remembers your desk** (#927, #928, #931): new projects open with the layout you last arranged, and Window ▸ Reset layout puts every window back to the default for this screen width. Narrow windows (under 1280 px) and wide windows each remember their own desk; your existing remembered desk becomes the wide one. Layouts the app arranges for you (opening a project, tiling on a small screen) are not remembered.
- **X range and Save recipe for the signal filters and Spectrogram** (#930, Analyze ▸ Signal Processing): median, despike, LOWESS, (de)convolution, Hilbert and the Spectrogram can be limited to an X range and saved as a recipe. A range that is empty, reversed, or covers separate sweeps of a looped X is refused with the reason; a saved recipe refuses a worksheet whose X unit differs from the one it was saved on.
- **Fit, peak and reflectivity-fit results point at their record** (#933): the Library result keeps a fingerprint of the fit or peak record it came from. If that record has changed since, the result shows "Record changed" and its Edit, Re-fit and Recalculate actions are disabled instead of showing values that no longer match.
- **Painted-pixel check of the nine regression-matrix figures on the real canvas** (test only, no app change): `regression-matrix-pixels.spec.ts` reads the pixels back at each data point's position, computed from the golden's axis limits, and checks the series colour is really painted (errors at every whisker end, y2 on its own scale, the waterfall offset, step runs, break panels, facet panels, a hidden series' colour nowhere). It found that a grouped figure whose levels interleave row by row draws no line on screen although the export draws three (fixed below, see "Fixed"). Plan item stays open for the owner's visual review.
- **"Open in" for FFT thickness, Reflectivity FFT and Kaplan-Meier curve results**: the result's menu now offers "Open in Film thickness (FFT) / Reflectivity FFT / Statistical tests". The tool reopens on the result's own worksheet with every recorded setting and the column it ran on restored exactly, and a re-run can Replace the old output in one undo step or be added as new. A result saved before this change, one whose recorded column is no longer at its place in the worksheet (its columns changed) and one whose worksheet was deleted open without any settings and cannot Replace, with the reason shown; nothing is guessed. Nothing changes until you choose "Open in".
- **"Open in Pawley refinement"** for Pawley results and for the model worksheets a Pawley batch creates: the result's menu offers "Open in Pawley refinement". Reductions opens on Pawley with the recorded intensity channel, axes tie, centering, starting cell, wavelength, profile width and "Refine unit cell" setting restored exactly, and "Replace" rewrites the output in one Undo step. The CIF start-cell link is not restored (the cell numbers are). Results saved before this version cannot be reopened and say so (run the tool again); a result whose intensity channel moved or is missing, whose record is incomplete, or whose source is gone opens the tool without settings, says why, and cannot replace.
- **"Open in Baseline" for Baseline batch outputs**: each output of "Apply to N selected" now offers "Open in Baseline" in its result menu. Baseline opens on that output's own worksheet with the recorded method, knobs and plotted channel restored. The channel is checked by position and name; if it moved, the record is incomplete or the worksheet is gone, Baseline opens without settings, says why, and cannot Replace. Replace turns that one output into a single-run Baseline result in one Undo step (provisional, owner to confirm). Nothing changes until you choose "Open in".
- **"Open in Frequency count"** for Frequency count results: the result's menu reopens the Data ▸ Frequency count prompt on the result's own worksheet with the recorded column and binning (number of bins, bin width, range) filled in, and an "Output" choice to Replace the old worksheet (one Undo step) or add a new one. A result saved before this version, one whose counted column moved or is no longer a numeric value column, one with an incomplete record and one whose worksheet was deleted do not open the prompt and say why; nothing is guessed. Nothing changes until you choose "Open in". Re-running the same count after upgrading finds the old (non-reopenable) result and adds nothing; delete the old result to get a reopenable one.
- **"Open in Signal Processing (Spectrogram)"** for Spectrogram results: the result's menu opens Signal Processing on the Spectrogram operation, on the result's own worksheet, with the recorded signal column, window, scaling, segment length, overlap, detrend, resample and X range restored exactly; "Replace" rewrites the map worksheet in one Undo step. A result saved before this version, one whose signal column moved or is missing, one with an incomplete record and one whose worksheet was deleted open without settings, say why and cannot Replace. Nothing changes until you choose "Open in". Re-running the same spectrogram after upgrading finds the old (non-reopenable) result and adds nothing; delete the old result to get a reopenable one.
- **Extract rows now follows the result contract**: "Extract" on a filtered worksheet adds its "(subset)" worksheet with a Library result linked to the source, as one Undo step; extracting the same rows again adds nothing and says so, and the subset is marked out of date when the source changes. Nothing else about Extract changed.
- **SIMS multi-profile alignment** (SIMS ▸ Align): pick two or more profiles and a reference species; each profile's depth is shifted so that species' peak depth (or junction depth, at a percent-of-peak threshold) coincides with the first profile's, using the same peak and junction depths the Region tab measures. The result is one combined worksheet (the Compare layout) with the shifts recorded in its metadata, a recorded replayable step, and a "Preview (not saved)" frame; Close mid-Create adds nothing. It refuses fewer than 2 profiles, mixed depth units, a missing or duplicated species, non-finite depth or reference values, and a profile with no peak or junction. Provisional, owner to confirm: one combined worksheet rather than one per profile. The junction from a user-chosen interface stays open.
- **SIMS region measures over several profiles** (SIMS ▸ Region ▸ "Batch over selected worksheets"): the region, species and threshold set on the tab are measured on every profile selected in the Library and recorded as one table, one row per profile with each species' integral, peak, peak depth, mean and junction depth (the same measures and junction rule as the single-profile Region tab; nothing new is calculated). "Create summary worksheet" adds it as a linked worksheet in one Undo step; a repeat adds nothing. Opt-in and fail-closed: a profile in another depth unit than the region's blocks the run and is named, and a profile that lacks a species (or has two columns of that name), has infinite values or a non-finite depth, has no finite value in the region, or has blank samples inside it (unless you tick "Bridge blank samples", as the Region tab does) is listed as failed and measured as nothing; the summary worksheet is refused while any profile failed or the units differ between profiles. Multi-profile alignment is not part of this. Tests: `simsRegionBatch.test.ts`, `SimsRegionBatch.test.tsx`.
- **Signal Processing states the X range's effect on the row count** (Analyze ▸ Signal Processing…): with "Limit output to an X range" (or a spectral operation's "Limit X range") ticked and a valid range, the scope note under the preview now says how many of the input rows fall inside it (for example "Limited to X 2 to 3 (inclusive): 2 of 3 input rows fall inside it."), counted over the same rows the run reads. An invalid range shows the existing refusal and no note. The audit of the rest of roadmap A1 (technique-workspace launch, Save recipe, contextual Help, included/excluded counts) is recorded in `plans/ANALYSIS_CAPABILITY_ROADMAP.md`; the filter operations and Spectrogram are still without an X range and Save recipe. Tests: `signalRangeNote.test.ts`, `SignalProcessingPanel.test.tsx`, `TechniqueWorkspace.test.tsx`, `ToolWindowHelp.test.tsx`.
- **Cancel and progress on three more long operations**: the ROI cuts batch now has a progress bar and a Stop button (cuts already made are kept; a stopped batch makes no overlay or summary table over only part of the selection); Import & append as one dataset can be cancelled from the status bar, shows "Importing 2/3 to append: name", and a cancel imports nothing instead of falling back to separate imports; the Pipeline Run button shows "Running 2/3…". The audit of every long operation is part 4 of `plans/RESULT_ACCEPTANCE_AUDIT.md`. Tests: `useRoiBatch.stop.test.ts`, `importAppendCancel.test.ts`, `PipelinePanel.test.tsx`.
- **SIMS previews are marked "Preview (not saved)"**: the Process preview plot, the Compare preview and the Region measures table now sit in the same provisional frame as the other workbenches (with "Previewing…" while loading). Closing the window leaves no dataset, history entry, recorded step or report; Export CSV, Add to Reports and Create stay outside the frame as explicit actions. The "Apply these settings to several loaded profiles" toggle also ignores a flip while a Create is running. Tests: `SimsPanel.test.tsx`, `SimsCompare.test.tsx`, `SimsRegion.test.tsx`.
- **Signal Processing worksheets, reflectivity fit curves and uncertainty bands, and pipeline recipe / template runs now record what they ran on**: for each input worksheet, its channels with units and how many rows were included out of the total. Signal Processing and reflectivity also record the X range of the rows actually used (the reflectivity range follows the fit's own Q window and excluded rows; it is left out if the data changed since the fit). Recipe and template runs record channels and rows but no X range, because each step reads its own columns. Old results and worksheets are unchanged, and an identical re-run or re-add still finds what was saved before.
- **Statistical tests, Distribution, Fit Y by X, Variability, Outlier screening, Multivariate, Williamson-Hall (and its comparison) and Analysis batch results now record what they ran on**: for each input worksheet, its channels with units, how many rows the analysis view included out of the total, and the X range of those rows (the same record the output-worksheet tools already keep). Rows you had excluded or filtered out show in the count. Old results still reopen, and an identical re-run of a statistical test or batch still finds the saved result instead of making a copy.
- **Out-of-plane strain in the orientation-aware mismatch card** (Calculators ▸ Substrates ▸ Orientation-aware mismatch): after Compare, the card shows the in-plane strain ε∥ the film would have if coherent with the substrate net, the predicted out-of-plane strain ε⊥ = −2ν/(1−ν)·ε∥ and the film c/a. Enter the film's Poisson ratio in the new "film ν" box (0 to under 0.5); no material has a stored value and none is assumed, so with the box empty ε⊥ and c/a show "—" with the reason. They also show "—" with a reason when the strain is not equibiaxial (the two net axes differ by more than 0.1 % strain or the net angles by more than 0.5°) and, for c/a only, when no film cell axis lies along the plane normal (c/a is given for a cubic film on {100}, a tetragonal film on (001) and a hexagonal-axes film on (0001)). Changing any input clears it. Tests: `tests/test_calc_epitaxial_oop.py`, `OrientedMismatchCard.test.tsx`.
- **Miller indices and surface net in the substrate table** (Calculators ▸ Substrates): selecting a substrate now also shows its plane as indices, (h k l) or (h k i l) for hexagonal cells such as sapphire (1 1 -2 0), and the in-plane net computed from them (Si(100) is a 3.8403 × 3.8403 Å square, Si(111) a hexagonal net at 120°). The net needs the Bravais centering, which the substrate table lacks; it is taken only from the phase with the same formula whose lattice parameter agrees within 1 %. Where none does (LSAT, YSZ, MgAl2O4) the indices are shown and the net is left out with the reason; the amorphous SiO2/Si row has no plane. A label that cannot be read as indices is refused. Tests: `tests/test_calc_substrate_orientation.py`, `SubstratesTab.test.tsx`.
- **Reference tests for epitaxial relationships**: perovskite cube-on-cube on the table's SrTiO3, LSAT and LaAlO3 (1:1 match, mismatch from the lattice constants, [100] ∥ [100], no rotation), the Si(111) hexagonal net, swapping film and substrate (f → −f/(1+f)), symmetry-equivalent planes, and integer supercell area ratios (GaN/sapphire, Fe/MgO). Tests only; `tests/test_calc_epitaxial_references.py`.
- **One progress display for batch tools** (Peak analyzer batch, SIMS batch, Batch Figure Builder, Pack project): each now shows the shared determinate bar with its count and, where it has steps, the phase ("Preparing / Fitting 1/2", "Checking / Creating 3/5"); Pack project shows its file count beside bytes copied. Cancel behaves as before and is unchanged in what it keeps: a cancelled Peak batch and a stopped Batch Figure Builder or Pack project write nothing; a SIMS batch stopped while checking creates nothing, and stopped while creating keeps the profiles already created and lists the rest as stopped.
- **"Open in" for Magnetometry Units, Internal field and Curie-Weiss results, and for fit bands**: the result's menu offers "Open in Units / Internal field / Curie–Weiss / Curve Fit". The tool reopens on the result's own worksheet with its settings restored (Units: basis, geometry, sample values and units, output units; Internal field: geometry; Curie-Weiss: response basis, field column, masses and fit range; fit band: level and prediction setting), plots the channels the result was computed on, and shows the "Editing a committed result" banner. "Replace" rewrites the output in one Undo step and keeps its worksheet and result; "Add as a new output" adds another and keeps the old one. A fit band can be replaced only while the live fit is the same fit it was drawn from; for any other fit the commit adds a new output and says why. Results saved before this version cannot be reopened and say so (run the tool again); a result whose source worksheet is gone opens the tool without settings and cannot replace.
- **Kaplan-Meier curve as a worksheet or plot** (Analyze ▸ Statistics ▸ Kaplan-Meier survival): after a run, "Add curve as worksheet" writes time, S(t), 95% CI low/high, at risk and events to a new worksheet, and "Add as plot" also draws it as a step plot in its own window (S(t) with dashed CI steps; with "One curve per group" the worksheet stacks the groups under a group column and the plot splits S(t) by group). Nothing is written until you click. It is one undo step with its Library result, linked to the source worksheet, goes Out of date when the source changes, and a repeat adds nothing (the buttons say it is already added). With no current Kaplan-Meier result, or an out-of-date one, the buttons are disabled with the reason.
- **Pawley batch: Create model worksheets** (Reductions ▸ Pawley ▸ "Batch over selected worksheets"): after a batch, tick the rows you want and press "Create model worksheets" to add each sheet's observed / model / background / residual worksheet (the same output as the single run's "→ Library"). All of them land in one Undo step, each is linked to its source sheet and goes out of date when that sheet changes, a repeat adds nothing, and the batch view stays where it is (the new sheets are not activated). Rows that failed, or whose model was not kept, are shown with the reason and are not offered; a row that cannot be written is listed after the click. The per-sheet parameter table is unchanged.
- **Background estimate over selected worksheets** (Magnetometry ▸ Background ▸ "Batch over selected worksheets"): estimates the background of the same-named column in each selected worksheet against its own X axis and lists the fit (routine, slope, intercept or offset, points used, gap rows) as one table saved to the Result book. Nothing is subtracted and no worksheet is written. Auto-detect reads each worksheet's own axis, and a worksheet whose axis it cannot tell (or that lacks the column, or has under 3 usable rows) is listed with the reason instead of being skipped; an explicit M(T) / M(H) choice applies to every worksheet. Every worksheet row is used, exactly as the single Background fit does, so a batch row equals the single fit for that sheet (excluded rows are not left out). The batch is blocked while the plot X is a data column (it reads each worksheet's own X axis). Changing the data type or a fraction starts a fresh table.
- **Survival analysis in Statistical tests** (Analyze ▸ Statistics): three new tests that read the same analysis rows as the others (excluded and filtered rows left out), show the input line, and save their tables as a result. Old results still reopen.
  - *Kaplan-Meier survival*: pick a time column and a 0/1 event column (1 = event, 0 = censored). Gives the median survival with its 95% confidence interval ("not reached" when the curve stays above 50%), and the curve as a table with 95% intervals and the number at risk and events at each time. Tick "One curve per group" and pick a group column to get one curve and median per group. The curve is shown as a table; it is not drawn or added to a plot.
  - *Log-rank test (groups)*: compares the survival of two or more groups (one group column, up to 12 groups) with one chi-square test and a per-group events table.
  - *Cox proportional hazards*: time, event and one or more predictor columns, with coefficients, hazard ratios (exp of the coefficient), 95% intervals and p-values, plus the concordance and log-likelihood.
  - Refused with the reason, never coerced: negative times, an event column that is not 0/1, data with no events (all censored), a group with no events (Kaplan-Meier), a group with fewer than 2 usable rows, fewer than 2 groups for the log-rank test, a group column with more than 12 values, a Cox model with no predictor, and a Cox fit that lifelines reports as not converged (for example complete separation), which reports no coefficients instead of unreliable ones; small-scale or time-correlated predictors alone are not refused. The median's 95% interval is where the log-log pointwise confidence band crosses 50%.
- **Window layout (preview), opt-in**: View ▸ Window layout (preview), or the same switch in Preferences ▸ Interaction, turns the plot windows and the Style panel (the Inspector) into windows you can dock or float. It is off by default and nothing changes until you turn it on; turning it off brings the classic stage back, and turning it on again restores the same arrangement. What works in this preview: dock a window to the left, right or bottom edge or the centre with the ▣ ◧ ⬓ ◨ buttons on its title bar (pressing the lit button again floats it); several windows on one edge stack along it and several in the centre sit side by side; drag the splitters between regions and windows, or focus one and use the arrow keys; Window ▸ Dock all, Float all and Tile all (also on the window toolbar); a floating plot window moves and resizes like a plot window today; closing Style keeps its place and the Style button on the window toolbar reopens it; F6 and Shift+F6 move focus between the Library and the windows; Ctrl+] (View ▸ Toggle inspector) closes and reopens Style. The stage tabs are hidden while it is on. Drag a window's title bar (docked or floating) onto the left, right or bottom edge or the middle of the desk to dock it: a dashed outline previews where it will land, releasing elsewhere floats a docked window at that point, Escape cancels and puts everything back, and holding Alt while dragging disables docking. Without a mouse, Alt+Shift+M on a focused window starts move mode: arrows move a floating window (Shift: 1 px), L, R, B and C dock it left, right, bottom or centre, F floats it, Enter keeps the result and Escape cancels and restores; a banner shows while it is on. A polite screen-reader announcement says what happened (for example "Graph1 docked right, 2 of 2"). The **Data window** shows the worksheet grid of the focused plot's dataset and changes with the focus; its title bar names the dataset and says whether it is following the plot, following the Library or pinned. The ⚲ pin on its title bar keeps it on the current dataset whatever plot is focused (press it again to follow); Preferences ▸ Interaction ▸ "Data window follows" switches it from the focused plot (the default) to the Library selection. For a multi-dataset graph it shows the graph's sheet with an Input list to switch to any of its source datasets. While it shows the focused plot's dataset, rows selected in it are the plot's selected points and points selected on the plot are selected rows (the grid says "Linked to plot"); any other dataset keeps a selection of its own. If the pinned dataset is deleted, the window says so and offers Unpin instead of showing another dataset. Window ▸ "Plot | Data side by side" (also on the window toolbar and in the command palette) opens the Data window and shares the centre between it and the focused plot, leaving other windows where they are; it has no keyboard shortcut yet (Ctrl+Shift+D is Duplicate Window). The Data button on the window toolbar closes and reopens it. The pin and the follow setting are saved with the project's layout. Not yet: resizing in move mode, and the Worksheet and Map views and the Origin migration review (an action that asks for one says so on the window toolbar and offers to switch back to the classic layout). A project saved while it is on keeps its layout and opens only in this release or later. Also new in both layouts: Ctrl+B (⌘B) hides and shows the Library, like Ctrl+[.
- **Window layout (preview) usability fixes**: turning it on with two or more plot windows docks them together in the centre instead of floating them over Style, and below 1280 px wide everything starts floating (Style against the right edge, below the toolbar, never over it). A plot docked on an edge keeps at least 280 px (the centre shrinks instead), the bottom dock opens taller (320 px) with a compact plot toolbar when short, and a narrow window keeps its title before its "docked left" caption. The last plot window's Close is dimmed and says why when pressed. Closing Style or Data puts keyboard focus on its toolbar button. The move-mode banner and the "view is not in the window layout yet" notice take over the toolbar row (nothing is covered and the desk does not move), and the notice no longer switches Style's sections. A dimmed Plot | Data button explains itself when pressed. Turning the layout on says how to switch back; the toolbar has a "Classic layout" button and the command palette "Switch to the classic layout". Dock buttons are 24 px, the caption and pressed-button colours meet contrast, F6 lands on the title bar, Alt+Shift+M from the Library explains itself, Escape in move mode says "Move mode cancelled", Float all no longer stacks Style over the first plot, the empty-centre hint hides under a floating window, and Tile all leaves Style where it is. In the window layout a collapsed Library (Ctrl+B) leaves a labelled "Library" button on a narrow rail; in both layouts its hidden controls can no longer be tabbed to.
- **Window layout (preview) usability fixes, round 2**: collapsing the Library (Ctrl+B or the title-bar button) no longer squeezes the plot area into a narrow column in either layout (it gives its width to the stage, or leaves the 28 px rail in the window layout). Below 1280 px the first switch-on keeps windows floating (as before), never touching the classic plot sizes or maximized state; Data and Analysis start closed and open floating above the plots. Known issue for the owner: at that width a full-desk floating plot can still sit under the floating Style window. reopening a window that would dock under a plot covering its whole edge floats it instead, so it never opens out of sight. The Data title bar keeps its mode ("following the plot", "pinned") instead of the "docked right" caption, shows a "linked" chip while its row selection is shared with the plot, and its pin names the mode; Data announces what it now shows when the focus, pin or input changes. Pin and Close keep their 24 px size in narrow title bars. Escape out of move mode returns focus to the window's title bar. The switch-on message stays 12 seconds and while the pointer or focus is on it. Splitters are named for the dock and windows they resize and report their size. The Preferences footer no longer says every setting stays on this machine.
- **Window layout (preview): the Analysis window and tool windows**: the window toolbar's **Analysis** button (also Window ▸ Analysis window and the command palette) opens one Analysis window for the focused plot's dataset; the classic Analysis Center and Workflow commands open it too while the window layout is on. It shows the dataset's technique and where it came from (recorded at import, your choice, or not identified, with "Looks like" suggestions from the X axis and units when nothing was recorded); "Treat as" overrides it for the guide, saved on the dataset with the project and undoable (a lazily loaded Origin worksheet loads its full data first), while plot defaults and the Analyze menu keep using the recorded technique. Below that, the five steps Inspect, Clean, Plot, Analyze and Report each say not started, done or out of date (Analyze and Report turn out of date when a saved result's data changed) and why, the next step is highlighted, and clicking a step reopens it (the Data window, the data filter, the saved figure or the figure setup, the latest result, the report). Then every analysis tool, grouped and searchable: a tool that does not fit is greyed out with the same one-line reason the Analyze menu gives, and tools that suit the technique are marked "suggested". Like Data it follows the focused plot and its ⚲ pin keeps it on one dataset; while pinned to a dataset that is not focused, its tools say to focus that dataset's plot rather than run on another. Analysis tools (Curve fit, Peaks, Statistics, …) now open as their own windows, one per tool, at the bottom by default or wherever you last put them: they dock, float, drag, take part in move mode, F6 and the announcements, closing one closes the tool and reopening it puts the window back where it was, and opening an open tool brings it forward. Each follows the focused plot; Curve fit, Peaks and Hysteresis have a ⚲ pin that keeps their input on one dataset (if that dataset is deleted they refuse rather than switch), and while one of them runs it is pinned to its dataset automatically and says so, then follows again. Other tools read the focused plot directly, so their pin is dimmed and says why. The shared input selection holds one tool's input at a time, so a pinned tool loses its pin, with a message, when another tool takes it. Placements, pins and the follow setting are saved with the project's layout; a tool window for a tool this version does not have is dropped when the layout opens, and the status line names it. Escape closes a docked tool as it closes a floating one, and closing a tool gives keyboard focus back to what opened it. While the Quick Figure Builder or Library tiles take over the desk, an open tool shows in its classic floating frame and comes back to its window afterwards, unchanged. The Inspect step opens Data only when Data would show the guided dataset, and says why not otherwise. Classic mode is unchanged: tools open in the side column as before. Not yet: opening an already-open tool from the Analyze menu or the command palette does not bring its window forward (the Analysis window does), a tool open when the layout is first turned on docks at the bottom rather than staying floating, and the Inspect step counts only the Data window, for this session.

### Changed

- **Faster start-up** (#932): about 15 kB less JavaScript loads before the app appears; worksheet editing, figure export and plot readouts load when first used. If one of them fails to load, the app says so once and changes nothing.
- **Peak analyzer (wizard) input line**: the line above the steps now says what the wizard fits: rows used of the worksheet's total, its own fit range (an open end shows as start / end), and how many rows with gaps (non-finite values) were dropped; the note beside it keeps the separate counts of excluded and filtered-out rows. When there is nothing to fit (a worksheet still loading, every row excluded, or a fit range holding no finite rows) the line shows the reason instead of disappearing. The rows fitted are unchanged.
- **Replacing a linked output (Curie-Weiss)**: a worksheet that the tool itself linked to its source is no longer treated as hand-edited, so Replace is offered for it, and the link is kept after the replace.
- **Curve fit, Peaks (find, fit, batch, wizard) and the Fit Y by X report now read their input through the same shared resolver as the other analysis tools.** Which rows are analysed is unchanged (excluded and filtered-out rows are left out; where a tool already honoured a reviewed row or X-range selection it still does). What changes is the refusals: a worksheet that is still loading, an explicitly empty row selection, or no rows left after exclusions and filters now stops with the resolver's reason instead of an empty fit (in the Peak wizard the segment is simply not drawn), and a Fit Y by X report requested while a lazy Origin book is loading waits on that load and reports its failure reason.
- **Pawley "→ Library", the reflectivity FFT "→ Library", the Magnetometry background subtraction (M(T) and M(H) paths) and the Hysteresis background subtraction now follow the shared result contract**: each output is ONE Undo step together with its Library result, repeating the same action on the same data adds nothing (the status line says "already added as ...", and the Pawley and reflectivity FFT "→ Library" buttons are disabled with that reason), and the output is marked "Out of date" when its source worksheet changes, recalculated or only marked per Auto / Manual / None. A different setting (channel, cell tie, window, fit fraction) is a new computation. The graph digitizer already skips a repeat Create; it has no source worksheet, so it has no Out of date marking. Reopening these tools from their results ("Open in ...") is not yet available.
- **Magnetometry tools (Background, Units, Internal field, Curie-Weiss), Hysteresis, Baseline and the test chooser now read their input through the same shared resolver as the other analysis tools.** Which rows are analysed is unchanged (Background, Units, Internal field and Baseline use every worksheet row; Curie-Weiss, Hysteresis and the chooser leave out excluded and filtered-out rows; Hysteresis also follows a reviewed row or X-range selection). What changes is the refusals: a worksheet that is still loading, has no rows left, has no usable response, or whose plotted X column no longer exists (it used to fall back to the time column) now stops with the resolver's reason in the tool's own message line (Curie-Weiss used to stop silently when no rows remained), Hysteresis names an X-designated column as the reason it cannot be analysed instead of "No response column", and the test chooser, which waits for a lazy Origin book to load before recommending, now reports the load failure reason.

### Fixed

- **Grouped plots break a level's line only at that level's own missing value** (#929): a non-finite value inside one level was bridged on screen while the export broke the line there; the screen now matches the export. The Graph Builder and Quick Figure previews draw interleaved levels as lines too, including on a log axis.
- **Reflectivity fit curves and bands go out of date with their data** (#933): every curve and band worksheet a fit added (not only the first) is marked out of date when the fitted data changes. A deleted curve worksheet shows the result as Incomplete.
- **A plot grouped by a categorical column drew no lines on screen when the levels interleave row by row** (for example rows A B C A B C, or a colour / symbol split): each level has data only at isolated rows, and the canvas drew nothing but the legend, while the exported figure showed each level as a connected line. Each level is now drawn as one connected line through its own points, in its own colour, as in the export. A line with a real gap in an ungrouped plot, axis breaks and facets are unchanged. A missing value inside one level of a grouped plot breaks that level's line on screen, as it does in the export; only the rows of the other levels are drawn across. Tests: `plotGroupSplit.levelMask.test.ts`, `regression-matrix-pixels.spec.ts`.
- **Recorded input X range now comes from the X column the tool used**: a result's recorded inputs (acceptance C9) took the X range from the worksheet's time axis even when the tool or batch selection read another column as X, so the range, label and unit could be wrong. Analysis batch, Fit Y by X, Curve Fit results, Baseline, Optical gap, Ellipse fit, Surface fit, the Magnetometry tools, Hysteresis background and Gadget FFT now record the range, label and unit of the column they actually used. The transforms (Resample, Average, Signal ops, SIMS), the FFT tools, Spectrogram, Spin asymmetry, Pawley, Frequency count, Kaplan-Meier, fit bands and the batch tools (Batch integrate, Peak batch, Baseline batch, Curve Fit summary; each worksheet's own column) declare theirs too. Where a tool does not use or say which column it read, no range is recorded rather than a guess. Tests: `resultInputsRecord.test.ts`, `resultLifecycleContract.test.ts`, `AnalysisBatchControls.dedupe.test.tsx`, `fitYByXAnalysisResult.test.ts`, `FitOutputSection.lifecycle.test.tsx`.
- **ROI cuts, Tabulate and RSM no longer fail silently**: ROI cuts Run / Stats / profiles with no box or dataset say what is missing, and a bound that is not a finite number is refused instead of sent to the server; Find peaks and the peak cuts say when the full dataset cannot be loaded; a Tabulate export or report whose full data has no finite rows says so, and its table is labelled a sampled preview while the worksheet is still loading.
- **Closing or cancelling Dataset Math mid-run no longer adds the output**: Combine A, B and Average N now stop when you press the new Cancel button (shown while they run), close the window or switch away; a run that is stopped creates no worksheet, no Library result and no recorded step, and shows no error. The "the units differ" message now appears only when the unit review actually declined; any other refusal says "not combined — nothing was created" or its own reason. The same fix covers SIMS Compare and SIMS Create (closing the window mid-Create adds nothing). Tests: `useDatasetMath.test.ts`, `AverageCurvesSection.test.tsx`, `SimsCompare.test.tsx`.
- **Fit buttons no longer fail silently or send empty data**: Surface fit, Ellipse fit and Optical gap now say so when the worksheet was removed or replaced while its full data loaded, or when no row is finite in every picked column (before, the button did nothing, or an empty series went to the backend). FFT thickness and Reflectivity FFT refuse a scan with blank or non-finite cells and say how many rows (before, a bare 422; dropping the rows is not done, provisional, owner to confirm) and report a vanished worksheet. The Recode mapping table and the Metadata cleanup change table are now marked "Preview (not saved)". Audit: `plans/RESULT_ACCEPTANCE_AUDIT.md` part 2.
- **Every result added to the Library now records its inputs.** A result committed by an "Add … as dataset" button (the shared result contract) now lists, for each input worksheet (up to 32 inputs and 64 channels each, with the true counts), its channels with units, the X label and unit, how many rows were included out of how many (excluded and filtered rows left out), and the X range of the included rows, beside the tool's own settings and version. Test: `store/resultLifecycleContract.test.ts`.
- **Baseline "Apply to N selected" now follows the shared result contract.** Each output is linked to its source with a Library result, goes out of date when its source changes (per the recalculation mode), and pressing Apply again for the same data adds nothing (no second set of outputs, no empty folder, no extra undo step). Still one Undo for the whole batch. Tests: `BaselinePanel.batch.test.tsx`.
- **Reflectivity fit "Add fit curves", "Add uncertainty bands" and the saved-fit curves are now one Undo step** (they used to need one Ctrl+Z per added worksheet). Test: `store/resultLifecycleContract.test.ts` (`addDatasetsOneStep`).
- **Running the same statistical test again on unchanged data no longer saves a second identical result**; it shows the saved one. A changed column, option, table or data still saves a new result. Test: `store/statisticalTestResults.test.ts`.
- **Peak analyzer batch table is dropped when the plotted channel changes**: a finished batch table no longer sits under a plot of another column. Picking other datasets, switching to another worksheet that has the same columns, and adding the batch's own table keep it; a run still in flight lands dropped.
- **Curve Fit "Write to worksheet" (result worksheet) and "Create summary worksheet" (batch) now follow the shared result contract.** Each output is one Undo step with a Library result that records its inputs, goes out of date when the fitted worksheet (or any batch input) changes, and pressing the button again for the same output adds nothing and says it is already added. The plot and panel stay where they were. Test: `components/workshops/curvefit/FitOutputSection.lifecycle.test.tsx`.
- **Reshape (transpose, stack, unstack, join, append, remove duplicates, fill missing, standardize), Dataset math, SIMS processing and comparison, and the Signal filters / Reduce XY now follow the shared result contract.** Each created worksheet has a Library result recording its inputs, goes out of date when ANY input worksheet changes, and repeating exactly the same operation on unchanged data adds nothing (the status says it is already added) instead of a second copy. A different setting or different numbers still make a new worksheet, and Pipeline Studio / macro replay still creates a new output each time. Test: `store/commitTransformOutput.test.ts`.
- **Signal Processing "Create" no longer makes a second identical worksheet**: the same recipe on the same unchanged source shows the one already made. "Re-run" from a result and pipeline replay still make a new one. Test: `lib/signalOutputGuard.test.ts`.
- **RSM map cuts (the cut tool, ROI and ruler integrate, sector / azimuthal wedge, and the peak-anchored cuts) now follow the shared result contract**: one Undo step with a Library result linked to the map, a repeat of the same cut adds nothing, and the cut goes out of date when the map changes. Test: `components/Stage/useMapRoi.test.ts`.
- **Running an analysis batch again on unchanged data with the same settings no longer saves a second identical result**; the status line says so. Changed data, settings or numbers still save a new one. Tests: `lib/analysisBatchDedupe.test.ts`, `components/workshops/analysisselection/AnalysisBatchControls.dedupe.test.tsx`.
- **Reflectivity "Add fit curves" / "Add uncertainty bands" no longer add a second copy after you reopen the file or the panel**: the curves a fit already added are found by the fit they point back to. Test: `components/workshops/reflectivity/reflFitCurves.test.ts`.
- **A digitized curve now records how it was calibrated**: its worksheet metadata holds the four reference points (pixel and axis value), the axis model and the number of traced points. Test: `components/workshops/digitizer/useDigitizer.test.ts`.

## [0.41.0] - 2026-11-22

### Added

- **Point labels from a column on any XY plot**: the Inspector has a new Point labels card. Pick a label column (text or numeric) and which points to label: all points, only the rows selected in the worksheet, or the top N by |y| (1 to 100). It is off by default, saved with the graph (and in undo), and a project that uses it is saved in a newer file version that older releases refuse to open rather than silently dropping it. The labels are laid out once and drawn in the live plot and in the vector export (PDF, SVG, EPS, PNG) from that one list, each in its curve's colour. Rows excluded from the analysis or dropped by the data filter are never labelled, nor are points with a blank label or a missing value. To keep the plot readable, crowded labels are thinned (the plot is cut into a 14 by 10 grid and each cell keeps one label, the one furthest from zero in |y|, so a 2,000-point plot shows at most 140), and the plot and the card say how many were left out. "All points" is refused above 2,000 points (nothing is drawn, with the reason shown) because a label per point is unreadable; use Top N or Selected rows there. With a label column set, the cursor readout also shows the row number and the label value of the point under the cursor. Nothing is drawn, and the plot says why, on a reciprocal axis, with exchanged X and Y, horizontal bars, a waterfall, a group, encoding, facet or secondary Y axis, curves on different X columns, or decade offsets on a log axis; a deleted label column turns the labels off. Text is cut at 32 characters.
- **Curve Fit result on the graph**: the Curve Fit Results tab has a "Result on graph" section that adds the fit as a text annotation: the equation (for closed-form models; others show `y = Model(x)`), each parameter with its uncertainty, R², and optionally N and parameter units. Choose Plain text or a LaTeX equation (mathtext, drawn the same on screen and in the PDF/SVG export; if a parameter name or unit cannot be written as LaTeX the plain text is used and the panel says so) and either automatic error-rounded digits or 2-6 significant figures. Nothing is drawn until you press "Add to graph". It is one line, anchored to the top left of the page, and an ordinary annotation: drag, resize, restyle or delete it. While the Curve Fit panel is open, a re-fit or an options change rewrites the same annotation in place (no extra Undo step); when the fit is out of date, or the fit is removed or back to a guess, the text gets "(out of date)" appended and "Add to graph" is disabled until you press Fit. Each model gets its own annotation (switching the model does not rewrite another model's). Text you edit by hand is never overwritten ("Replace my edit" regenerates it). The link to the fit lasts for the session: a reopened project keeps the annotation as plain text that no longer updates.
- **Initial-guess preview in Curve Fit**: under "Start values & bounds", tick "Preview initial guess on the plot" (off by default) to see the model drawn at the current start values, as a dotted line named "initial guess", before you fit. It follows every edit of a start value, and each parameter gets steppers: ‹ › nudge its start by 1 %, « » by 10 % (a start of 0 steps by 0.01 / 0.1, and a nudge stays inside the row's min and max). Start values you have not typed use the same data-driven auto start the fit would use. The preview is not a fit: it is not saved with the project, left out of the vector figure export (PDF/SVG), not listed as a result, not recorded in the fit recipe and not part of "Remove fit" (a screenshot or PNG of the canvas shows it, as it shows everything drawn), and it disappears when you switch it off, close the panel, or a real fit lands (edit a start value to bring it back). It is drawn only on the plot of the fitted worksheet when the plot's X is the fitted X, and not while a waterfall or decade offset shifts the plotted data (the panel says so). Models without a closed-form expression the plot can evaluate (for example Pseudo-Voigt, Voigt and the magnetic models) say so and draw nothing, and an invalid start table (a bad number, a minimum above a maximum) is refused with the reason instead of drawing a guess.
- **Fit overlays on any plot**: the Inspector has a new Fit overlays card with three options, all off by default. *Line of fit* draws the least-squares line for each plotted curve, optionally with a confidence or prediction band at 68, 90, 95 or 99 %. *LOWESS smoother* draws a locally weighted smooth curve (span 0.1 to 1). *Density ellipse* draws the 68, 90, 95 or 99 % normal-theory ellipse around the points. They draw in the live plot and in the PDF, SVG, EPS and PNG export from one calculation, are saved with the graph (and in undo), and a key on the plot and in the export names each one (for example "Line of fit: y = 2.04x + 0.31 (R² = 0.98, n = 42)"). Rows excluded from the analysis or dropped by the data filter are left out of the fit. An overlay that cannot be drawn honestly is not drawn, and the key says why: fewer than 3 points for a line, 8 for a smoother or 5 for an ellipse, all X equal, points on a straight line, more than 5,000 points for the smoother, or infinite values (blank cells are simply skipped). They are also not drawn on a log or reciprocal axis, with exchanged X and Y, on a waterfall, or on a large line plot that is thinned for display (switch the default trace to Scatter to plot every point); the export refuses a log axis or exchanged axes with an error rather than a misleading line.
- **Significance brackets and compact letters on box, violin, strip and bar plots**: in the Statistics stage's marks bar, "compare" (off by default) draws, over the groups you are plotting, either brackets with stars for the significant pairs (optionally with the exact p) or a/b/c letters (groups sharing a letter do not differ). The test is Tukey HSD over every pair, or Dunnett against a control group you pick (the first group by default); the p-values are the tests' own multiplicity-adjusted ones, with familywise alpha 0.05. The marks use exactly the groups the plot shows, so excluded and filtered rows are left out, and the value axis grows to hold them. The test, the correction and the star thresholds are written under the plot and in the exported figure, which draws the same brackets and letters (PDF, SVG, PNG, copy). Brackets show significant pairs only, and the note says so (or says no pair was significant). Nothing is drawn, and the reason is shown next to the control, when the comparison would be ambiguous: letters with Dunnett (it does not test every pair), faceted plots, a group with fewer than 2 values, fewer than 2 groups, a Dunnett control that is no longer a group, bar plots that are stacked, have several series or a fixed value range, or a plot that changed under the test. The choice is saved per plot type with the project; a project that uses it is saved in a newer file version that older releases refuse to open rather than silently dropping it.
- **Spectrogram (short-time FFT) in Signal Processing**: pick "Spectrogram · short-time FFT" to see how a signal's spectrum changes along its X axis. Choose one signal column, a window (Hann, Hamming, Blackman, flat top or none), a segment length in rows, the overlap in percent, the scaling (power spectral density, power spectrum or amplitude) and how each segment is detrended. The preview is a heat map with its segment, frequency and value ranges written out. "Add as map worksheet" creates a worksheet (X = segment centre, then frequency, then the spectrum) that the Map tab opens, linked to its source, in one Undo step; adding the same computation again is refused and names the existing worksheet, and a changed source marks it out of date. An unevenly spaced X axis is refused unless you tick "Resample an uneven axis onto an even grid" (off by default), and a segment longer than the data, an overlap of 100 % or more, or a result over 2 million cells is refused with the reason and nothing is added. Frequency is in cycles per X unit; excluded and filtered rows are left out.
- **Five more tests in Statistical tests** (Analyze ▸ Statistics), reaching statistics that existed only in the backend. Each reads the same analysis rows as the other tests (excluded and filtered rows left out), shows the input line, and saves its tables as a result like the other tests.
  - *ROC / AUC / Youden cutoff*: pick a 0/1 outcome column and a score column. Gives the AUC, the Youden-optimal cutoff (score at or above it counts as positive) with its sensitivity and specificity, and the full ROC curve table. An AUC below 0.5 is called out, since it means a lower score predicts the outcome. An outcome that is not coded 0/1, or has only one outcome, is refused.
  - *Logistic regression* and *Poisson regression*: a response and predictor columns, with coefficients, p-values and confidence intervals plus odds ratios (logistic) or rate ratios (Poisson). A logistic response that is not 0/1 and a Poisson response that is not whole counts are refused.
  - *Chi-square goodness of fit*: observed counts against equal expected counts, or against an expected-counts column. Negative or zero counts, and an expected column whose total differs from the observed total, are refused; nothing is rescaled for you.
  - *P-value adjustment*: Holm (default), Bonferroni or Benjamini-Hochberg on a column of p-values, shown next to the originals. Values outside 0 to 1 are refused.
  - Results saved before these options existed still reopen.
- **Conditional formatting for worksheet columns**: right-click a column header and choose Conditional format... to colour its cells with up to two value rules (greater than, less than, between, or NaN/empty) and one 2- or 3-colour scale over the column's own min to max. Colours come from the theme (green, amber, red, accent, two series colours), so they follow the light/dark theme and accent. The first matching value rule wins and the scale colours the rest; NaN cells, infinities and a column with a single value get no scale colour, and a reversed "between" range is refused with a message instead of applied. It is display only: stored numbers, copies, exports and plots are unchanged, a selected column or cell keeps its selection colour, and only the visible rows are coloured, so a large sheet scrolls as before. Each change is one Undo step, "Clear conditional format" removes it, and the rules follow their column when columns are inserted, deleted or moved. They are saved with the project and restored on reopen; a project that uses them is saved as a workspace v7 file, which older versions refuse to open rather than silently dropping the formatting.
- **Clean data transforms in Reshape & combine**: three new operations under Data, each previewed live (first rows, size, warnings) before Create adds one new derived worksheet; the source worksheet is never changed.
  - *Remove duplicate rows…*: by chosen key columns (X, any column, text columns) or the whole row, keeping the first or last of each group in the original row order. Text columns stay aligned. When duplicates differ in a non-key column it warns that those values are lost.
  - *Fill or drop missing values…*: linear interpolation on X (only between two present values that bracket the gap; never extrapolates), carry the previous value forward, or drop rows missing a value in the ticked columns. Anything that cannot be filled stays blank and is counted in a warning. Dropping every row, or interpolating a categorical column, is refused.
  - *Z-score / min-max / rank columns…*: z-score uses the sample standard deviation, min-max maps to 0..1, rank is 1-based with ties sharing their average rank. Blank cells stay blank; the standardized columns are renamed (for example "T (z-score)") and lose their unit. A constant column or a categorical column is refused with the reason, never turned into zeros.
  - Each is recorded as a replayable Pipeline step (one undo step, warnings stamped into the result's metadata), editable in the Pipeline panel, and replays on other files. The exported Python script marks these steps as not reproduced.

### Changed

- **Origin fit-link tables no longer clutter the Library**: opening an `.opju` project that holds many `TableN` books of `cell://` links (the small tables Origin keeps beside a fit, with rows such as Intercept and Slope) now lists them together in one collapsed "Origin link tables" group marked "linked cells not resolved", instead of dozens of text books among your own. Nothing is removed: every table is still imported and opens from the group. The values those links point to are still not recovered. Books with real numbers, or real text that merely mentions a link, stay where they were.
- **Resample, Average curves, the ROI cuts workshop (box / sector / chi cuts and the batch's cuts and summary table), the ROI gadget's FFT and Frequency count now follow the shared result contract**: each output is ONE Undo step together with its Library result, repeating the same action on the same data adds nothing (Resample's Create names the datasets already added and keeps them picked; Average says "Already added as ..."; a batch lists the cuts already added as skipped instead of counting them new; the gadget and Frequency count say so), and the output is marked "Out of date" when any of its source worksheets changes (every curve of an average, the match dataset of a resample), recalculated or only marked per Auto / Manual / None. A different box, grid or setting is a new computation. The gadget's FFT also refuses a spectrum whose worksheet changed since it was computed. Row statistics adds live formula columns to the same worksheet, not a new one, so it is unchanged. Pipeline and macro replay of Resample and Average are unchanged.

## [0.40.1] - 2026-11-22

### Fixed

- **Projects with fit overlays are saved in the newer file version**: a graph that uses Fit overlays was saved so that v0.35 to v0.38 would open it and silently drop the overlays; it is now saved in the same newer version as the other recent additions, which those releases refuse to open instead.
- **macOS installer and auto-update for 0.40**: the v0.40.0 macOS build ran out of memory while type-checking, so 0.40.0 shipped without the macOS `.dmg`, the macOS server bundle and the auto-update manifest. The release build now has enough memory (#870). No app changes since 0.40.0.

## [0.40.0] - 2026-11-22

### Added

- **"Open in <tool>" now works for the multi-source outputs**: the Peak batch table (in the Peak analyzer's Batch mode), the Batch integrate trend (in the Peaks panel's Batch integrate window) and Spin asymmetry (R++ and R--) reopen with every recorded source, the recorded settings (recipe and trend X, windows, baseline, alignment, or both channels' columns) and, for the two batches, the plotted channels they ran on. A missing source opens the tool without the settings and names how many are gone; a source changed since is named in a notice (the commit still refuses a stale computation); a Peak batch recipe that is no longer saved is not swapped for another one and blocks Run until you pick one, and an edited recipe is flagged. Replace writes into the same worksheet and result in one Undo step and goes through the column-layout check, and the replaced result now lists the worksheets it was computed from this time. A fit band still cannot reopen: its covariance, free-parameter count, weights and fit range are not recorded, and the button says so.
- **Replace says so when another result already holds the same computation**: with Replace chosen, a computation identical to a different current result (an earlier "Add as a new output") is refused with the reason, naming that result, instead of silently showing it and replacing nothing; the button explains the same. "Add as a new output" still goes to the existing result.
- **A reopened tool's editing session ends when the tool closes**, even if its panel never loaded (a failed lazy chunk), so a later manual open no longer starts from the old result's settings with Replace preselected.
- **Replace keeps your figures and plots working when a result's columns change**: "Open in <tool>" → Replace now matches columns by name. When every column a plot window, figure, saved graph, graph curve, inset, `sheet()` formula or other result uses still exists, they follow their columns (even when the new result reorders them) in the same single Undo step, and columns nothing uses may be added or dropped. If a used column would disappear, or its name is duplicated, Replace is disabled with the reason by name (for example "Replace would remove column ‘χ’ used by figure “Figure 2”") and "Add as a new output" stays available; the check runs again when you commit. A derived worksheet that reads the output blocks a column change.
- **An Origin lazy book arriving is no longer mistaken for an edit, and results are re-checked when it arrives**: installing a book's full data no longer moves a workbench run's "Out of date" key when nothing but the book arrived (a run started on the preview lands current), while a change you make to the rows still does, and an install that drops exclusions it cannot map still does. When a lazy book installs, the committed outputs and linked results built on it are checked against what they were computed on, and anything that reads the book is marked out of date if exclusions had to be dropped; Auto mode recalculates, Manual only marks, None tracks nothing, and statistical snapshot results keep judging themselves by their fingerprint.
- **Review inputs for the statistics tools**: Distribution, Outlier screening, Fit Y by X, Multivariate, Variability chart, Statistical tests and the Test chooser now open with a "Review inputs" card: the shared input line and row-policy note (including the lazy-load and failed-load refusals) plus the tool's own column picks and settings exactly as the next run will read them. A pick not made shows "not picked" and the line refuses; the data-free power test says it reads no worksheet data. Defaults and row policy are unchanged.
- **RSM peaks / strain, the ROI cuts statistics and batch summary, the Test chooser, the built-in phase indexer and the MagTools Background / Demag readouts say when a result is out of date**: a changed peak count, box, wavelength / tolerance / peak list, fraction, geometry, plotted channel or source rows marks the result "Out of date" and withholds Compute strain, the peak cuts, Export CSV, Label on plot, Run / Report and the fit / N readout until you run it again (buttons and defaults are unchanged). The roadmap's "no shared workbench shell" gap is closed with a per-tool audit table (`plans/ANALYSIS_CAPABILITY_ROADMAP.md`).
- **FFT thickness, Reflectivity FFT, Pawley and the statistical tests say when a result is out of date**: once a setting, the picked channel or the source rows change after a run, the result is marked "Out of date" and "→ Library", the Pawley reflection lines, and a statistical test's Copy / Export CSV / → Report are withheld until you run again (each still runs only on its button; a statistical test still clears its output when its picks, parameters or test change). A run whose settings changed while it was running no longer lands as current, and an answer for a dataset you have since left is dropped. Surface fit now retires its result when a start value or bound is edited (it stayed current and could be added as a worksheet), and a fit on a lazy Origin book is no longer silently discarded in Ellipse fit. Distribution, Fit Y by X, Multivariate, Variability, Outlier screening, Hysteresis, Optical gap and Williamson-Hall were audited: they already recompute or clear their result on every input change, and are now pinned by tests.
- **Refusals are told from errors by type**: the Curve fit, ODR, equation, Compare models, Global fit, Model scan and Batch integrate alerts no longer compare message text to decide whether a message is a refusal or a failure; what you see is unchanged.
- **The last result-producing tools say when a result is out of date**: Bumps / DREAM fits (model, plotted channels, rows / data and, for DREAM, the sampling budget), the reflectivity fit (parameter table, bindings, data settings, graded layers, bound data), the Curie–Weiss fit (data and fit settings, back on its source worksheet), the Peak analyzer batch (the fitted datasets) and every batch over selected worksheets (the worksheets asked for or their data; Curve fit's batch also its start table and weighting) mark a result "Out of date" and no longer apply, plot, add, export or summarize it as current until you run again. A Curve fit By table shows "Out of date" instead of the previous levels while it refits. The reflectivity DREAM run, which is always of a stored fit record, was checked and is unchanged. Applying fitted values to the reflectivity model keeps its fit current. Fixed: an older fit-band answer could replace a newer band when the transport did not abort. The reflectivity fit's curves can no longer be added after the model radiation is changed (the fit is out of date).
- **The other fit tools say when a result is out of date**: the Peaks panel's Fit all together / Fit each (when the find settings change), ODR, the custom-equation fit, Compare models, Global fit, Model scan, the Peak analyzer's model fit and Batch integrate mark a result "Out of date" once the data, channels, picks, start / bound table, windows or settings it ran with change, and an out-of-date result is no longer reported, exported, written to a worksheet or trend, drawn on the plot or applied until you run again (a fit still runs only on its button). A fit or comparison whose inputs changed while it was running no longer lands as the current result. Their refusals (nothing to fit, a bad table) show apart from request failures in the shared alert.
- **Curve fit and the Peak analyzer's Find peaks say when a result is out of date**: Curve fit's Fit now runs on the shared workbench shell (still button-only, same defaults and saved fit); the result is marked "Out of date" when the model, start / bound / held values, weighting, plotted channels or data changed since it ran, and an error clears when the settings it ran with change. Find peaks (step 2) marks its list out of date when the find settings or the trace change, without re-finding over your edits. Their failures show as the shared alert, a refusal apart from an error.
- **Closing Reshape & combine stops a Create already running**, so nothing is created after Close (and after Close during a review dialog's answer). **Resample's batch Stop** now aborts the request in flight instead of waiting for that dataset; it is reported as stopped and creates nothing. The Stop button reads "Stop".
- **Progress bars for the long Curve fit and reflectivity jobs**: model scan, bumps / DREAM, global and compare fits, and the reflectivity DREAM uncertainty run show the shared progress bar (indeterminate until the job reports a fraction), with the percentage before the message.
- **More tools on the shared preview shell**: SIMS Process / Compare / Region previews, the ternary, pie and vector-field figure previews, and Curve fit's equation check (now aborted when you keep typing) use `useWorkbenchPreview`; delays and defaults are unchanged. A figure preview's error message now clears as soon as its inputs change.
- **Previews say they are not saved**: Signal Processing (and its filters), Reduce rows, Resample / align, Reshape & combine and Baseline mark a live preview "Preview (not saved)" and show "Previewing…" while one is computing (Baseline: while an estimate is redone; the first one is the "Estimating…" button), and Baseline marks an estimate "Out of date" once the method, a setting, the anchors or the input change. The five tools now share one preview / error / commit shell (`components/workshops/workbench`); their defaults, debounce delays and outputs are unchanged.
- **Batch over selected worksheets for the XRD and reflectivity reductions and the Curie–Weiss fit**: FFT film thickness, Reflectivity FFT, Pawley refinement and Curie–Weiss each get a closed-by-default "Batch over selected worksheets" section. A worksheet is its analysis view (excluded and filtered-out rows left out) with its own X axis, and its intensity / reflectivity / susceptibility is the column with the panel's channel name; every other setting is the panel's, the same for all worksheets. A missing or duplicated column, a worksheet that records a different X-ray wavelength than the panel uses, a Q-versus-2θ mismatch or an x range in another unit (Reflectivity FFT), a non-2θ axis (FFT thickness, Pawley), or a raw-moment response (Curie–Weiss, whose sample mass belongs to one sample) is an error row, never a guess; the other worksheets still run. Cancel stops between worksheets, a settings change starts a fresh table, and one batch result lands in the Library and the Result book. The Pawley batch records the refined cell and fit quality (not the model worksheet). XRD reference sticks and the Reflectivity model fit have no batch (decided, see the analysis roadmap, D2). Single-run behaviour is unchanged.
- **Hysteresis By**: after picking a categorical column, the loop analysis runs once per level (Mean |Hc|, |Mr|, |Ms|, squareness, loop area and SFD peak, with units in the headers), on the same H and M the single run reads; a level with fewer than 20 finite field/moment pairs, or a plotted X that is not a declared magnetic field, is an error row, and By is blocked while a Library row or range selection restricts the run. **Save By result** records it like the other By tools. Williamson–Hall has no By (decided: its input is a peak list, not a column).
- **Curve fit By aborts**: changing the model, weighting, start values or levels (or closing the panel) now cancels the level fits still running instead of letting them finish unseen.
- **Peak analyzer batch** drops a finished table when the chosen recipe changes (a run in flight finishes, then is dropped); picking other datasets or moving the plotted channel keeps it.
- **Save By result for every By table**: Find peaks, Peak analyzer, Baseline, Signal Processing, Surface fit, Optical gap, Ellipse fit and Curve fit can record their By table, once a By column is picked, as one result with a row per level (the same rows the panel shows) in the Library and the Result book. The button is new and opt-in; By itself and every default are unchanged. A failed level is a Failed row, saving again without a change is refused, Undo removes the result and offers Save again, and the result goes Out of date when the worksheet changes. Curve fit's saved row holds each parameter with its error, R², RMSE, the weighting and start values, and the Library selection's rows or range when it narrowed them.
- **Batch and By for the statistics tools**: Distribution, Fit Y by X and Outlier screening can run over the worksheets selected in the Library (a new, closed-by-default "Batch over selected worksheets" section). Each worksheet is read on the column(s) with the same name as the panel's pick, on the same rows as the single run (excluded and filtered-out rows left out); a worksheet without that column, with two of that name, or (Fit Y by X) whose columns would need a different analysis is an error row, and the others still run. Cancel stops between worksheets. One batch result lands in the Library and the Result book. Outlier screening also gains **By** (each level screened on its own values), and its By table can be saved with **Save By result** as one result with a row per level. Every single-run default is unchanged.
- **Result book extended** to saved statistical tests (every Run), Williamson–Hall results, Williamson–Hall comparisons and analysis-batch results: the same "Result book" tab, with the test name as the method and a settings line of only what that test reads (alpha, alternative, groups or columns, the correction, sums of squares, criterion), the peak inputs and wavelength / K factor for Williamson–Hall, and the tool's saved settings for a batch. Sections are the saved tables in saved order, then any figures; Reopen in tool is offered only where a tool can reopen on the result (not for comparisons or batches). A result whose settings cannot be read has no book tab. Overview stays the default tab.
- **Result book** for saved Distribution, Fit Y by X, Multivariate, Variability chart and Outlier screening results: a new "Result book" tab in the result workspace reads the result top to bottom. One header names the inputs (the same input line the tool shows, while the result is current), the method, the settings, the warnings and whether it is current; below it every saved table and figure is a collapsible section in one fixed order (tables, then figures) with Copy table, Send to report (just that table), Open as worksheet and Create editable figure, plus Reopen in tool, Expand all and Collapse all. An out-of-date result shows its saved input and values with the reason, and its report, figure and reopen actions stay disabled. The other tabs and the default Overview tab are unchanged.
- **Surface fit, Ellipse fit, Peak wizard, Tabulate, Pie and Ternary** show the shared input line (what they analyse, and that excluded and filtered-out rows are left out and selected rows and the plot range are not read). Their rows and defaults are unchanged.
- **Signal Processing "Use excluded/filtered rows"**: on by default (the single run still uses every worksheet row, as before). Turn it off to run on the analysis view; the input line and its note say which, and the choice is saved with the recipe, so a saved recipe, a replay and a recalculation of the linked worksheet use the same rows.
- **Baseline, Optical gap and the magnetometry tools** (Background, Units, Internal field, Curie-Weiss) state their input and row policy in the shared input line. Their rows are unchanged (Baseline and the magnetometry conversions use every row, Optical gap and Curie-Weiss leave excluded and filtered-out rows out).
- **One input line for analysis tools**: Curve fit, Peaks, Distribution, Outlier screening, Signal Processing, Fit Y by X, Multivariate, Variability chart, Statistical tests and the Test chooser now state what they analyse in the same form ("Input: sheet · X · Y · N of M rows · range") with the exact row policy under it (whether excluded and filtered-out rows, selected rows and the plot range are used). Tools keep their own defaults; where they differ (Signal Processing uses every row, the statistics tools leave excluded and filtered-out rows out) the line says so.
- **Shared "add result as dataset" contract**: Surface fit, Optical gap and Ellipse fit outputs now land as one undo step together with a Library result; clicking Add again on the same computation creates no duplicate (the button says it is already added); a change to the source marks the output Out of date in Auto and Manual recalculation mode (None tracks nothing), and that state survives save and reopen.
- **Baseline subtract, Tabulate export, Peak batch table, Batch integrate trend and Fit band plot** now use the same contract: one undo step with a Library result, no duplicate on a repeat click (two clicks while a baseline is still being fetched make one worksheet), and the output goes Out of date when its source changes (for the two batch tables, when ANY of the datasets they summarise changes).
- **FFT thickness "→ Library", spin asymmetry and the magnetometry outputs (normalization, demag, Curie–Weiss)** now use the same contract: one undo step with a Library result, no duplicate on a repeat click, and the output goes Out of date when its source changes (for spin asymmetry, when either R++ or R-- changes). Open in tool stays disabled for them, with the reason.
- **Open in <tool>** for committed outputs of Surface fit, Optical gap, Ellipse fit, Baseline and Tabulate (result workspace and the Library result's menu): the tool reopens on the recorded source with the recorded settings. The next commit replaces the old output worksheet in place (same worksheet and Library result, one undo step), or adds a new one if you choose "Add as a new output". A missing or changed source opens the tool with a notice instead of quietly using other data, and an output worksheet edited since it was added is never replaced. Batch tables and fit bands show the action disabled with the reason.
- **Floating Column** plot type (gallery tile and a Series card "Floats from the series above" option): each bar spans two Y columns, low to high, on screen and in the exported figure.
- The cursor readout of a **stacked series** shows its running total beside its own value.
- A large Curve Fit's saved fit curve now reaches "Add to Report" from a saved figure and the Figure Builder preview and Export, as it already did on Figure Pages and batch PDFs.

### Fixed

- **A run whose rows changed while it was running no longer lands as current** in FFT thickness, Pawley, Reflectivity FFT, Surface fit, Ellipse fit and Optical gap (#863, #866).
- **An edit made while a recalculation pass runs now marks derived worksheets out of date**: a source edited mid-pass left a worksheet the pass had already re-derived reading Current over the pre-edit numbers. The edit is now applied when the pass finishes under the usual mode (Auto recalculates once, Manual marks stale, None tracks nothing); Undo/Redo history and bursts of edits are unaffected. (A cell edit to the very worksheet whose correction the pass is writing at that instant is still overwritten by that correction.)
- **Analysis results stay honest across features**: a Curie–Weiss output is no longer overwritten with its source's columns by a recalculation; undoing a Replace of an out-of-date result keeps it marked out of date; a Signal Processing run that leaves excluded/filtered rows out refuses (Create) or stays out of date (recalculation) when rows are excluded or filtered while it runs; an exclusion made during a recalculation still marks committed results out of date; changing a statistics batch setting mid-run no longer allows a second batch at once; and a saved Signal Processing By result no longer records "Use excluded/filtered rows", which By never applies.
- **Late or stale answers in the RSM, ROI and Test chooser tools**: peaks found for a dataset you left no longer appear (or draw on the map) under the next one, a strain answer after Clear is dropped, a Find peaks on a lazy Origin book no longer discards its own result, the ROI box statistics no longer show another dataset's numbers when you return to a dataset, and a Test chooser answer for columns you changed in flight is dropped.
- **An out-of-date Curve fit could still be reported or written out**: after the data, weighting or any fit setting changed, "→ Report", "Corner plot…" and the Bands / Fit report / Output to worksheet sections still acted on the old numbers; they now wait until you press Fit again.
- **Closing Reshape & combine while its unit-mismatch review was open** left the dialog up, and confirming it silently created nothing; Close now dismisses it.
- **Baseline no longer subtracts an estimate under settings it was not computed with.** Changing the method, a parameter or the anchors after Estimate used to leave Subtract enabled, and the output recorded the new settings over the old baseline; Subtract now stays disabled, with the reason, until you Estimate again. An estimate that answers after the method or dataset changed, or after Close or Clear, is dropped instead of being drawn on the plot.
- **Cancel while a Signal Processing filter (median, despike, LOWESS, (de)convolution, Hilbert, inverse FFT) or Reduce rows is creating its worksheet now creates nothing**; before, the worksheet still appeared after the window closed. A recorded transform whose answer arrives after Cancel is never added.
- **A finished batch table no longer sits under changed settings** in Find peaks, Baseline, Signal Processing, Surface fit, Optical gap and Ellipse fit: changing a setting that the per-worksheet values depend on clears the table (the saved Library result is untouched), as the statistics batches already did. A batch still running when the setting changes finishes, saves its result with the settings it ran with, and then clears. Curve fit and Hysteresis keep their tables.
- A linked **Signal Processing** worksheet whose recipe uses the analysis view ("Use excluded/filtered rows" off) now reads Out of date after a save and reopen when only the source's exclusions or Data Filter changed (its saved fingerprint covered the raw data only). Files saved before this are still judged on the raw data until saved again; a full-worksheet recipe is unchanged.
- **Fit Y by X, Multivariate, Variability chart, Statistical tests and the Test chooser** no longer compute on the downsampled preview of a not-yet-loaded Origin worksheet; the input line says it is loading and they run once the full data arrives (a report or recommendation requested meanwhile still waits for the load, as before). If that load fails the line says so and why, instead of waiting forever (this also applies to Distribution and Outlier screening).
- **Curve fit's custom equation mode** now fits the same worksheet, columns, selected rows and X range as the other models when opened from the Analysis Center or a worksheet selection (before it used the active worksheet and the plotted columns, and fell back to the active worksheet after the chosen one was deleted).
- **Distribution and Outlier screening** no longer compute on the downsampled preview of a not-yet-loaded Origin worksheet; they say the worksheet is loading and run once the full data arrives.
- **Curve fit and Peaks** no longer switch to the active worksheet when the worksheet chosen in the Analysis Center (or from a worksheet selection) has been deleted; they say it is no longer available.
- **Reflectivity model and SLD profile**: clicking Simulate or SLD profile again on an unchanged model no longer adds a second identical worksheet; it selects the existing one.
- **Excluding or filtering worksheet rows** now marks linked derived worksheets and committed analysis outputs Out of date (Auto recalculates, Manual marks them, None tracks nothing), the same as editing a cell; saved statistics results already followed the filtered/excluded view.
- **Undo and Redo of a cell edit, row exclusion or data filter** now notify recalculation like the edit itself: in Auto a linked derived worksheet or committed output is recalculated to the restored data (before, it could keep showing "Current" for data that no longer existed), Manual marks it Out of date, None tracks nothing; the Redo stack is kept.
- **Graph digitizer Create** no longer adds a second identical worksheet on a repeat click (it has no source worksheet, so there is no Out of date marking).
- **Distribution Save result** now blocks a repeat save of the same data and settings for good (before, only the open window remembered it, so reopening the window or a reopened project allowed duplicates); Save works again after Undo or deleting the result.
- **Williamson–Hall Save result** is available again after Undo removes the saved result (it stayed "already saved").

### Changed

- **Curve fit's batch table resets on a settings change, like the other plot-column batches (owner decision 2026-11-22)**: changing the model, weighting, error scaling or start table now drops the finished table (and its summary worksheet and plot chips) instead of keeping it marked "Out of date"; a batch still running when a setting changes lands dropped. Run the batch again to refit. Edits to the worksheets asked for or their data still mark the table "Out of date". The Result book stays off as the default tab and saved statistics snapshots still go "Out of date" in recalc mode None (both unchanged, recorded in the analysis roadmap).
- The input line no longer prints "X:" for tools that have no X axis (Multivariate, Variability chart, Statistical tests, Test chooser, Distribution, Outlier screening). The Baseline header now reads "Input: sheet · X · Y · rows" instead of "sheet: Y vs X".
- Optical gap, Surface fit and Ellipse fit explain a refusal (for example, no rows left after exclusions) instead of sending an empty request.
- Distribution, Fit Y by X, Variability, Outlier screening and Multivariate share one duplicate-save check and one undo step for Save result; behaviour is otherwise unchanged. Snapshot results still go Out of date by data fingerprint in every recalculation mode, including None.
- **Peak find is ~2x faster on large traces** (1M rows: 70 s to 36 s): the SNIP clip runs as a compiled `numba` kernel with the same results, and falls back to the previous numpy code where numba is unavailable.

## [0.39.0] - 2026-11-21

### Added

- **Origin plot kinds** (#787, #791, #794): stacked area, horizontal bars, grouped and stacked columns, 100 % stacks, histogram + cumulative pages, and pie / doughnut layers draw as Origin draws them. Kinds not yet supported (floating columns, vectors, bar-of-pie, ...) are left out with a note rather than drawn wrong.
- **Origin category axes** (#784, #792): text labels on screen and in export; Divide-by and Formula tick labels from `.opju` and `.opj`.
- **Origin error bars** (#778, #788): asymmetric and X errors, band style, double plots; your own error bindings survive an Origin re-apply.
- **Keyboard access to the 2-D plot** (#761): data cursor, zoom, pan, reset.
- **Analyze menu as navigator** (#764): disabled items say why, plus recent analyses and existing results.
- **Signal Processing on several sheets** (#760) groups its outputs and offers "Overlay these N".
- **Result workspace** (#765): choose which outputs to Freeze when a result has several.
- **Resizable Inspector** (#762); the Library header stays put when scrolled.

### Changed

- **Origin import opens the project's first graph** (#771) instead of the raw book; unresolved figures group under one collapsed Library node (#772).
- **Origin figures look like Origin** (#779, #781, #786):
  - no phantom curves, and the recorded X wins;
  - every panel of a multi-layer page is kept; top-axis layers draw as one plot;
  - cross-book double-Y; thin lines at a 1-pixel minimum; pale colours are darkened but keep their hue;
  - page text is placed correctly, and script buttons are hidden.
- **Tool windows dock** (#766): Baseline, Peaks, Signal Processing and Waterfall no longer cover the plot's Y axis.
- **Workspace files** holding fields older versions would drop are written as v7 (#792), so an older quantized refuses them rather than losing data.

### Fixed

- **Origin `.opju`** (#769, #770, #775, #777): hidden plots stay hidden; restyled scatter plots keep their colours; 199 more graph pages decode; every graph page Origin lists is accounted for.
- **Origin `.opj`** (#780): each curve reads its own X and full column names; hidden plots are left out; symbols take automatic colours.
- **Origin import edge cases** (#773, #774, #792): graph-only and unsaved Data Connector projects open; a book renamed only by case binds; fidelity codes are accurate.
- **Origin legends** (#793) keep a genuine "(2)" in a column name; reversed axes keep their tick labels on screen and in export.
- **Tiny Origin symbols** (#794): sizes below 2 now draw (they drew nothing before).
- **Import polish** (#768): the loading status clears; notes stay inside the frame; fit-sheet legend labels are readable.
- **Plot legend** (#763): no empty "peaks" row before peaks exist.

### Internal

- **Origin corpus regression check** (#785): `gate.py --origin` compares every project before and after a change and fails on unexplained differences.
- **Decode ledger** (#783) and a split of project docs into per-area files and skills (#789).
- **Robustness** (#767, #776, #782): the figure gallery harness is repaired; a corpus-wide visual check runs against Origin's own images; five load-sensitive timing tests are robust.

## [0.38.0] - 2026-11-17

### Added

- **XRD indexing against built-in phases** (#757):
  - Pick a phase from the built-in database (Si, Ge, Au, Ag, Cu, Al, Pt, MgO, SrTiO₃, Al₂O₃, ZnO, GaAs, ...) and a wavelength. Your peaks are matched to their (hkl) with d and Δ2θ, and the labels can be placed on the plot.
  - The Peaks window gains a d (Å) column on 2θ axes and one-click Export CSV / Copy.
- **Batch fit → parameter vs X** (#751): after a batch fit, one click plots a fitted parameter against temperature, field or the number in each sheet's name.
- **Baseline on several spectra at once** (#755):
  - Apply to N selected runs the same baseline on every selected spectrum as one undo step. Each sheet's columns are matched by name.
  - The outputs are grouped in a folder, with an Overlay these button.
- **Undo history and Edit ▸ Cut / Copy / Delete** (#758):
  - Edit ▸ Undo history lists the last 20 steps; click one to jump back, and Redo returns.
  - Cut, Copy and Delete work on the surface you last worked in.
  - The command palette now finds "peak table", "d-spacing", "Scherrer", "tau vs T" and "batch fit".

### Changed

- **Origin export** (#746): six exporter fixes, each proven by reading the export back into Origin.
- **Window titles** (#747):
  - The project name is shown in the window title.
  - The export view is titled by the window it was opened from.
  - Several dropped text files give one combined import note.
- **Journal export** (#748): multi-panel pages use the preset's real height, and the superscript minus renders in every journal preset.
- **Peak "Fit all together"** (#749) converges reliably and reports real ±1σ uncertainties, with a warning when the fit is poor.
- **Library** (#750): a single-sheet workbook is one row.
- **Multi-panel export** (#752):
  - The grid fits itself to the panels you add, starting at 1×2.
  - The save note is one line.
  - Single-series panels drop their legend.
- **One waterfall** (#753): the menu command draws the waterfall and the Channels slider tunes it, as one undo step.
- **Project round-trip** (#754):
  - A reopened project keeps markers-on-data with a dashed fit.
  - Save suggests the project or dataset name instead of `workspace.dwk`.
  - The title bar shows the project.
  - Undo straight after opening no longer empties the project.
  - Short log axes label 2 and 5 within a decade, on screen and in export.
- **Signal Processing** (#755): the preview gives a normalised curve its own scale, and the X note shows the real column name.
- **Accessibility** (#756):
  - The page has proper landmarks and a valid menu bar.
  - Help buttons sit outside card headers.
  - The Library splitter resizes with the arrow keys, and double-click resets it.
  - The Curve Fit model search shows a real list.
  - The light-theme active tab has stronger contrast.

## [0.37.0] - 2026-11-17

### Changed

- **First plot after import** (#740):
  - Monitor columns are left off the default plot: temperature against a non-temperature X, status or setpoint columns, readbacks in X's unit, and constant columns.
  - Log Y turns on for positive data spanning more than 3 decades.
  - x,y,z grids whose x and y share a unit open as a map.
  - The import toast offers a one-click undo: Linear Y, Line plot or Plot all.
- **Publication-style axis numbers** (#739):
  - Tick labels drop digit grouping and use a true minus sign.
  - Very small or very large axes show mantissas with a ×10ⁿ factor at the axis end, on screen and in export alike.
  - Each worksheet column uses one number notation.
- **Fit and peak defaults** (#737):
  - Curve Fit uses the visible X range while the plot is zoomed.
  - A poor fit shows a warning status instead of a green one.
  - The CI column wraps instead of being clipped.
  - Peak Analyzer finds at most 9 peaks and defaults to pseudo-Voigt for XRD/Raman, keeping the fit within its time limit.
  - All peak tables share one value ± error format.
- **Import recovery** (#738):
  - The import wizard always shows the file's raw lines with 1-based line numbers, even when parsing fails.
  - Failure toasts say why ("the file is empty", "header but no data rows") and fold together when several fail.
  - A "Lost connection" banner offers Reload.
- **Density and chrome** (#741):
  - Library rows are more compact.
  - Double-click opens a dataset; rename it from its name when it is open, or with F2.
  - Legend arrows appear on hover.
  - The plot toolbar is a single Tab stop.
  - Light-theme inputs and buttons are clearer.
  - Annotations show a $…$ hint with a live preview.
  - First run has a single empty state.

### Fixed

- A column holding NaN in a decimal-comma (or point-decimal) file is no longer turned into categories. Direct import and the wizard now share one numeric-column rule (#738).

## [0.36.0] - 2026-11-16

### Added

- **Auto-update from source** (#734): a worksheet can follow its file while a
  measurement is still writing it. New rows appear as the file grows; a
  half-written last line waits until it is complete. Your edits are respected:
  if you changed values, names, units or category labels, the update is one
  labelled, undoable step ("Auto-update replaced your edits"). Library ▸
  "Read the source file now" re-reads on demand.
- **Many datasets** (#735):
  - Shift-click selects a range in the Library tree, and Ctrl+A selects every
    visible dataset.
  - The selection bar's Plot makes one overlay graph with a legend. Its
    legend drops file extensions, and when every curve shares a unit, that
    unit moves to the Y title, on screen and in export.
  - Panel grids keep each panel's own X range unless the panels share an X
    quantity.
  - Multi-panel export can use datasets as sources.
  - Importing several same-shape files offers an overlay.
- **Column names from comment headers** (#732): a `#` or `%` comment line
  just above the data such as `# H (Oe)  M (emu)` now names the columns and
  sets their units. Free-text comments are left alone.
- **Decimal-comma files recognised from the whole file** (#732): a `;` or tab
  file whose other columns prove decimal commas (`0,5`) imports without the
  wizard. Any point-decimal cell keeps the old fail-safe refusal.
- **Command search finds daily-job words** (#731): save, gaussian, Tc, Oe or
  tesla, APS/Nature presets, fonts, annotate, "FC minus ZFC", axis range.
  New commands: Set Column Values…, Copy figure, Select all datasets. Curve
  fit and Peak analyzer are also listed under Analyze ▸ Fit / Peaks.
- **Analysis extras** (#725): surface fit z = f(x, y), Tauc optical-gap fit
  and ellipse fit.
- **Automation** (#727): read `.dwk` workspaces from Python, a data-operation
  API, `qz run` for headless recipes, and fuller script export.
- Tick-label prefix/suffix; recode mappings are saved in the project (#726).
- **Interactive 3-D view** on the Map tab (and in the waterfall workshop):
  drag to rotate, wheel to zoom, arrow keys / +/− / 0 from the keyboard, and a
  hover readout of x/y/z for surfaces, 3-D scatter (optional drop lines) and
  3-D waterfalls. The export draws the angle and zoom on screen. A workspace
  saving a 3-D view still saves as `.dwk` version 6.

### Changed

- **Usability pass** (#719, #720, #722, #723):
  - the Inspector follows what you have selected;
  - first-run guidance;
  - readable fit results;
  - uniform selects and icons, with one meaning per glyph;
  - one export view with a true-size preview and readable presets;
  - analysis windows dock into the Inspector column.
- Peak Analyzer starts from sensible defaults, and fit overlays no longer drive
  the Y autoscale, on screen or in export (#721).
- Import failures, Undo and the peak-fit status now report what actually
  happened; the open project follows undo/redo (#728).
- Startup loads about 19 kB less JavaScript (#724).

- 3-D map exports are now **orthographic** (no perspective, as in MATLAB and on
  screen), draw the surface at full grid resolution (up to 500 cells a side), fit the axes to the data
  without padding, and no longer depth-shade scatter points. Re-exporting an
  older 3-D figure therefore looks slightly different from the earlier file.

- Theme: Preferences > Appearance now offers "Follow system" alongside Dark and
  Light, and the page picks the OS colour scheme before first paint (no dark
  flash on a light OS). New installs follow the system; existing users who
  already saved a theme stay pinned to it until they pick "System". Help and
  meta text is larger, wraps instead of ellipsizing, and several status/muted
  colours were darkened or lightened to meet WCAG AA contrast.

### Fixed

- **Large imports with unordered X draw in seconds** (#733): a 100k-row file
  whose X is not sorted took about 3 minutes to first paint and now takes
  about 6 s; 1M rows now paint instead of hanging.
- Hysteresis: loops that sample H = 0 exactly report Mr and squareness;
  squareness is blank, not 1, when Mr or Ms is undefined (#730).

## [0.35.0] - 2026-11-16

### Added

- **Exchange X–Y axes** (plot right-click menu, like Origin's): swaps a plot's axes without
  touching the data; autoscale, bar plots and export follow the swap (#717).
  A workspace using it saves as `.dwk` version 6, which 0.34 refuses to open.
- Origin-style keyboard shortcuts, and **Ctrl+S saves back to the file you
  opened** instead of always asking where (#717). Opening or starting another
  workspace resets the target, so Ctrl+S can never write over the wrong file.
- Worksheet grid: a cell cursor with keyboard navigation (arrows, Home/End,
  PageUp/Down, Enter/Tab, F2, Esc, Delete, Ctrl+C/X/V/D/A), type-to-edit, a
  column menu (insert/add/delete/move, edit Long Name/Units/Comments, number
  format, sort on up to three keys) and a row menu (insert/delete/move
  rows), plus File ▸ New workbook.
- Worksheet import/export: a timestamp X axis shows calendar dates on
  screen, in the grid, and in every export; dotted (`14.11.2026`) and
  year-first date formats are recognised; Excel import keeps Long
  Name/Units/Comments header rows and text columns; File ▸ Export ▸ Export
  worksheet… writes CSV, TSV or Excel (Long Name/Units rows, text and date
  columns, one tab per sheet); File ▸ Import ▸ Import as sheets of one
  workbook… combines several files into one workbook with switchable sheet
  tabs.
- Analyze ▸ Average multiple curves…: averages two or more curves onto a
  common X grid (the union of every curve's X, or a set step over their
  overlap), reporting mean, sample SD, SEM and N; SEM is bound as the
  averaged curve's error bar automatically. Also at
  `POST /api/transform/average`.
- Peak labels: `{hkl}`/`{phase}` template tokens resolve to the nearest
  loaded XRD reference stick within a 0.2° 2θ tolerance (adjustable in the
  label dialog); a peak with no stick that close shows neither token.
- Error columns ▸ Computed: add √Y (counting statistics, clamped so a
  zero-count point never gets a zero error), a percent of Y, or a constant
  as a linked formula column bound as a series' Y error — it recomputes
  automatically whenever the underlying data changes.
- Axis dialog: reverse the Y or Y2 axis, a secondary top X axis (1/T,
  Bragg d-spacing, or linear), grid line styling, X label rotation and an
  axis offset — matched exactly between the screen and every export.
- Export: a multi-page PDF (one open figure per page) from the batch
  exporter; EPS alongside PDF/SVG/PNG; Plot ▸ Display ▸ Apply Graph
  Template… / Paste Format to Graphs… restyles a whole folder or Library
  selection in one undo step; the plot-type gallery adds violin, double-Y,
  polar, waterfall, stacked panels and ternary.
- Plot styling: hollow or solid symbol fill and per-series error-bar
  styling (cap, width, color), matched on screen and in export; right-click
  a brushed selection to Exclude selected points / Include selected points
  / Include all points (one undo step, honoured by fits and exports);
  double-click a curve to open Plot Details (color, line, symbol, error
  bars).
- Background (unfocused) graph windows now draw their own legend and
  shapes, so tiled windows stay visually consistent regardless of which one
  has focus.
- Live multi-dataset graphs (#661): **Plot selected together** now makes a
  graph that stays linked to its source sheets (a cell edit, a row mask or a
  re-import reaches it) instead of a frozen "overlay (N)" copy, and **Add
  curve from…** adds a curve from any dataset to an existing graph. Each Y
  is drawn against its own X column (Origin's nearest-preceding-X rule) on
  screen and in export, and the Y-axis title joins the visible curves'
  quantities ("R1, R2 (ohm) / V (V)").
- Axis dialog: the top X axis can be any expression of the bottom axis
  (`1240/x`, `sqrt(x)`), labelled only over its finite, monotonic stretch
  (#662). Log2 and probability (fraction or percent) scales, custom tick
  positions with optional labels, and an axis crossing the other at a value
  (#685). Screen and export share one contract.
- Library: tick saved editable figures and export them as one multi-page
  PDF, in tick order (#662).
- Worksheet: Find/Replace (Ctrl+F / Ctrl+H) over text or whole cells, in the
  sheet or a selection, replace-all as one undo step (#662).
- Layer Contents (#665): one dialog lists a graph's curves to remove,
  reorder, re-bind to another dataset/X/Y, or add from any dataset. Dropping
  a Library dataset or book onto a graph adds its Y columns. **Link X axis
  with…** shares zoom and pan between named graph windows; **Link Y axis
  with…** does the same for the primary Y range (#685).
- Masking: Select Rows draws a 2-D box, a right-click on a data point offers
  Mask / Unmask this point (#665), and the Lasso Mask tool masks (Shift:
  unmasks) the points inside a free-form outline (#685). All use the
  worksheet's row exclusion, so fits and exports follow.
- Data-driven marks (#667): marker size from a column (with a size key),
  drop lines to the X or Y axis, a natural cubic spline connector (strictly
  ascending X only; loops stay straight with a notice), and SD/SEM of
  replicate columns as a computed error source.
- Graph layers (#668): **Insert ▸ Inset graph / Image / Table** places
  Origin-style layers on a plot: an inset graph of any datasets' curves on
  its own axes, a PNG/JPEG/SVG image, or a table typed or filled from
  worksheet rows. Drag to move, corner grip to resize; the vector export
  draws the same layers. A graph template does not carry layers: like
  curves, they count as the graph's data.
- Peak models (#673): split (asymmetric) Gaussian, Lorentzian and
  pseudo-Voigt, Pearson VII, Fano/BWF and Doniach–Šunjić shapes, and peak
  ties by offset, ratio or area ratio (for XPS doublets), with the
  coefficient fixed or fitted and its error propagated.
- Signal ops (#674): median filter, despike, LOWESS, convolution and
  deconvolution, Hilbert envelope, inverse FFT, and Reduce XY (bin, merge
  duplicates, every Nth point), in the Signal Processing and Resample
  workshops. Rows are never re-sorted; operations that need uniform or
  monotonic X refuse other data. Also at `POST /api/transform/sigop`.
- Set Column Values (#675): a full dialog with a target picker, function /
  column / operator browsers, a From/To row range and a live preview. New
  worksheet functions `erf`, `erfc`, `gamma`, `lgamma`, `round(v, n)`,
  `floor`/`ceil` with digits, seeded `rnd`/`normal`, `interp(v, X, Y)` and
  `nan`, checked against numpy/scipy. **Fill column with** row numbers, a
  linear sequence or random values, and **Set row count**.
- Import legacy Excel `.xls` workbooks (#677). This adds `xlrd`
  (BSD-licensed) as a core dependency.
- Map tab: a contour/map of scattered XYZ points, interpolated and labelled
  as interpolated; collinear or too few points are refused (#677).
- Function Plot workshop: draw y = f(x; params) as a live curve on the
  focused graph (#677).
- Plot styling (#678): a colour gradient across a graph's curves (viridis,
  plasma, magma, cividis, cool-warm, turbo; even, reversed or ordered by the
  number in each legend label), symbol details (edge and face colour,
  transparency, draw every Nth marker) and a shaded Y error band.
- Worksheet user-parameter rows (#683): named per-column parameters
  (Temperature, Sample) under the header, usable in legends (`{Name}`) and to
  order curves.
- Fitting (#683): By-level fits honour the panel's weighting per level, and
  Global fit gains **Compare datasets**, an extra-sum-of-squares F-test of
  shared versus separate parameters.
- Curie–Weiss and demagnetization correction propagate a symmetric,
  same-unit applied-field error column in quadrature with the moment error
  instead of refusing the run (#683).
- **Copy figure** (#686) reports which formats actually reached the
  clipboard ("as vector (SVG) + PNG" or "as a 300-DPI PNG (not vector)").
  An opt-in native Windows clipboard path for `qz --desktop` puts the
  figure on the clipboard as SVG, PNG and a bitmap together, like Origin's
  *Copy Page* (see Known limitations and `docs/desktop.md`).
- `qz convert FILES... --to {csv,xlsx,dwk} --out DIR` (#687) converts Origin
  `.opj`/`.opju` projects without Origin: every book and sheet, a summary
  line per file and `convert-report.json`. A book with undecoded columns or
  an unrecovered X is reported and not written unless `--allow-partial`.
- Public Python API (#687): `quantized.api` gains `read_origin_books`,
  `convert_origin_project`, `save_table` and `fit_model`.
- Multiple Y axes (#692): assign a series to Y3, Y4, … (up to Y8) from the
  Inspector's Channels card or Plot Details. Each extra axis sits outward on
  the right with its own range, scale, tick step, number format, label and
  colour (**Plot ▸ Y Axis Settings…** or double-click the axis), on screen and
  in export.
- Saved figures keep their fit curve. A plot window's figure saves the fit
  its graph draws (with the Curve Fit band, and a Peak Analyzer fit's fitted
  background), so Save editable figure, Figure Page panels, Batch Figure
  Builder output (each worksheet's saved fit is redrawn from its parameters),
  Library multi-figure PDFs, Send to report and Analysis Results' Build
  source figure all carry it. A fit belongs to the window that drew it: other
  windows on the same worksheet do not show it, and it comes back when its
  window takes focus, after undo (also when you changed the plotted X or Y
  before fitting), and when a project or autosave reopens. If the
  worksheet's rows, excluded rows or column roles have changed since, the
  saved curve is not drawn (the export says it was left out). Fitting marks
  the project changed, so the autosave keeps it; opening a project and
  putting its saved fit back does not.
- Reopening a project made before this keeps its fit: the focused window's
  Curve Fit curve is redrawn from the saved parameters, over the rows that
  were fitted (no re-fit). If the model cannot be evaluated, the fit is out
  of date, the fit never recorded its X or Y, or its curve is not on the
  plot, nothing is drawn and the status line says why. The Curve Fit panel
  then offers Remove fit for that saved fit.

### Changed

- Peak markers and an estimated baseline are previews, not figure content:
  they are not saved with a figure and go when their panel closes. A Peak
  Analyzer model fit and its fitted background are results: closing and
  reopening the panel keeps them (its baseline step no longer replaces a
  fitted background with an estimate), and they are saved with the figure.
  (This replaces
  the gap-audit-6 lane K acceptance item "a two-peak fit reopens with the
  peaks overlay": the model curve and fitted background reopen; the peak
  markers do not.)
- API: `POST /api/export/figure`, `/api/export/figure-page` and
  `/api/export/figure-batch` take an optional `analysis_overlays` list (one
  boolean per `y_keys` entry) that marks fit, band, baseline and peak series,
  and return **422** when it is not exactly one strict boolean per `y_keys`
  entry.
- Analysis tools compute on each Y's own X (#666): baseline, magnetometry,
  batch integrate, the peak tools and Curve Fit used the plot's shared X, so
  on a sheet laid out `T1,R1,T2,R2` R2 was analysed against T1. Curve Fit
  records the X it used.
- Fit, baseline, peak and derivative overlays are drawn only on the X and Y
  they were computed on (#679, #689). Hiding a curve hides its overlays, and
  a fit whose recorded X no longer matches the plot is not drawn. Export and
  Copy figure say when they leave out an overlay the canvas draws; a legacy
  fit with no recorded X opens without the fit, with a **Re-fit** button.
- **Export script** writes a runnable Python script on `quantized.api`
  (`.py`) instead of `macro.qzm` (#687). Imports, corrections, reset and fits
  become API calls; steps with no API equivalent are kept as comments that
  say so.
- `qz convert` and `quantized.api.save_table` never overwrite an existing
  file unless asked (`--overwrite` / `overwrite=True`), and never write over
  one of their own inputs (#687).
- **Send to Origin** asks before sending to the Origin session you already
  have open, and sends nothing on cancel (#688).
- A successful import closes the Import Wizard; the worksheet shows text
  columns in the file's column order; the worksheet toolbar folds its
  less-used buttons into a "…" menu; column insert/delete/move are recorded
  in the macro (#670).
- Workspaces that use a feature v0.34.0 cannot keep are saved as `.dwk`
  version 6 (see Upgrade notes); every other workspace is still saved as
  version 4 (5 with transform steps).
- Install hints in error messages now name the real PyPI package,
  `quantized-lab` (for example `pip install quantized-lab[desktop]`). The
  bare `quantized` on PyPI is an unrelated project.
- Automatic ticks on the plot's linear, numeric main axes are spaced as
  matplotlib spaces them: about 5–9 majors instead of the ~20 a tall Y axis
  used to get. On screen, X keeps at least three ticks when its labels fit,
  but a very narrow plot (under about 215 px for a 2–298 K sweep) still shows
  two. Labels carry one decimal count per axis ("0.0090" beside "0.0095"),
  up to five decimals. Insets, Y breaks and date axes keep their own spacing.
- 0.34.0's "an export marks the same tick positions the screen drew" is
  narrowed. Only Export figure and Copy figure from the focused window, and
  that window's Publication preview, send the screen's increments, and they
  send them as hints that all three share. Batch export, Send to report,
  Figure Page and other saved figures of the same dataset never carry them.
  The export follows a hint only when the axis gets at least two ticks and
  at most one interval more than matplotlib's tick budget for that axis
  (its `get_tick_space`, capped at 9). That is the case for a default-size
  export of a typical plot, but not always for a short axis at the default
  fonts. Otherwise matplotlib spaces that axis itself, with at least three
  ticks on X, and the export warns, for example "X ticks re-spaced for the
  export size". A typed increment always wins, and an invalid hint is
  rejected (422).

### Fixed

- Leaving the app idle, switching plots and coming back no longer leaves
  stale or missing overlays, ticks or status messages (#717).
- The eager JavaScript bundle is about 6 kB smaller, so the app starts a
  little faster (#717).

- An exported PDF/SVG/EPS of a graph with a fit, band, baseline or peak
  overlay titled its Y axis "signal, fit, 95% CI low, …"; it now reads
  exactly as on screen ("signal").
- Origin `.opju` graph pages are recovered with their per-layer axis ranges,
  checked against Origin itself (#676, #681, #682).
- Origin `.opju` curves bind to the sheet they plot (#684) and to their own
  X column (#690); NLFit report graphs embedded in a workbook no longer
  attach phantom curves to it (#690).
- Origin project import no longer drops valid column headers and reports
  columns it could not read (#664).
- "Import as sheets of one workbook…" no longer offers to create a folder
  for the files (#670).

### Upgrade notes (from 0.34)

- **Hiding a curve now hides its fit, baseline and peak overlays** (#679).
  A 0.34 project saved as a "fit line only" plot (data curve hidden) opens
  with the fit hidden too. To show only the fit, make the curve transparent
  or remove its line and markers instead of hiding it.
- **Each Y now uses its own X for analyses** (#666). On a sheet with more
  than one X column, re-running an analysis saved in a 0.34 project can give
  different numbers from the ones it recorded, because 0.34 used the plot's
  shared X.
- **Export script now writes a `.py` file**, not `macro.qzm` (#687). 0.34
  never read `.qzm` back, so no file stops loading, but scripts you kept are
  a different format now. A fit step recorded before its start values and
  bounds were saved exports with a printed warning and uses automatic
  starts.
- **`qz convert` refuses to overwrite** existing files; pass `--overwrite`
  to replace earlier outputs. It never writes over an input.
- **The native Windows vector clipboard is opt-in**: set `QZ_WIN_CLIPBOARD=1`
  and run `qz --desktop` with the `desktop` extra. Otherwise Copy figure
  works as before.
- **Opening new files in 0.34.0**: a workspace that uses graph layers, Y3+
  axes, a colour gradient (on a graph or in a saved Graph Builder spec),
  linked Y axes, live multi-dataset graphs, column comments or number
  formats, the new axis options (log2, probability, custom ticks, crossing,
  grid styling, top axis, reverse, rotation, offset) or the new publication
  (export) series styles is saved as `.dwk` version 6. v0.34.0 refuses it
  ("unsupported workspace version: 6") instead of opening it without those
  features and losing them on save. A workspace without them stays version 4
  and opens in 0.34.0. The new per-series styling on a graph (hollow
  symbols, symbol details, error-bar style, size by column, drop lines,
  spline) does not bump the version: 0.34.0 keeps it, though it does not
  draw it. A copied workbook follows the same rule (transfer version 2,
  which 0.34.0 refuses to paste).
- Graph templates kept in the app and exported Plot Recipe files have no
  such gate: 0.34.0 reads the fields it knows and applies them without the
  rest. Graph templates live in the browser profile, so after going back to
  0.34.0 on the same machine, the first template 0.34.0 saves rewrites the
  list without the newer fields (gradient, Y3+ axes, new styles) of
  templates made in this version. (Recipes saved inside a `.dwk` are part of
  the version-6 rule above.)
- `qz convert` writes `.dwk` version 3, which this version migrates on open.
- A figure's saved fit curve is not gated: 0.34.0 opens such a project (it
  stays version 4) but drops the saved curves, keeping each worksheet's saved
  fit recipe. Back in this version, only the focused window's Curve Fit curve
  is redrawn from that recipe. Lost until you fit again: the Curve Fit band,
  the fit in every other window and in every editable figure (including
  Figure Pages, Build source figure and Batch Figure Builder output), and
  fits with no recipe to redraw from (Peak Analyzer and its fitted
  background, Quick Fit, equation, ODR, global, bumps and reflectivity).

### Known limitations

- The native Windows "Copy figure" is opt-in and works only in the
  pywebview window (`pip install quantized-lab[desktop]`, `QZ_WIN_CLIPBOARD=1`,
  `qz --desktop`). The Tauri desktop installer does not include it. Elsewhere
  Copy figure uses the browser clipboard: SVG where the browser allows it,
  otherwise a 300-DPI PNG.
- No EMF on the clipboard: no permissively licensed EMF writer exists, so
  Office 2016 and earlier paste the PNG.
- Extra Y axes: at most Y3–Y8. Group, encoding, facet, axis-break and
  multi-panel views draw Y3+ series on Y1 with a note, on screen and in
  export; Figure Page panels drop Y3+ axes with a note; insets skip the extra
  series; a series assigned to a missing axis falls back to Y1.
- Writing matrix books as true Origin matrices stays opt-in, as in 0.34.0.
- The exported Python script does not reproduce every step: formula
  columns, transforms, paste and append, background subtraction, data edits,
  weighted fits and fits on a row selection are written as comments, and the
  script stops at the first such data step. Error-column bindings are not
  recorded.
- 0.34.0 opens a version-4 or version-5 file that uses the new worksheet
  functions (`erf`, `gamma`, `interp`, …) or the new signal operations, but
  cannot compute them: 0.34.0's formula engine reports `unknown function
  "erf"` for such a computed column, and a recorded signal-operation step
  fails when run (`"sigop" is not a single-output transform`). The formula and the
  step are kept, so the file works again in this version.
- `.xls` import reads legacy (BIFF) workbooks. A `.xlsx`, TSV or HTML file
  renamed to `.xls` is detected by its content instead.

## [0.34.0] - 2026-11-14

A **major feature** release: the Origin-replacement sprint. Quantized can now
stand in for OriginPro for daily lab work: opening Origin projects, publication
figures, curve fitting and peaks, and worksheet operations.

- **Origin projects:** header-driven `.opj`/`.opju` readers (48/49 public `.opj`
  and 258/274 public `.opju` projects import), matrices as maps, bar/column/
  histogram graphs restored, graphs that cannot be rebuilt reported with
  Origin's saved image, designations driving plots, Set As, `.opj`/`.ogs`/
  Origin ASCII export.
- **Fitting:** 71 Origin built-in fit models with Origin's parameters, statistics
  matching statsmodels/scipy (weights, bands, adjusted R²), Curve Fit and Peak
  Analyzer usability.
- **Figures:** export matches the screen, page setup, fonts, Origin rich-text
  escapes, axis breaks, independent styled windows.
- **Worksheet:** undoable data sort, `sheet()` cross-worksheet links,
  uncertainty propagation, quoted CSV numbers, row statistics.

Known limit: writing matrix books as true Origin matrices is opt-in
(Preferences) until it has been checked by opening the file in Origin.

### Added

- Publication figures: the Export dialog sets the figure's width and height
  (in, cm, mm or px) and the right-axis label; the Publication preview's
  Canvas group sets the page size too. Page setup, Export and the preview all
  edit the same page, and Page setup now opens at the size an export already
  uses (6 × 4 in).
- Publication preview: separate title, axis-label, tick-label and legend font
  sizes, and a font picker listing the fonts the export can render. Arial and
  Helvetica render in Liberation Sans, Times New Roman in Liberation Serif;
  a font that falls back is reported.
- Labels accept Origin-style rich text — `\+( )` superscript, `\-( )`
  subscript, `\g( )` Greek, `\b( )` bold, `\i( )` italic — on screen and in
  every export (docs/rich_text_labels.md).
- Region shades span the full plot height by default, with a per-shade
  toggle; they show on log axes. A reference line or shade outside the axis
  range is marked "(off-scale)" on screen and reported by the export.
- Graph windows are independent: importing data or opening a Library item
  never restyles a window you have styled (it opens in an unedited or a new
  window), each window keeps its own plot mode, and double-clicking a Library
  dataset another window already shows brings that window forward. Windows
  maximize, tile and cascade, and closing a styled window asks first.
- Axis dialog (double-click an axis, or Plot ▸ Axis…): scale (linear, log,
  ln, reciprocal), limits, major increment, minor ticks, tick direction,
  number format, divide-by factor (its "×10ⁿ" sits at the axis end, as in the
  export) and font sizes, for X, Y and Y2.
- Y-axis breaks: Break from / Break to on the Axis dialog's Y and Y2 tabs
  (or Plot ▸ Break y-axis…) elide a stretch of the axis, with break marks, on
  screen and in every export.
- Plot ▸ Plot type… gallery (line, scatter, line + symbol, area, column,
  stacked column, box, histogram, contour); Column / Bar charts from a
  summary table draw a bound error column as the whiskers ("from column").
- Style templates, recipes and Copy / Paste Format apply to plain CSV
  datasets, carrying style only (never another graph's limits, breaks or
  annotations); error columns are bound consistently across the Channels and
  Error columns cards; an XYZ map picks its X, Y and Z columns.
- The exported legend of a waterfall lists the top trace first, as the
  screen does, and an export marks the same tick positions the screen drew.
- Worksheet column menu ▸ Set As (X, Y, Z, Y Error, X Error, Label,
  Disregard), Origin's column designations: one undoable step, saved with
  the workspace, honoured by the default plot, Graph Builder and the .ogs,
  .opj and consolidated-CSV exports.
- Origin's own ASCII export (Long Name / Units / Comments rows above the
  data) imports with names, units and comments in place, by direct import
  and in the Import wizard; when the three header rows are ambiguous the
  import says which rows it used and the wizard lets you choose them.
- Origin upload cache: opened Origin projects are kept on disk (per user,
  private, up to 2 GiB, least recently used first) so their books still
  load after a restart. `qz upload-cache [info|clear]` and Preferences ▸
  Interaction ▸ Origin upload cache ▸ Clear… remove them.
- A truncated or partly copied .opj is reported (import toast and Origin
  fidelity) instead of importing silently, for the header versions where
  the recorded file size was measured reliable.
- .ogs and .opj exports write every Origin designation (Y error, X error,
  Label, Disregard, Z, a second X) and column comments; the .ogs default
  graph plots every Y against its own X with its error bars.
- Graph Builder seeded from a worksheet or a recovered Origin graph puts
  Y-error columns in the error wells instead of listing them as series.
- Library Tree rows say how to open them ("Double-click to open").
- Curve fitting now includes 33 of Origin's built-in fit functions, with
  Origin's names, parameter order, formulas and default bounds:
  - Peak Functions: Gauss, GaussAmp, Lorentz, a true Voigt, PsdVoigt1/2,
    LogNormal and Asym2Sig.
  - Exponential: ExpDec1/2/3, ExpDecay1/2/3, ExpGro1/2 and ExpGrow1/2.
  - Growth/Sigmoidal: Boltzmann, DoseResp, Hill, Hill1, MichaelisMenten,
    Logistic, Logistic5, SLogistic1, SGompertz and SWeibull1.
  - Polynomial, Power and Waveform: Poly5, the 9th-order Poly, Allometric1,
    Sine and SineDamp.

  Polynomials of order 6, 7 and 8 and a line through the origin
  (Proportional) are added alongside them.

  Each one has a starting guess computed from the data, so most fits work
  without hand-tuned starting values. Origin's `Logistic` appears as
  "Logistic (Origin)" because the original Logistic model keeps its name.
  `docs/fit_models.md` lists every model with its formula and its Origin Help
  page. A model scan with no model list fits the original models plus nine
  of the new ones; the rest can be added to the scan by name.
- Curve Fit weighting: **Direct (weight column)** uses a column as the
  weights themselves, and **Scale errors with √(reduced χ²)** (on by default,
  as in Origin) can be turned off to treat error bars as absolute.
- Custom equation fits derive blank starting values from the data: leave a
  guess empty ("auto") instead of typing one. New functions: natural log,
  min/max, gamma, Heaviside/step, a conditional `if(cond, a, b)` with
  comparisons, the Voigt profile and Bessel functions.
- Global fits can hold parameters fixed and report errors with either
  covariance method.
- A fit that stalls on a parameter, or whose model is undefined at the
  fitted values, is reported as not converged with the reason.
- Worksheet column formulas speak more of Origin's language: `col(A)` and
  `col("Long Name")`, `cond ? a : b`, 1-based indexing and inclusive ranges
  (`A[1]`, `sum(A[1:10])`), `cumsum`, text comparison in conditions, and
  `sheet("Name", A)` to read another worksheet. A `sheet()` link follows its
  worksheet through renames, column changes, Append Project and workbook
  Duplicate/paste, and errors (never re-points) when the worksheet is
  deleted; reading itself or closing a circle is refused.
- Smoothing, the derivatives and the cumulative integral in Signal
  Processing propagate a bound Y uncertainty (squared weights, independent
  input points; the result is the diagonal only), with an inline "Drop
  uncertainty for this output" choice. A further linear step on an output's
  already-correlated uncertainty is refused with the reason.
- Data ▸ Rows & summary ▸ Row statistics: mean, SD, min, max, sum and N
  across ticked columns, per row, as computed columns in one undo step.
- Data ▸ Rows & summary ▸ Frequency count: bins a column into a new
  worksheet (bin start/end, count, cumulative count, percent, cumulative
  percent); values are binned against the table's own published edges.
- Signal Processing ▸ Apply to selected sheets…: the dialog's current setup
  on each selected worksheet, with a preflight, per-item status, Cancel and
  one undo step.
- The worksheet statistics footer also shows sum, SE of mean, variance,
  range and the missing count.
- Unstack can pivot on a text column, and defaults to the column with the
  fewest distinct values (2–20) rather than the first numeric one.
- A text column's header offers Sort by text.

- Calculators ▸ Film stack also predicts where each layer and the substrate
  appear in a reciprocal-space map for a chosen asymmetric reflection
  (H 0 L), default (103): Qx, Qz (Q = 2π/d, as in the RSM workshop), 2θ, and
  ω for grazing incidence and grazing exit. Coherent layers line up with the
  substrate in Qx; relaxed layers sit at their own.
- Calculators ▸ Film stack: build a layer stack on a substrate (add layers by
  hand or from the reference phases, reorder, remove) and get, per layer, the
  mismatch to the layer below, the Matthews–Blakeslee critical thickness,
  whether it stays coherent, the in- and out-of-plane strain, the strained c
  with its (00L) 2θ, and the cool-down thermal strain. Cube-on-cube stacks
  with a Poisson ratio per layer for now. Also at `POST /api/epitaxy/stack`.
- The orientation-aware mismatch card can now search supercells: it lists
  coincidence-lattice matches of the film plane on the substrate plane within
  a chosen strain and area, each with the cell counts, the strain along both
  axes, the in-plane rotation and the epitaxial relationship (film [uvw] ∥
  substrate [uvw]; 4-index for hexagonal cells). GaN on c-plane sapphire now
  finds the √3×√3 R30° match; TiN on Si(001) finds the 4:3 domain match. Also
  at `POST /api/epitaxy/coincidence`.
- Calculators ▸ Substrates has an orientation-aware mismatch card. Pick a
  film phase and a substrate phase with their planes (hkl or hkil); it
  compares their in-plane lattices, Bravais centering included, along both
  axes, with the area and angle mismatch. Si(100) and Si(111) now differ, and
  Fe(001) on MgO(001) gives the rotated −3.7 % match. Supercell (coincidence)
  matches are not searched yet. Also at `POST /api/epitaxy/surface-net` and
  `POST /api/epitaxy/net-mismatch`.
- Calculators ▸ Crystal and Calculators ▸ Substrates can now fill a lattice
  from a built-in table of 52 reference phases (substrates, metals, oxides,
  perovskites, semiconductors and others), ported from the MATLAB toolbox.
  On the Crystal tab the phase sets the crystal system and the whole cell; on
  the Substrates tab it sets the film's a for the mismatch and
  critical-thickness cards. The table is also served at
  `GET /api/reference/phases`.
- Magnetometry ▸ Units now normalizes the moment on a basis you choose:
  none (raw moment), mass, area, or volume. Each basis offers only its own
  output units: emu and A·m² for raw moment, emu/g and A·m²/kg for mass,
  emu/cm³, A/m and kA/m for volume, and emu/cm² and A·m²/m² for area. The
  basis is never inferred from metadata.
- The sample is described with value-and-unit rows for mass, volume, area,
  width, length, diameter and magnetic-film thickness. The magnetic-film
  thickness is labelled as distinct from the substrate. Changing a unit
  converts the entered number, so the physical value stays the same.
- A live, read-only calculation summary shows the computed area or volume,
  the divisor, the source and output units, the factor and the equation
  before you apply. A missing, zero, negative or non-numeric field disables
  Apply, and the panel names that field.
- Apply creates a new dataset and never changes the imported values. The new
  dataset's provenance records every input with its entered unit and
  canonical value, the basis, the output unit, the factor and the formula,
  so a reopened project reproduces the result exactly.
- A "Use metadata values" button fills the profile from the dataset's
  metadata. It runs only when you press it, fills only the fields the
  metadata states, and does not choose a basis. A Quantum Design
  `SAMPLE_MASS` header carries no unit, so it is filled as mg only as an
  assumption, and the panel asks you to verify it. It is not filled at all
  when the header's `MOMENT_UNITS` is not "0" or the moment is in A·m².
- Sample profiles can be saved by name and loaded into the form for other
  measurements. A saved profile is applied only when you load it. Saved
  profiles are stored in the workspace (`.dwk`), up to 200 of them, and
  saving or deleting one can be undone.
- The Units tab keeps its basis, profile and output unit when you switch to
  another Magnetometry tab and back.
- New backend route `POST /api/magnetometry/normalize`, backed by the pure
  `calc.sample_geometry` and `calc.magnetometry_normalization` modules.
  Tests check its conversion factors dimensionally, including
  1 emu/cm³ = 1000 A/m. The A/m, A·m²/kg and area-normalized units are
  documented SI extensions beyond the MATLAB `convertMagUnits`.
- Origin `.opj` matrix books open in the Map view, with Origin's X/Y
  coordinate mapping. A project holding only matrices used to fail to import.
- Origin `.opj` projects saved by Origin 7 and Origin 8 import. Origin 8
  projects used to fail entirely.

### Changed

- Origin window and template files (.ogw, .ogg, .otw, .opx, …) get an
  Origin-specific explanation instead of "no parser registered", and a
  failed binary import no longer suggests the text-only Import wizard.
- Export download names keep non-ASCII project names (RFC 5987
  `filename*`) and fold accents in the plain fallback ("Ångström run" ->
  `Angstrom_run`); .ogs book names follow Origin's short-name rule.
- The Library's first-run width follows the screen (210 px up to a 1360 px
  window, up to 264 px on wider ones) so Origin book names fit; tool
  windows open beside the Library instead of over it.
- A Y that belongs to a later X column is held back from the one-X plot and
  offered on its own X ("Plot each Y against its own X"); un-hiding it never
  draws it against the wrong X.
- The Map tab says why columns cannot be gridded (a constant axis, no row
  with all three values) instead of drawing an offline grid of them.
- Curve Fit: in an edited start-value table, every free parameter whose
  start you did not type (blank, or still the default it was seeded with)
  starts from the data-driven guess, as an untouched table does. Holding one
  parameter used to send the model's fixed defaults for all the others, and
  the fit could collapse. Batch fits do the same for each input.
- Curve Fit: fit templates keep Direct (weight column) weighting and the
  "Scale errors with √(reduced χ²)" choice; batch fits honour that switch.
  A direct-weighted fit's report, report sheet and ANOVA use the weights as
  given and leave zero-weight points out of N.
- The Peak Analyzer opens docked at the right edge, like Curve Fit, instead
  of over the Library and the plot's Y axis.
- **Curve-fit statistics now follow Origin / scipy / statsmodels.** Several
  reported numbers change meaning; `docs/fitting_statistics.md` has the
  definitions. Fits saved before this change keep their old definitions when
  they are recalculated, and the result overview says which set a fit uses;
  **Update statistics** on a saved fit moves it to the current set.
  - Parameter errors default to the covariance `(JᵀWJ)⁻¹·s²` (what Origin and
    scipy `curve_fit` report) instead of the Hessian of the SSR. Both are
    returned (`errorsJtj`, `errorsHessian`); `covariance: "hessian"` selects
    the old one.
  - Prediction bands are wider and confidence bands narrower. The prediction
    band adds the fit's residual variance (it was several times too narrow),
    per point for a weighted fit, and both bands use the residual degrees of
    freedom (the confidence band was about 1.6× too wide for a 3-parameter
    fit).
  - AIC, AICc and BIC in Diagnostics and model comparison use the same
    definition as the fit's own AIC (`2k − 2 ln L`). They are larger than
    before by the constant `n(1 + ln 2π)`; differences between models are
    unchanged. A weighted fit's AIC now includes the `Σ ln w` term.
  - RMSE is always the unweighted root-mean-square residual in the units of
    y, including for weighted and global fits. The weighted sum the fit
    minimised is reported separately as χ².
  - Zero-weight points no longer count as observations (n, degrees of
    freedom, errors, AIC).
- `POST /api/fitting/bands` takes `n_free` and `mse` (or `x_data` +
  `obs_var` for a weighted fit) instead of `dof`.
- Peak finding measures heights from the centre of the noise rather than its
  lower edge and estimates noise robustly, including correlated noise, so
  noisy patterns no longer return a flood of noise peaks. Reported heights
  and backgrounds of noisy data shift by about two noise standard deviations.
- Custom equations: `ln`, `gamma`, `heaviside`, `step`, `min`, `max`, `if`,
  `voigt`, `besselj`, `bessely`, `besseli` and `besselk` are now function
  names when called. A parameter with one of these names still works unless
  it is written with parentheses.
- A worksheet column's Sort ascending/descending sorts the data, as
  Origin's column Sort does: rows move together, Undo restores the order, and
  the status says what happened. Sorting is refused where `sheet()` links
  rows across worksheets. The display-only sort remains, labelled "View
  sorted … (data unchanged)".
- Recalc mode "off" is named None, as in Origin, and Recalculate now reruns
  every derived worksheet and fit in that mode.
- A CSV's quoted thousands-grouped numbers (`"1,234.5"`, `"$1,234.50"`,
  `"(1,234.5)"`) are read as numbers in otherwise numeric columns, with a
  note; identifiers with leading zeros, phone numbers and dates stay text.
- Comma cells left blank in a numeric column are always reported (decimal
  comma, thousands grouping, or neither), and rows the importer skips above
  the data are named in a note.

### Fixed

- Origin `.opj` Numeric columns (double, float, short, long, byte, complex)
  and Date/Time columns read their real values. Some used to come in as
  nonsense numbers, and others were dropped.
- Origin `.opj` worksheets import only the rows that were used. The blank
  rows Origin pre-allocates used to come in as zeros.
- Origin `.opj` text cells are kept: Text columns, and Text & Numeric columns
  holding text, appear as the worksheet's text columns. A workbook made only
  of text used to import empty.
- Origin `.opj` workbooks without a long name are titled by their short name
  (`Book1`). Many used to be titled "BA".
- Origin `.opj` Numeric, Date and Time columns keep their long name, unit,
  comment and X/Y designation; multi-line comments are kept whole.
- Origin `.opj` columns designated Group or Subject are labelled as such in
  the worksheet header and are no longer plotted as data series.
- Origin `.opj` files written by quantized state each column's real row
  count. Files written earlier still open in full.
- Origin `.opj` sheets other than the first keep their column names, units,
  comments and X/Y designations, and a workbook whose sheets were deleted or
  reordered no longer picks up another sheet's column names.
- An Origin `.opj` column is no longer dropped because one cell holds an
  implausibly small or large number; that cell is blanked and reported.
- An Origin `.opj` text column wider than ten characters is shown as text
  instead of being filed away as a fit-report sheet.
- Origin `.opj` imports say so when a dataset could not be recognised, when
  a matrix's X/Y coordinates were not found, and when an old-style file had
  to be read by inspecting its bytes.
- Deleting or filtering rows keeps the imaginary part of an Origin complex
  column on the same row as its real part.
- Origin `.opj` data that cannot be read is named in the import's fidelity
  summary instead of being left out silently.
- The Reshape preview reports the real result row count when its table is
  capped.
- Paste and import keep a row's empty edge cells and a short first data
  row: values no longer shift under the wrong header or lose a column, and
  direct import and the Import wizard read such files the same way.
- /api/stats/descriptive no longer fails on columns of tiny or huge values.
- A project import opens its primary book; the title and status bars name
  the sheet the Worksheet tab shows.
- Page setup margins no longer clip tick labels, axis titles or the title
  from an exported figure: they are blank border around the laid-out figure,
  and the page keeps its exact size.
- The Publication preview now renders exactly what Export writes (page size,
  error bars, transparency).
- An exported figure's autoscaled axes match the screen (x spans exactly the
  data), so data-anchored text boxes and arrows land in the same place.
- On screen, a text box is readable on a dark plot, and an inserted arrow
  shows its arrowhead.
- View-only edits to a graph window (axis scales, limits, stack mode) are
  autosaved, so a reload no longer loses them.
- An exported figure uses the same X/Y tick increment as the screen, and a
  break mark no longer overlaps the tick label at the break edge.
- X and Y breaks together: every panel keeps its data, on screen and in the
  export.
- Dialogs name their action (Rename, Apply, Export, …) instead of "Run".
- An Origin escape that cannot convert stays as typed, the same on screen
  and in the export; `\\+(` is a literal backslash.
- A region shade starting at or below zero on a log (or reciprocal) X axis
  draws from the left edge on screen and in the export alike.
- Stat-stage exports (bar, box, violin, strip, Q-Q, histogram) use the
  screen's theme colours and no longer add a title the screen does not show.
- Renaming an item to its own name, and Tile / Cascade with nothing to
  arrange, no longer leave an empty undo step.

### Security

- The Origin upload cache never follows a symlink (its sweep could delete
  files a planted link pointed to), keeps its directory 0700 / files 0600,
  and refuses a cache directory owned by another user.

## [0.33.0] - 2026-11-01

A **minor** security and maintenance release. It is the first published
release since 0.31.0: version 0.32.0 below was prepared but never tagged, so
its additions reach users for the first time in this release.

### Security

- Cleared the dependency advisories reported by the weekly vulnerability
  sweep: aiohttp, Pillow 13, certifi, opentelemetry-api, setuptools and
  msgpack (Python); rustls, rustls-webpki, tokio and webpki-root-certs
  (desktop shell); undici, zod and puppeteer-core (development tooling).
- The desktop auto-updater is built without its `zip` feature, which only
  unpacked Tauri v1 update bundles and pulled in a vulnerable `zip` crate.
  Updates still install from the signed NSIS installer, and a test now fails
  if the release config moves to a format the updater can no longer install.
- Recorded a dated accepted-risk entry for a minimatch denial-of-service
  advisory that affects only frontend development tooling and has no
  compatible fix (re-checked by 2027-01-31), and removed 15 stale entries
  from the advisory ignore list.

### Changed

- Dependency updates, including FastAPI 0.162, pydantic 2.14, React 19.3.1,
  Vite 8.3.5, Vitest 5.0.5, ESLint 10.13, Playwright 1.64,
  tauri-plugin-updater 2.14 and tauri-plugin-dialog 2.8.3.

### Fixed

- The WebKit cross-browser end-to-end tests run on CI again: the Playwright
  browser cache is keyed by OS release and CPU architecture, so a browser
  built for an older runner image is no longer reused on a newer one.

## [0.32.0] - 2026-10-15

A **minor** scientific-analysis release focused on comparing measurements
across worksheets and turning technique-specific results into durable,
editable figures. It also expands magnetometry from unit preparation into
sample-aware normalization and loaded-data analysis.

### Added

- **Cross-worksheet comparison:** correlate signals from two worksheets with
  explicit overlap/resampling review; compare Williamson–Hall crystallite
  results and hysteresis metrics across reviewed worksheet sets; and create
  editable trend figures from the resulting tables.
- **Magnetometry analysis:** normalize moment by mass or sample geometry,
  correct loaded M(H) data for internal field using an explicit demagnetizing
  geometry, and fit loaded χ(T), total-moment M(T), or mass-normalized M(T)
  data in a visible Curie–Weiss range with required field and sample context.
- **XRD references and durability:** import bounded text reference patterns as
  wavelength-aware, grouped, editable stick overlays; save Williamson–Hall
  calculations as durable results with exact peak inputs, diagnostics, and
  observed-versus-fit figures.
- **Reflectometry posterior diagnostics:** labeled correlation heatmaps,
  ranked parameter trade-offs, and complete matrix copy/export for DREAM
  results.
- Statistical result tables and figures now link supported rows and marks to
  the exact current source rows while retaining a frozen editable snapshot.

### Changed

- Saved statistical reporting now records effect sizes, intervals,
  assumptions, multiple-comparison handling, and missing-data evidence more
  consistently.
- Analysis workflows preserve multi-source freshness, exclusions, units,
  partial failures, cancellation, and the exact reviewed inputs used to make
  each result.

### Fixed

- Stale, missing, ambiguous, or changed source data now fail closed across the
  new multi-worksheet and technique workflows instead of silently replaying
  against different rows.
- The Node-current compatibility probe no longer fails because extreme
  autoscale fixture inputs round to adjacent floating-point values in
  different V8 versions; the shared frontend/backend fixture now constructs
  those inputs deterministically.

## [0.31.0] - 2026-10-13

A **minor** analysis release. Analysis output becomes durable: fits, peaks,
signal, reflectivity, and statistical results are saved in the project Library,
track whether their source data has changed, and can be reopened, re-run,
exported, reported, or turned into editable figures. A searchable Analysis
Center and shared input selection tie the tools together.

### Added

- **Durable analysis results** for Curve Fit, Peak Analysis, Signal
  Processing, Reflectivity, Statistical Tests, Distribution, Fit Y by X,
  Variability, Outlier Screening, and Multivariate (correlation/PCA). Results
  persist with the project, show Current / Out of date / Pending / Source
  missing, and refuse to report or recompute against changed data.
- **Analysis Center:** searchable launcher with Recommended, Recent, Favorites,
  All tools, and Existing results views, plus a unified Statistics workspace
  that collects saved statistical results with copy/export.
- **Shared analysis selection and batch runs:** a standard Review inputs panel,
  Run By and multi-worksheet batches with per-input status and cancellation,
  and exact saved row subsets for Curve Fit and Peaks.
- **Editable figures from saved statistical results** (histograms, group means
  with SD error bars, regression fits and intervals, PCA scree/scores,
  variance components, outlier screens).
- **Signal Processing and spectral analysis workbenches** with recipe replay.
- Improved XRD peak detection with manual peak curation.

### Changed

- Dependabot now also proposes updates for the desktop shell's Rust crates.

### Fixed

- Fortran-style `D` exponents parse correctly in imports.
- A flat channel autoscales the same on screen and in export.
- Clipboard copies of result tables neutralize spreadsheet formulas.

### Security

- Bumped `rustls` to 0.23.45 (GHSA-2mjx-qc3c-rqvc, TLS 1.3 handshake messages
  accepted across encryption-level boundaries) in the desktop updater.

## [0.30.0] - 2026-10-05

A **minor** usability and plotting release focused on making Quantized behave
like a polished desktop analysis workspace. It adds discoverable independent
plot and worksheet windows, redesigns the application menus, and makes 2-D XRD
box and sector integrations directly editable and reliable.

### Added

- **Multi-window plot and worksheet workspace:** open independent plot or table
  windows, bring them forward from the Window menu, and arrange, minimize,
  maximize, restore, or close them without losing access from another view.
- **Interactive XRD map integration:** box and sector selections expose visible
  drag handles, stay within the map, and update horizontal or vertical slice
  results as their geometry changes.

### Changed

- Rebuilt the application menu bar into compact task-based menus with one-level
  flyouts, live checked/disabled/destructive states, complete keyboard
  navigation, focus restoration, viewport clamping, and consistent shortcut
  hints. Long Data, Plot, Analyze, File, Window, and View menus no longer form
  a single scrolling wall of commands.
- Window actions now target the frontmost visible window and reveal the Plot
  workspace when needed, so commands never appear to do nothing from Map or
  Worksheet views.

### Fixed

- Fixed empty XRD slice plots and unreliable box/sector resizing, including
  clamped edge and corner dragging and regression coverage across display
  scales.
- Right-clicking an XRD map no longer begins an ROI gesture; context actions
  remain independent of primary-button drawing and resizing.
- Sector geometry is now stored per dataset and reset safely during workspace
  replacement, preventing one reciprocal-space map's selection from leaking
  into another map or a reopened project.
- Window arrangement and maximize behavior now respect the available workspace
  bounds and keep title bars reachable after layout changes.

## [0.29.0] - 2026-10-04

A **minor** release focused on turning imported instrument and Origin projects
into safe, understandable analysis workflows. It adds project-level Origin
migration review, a technique-aware workflow workspace, Pipeline Studio
preflight/replay hardening, project-aware batch figure creation, and a broad
real-data plotting and export parity pass.

### Added

- **Technique-aware Workflow workspace:** SIMS, XRD, reflectometry,
  magnetometry, transport and spectroscopy datasets now open into a guided
  analysis path with provenance, dimensions, lazy-load state, existing results
  and direct links to the appropriate tools. Unknown data stays generic rather
  than being guessed incorrectly.
- **Origin migration cockpit:** imported projects receive a dedicated review
  surface that groups graph windows, unresolved sources and fidelity issues.
  Repeated missing workbook references can be resolved atomically after a
  complete-scope preview; choices support undo/redo, workspace round-trip,
  deletion pruning and lazy workbook loading.
- Large Origin reviews now use search, 40-row paging, bulk Review later/Return
  to review actions and project-scoped state reset. A repeatable local corpus
  auditor and exact migration contracts cover representative projects up to
  the 127 MB PNR corpus file.
- **Pipeline Studio 2.0:** inspect input, step and output state; safely edit,
  reorder, duplicate, enable, disable and remove steps; preview structural
  changes without mutating data; and fail closed on broken references,
  incompatible settings or stale columns.
- Pipeline templates now replay deterministically with recursive
  canonicalization and version-1 migration. File-batch replay is cancellable,
  preserves completed files, removes partial in-flight outputs from live and
  undo/redo state, and records output provenance across Workflow, Recipe
  Library, editable figures and reports.
- **Batch Figure Builder:** apply one Plot Recipe across selected worksheets,
  workbooks or folders with ready/review/blocked preflight results, independently
  editable figure outputs, an optional multi-panel page, project-aware search
  and selection, cancellation, and an all-or-nothing ZIP export in PDF, SVG,
  PNG or TIFF.
- **SIMS:** direct depth-axis rescaling (multiply or divide x, then add an
  offset), bound to the x unit it was made for. Batch processing applies the
  same settings to several profiles; every profile is checked first and any
  warnings are reviewed once before anything is created.
- **Import coverage:** ORSO `.ort` reflectometry, multi-sheet Excel, Bruker
  multi-scan `.brml` reciprocal-space maps, additional NCNR/OPUS extensions,
  QD companion/error channels and legacy-workspace null-cell migration.
- **Origin:** a "Recover…" window for graphs whose saved curves could not be
  matched to an imported workbook — inspect a compatible workbook's columns
  or rebuild an editable plot from it.

### Changed

- Plotting defaults and exports were audited against roughly 200 real
  magnetometry, XRD, reflectometry, spectroscopy and SIMS files. Screen and
  publication rendering now share scientific unit display for Å, µm, cm⁻¹ and
  emu/cm³, log colour-bar decades, peak anchors and recovered Origin graph
  state.
- Plot navigation now handles log and reciprocal pan/zoom safely, keeps the
  second Y axis linked through navigation and history, and makes double-click
  reset return to autoscale.
- Origin/CSV export writes rich scientific graph titles; CSV files add a UTF-8
  BOM only when non-ASCII text requires it for Excel. Magnifier insets persist
  and export through SVG, PDF, Copy Figure and reports.
- Log axes on automatic number format label only their decades (1, 10, 10²…).
- Switching a plot window to another dataset now clears hand-typed axis
  titles, so the new data's own axis names show instead of the old ones.
- CI now cancels only superseded runs, preserves back-to-back `main` results,
  shards the frontend suite and keeps the required aggregate gate fail-closed.

### Fixed

- Applying recovered Origin graphs one after another no longer carries the
  previous graph's stacked, polar, grouped or second-axis state into the next.
- Fixed real-data plotting failures including positive-field-first VSM
  autoscaling, mixed X-unit overlays, XRD wavelength handling, reflectometry
  error channels, reciprocal-space map routing, log-axis error bars and
  screen-versus-export axis/layout mismatches.
- Damaged, ragged and hostile instrument files now fail with bounded, useful
  errors instead of exhausting memory or producing server errors; supported
  text, Excel, NetCDF, Bruker, SPC and JCAMP paths retain clearer parser notes.
- Map selection, multi-panel layout, annotations, error bars and inset
  rendering retain their intended state across editing, export and reload.

## [0.28.0] - 2026-10-02

A **minor** release: the 50 pull requests since `v0.27.0` lock the
local API behind a per-launch token, harden imports against hostile files,
add decimal-comma import, and close a long list of screen-versus-export
mismatches. Also new: a Project Explorer for dense Origin imports, Curve Fit
statistics and global fits, a Statistical tests workshop, and Office-ready
figure copy.

### Upgrade notes — action needed

- **Launch through `qz` (or the desktop app).** The page now needs the
  per-launch link that `qz` opens and prints. A bookmarked localhost URL
  from an earlier launch shows a locked page; use the new launch link.
- **Scripts calling the local API** must set `QZ_API_TOKEN` before starting
  the server and send it as the `X-Quantized-Token` header (`QuantizedClient`
  does this for you). See `docs/api_auth.md`.
- **The Tauri desktop app always starts its own server**; it no longer
  attaches to one that is already running.
- **CSV exports** prefix text cells and headers that start with `=`, `+`,
  `-`, `@`, tab or CR with `'`, so spreadsheets do not run them as formulas.
  Numeric cells are unchanged.
- **Request size limits:** request bodies over 256 MiB (JSON/raw) or
  512 MiB + 1 MiB (file uploads) are refused with `413`.

### Import

- **Decimal comma:** delimited text and the Import Wizard take a decimal
  separator (Auto / `.` / `,`). Auto converts a column only when the reading
  is unambiguous; an ambiguous `1,500`-style column still fails and points
  to the wizard. Semicolon-delimited decimal-comma files are detected.
- **Parser notes** (dropped rows, converted columns) show as one toast per
  import and read as sentences in Metadata.
- Sturdier text parsing: whitespace-aligned columns no longer shift, quoted
  cells are read correctly, UTF-8/UTF-16 BOM files keep their first row and
  labels, and the wizard never takes a comment line for the header.
- Excel keeps gappy leading rows; NCNR and `.refl` files handle ragged or
  cut-off rows and report what was dropped; a header-only CSV says
  "no data rows".
- **File-safety limits:** NetCDF files that point at external or virtual
  data are refused, and NetCDF, `.brml`, `.xlsx`, SPC and JCAMP imports cap
  declared sizes, so a tiny hostile file cannot exhaust memory. XRDML/BRML
  files with a DTD are refused. Damaged `.brml`/`.xlsx` files give a clear
  error instead of a server error.
- Bruker RAW patterns now decode Kα1/Kα2, so the Kα1 preference applies.
- **CIF import** loads a structure as a lattice preset for Pawley and the
  Crystal calculator.

### Plotting & export

- **Half-open limits:** a blank side of an axis or colour-limit pair is auto,
  not 0, on screen, in export, `.ogs`, save/reopen, recipes and undo. A limit
  at or below zero on a log or reciprocal axis is treated as auto.
- **Line width and marker parity:** series with no explicit width or size
  export at the width and size the canvas draws.
- **Break at gaps** now reaches the export and `.dwk`, follows row
  exclusion, and is a single undo step.
- **Excluded rows** are greyed by default, with a status-bar toggle.
  Exports, copies and Send to report ask whether to grey or omit them, and
  facet, encoded and polar plots now treat them as the canvas does.
- **Legends:** drag to resize; the legend title shows on the canvas; empty
  names drop their row on screen as in export; Y2 export legends list every
  series.
- Graph Builder **Color-by / Symbol-by / Label** encodings, including
  gradients and text factors, draw on the editable plot, the preview, box,
  violin, bar and facet plots, and in export.
- Polar views export as polar figures; waterfall plots gain an X offset;
  autoscale covers error bars; a fixed X limit no longer undoes a live zoom.
- **Copy Figure** places a 300-DPI PNG plus an Office-sized HTML image on
  the clipboard, and a text-as-outlines SVG where the browser accepts one.
  `POST /api/export/figure` and `/figure-page` accept `svg_text_as_paths`.
- PDF export embeds TrueType fonts instead of Type 3.
- Built-in Plot Recipes for XRD, reflectivity and M(H); recipes now capture
  multi-panel layouts and map views.
- Stat plots: long category labels wrap or rotate, the summary table
  persists, and bar/violin plots show raw points and summary marks.
- Ternary and vector-field workshops; vector map export.

### Analysis

- **Curve Fit:** confidence/prediction bands, diagnostics, model comparison,
  ODR when an X-error column exists, a **Global fit** mode, and a rendered
  LaTeX preview of custom equations.
- **Statistical tests** workshop: normality, two-sample, group comparison,
  regression, partial correlation and power tests, each with a plain-
  language reading.
- Peaks: Advanced find settings, batch integration with a trend dataset, and
  fits weighted by each dataset's error column.
- Reflectivity: residual plot with a linked data/model/residual/SLD view,
  spin asymmetry, and graded (spline) SLD layers that can be fitted.
- Custom demagnetization geometry by dimensions.
- Quick Plot and Quick Figure Builder pair each Y with its own X on
  `X,Y,X,Y` sheets, attach error columns with a confidence grade, and add
  Label and Grouping roles.

### Workflow

- **Project Explorer** for dense imports: focus a folder or workbook,
  breadcrumbs, Data/Figures/Reports filters, and type-ahead in the tree.
- **Pipeline steps:** transform-step parameters can be edited in the
  Pipeline panel, with undo.
- **Page rename:** an open figure page follows a rename made in the Library.
- **Snapshot to New Window** says why it did nothing in polar, stat and
  multi-panel modes.
- Find in project searches text-column cells and scrolls to the hit; rename
  a categorical level in place; export an Origin project (`.opj`, data only).
- Queued jobs and exports show progress and can be cancelled.
- Failed actions now report themselves: partial batch outcomes, failed
  loads, refused browser-storage writes and failed corrections no longer
  pass silently.
- More gestures are single undo steps; report and figure deletions can be
  undone; save/reopen keeps fit recipes, frozen figure cells and waterfall
  layout.

### Accessibility

- Every icon-only control has an accessible name; dialogs, tool windows and
  the command palette carry proper roles and labels.
- The Library tree, tab strips, segmented controls and legend entries work
  from the keyboard; floating panels move and resize by keyboard.
- Focus returns to its opener after the palette and toasts; toasts pause
  while in use; disabled controls explain why.

### Security

- Local API token, Content-Security-Policy and request body limits (see
  Upgrade notes).
- Pack Project flags sources outside the data folders or of unknown type and
  leaves them out unless you include them.
- LaTeX report and Origin `.ogs` exports escape text so labels cannot inject
  commands.

### Performance & reliability

- The first plot after an import reuses the server's parsed copy instead of
  re-uploading it; cell edits upload only the changed cells.
- Large files plot faster through a binary column transport.
- Legend, colour and width edits patch the live plot instead of rebuilding.
- Formula aggregates, worksheet sort and the stats footer are much faster
  on large data.
- Smoother canvas resizes and Library scrolling.
- Removing, adding or reimporting columns keeps figures, specs and workshop
  picks pointed at the right column.
- Fixes for stale results after switching datasets, Remove All, workspace
  replacement and project locks.

## [0.27.0] - 2026-09-27

A **minor** release: the 87 merges since `v0.26.1` add a Report workflow with
real embedded figures, live derived expressions with error propagation,
saved transformation recipes, SIMS depth-profile calibration and comparison,
persisted statistics marks, model-fit peaks, a first-plot Home onboarding
flow and contextual Help — alongside a window-drag/resize performance pass
and a batch of concurrency and data-integrity fixes.

### Report

- **Send figure to report**: any plot can be sent straight into a report,
  with block controls and export warnings surfaced inline.
- Reports now embed the actual rendered figure — not a placeholder — in
  Word, PowerPoint, HTML and LaTeX export, and the Library's **Add to
  Report** action carries source references and non-finite values through
  intact.
- Peaks "→ Report" carries model-fit errors and the fit objective with it.

### Derived data and transforms

- **Derived expressions**: Python-like formulas with units, fitted values,
  and error propagation through the expression.
- **Saved transformation recipes**, with live previews for append / join /
  reshape / split / resample-and-align onto a common grid, metadata cleanup,
  and promotion of transform outputs to factors.

### Fitting, peaks and reflectivity

- Fit models now ride the `.dwk` workspace file, so a saved fit survives
  reopening the workspace.
- Peak Analyzer gained a fit step on a mixed-shape peak model engine, a v2
  recipe with direct-add and "Fit this range", and a batch-recipe fit with
  an uncertainty/diagnostic table; fitted peak edits and model-fit errors are
  now durable and publish to the peak table.
- Reflectivity workshop: a full fit mode (engine + `/api/reflectivity/fit`),
  durable fits with history/restore/curves/report, and a DREAM posterior fit.
- Pawley whole-pattern refinement is exposed in the UI.

### Statistics

- Box/strip/variability plots persist raw-point, jitter, summary, error-bar
  and label marks with export parity, and the summary table links back to
  its selected groups.
- Point jitter and selection are now keyed to original rows.

### SIMS

- Depth-profile **calibration, background, normalization and smoothing**,
  plus log comparison, decade offsets and region measures.

### Onboarding, Help and Calculator

- A first-plot **Home** onboarding workflow walks a new user through their
  first plot.
- Contextual **Help** on major object menus.
- Calculator: atomic bond angles, copy precision, photon quick picks, unit
  converter parity, and strict XY pairing.

### Performance

- Floating-window drags and resizes are isolated from the rest of the UI,
  keep resize targets reachable at the canvas edges, and no longer show a
  gutter when maximized (the window title is preserved in full).
- Bundle diet: preload pruning, lazy dialog bodies, and taking React/
  React-DOM 19.3.0.

### Fixed

- Corrections now preserve bound uncertainty columns: additive operations leave
  their magnitudes alone, scale/unit/normalization operations propagate the
  appropriate absolute factor, and unsupported nonlinear propagation fails
  clearly instead of silently manufacturing error bars.
- Save As now refuses to overwrite raw sources recorded only on a workbook,
  including packed-project sources.
- Fast floating-window drags and resizes no longer lose their final movement or
  remain armed after pointer cancellation/window blur; clicks without movement
  no longer create empty Undo entries.
- Recent desktop files are keyed by source path, so identically named files in
  different experiment folders coexist and show compact folder context.
- Long-path test fixtures now distinguish unsupported Windows host policy from
  product failures.
- Cold first imports of heavy modules are serialized behind per-package locks
  with bounded waits, closing a startup race (BUG-032).
- The export render lock is now bounded and `savefig` calls are de-duplicated,
  closing a concurrent-export race.
- A lazy dialog body now takes focus in the task that paints it, instead of
  racing the paint (BUG-031).
- The local API now admits only the app's own origin (BUG-030); an open modal
  gates the app's global keyboard shortcuts (R15).

### Under the hood

- e2e coverage extended to Firefox and WebKit for the dialog/modality specs.

## [0.26.0] - 2026-09-18

A **minor** release: the 43 merges since `v0.25.0` add new user-facing
surfaces — a user-settable category order, nested two-factor box plots,
greyscale and dash/marker-cycled export, persistent 2-D map views and a
durable XRD peak table — alongside a large data-integrity batch (text columns
that stay on their rows, non-finite cells that survive save, screen/export
parity) and a keyboard-focus overhaul.

### Plotting and export

- Plots are now drawn with a full axis box by default — a border on all four
  sides (left y, bottom x, right y2 and top) rather than just the left-and-
  bottom "L". This matches Origin's own default and the convention most
  journals expect, and it applies to the main stage, pop-out plot windows,
  panel cells and multi-panel overlays alike. Exported figures follow: they
  previously drew tick marks along the top and right edges with no border for
  those ticks to sit on. Turn it off per plot with **Axis box (frame)** in the
  Inspector; a saved project that had it off keeps it off.
- Exported SVG figures now carry axis titles, tick labels and annotations as
  real, editable `<text>` instead of outlined glyph paths, so they can be
  retyped in Illustrator, Inkscape or Origin (mathtext stays outlined). The
  correlation heatmap's cells are now vector rather than an embedded image.
- Exported figures draw the same marker shapes as the screen; every marker
  previously exported as a filled circle.
- **Greyscale (print-safe)** export option: each series gets an evenly spaced
  grey plus a forced dash/marker cycle. It covers single figures (including
  y2, x-axis breaks and grouped figures) and every page export — Export
  page…, the Figure Page composer (whose preview turns grey too), and
  exporting a saved page from the Library. Only the export changes; the
  screen stays in colour. Error-bar caps now take their series colour in
  vector output, which also fixes caps drawn in the wrong colour in ordinary
  coloured exports.
- **Vary dash & marker** (Appearance menu, off by default) cycles line dashes
  and marker shapes by series position, so series stay distinguishable
  without relying on colour. A plot cycles on screen only when its export
  will draw the same dash and marker at the same position; grouped, faceted,
  stacked, polar and statistical views opt out on both sides.
- The `tol-bright` series palette had two identical colours; its eighth slot
  now has a distinct colour that stays distinguishable under simulated
  colour-vision deficiency and legible on the dark canvas.
- Exporting a (non-faceted) figure now leaves out excluded and Data-Filtered
  rows, as the screen does, with error bars kept aligned to the remaining
  points.
- Long exports can be cancelled: each running export shows its own
  **Cancel** control in the status bar, and nothing is written to disk once
  it is cancelled. (A clipboard copy cannot be cancelled once the image is
  produced, and some download paths are not cancellable yet.)
- Screen, export and reopened project now agree in five cases that used to
  diverge: a saved x-axis break is drawn on screen after reopening the
  project; a waterfall's per-series stagger reaches the exported figure; a
  legend rename is exported as a legend label only (the data's real label
  and units are unchanged) and shows verbatim on facet, stacked and x-break
  panels; hidden series no longer shift the other series' export colours;
  and a grouped figure exports each level with its channel's dash, width,
  marker and colour as the screen draws them.
- The baseline **Fit from region** rubber band can also bound the y range (a
  2-D box, as in the MATLAB toolbox).

### Categorical data and statistics

- **Reorder levels…** (worksheet column context menu on a categorical column)
  sets a category's display order: move levels up or down, sort by label, or
  reset to code order. The order applies wherever the categories are drawn:
  bar, box, violin and strip axes, XY group split, Tabulate, facets,
  variability charts, the Data Filter's level list and publication exports.
  Level codes are never renumbered, so formulas, filters and macros that
  refer to a code keep their meaning, and a level that appears later still
  shows up, at the end. Each reorder is one undo step.
- Box, violin and strip plots gain a **then by** picker beside **group by**,
  which draws one box per combination of the two columns that has data
  (labelled `lot = 1 / wafer = 3`). The boxes are nested in order, following
  each factor's level order. Facets nest the same way, and exports carry the
  combined labels.
- Split Dataset now honours a column's categorical levels (an explicit level
  table, or an Origin text column). A small categorical column used to be
  treated as continuous and pooled into one group named after a level code;
  children are now named after their level.
- Corrections never applies numeric transforms to categorical level codes; it
  preserves their table and order through offsets, backgrounds, unit changes,
  smoothing, normalization and derivatives. Resample preserves a coincident
  grid exactly and refuses a different grid rather than interpolating codes or
  silently mixing methods. Reimport and workspace reopen preserve the same
  categorical metadata in both raw and corrected copies.
- Duplicate, Freeze copy, Extract rows and `.opj` export keep categorical
  level labels. Duplicate and Freeze copy used to reduce them to raw codes.
- The Stat Stage no longer keeps a group-by pick on a column you have since
  marked non-categorical. Changing the type back restores the pick.

### Data integrity

- Text columns (sample ids, operators, run labels) stay attached to their
  rows through Extract, Split, row exclusions and the Data Filter, facets,
  inserting and deleting rows, Merge, x-trim corrections and lazily loaded
  Origin previews. Each of these could previously pair a text cell with
  another row's measurement, and inserting or deleting rows could delete
  text cells beyond the last numeric row, which on a text-only Origin book
  meant the whole worksheet. Resample, which creates new rows, now drops
  them.
- Worksheet cells holding NaN, ±Infinity or −0 now survive save and reopen
  across `.dwk` save, autosave, Pack Project and workbook transfer. Ordinary
  data serializes byte-identically, so this is not a file-format change.
- Opening an NCNR reductus `.refl` file now plots only the measured
  reflectivity. Its uncertainty becomes the Y error bars and its Q resolution
  the X error bars; previously these were drawn as three separate curves.
  This also works with `R`/`dR`/`dQ` naming, blank (dimensionless) units and
  extra columns. The roles survive rebinding a window, reimport and a manual
  override, and the uncertainty columns stay in the worksheet.
- The Data Filter is part of undo. A slider drag or a typed value is a single
  step, and Ctrl+Z works while a slider has focus. Previously one Ctrl+Z
  could remove both a row exclusion and a filter, a redo could wipe out a
  filter, and a cleared filter could come back.
- Automatic recalculation handles datasets upstream-first, so a derived
  dataset is never rebuilt from a stale parent. A recalculation that fails
  now leaves that dataset, and anything derived from it, marked stale
  instead of clean. If a background-subtraction reference has been deleted,
  recalculation says it ran without it.
- Lazily loaded Origin books: row exclusions and filter edits are refused
  with a message while the book is still loading, instead of being silently
  discarded when its full data arrives. If loading the full data failed, the
  message now says why and suggests relinking or re-importing; it used to
  say "try again in a moment" forever. Pack Project and Save/Save As load
  pending books first and refuse, naming the book, if one cannot be loaded.
  Pack Project could previously ship a book's preview rows as its data.
- Warnings from migrating an older project now appear on every load path
  (crash recovery, autosave restore, Append Project, workbook Paste), not
  only File ▸ Open.
- Paste and Duplicate now say when a lineage or background-subtraction
  reference could not be carried across. A dropped background reference
  changes the plotted data, so it is reported separately.

### Analysis

- XRD: fitted peaks are saved with the project as a peak table, from which a
  Williamson-Hall analysis runs in one click. Editing a cell, changing an
  exclusion or changing a unit invalidates the table instead of leaving it
  describing data that no longer exists.
- 2-D maps: each map's colormap, scale, colour limits and cut slices are
  saved with the project. Slices survive a regrid or a colour-limit change;
  a slice the new grid cannot place is parked in a strip on the stage with
  the reason and stays removable. Opening a map no longer marks the project
  modified. A map window for a dataset other than the active one has
  colour-limit fields in its own toolbar.

### Library, search and Help

- In Tree view, a worksheet is now a compact one-line row like a graph,
  where it used to be a tall card. Its sparkline preview is an opt-in toggle
  per row and is remembered. Folders, workbooks, worksheets and graphs each
  show a type glyph.
- Large Libraries: Tree and Details (which also shows search results) render
  only the visible rows once past 150, and folder counts and selection
  lookups are indexed. Keyboard navigation continues past the visible
  window, screen readers are told the full row count, and if the focused row
  scrolls out of view, arrow keys and Delete keep working.
- The Details and Tiles views gain the Tree's rename, move and drag-and-drop:
  a drag grip, the same drop cues, and keyboard rename.
- Find in project searches instrumental metadata that did not become a
  channel: text-column and other column names, label rows (where sample ids
  live) and the file's preamble comments.
- Help search finds every described command, including ones such as Relink
  Sources, Paste Workbook, Take Over Editing and Open as Copy that it could
  not reach before.

### Keyboard and accessibility

- Dialogs and workshop panels take focus when they open, keep Tab inside,
  close on Escape and return focus to where it was, and this now includes
  Split, Separate, Combine, Reimport All, Shortcuts, Text Format Help,
  Preferences and Help. Escape is handled by one ordered ladder (menu, live
  gesture, window, workspace, selection, app), so a single press closes the
  innermost thing and nothing behind it. Known issue: with Preferences open
  over a confirmation, one Escape still closes both (BUG-018).
- Screen readers announce import, export and fit progress from the status
  bar, without interrupting.
- The Library marks the dataset bound to the active window with
  `aria-current`, separately from multi-selection.

### Under the hood

- About 42 kB of JavaScript moved off the startup path into lazily loaded
  chunks, which absorbs everything above: the startup bundle (~889 kB) is
  no larger than in 0.25.0.
- The central store module (`store/useApp.ts`) shrank from 2,808 to 1,450
  lines as seven domains (recalculation, ROI gadget, row state, plot-view
  settings, reports and figure documents, bulk view appliers, workspace
  hydration) moved into their own modules, most behind a characterization
  test written before the move.
- Dependency security updates: `anyio` 4.14.2 and `js-yaml` 4.3.2. The Rust
  advisory register was re-verified; everything in it is still blocked on
  upstream Tauri/gtk releases.

## [0.25.0] - 2026-09-08

A **minor** release: the window since `v0.24.0` adds new user-facing
surfaces — Pack Project, project trash, and the import wizard's error-
binding and metadata work — alongside a performance batch and the
completion of P1.1 project lifecycle.

- Pack Project: File → **Pack Project…** (desktop app) creates a portable,
  self-contained copy of the open project next to a folder you pick — the
  packed project file plus a verified copy of every reachable source file
  — after a review step that shows each source's readiness, size, and any
  blockers. Progress is shown per file and by bytes, packing can be
  cancelled at any point, and an existing destination folder is never
  overwritten. Your open project and original data files are never
  modified. Sources that are missing or offline keep their original
  absolute paths in the packed copy. Backend: staging, verification, and
  atomic publication of the bundle (an atomic no-replace rename on Linux,
  macOS, and Windows), with a cancellable, pollable orchestration job.
- Relink Sources now detects when two datasets with different recorded
  source paths would be pointed at the same file (for example `/old/a.csv`
  and `/OLD/a.csv` after a folder move) and asks you to choose which
  dataset keeps that file instead of silently relinking both. The other
  dataset is left exactly as recorded.
- Project files (P1.1 completion): Open Project and Save As now open in
  your current working folder (the one you last imported from, opened, or
  saved into), and Save As suggests the open project's own name. Reopening
  a Recent Project after relaunching the app asks you to confirm the file
  in its own folder instead of failing with "could not be reopened"; a
  moved or deleted project offers **Locate…**; a project on a disconnected
  drive says so and waits for you to reconnect (nothing is removed or
  relinked); a project you lack permission to read is reported as such
  rather than as "not found". Quick save no longer tries to write to a
  project on a disconnected drive.
- Project trash: deleting a figure, page, report or folder now goes to trash
  rather than away. Reports and legacy publication figures recorded no undo
  entry at all before, so trash is their only recovery path. Restore is
  dependency-aware — a figure whose bound dataset is also in trash brings the
  dataset back with it and says so; if the dataset is gone entirely the figure
  restores with its binding cleared, exactly as opening a project clamps a
  dangling reference. Folder restore re-homes members and child folders still
  sitting where the delete sent them and leaves anything you have moved since.
  The panel shows counts by kind, per-row size, and the retention rules
  (128 MiB, plus the existing count and age caps; the newest entry is always
  kept). **Empty trash** names exactly what would be lost, and the Library
  dataset menu gains a **Delete permanently…** that states it bypasses trash
  and cannot be undone.
- Import Wizard — error columns. An error column is now bound to what it
  describes, and the pairing survives everything: saving an import filter and
  reapplying it used to restore the roles and silently drop every pairing, and
  a CLI or API import emitted error columns as ordinary channels with no
  record at all. Bindings are stored against raw file columns, so a saved
  filter still applies to a file whose channel numbering has shifted. The
  wizard offers the backend's inferred pairings as explicit, reviewable
  suggestions — never applied automatically — and applying one assigns the
  role and persists the binding together. A saved binding the backend has to
  reject is shown with the reason, naming the column rather than an index,
  instead of vanishing.
- Import Wizard — file preamble. Instrument header lines such as
  `Temperature: 300 K` or `##SCAN RATE=2` are parsed into structured fields
  and shown in the wizard, so a scan's conditions are readable instead of
  buried in free text. Every line is still retained verbatim and searchable as
  before. A key repeated with different values resolves to the last one and
  says so rather than overwriting silently. The wizard also shows the file's
  own label-line text separately from the column names you can edit.
- Import Wizard — categorical columns. A continuous numeric column mistakenly
  marked categorical produces one level per row; the wizard now shows that
  before import and blocks Import by default, with an explicit **Import large
  category anyway** override for the genuine case (hundreds of real sample
  IDs). Case-only collisions such as `Fe` and `fe` are reported as warnings
  and never merged — the distinction is real in some notations. Imported
  category names now also reach the Data Filter and the statistical tools
  (test chooser, box/violin/strip), which previously showed the raw numeric
  codes.
- Recipe Library: peak recipes, graph templates and fit models can be exported
  and imported as files, round-tripping losslessly; a malformed or
  wrong-shaped file is refused with a reason rather than partially loaded.
  Toolbar gains **Import recipe…**, which identifies the kind from the file
  itself. Each row gains a **Details** disclosure showing scope, schema
  version, timestamps, technique, tags and the kind's own facts (plot channels
  and marks, analysis steps, peak baseline/model/report, a fit model's
  equation and parameters, a graph template's style and override counts), plus
  the actions actually available for that row.
- Project files are saved more defensively. A save is now flushed and synced
  to disk before the atomic replace, closing a window in which a crash or
  power loss right after the rename could leave a zero-length or partial
  project file where a good one had been. Saving is refused outright — before
  any temporary file is written — when the destination is a data file the open
  project declares as one of its own sources, so Save As can no longer
  overwrite your raw data; the refusal is now reported to you rather than
  looking like a cancelled dialog.
- Extend the dataset-handle cache (`routes/_datasetcache.py`) to
  `/api/plot/series`: a committed zoom/pan on an already server-decimated
  series used to re-POST the whole dataset on every step. Measured on a
  1M x 7 dataset: ~11.8s server wall time resending the full payload on a
  windowed re-fetch vs ~0.3s reusing the handle (~38x). `PlotRequest` now
  extends `CachedDatasetRequest`; the frontend allowlist
  (`lib/api/datasetCache.ts`) adds `/api/plot/series`.
- Perf: vectorize the Debye D_3(u) heat-capacity integral in
  `calc/fit_models_special.py` (`_debye`, `_debye_einstein`) — replace the
  per-x-point `scipy.integrate.quad` loop with one fixed-order (N=32)
  Gauss-Legendre quadrature evaluated across the whole array (closed-form
  saturation above u=30, series below u=1e-4, same as before). Matches the
  old per-point quad implementation to ~1.5e-12 max relative error. A
  10k-point `evaluate()` call drops from 116ms to 17.5ms; `curve_fit(Debye)`
  at a matched 229 iterations drops from 57.7s to 7.4s (~7.8x); the
  default-registry AICc `scan_models` at 10k points drops from ~107s to
  ~88s. Golden parity (`calc_fit_models.json`) unchanged at rtol=1e-9.
- Frontend: `setCellValue`/`setCategoricalCell` (worksheet single-cell edits)
  now recompute formula columns incrementally — only the edited row — via a
  new `lib/formulaIncremental.ts`, instead of an unconditional full
  `recompute` over every row for every formula (~4.2s -> ~18ms per edit on a
  1M-row, 2-formula dataset). Falls back to the full recompute whenever a
  formula isn't provably row-local (an aggregate, `lag()`/`diff()`, a
  recode, or one already carrying an error) so correctness never depends on
  the fast path. Both cell-write actions also now patch the edited row via
  the same outer-array `.slice()` pattern `setCellBlock` uses, rather than
  a full-array `.map`.
- Fix a large `/api/parsers/upload`/`/api/import/template/upload` (Origin
  template) CSV/file import blocking every other request (job-queue
  polling, `GET /api/health`, other windows' plot fetches) for the whole
  parse: the synchronous, CPU-bound parse ran directly on the event loop
  inside these `async def` handlers instead of via `run_in_threadpool`.
  Also found and fixed two related GIL-monopolizing single-call bottlenecks
  uncovered while writing the regression test (FastAPI's default
  `jsonable_encoder`/`json.dumps` response encoding, and whole-array
  `ndarray.tolist()`/bulk `zip()` transpose calls in `io/delimited.py`) that
  each independently held the GIL long enough to stall a concurrent request
  even after the parse itself moved off the event loop; all three are now
  chunked or bypassed (`routes/parsers.py`, `routes/_payload.py`,
  `io/delimited.py`). Regression coverage in
  `tests/test_upload_concurrency.py` drives the real app under a live
  uvicorn socket and asserts `GET /api/health` stays responsive while a
  large upload is parsing.
- Perf: `io/delimited.py` (`import_csv`) gets a bulk-numeric fast path
  (`io/_delimited_fast.py`) for regular files — a lazy, on-demand
  tokenizer for layout detection plus a straight-to-`np.loadtxt` parse of
  the data block, bypassing the Python-level tokenize/transpose/convert
  stages entirely when a cheap prefix probe and the real parse both
  succeed. Any ragged row, text/NA cell, or parse failure anywhere falls
  back to the original path unchanged (verified bit-identical on every
  delimited fixture plus targeted ragged/text/NA/datetime/CRLF/semicolon
  cases). Measured on a 1M x 7 numeric CSV: `import_auto` 10.25s -> 1.88s
  wall time, 989MB -> 546MB peak memory (tracemalloc); a 100k-row file:
  0.56s -> 0.16s.
- Remove the never-wired bug-report downloader (`lib/errlog.ts`): its
  `/api/debug/report` fetch had no backend route, so the server half of
  every report silently dropped. The P3.4 diagnostics bundle is the
  supported path.
- Route every 422 calc adapter through a shared `CALC_ERRORS` mapping
  instead of one bespoke `except ValueError` per route (`routes/`).
- Share delimited-file parsing helpers across `io/` parsers and apply the
  D5 nan-row fix to the SIMS parser as well.
- Generate frontend API types from the OpenAPI schema, with CI drift
  detection so hand-edited types can't silently diverge from the backend.
- CI: parallelize backend tests with pytest-xdist, cache dependencies, and
  drop a redundant job.
- Docs: make `CLAUDE.md` the single agent-instruction file; `AGENTS.md` is
  now a pointer to it. Move the 24-pass BACKLOG reconciliation narrative
  into `plans/archive/BACKLOG_HISTORY.md`.
- Frontend: enable type-aware ESLint rules and fix the 27 floating and 25
  misused promises it found.
- Frontend: refactor `useApp` into domain-scoped store hooks
  (`useLibraryStore`, `useRoisStore`, `useWindowsStore`) over three
  slices, with an `architecture.test.ts` ratchet against calling
  `getState()` during render.
- Tooling: add `tools/gate.py`, a single cross-platform gate command
  (ruff + mypy + pytest, then npm lint/test/build) that CONTRIBUTING.md,
  README.md, and CLAUDE.md now point to first, with the individual
  commands kept after it for running one step by hand.
- Tooling: add `tools/bump_version.py` to make the release version bump's
  five file edits (plus the three lockfile regens) in one command instead
  of by hand.
- Lint `tools/` (`ruff check src tests tools`, now also enforced in CI)
  and prune three dead one-off scripts (`tools/smoke_live.py`,
  `tools/visual/build_compare_artifact.py`,
  `tools/bench/assemble_final_residuals.mjs`) that nothing in the repo
  referenced.
- Add shared `app`/`client` pytest fixtures (`tests/conftest.py`) and
  migrate 10 of the simplest `test_api_*.py` files onto them, removing
  their per-file `client = TestClient(app)` boilerplate.
- This item (9) — the gate/version-bump tooling, the `tools/` lint pass,
  the shared test fixtures, and this changelog — passes its own gate.
- Speed audit (final): defer `openpyxl` (`io/registry.py`'s `.xlsx`
  dispatch) and `periodictable` (`calc/sld_formula.py`) to inside the
  functions that actually use them instead of importing them eagerly at
  `create_app()` time, matching the existing matplotlib deferral. Measured:
  `openpyxl` costs ~0.2 s cold, `periodictable` ~0.03 s — the latter is
  deferred to keep an optional feature's dependency out of startup, not for
  its own speed. (`scipy.integrate`/`scipy.stats` deferrals considered for
  `calc/processing.py`, `calc/boxcut.py`, and `calc/fit_models_special.py`
  were reverted: `scipy.stats` is already imported eagerly by the
  statistics calc modules reachable from `create_app()`, so those three
  would have added a per-call import statement — one inside a hot
  per-point loop — for zero startup benefit.) Frontend: `PanelOverlayWindow`
  no longer rebuilds a full dropped-row set for every dataset on every
  render before its `useMemo` gate — the gate itself was also being
  defeated by a fresh `datasets` array reference every render; it now keys
  off a cheap, identity-only signature via a new
  `lib/rowstate.rowStateIdentity`.

## [0.24.0] - 2026-09-01

Shipped as a **minor** release rather than the originally planned
`v0.23.2` patch — the delta had grown to include the full P3.5 Recipe
Library, so "fixes only" no longer applied. Summarized from
`plans/RC_RELEASE_NOTES_DRAFT.md`; see that file for the complete
rc1→rc4→0.23.2-rc1/rc2 promotion history.

### Added
- **Native project lifecycle**: real Open/Save through the desktop bridge,
  named atomic saves, bounded autosave, and consent-gated crash recovery.
- **Relink & portability**: moved/renamed source files can be relinked
  with backend-enforced declared-source consent; a native folder-grant
  gesture enables real checksum verification instead of stat-only.
- **Single-writer project locking**: a second instance opening the same
  project gets read-only, Open as Copy, or a guarded Take Over, backed by
  a real cross-process lock; browser multi-tab is now also protected.
- **Workbook transfer packages**: export/import a workbook across
  instances with fresh-ID rewrite and bounded large-transfer handling.
- **Combine/split workbooks**, a **Recode workshop** (merge/rename
  categorical levels, find-replace), **derived worksheets with Freeze
  Copy**, **batch metadata & Collections**, and **Reimport/delete with
  impact preview**.
- **Quick Plot templates** and the **Quick Figure Builder**'s full
  create/edit/close/reopen/project-reload lifecycle.
- **P3.5 Unified Recipe Library**: one browse-first surface (filters,
  favourites, tags, last-used ordering, capability-aware row actions) over
  all six recipe systems that previously had separate homes.
- A copyable **diagnostic bundle** that excludes project content by
  default, and OS "reduce motion" + contextual per-workshop help.

### Fixed
- **Data loss**: re-importing a dataset with a computed column could
  destroy the base measurement data (live since v0.22.0); removing a
  computed column could silently re-fit a saved fit against the wrong
  column; two keystrokes in the peak table could delete a whole dataset
  or wipe a fit with no confirmation.
- Fifteen ordinary column names (`Kerr`, `Phase`, `Noise`, `Depth`, …)
  were being misclassified as error-bar columns, costing MOKE files real
  data channels; the error-label classifier was rewritten with explicit
  generate/rank/select stages.
- Formula integrity: deleting a computed column no longer lets later
  formulas silently read a shifted column.
- 34 HTTP 500s across 18 calculator routes are now proper 422s; three
  routes that could wedge the app for an hour on absurd input counts are
  now bounded; all error messages are ASCII.

### Performance
- Large 2-D RSM map regrid: 1M points 29.8 → 3.3 s; 4M points 141.6 →
  ~9-13 s, via a regular-grid fast path plus detection dedupe.
- Scattered-cloud maps denser than the output raster are bin-averaged
  before triangulation: 1M points 20.4 → 2.7 s; 4M points 88.2 → 4.8 s.

### Release engineering
- Every release now publishes a `SHA256SUMS` manifest covering all
  installer/build assets.
- macOS ships Apple-silicon only for this release (no Intel/x86-64 or
  universal build).

Older versions are documented in
[GitHub Releases](https://github.com/pquarterman17/quantized/releases).
