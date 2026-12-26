// The help copy of the core command list (File, View/Edit/Help, Data, Plot,
// Insert): each command's one-sentence description and its extra ⌘K search
// keywords, keyed by command id.
//
// BUNDLE_HEADROOM slice 28. Only the surfaces that show or search this copy
// read it: the menus' item tooltips (the menu model is lazy), the ⌘K palette
// (lazy) and Help (lazy). None of them renders at first paint, but as fields
// of the command objects the strings shipped in the entry chunk with the
// commands, about 12 kB of them. They live here instead, and
// `buildAppActions` (appCommands.ts, the full list App loads right after
// mount) merges them back, so the list the menus, the palette and Help read
// once it lands is the same list as before.
//
// Adding a core command: give it an entry here. `commandDocs.test.ts` fails
// on a core command without one, on an entry with no command, and on a core
// command that still carries its own description or keywords.
//
// Lazy-only: appCommands.ts is the only module that imports this, and
// architecture.test.ts's DRAGGED_OUT list keeps it out of the entry chunk.

import type { Action } from "../store/commands";

export type CommandDocs = Pick<Action, "description" | "keywords">;

export const CORE_COMMAND_DOCS: Readonly<Record<string, CommandDocs>> = {
  // ── commands/fileCommands.ts ──
  "new-workbook": { description: "Add an empty worksheet to type or paste data into.", keywords: "blank empty book sheet table create" },
  import: { description: "Open one or more supported data files as datasets." },
  "import-sheets": { description: "One workbook, a sheet per file." },
  "import-append": {
    description: "Import multiple compatible files and concatenate them into one dataset.",
    keywords: "combine concatenate merge multi-file append",
  },
  "import-wizard": {
    description: "Preview and configure messy or unfamiliar files, then save the import settings for reuse.",
    keywords: "guess preview parse delimiter header units filter messy",
  },
  "import-origin-template": {
    description: "Import plot styling and layout from an Origin graph template.",
    keywords: "otp otpu origin graph template style preset",
  },
  demo: { description: "Add a generated demonstration dataset for quickly trying plots and analysis." },
  "load-sample": {
    description: "Load the bundled sample data for a guided first workflow without finding a file.",
    keywords: "demo example first-run VSM hysteresis try this",
  },
  "save-workspace": { description: "Save datasets, folders, figures, results, and settings as a Quantized project file." },
  "new-note": { description: "Add a free-text note to the project: a Notes row in the Library that opens in a window of its own.", keywords: "notes text memo jotter comment write" },
  "project-properties": { description: "The project's facts and its one free comment.", keywords: "project comment description notes info" },
  "pack-project": {
    description: "Create a portable, self-contained copy of the open project and its source files.",
    keywords: "pack project portable bundle copy sources",
  },
  "quick-convert": {
    description: "Convert data files to CSV, Excel, HDF5 and more, without loading them into the project.",
    keywords: "convert converter export csv xlsx hdf5 nexus mat json npz batch many bulk folder files",
  },
  "new-project": { description: "Start an empty project." },
  "close-project": { description: "Return to the welcome screen." },
  "open-workspace": { description: "Open a saved project (replacing this one) or data files." },
  "open-workspace-safe": {
    description: "Replace the current project with a saved project, skipping its saved window layout.",
    keywords: "safe recovery layout skip windows corrupted crash",
  },
  "append-workspace": {
    description: "Merge another saved project into the current library without replacing it.",
    keywords: "merge combine import project origin append second library",
  },
  "clear-autosave": { description: "Delete the recovery snapshot while leaving the currently open project unchanged." },
  about: { description: "Show the version, build commit and date, server details and licence.", keywords: "about version and build info stale licence license changelog documentation" },
  "remove-all": { description: "Deletes everything from this project (datasets go to the Trash); Edit ▸ Undo brings it back while it is still in the undo history." },
  "export-data": { description: "Write data to a file: the worksheet, datasets, the graph's curves or a waterfall stack, with the format and options that apply.", keywords: "export data save CSV TSV Excel xlsx HDF5 XRD consolidated worksheet curves waterfall" },
  "export-csv": { description: "Export data, opened on the active dataset as a diffraction-friendly CSV file." },
  "export-hdf5": { description: "Export data, opened on the active dataset (raw and corrected values) as HDF5." },
  "figure-builder": {
    description: "Preview or export the focused figure at publication size; Apply updates that figure without changing its data.",
    keywords: "figure builder live preview publication font fonts size typography text",
  },
  "figure-page": {
    description: "Temporarily compose multiple plots into an aligned publication page, then export it.",
    keywords: "figure page multi panel composite",
  },
  "export-figure": {
    description: "Open the export view: a large, true-size preview with named journal presets, then save as PDF, SVG, PNG, TIFF or EPS.",
    keywords: "publication preview figure builder quick export dialog save as pdf svg png image pdf svg eps png tiff vector raster image save publication preview journal preset aps nature thesis slide poster",
  },
  "export-figure-again": { description: "Repeat this graph's last figure export, in the same format and settings, on the graph as it is now.", keywords: "export again repeat last figure" },
  "export-figure-quick": {
    description: "Export the current graph or composed page straight from a settings dialog, without the preview.",
    keywords: "quick export figure pdf svg eps png tiff dialog power user",
  },
  "export-animation": {
    description: "Export a GIF, animated PNG or PNG-frame ZIP: one frame per By level of a saved figure, or one per selected dataset.",
    keywords: "animation gif apng movie frames video slideshow by level",
  },
  "export-origin": { description: "Export data and current graph settings as an Origin script plus accompanying data." },
  "export-origin-project": {
    description: "Save the selected datasets, or all of them, as workbooks in one Origin project.",
    keywords: "opj opju origin project workbook books export",
  },
  "send-to-origin": { description: "Send selected datasets directly to a running copy of Origin on supported Windows systems." },
  "export-worksheet": { description: "Save worksheets as CSV, TSV, Excel or PDF with Long Name and Units rows.", keywords: "Export worksheet CSV TSV Excel" },
  "export-consolidated": { description: "Export data, opened on all datasets as one consolidated CSV file." },
  preferences: { description: "Configure application appearance, behavior, and persistent user preferences." },
  "export-page": {
    description: "Export an imported multi-panel page using its original spatial page coordinates (true page size, spatial layout).",
    keywords: "origin multi-panel page rect true coordinates #54 Export page spatial true page coords",
  },
  // ── commands/uiCommands.ts ──
  theme: { description: "Switch the application between light and dark appearance." },
  "theme-dark": { description: "Use the dark appearance (Preferences also offers System).", keywords: "night mode dark theme" },
  "theme-light": { description: "Use the light appearance (Preferences also offers System).", keywords: "day mode light theme" },
  density: { description: "Cycle interface spacing between compact, regular, and comfortable layouts." },
  accent: { description: "Cycle the interface highlight color without changing plot series colors." },
  "toggle-excluded-rows": { description: "Switch XY graph windows between graying and hiding excluded or filtered-out rows.", keywords: "greyed grey gray excluded rows hide show" },
  "library-browser": { description: "Compare, sort and filter the whole project in the main area, as a table or tiles.", keywords: "library browser details view tiles view table columns sort filter thumbnails" },
  left: { description: "Dock the Library as a column, or fold it to an icon strip (Ctrl+B)." },
  right: { description: "Dock the Format panel as a column, or fold it to an icon strip (Ctrl+Alt+B)." },
  "panels-auto": { description: "Let the window width and the selection decide whether the Library and Format panel are columns or icon strips.", keywords: "panels automatic strip dock library inspector reset" },
  "look-classic": { description: "Switch the shell to the Classic look: a more visible toolbar, Project Explorer style Library, Object Manager style Format panel, framed plot page.", keywords: "classic origin look style theme skin" },
  "column-switcher": { description: "Quickly preview and switch the plotted data channels in the active dataset.", keywords: "Column switcher flip through channels" },
  worksheet: { description: "Switch the central stage to the active dataset's worksheet." },
  workflow: { description: "Show analysis steps for the active worksheet." },
  "reset-tool-windows": { description: "Restore floating analysis windows to visible default positions and sizes." },
  plot: { description: "Switch the central stage to the interactive plot." },
  palette: { description: "Search available commands by name, purpose, alias, or shortcut." },
  "paste-data": { description: "Create a dataset from tabular text currently on the clipboard.", keywords: "clipboard import tsv csv table" },
  help: {
    description: "Search tools, commands, import formats, shortcuts, and Origin migration guidance.",
    keywords: "documentation guide how to search tools help",
  },
  shortcuts: { description: "Open the keyboard and mouse shortcut reference." },
  "text-format-help": { description: "View syntax for Greek letters, scientific symbols, fractions, roots, and formatted plot text." },
  "copy-diagnostics": {
    description: "Copy a plain-text report of app settings, display, and project size for a bug report — no dataset names, file paths, or measured values.",
    keywords: "bug report support troubleshoot environment version bundle",
  },
  "what-is-this": {
    description: "Point at an interface control to reveal its concise contextual explanation.",
    keywords: "inspect hover contextual help point identify tooltip",
  },
  "interaction-hints": {
    description: "Replay the first-use hints for right-click, double-click, dragging, and plot controls.",
    keywords: "first run mouse right click double click drag drop tips",
  },
  // ── commands/dataCommands.ts ──
  "sqlite-query": { description: "Run a read-only query against a SQLite database and import the result as a dataset." },
  "find-in-project": { description: "Search dataset names, columns, notes, and metadata across the entire project, or a folder of saved projects.", keywords: "search find folder saved projects dwk grep text" },
  trash: { description: "Review, restore, or permanently purge datasets moved to project trash." },
  "combine-scans": {
    description: "Join scans taken at different count times into one curve with error bars, subtract background scans, and correct the beam footprint.",
    keywords: "stitch join merge xrr scans count time background subtract footprint overlap scale reflectivity combine",
  },
  "refl-map": {
    description: "Turn a low-angle detector map into one reflectivity curve with error bars, taking the background from beside the beam.",
    keywords: "xrr pixcel 2theta omega strip area detector map specular ridge background extract reflectometry",
  },
  "dataset-math": {
    description: "Create a derived dataset by mathematically combining two existing datasets.",
    keywords: "subtract difference ratio algebra minus plus add divide multiply fc zfc background arithmetic Dataset math combine two datasets",
  },
  resample: {
    description: "Interpolate one or more datasets onto a new x-grid or another dataset's x, with a live preview.",
    keywords: "interpolate interp1 align regrid common grid match x resample reduce rows bin average duplicate x every nth decimate thin",
  },
  "meta-factors": { description: "Clean up metadata; add a metadata field as a factor column.", keywords: "promote sample unify" },
  transpose: { description: "Swap worksheet rows and columns in a new derived dataset.", keywords: "reshape" },
  "stack-columns": { description: "Reshape selected wide columns into value and category columns in long form, as a recorded transform step (Pivot by time and key also stacks, for a time-series sheet).", keywords: "jmp reshape stack long form wide" },
  "unstack-columns": {
    description: "Pivot category and value columns into separate columns in a wide worksheet.",
    keywords: "jmp unstack pivot wide long reshape",
  },
  "remove-duplicate-rows": { description: "Create a derived dataset without repeated rows (by chosen key columns, or the whole row), recorded for replay.", keywords: "dedupe deduplicate duplicates unique clean" },
  "fill-missing-values": { description: "Create a derived dataset with missing values interpolated, carried forward or their rows dropped, recorded for replay.", keywords: "nan blank gap interpolate impute drop na clean" },
  "standardize-columns": { description: "Create a derived dataset with chosen columns z-scored, min-max scaled or ranked, recorded for replay.", keywords: "normalize normalise zscore standardize scale rank clean" },
  "join-by-key": { description: "Combine two datasets by matching values in selected key columns.", keywords: "jmp join merge key combine text reshape" },
  tabulate: {
    description: "Calculate grouped summary statistics and create a linked result table.",
    keywords: "jmp tabulate group summary statistics aggregate Tabulate group summary stats by column",
  },
  "row-statistics": {
    description: "Add computed columns holding each row's mean, standard deviation, minimum, maximum, sum or count across chosen columns.",
    keywords: "origin row statistics across columns per row average Row statistics mean SD min max sum N across columns",
  },
  "frequency-count": {
    description: "Bin one column into a new worksheet with bin edges and centers, counts, cumulative counts and percentages.",
    keywords: "origin frequency count histogram bins table cumulative percent Frequency count bin a column into a table",
  },
  pipeline: {
    description: "Inspect, edit, and rerun the reproducible transformation and analysis steps.",
    keywords: "jmp jsl script recipe save replay reproducible Pipeline studio edit re-run recorded steps batch",
  },
  "recalc-now": {
    description: "Immediately rerun corrections and fits whose inputs or settings have changed — or, in recalc mode None (which tracks no changes), every derived worksheet and fit.", keywords: "Recalculate now run stale corrections fits" },
  "recalc-mode": {
    description: "Choose whether stale calculations rerun automatically (Auto), are marked stale and rerun on request (Manual), or are not tracked at all (None — Recalculate now then reruns everything derived).",
  },
  "sort-worksheet": {
    description: "Sort every row by up to three columns, ascending or descending; all columns move together and Undo restores the order.",
    keywords: "order rank arrange rows ascending descending column header",
  },
  "add-column": {
    description: "Append a blank column after the last data column; name it and fill it from the column header menu.",
    keywords: "new insert blank column worksheet append",
  },
  "data-filter": {
    description: "Filter worksheet rows interactively using conditions on one or more columns.",
    keywords: "jmp local data filter rows condition level range Data filter live per-column row filter crop trim mask exclude hide remove points",
  },
  merge: {
    description: "Append the selected datasets' rows into one new dataset, by column position or name, with a live preview.",
    keywords: "append concatenate reshape",
  },
  duplicate: { description: "Create an independent copy of the active dataset in the current folder." },
  reimport: { description: "Reload the active dataset from its recorded source using the saved import settings." },
  split: { description: "Create one derived dataset for each distinct value in a selected column.", keywords: "jmp by group split factor level separate" },
  // ── commands/plotCommands.ts ──
  yLog: { description: "Switch the vertical axis between linear, logarithmic, and reciprocal scales, one step per click; the menu label shows the current scale.", keywords: "Cycle Y axis scale linear log reciprocal" },
  yTickFormat: { description: "Change vertical-axis labels between automatic, fixed, scientific, and engineering notation." },
  waterfall: {
    description: "Stack the selected datasets as a waterfall: plot them together and stack the curves with a vertical offset.",
    keywords: "waterfall offset stack stagger separate overlapping curves spectra",
  },
  "waterfall-export": { description: "Export the stacked waterfall data as CSV (with or without the offset), or build a 3-D waterfall." },
  "contour-scattered": { description: "Interpolate scattered X, Y, Z points onto a grid and show them as a map." },
  "function-plot": { description: "Plot y = f(x; parameters) over an x range as a live, editable curve." },
  "plot-recipe-manager": { description: "Browse every saved recipe and template.", keywords: "plot recipes manager batch figures export animation gif apng frames movie" },
  autoscale: { description: "Reset zoom and restore automatic limits around the plotted data.", keywords: "rescale" },
  "smart-autoscale": { description: "Pick a linear or log scale for each axis from the range of the data, and restore automatic limits.", keywords: "auto scale" },
  "view-back": { description: "Return to the preceding zoom or pan state." },
  "view-forward": { description: "Move forward to the next zoom or pan state." },
  "exchange-xy": { description: "Turn the graph on its side so X runs up the left and Y along the bottom, each axis keeping its own title, scale, limits and format (box zoom only while turned; not for maps, polar, statistics, stacked, faceted or broken-axis graphs, insets, top axes or Y3+ axes)", keywords: "swap flip rotate transpose horizontal vertical depth profile" },
  xLog: { description: "Switch the horizontal axis between linear, logarithmic, and reciprocal scales, one step per click; the menu label shows the current scale.", keywords: "Cycle X axis scale linear log reciprocal" },
  xTickFormat: { description: "Change horizontal-axis labels between automatic, fixed, scientific, and engineering notation." },
  grid: { description: "Show or hide major plot grid lines." },
  legend: { description: "Show or hide the graph legend." },
  stacked: { description: "Switch between overlaid curves and vertically stacked plot lanes." },
  "panel-fit": {
    description: "Choose whether a multi-panel page preserves its aspect ratio or fills the available stage.",
    keywords: "aspect window spatial page",
  },
  "arrange-panels": {
    description: "Drag and resize the frames of an imported multi-panel page, with snapping to the others; the page export places them as shown.",
    keywords: "move resize layout frames position panels snap",
  },
  "arrange-panels-grid": {
    description: "Lay the panels of an imported page out in rows and columns with ratios and gaps; a panel may span several.",
    keywords: "grid layout panels span ratio rows columns gap margin",
  },
  "label-panels": {
    description: "Give every panel of an imported page its label ((a), A, i, 1 ...) in reading order, inside or outside a corner of its frame; labels the page has are kept or replaced, never doubled.",
    keywords: "panel letters (a) (b) numbering figure labels corner",
  },
  "page-setup": {
    description: "Set publication-page dimensions and margins for layout and export.",
    keywords: "page size margins width height print export #54",
  },
  statMode: { description: "Switch the active numeric column between its plot and statistical distribution views (box, violin, Q-Q, histogram).", keywords: "Toggle statistics view box violin Q-Q histogram" },
  "inset-mode": { description: "Show a zoomed inset of a region over the graph.", keywords: "zoom inset magnify detail" },
  "facet-by-column": { description: "Split data into small-multiple panels using the distinct values of a selected column." },
  "break-x-axis": { description: "Detect large gaps in horizontal values and display a discontinuous x-axis." },
  "break-y-axis": {
    description: "Hide a stretch of the vertical axis (Break from / Break to) so two separated ranges share one graph.",
    keywords: "axis break gap discontinuous",
  },
  "plot-in-new-window": {
    description: "Open the active dataset in a new graph window, independent of the currently focused window.",
    keywords: "duplicate window multiple views compare side by side library discoverability",
  },
  "panel-row": { description: "Arrange selected datasets in one horizontal row of aligned panels." },
  "panel-column": { description: "Arrange selected datasets in one vertical column of aligned panels." },
  "panel-grid": { description: "Arrange selected datasets in a compact grid of panels." },
  "panel-overlay": {
    description: "Draw selected datasets in one composite window on a shared X axis, a separate Y scale per unit, without a legend.",
    keywords: "overlay separate scales composite panel",
  },
  "plot-selected-together": {
    description: "Plot two or more selected Library datasets in one live graph, one curve per dataset; it follows edits to its sources.",
    keywords: "plot selected together combine merge overlay library selection legend",
  },
  "plot-setup": {
    description: "Choose which column is X, Y, Y error, X error and Label for the current graph, and list every plot with its columns and rows.",
    keywords: "plot setup role grid x y error label columns designation plot list range origin axis labels titles choose pick select",
  },
  "layer-contents": {
    description: "List the current graph's curves: add from any dataset, remove, reorder, or re-bind a curve to another X/Y.",
    keywords: "layer contents curves add remove reorder rebind plot dataset book",
  },
  // ── commands/plotStyleCommands.ts ──
  "legend-format": { description: "Show or hide the legend, pick its corner, rename its entries.", keywords: "legend labels entries position corner" },
  "stack-curves": { description: "Lift every curve above the one before it by a step you give, or by the smallest step that leaves no overlap.", keywords: "stack curves offset lines waterfall separate step" },
  "color-gradient": { description: "Spread a colormap across the graph's curves.", keywords: "color colour colormap ramp increment" },
  // ── commands/plotCommands.ts ──
  "link-x-axis": {
    description: "Pick graph windows whose X axis follows this one: zoom or pan X in one and the others follow.",
    keywords: "link sync synchronize x axis zoom pan windows graphs compare",
  },
  "link-y-axis": {
    description: "Pick graph windows whose Y axis follows this one: zoom or pan Y in one and the others follow.",
    keywords: "link sync synchronize y axis zoom pan windows graphs compare",
  },
  "add-curve-from": {
    description: "Add a curve from another dataset to the current graph (opens Graph data); the graph stays linked to its sources.",
    keywords: "layer contents add plot curve overlay dataset book",
  },
  "send-figure-to-report": {
    description: "Add the current graph to a report; Word, PowerPoint and HTML report exports embed it as rendered.",
    keywords: "report figure embed word powerpoint docx pptx html",
  },
  "axis-dialog": {
    description: "Edit the X axis (scale, limits, break, ticks, number format, divide-by, fonts), or double-click the axis.",
    keywords: "scale limits range from to min max ticks minor divide font break Axis… axis settings",
  },
  "y-axis-settings": {
    description: "Set a Y3+ axis' title, scale, range, tick step, number format and color, or remove it (assign series to Y3+ in the Channels card).",
    keywords: "multiple y axes triple y multi y third axis offset right axis color",
  },
  "plot-type": {
    description: "Switch the graph to line, scatter, area, column, box, violin, histogram, contour, double-Y, polar, radar, waterfall, stacked panels, ternary, parallel coordinates, hexbin, 2-D density, Pareto or Bland-Altman.",
    keywords: "gallery bar histogram heatmap double y polar radar spider violin waterfall ternary panels parallel hexbin kde pareto bland altman",
  },
  "graph-template-save": { description: "Save this graph's style (not its data) as a reusable template.", keywords: "style otp" },
  "graph-template-apply": { description: "Restyle this graph with a saved template; its data is kept.", keywords: "style otp" },
  "graph-template-default": {
    description: "Save this graph's style as the template every new graph opens with (change or clear it in Preferences ▸ Plot)",
    keywords: "style otp theme default template new graphs house lab look",
  },
  "copy-format": { description: "Copy this graph's style (not its data).", keywords: "style" },
  "paste-format": { description: "Apply the copied style to this graph; its data is kept.", keywords: "style" },
  "paste-format-parts": {
    description: "Apply only the ticked parts of the copied style (fonts, colours, symbols, lines, scales, legend); one undo step.",
    keywords: "style advanced fonts colours colors symbols scales theme partial",
  },
  "graph-template-apply-many": {
    description: "Restyle every graph in this folder, the Library selection, or all open graphs with a saved template; one undo step.",
    keywords: "style otp theme organizer folder all batch consistent",
  },
  "paste-format-many": {
    description: "Apply the copied style to every graph in this folder, the Library selection, or all open graphs; one undo step.",
    keywords: "style folder all batch consistent theme",
  },
  "insert-arrow": { description: "Draw an arrow annotation directly on the active graph.", keywords: "annotate annotation pointer" },
  "insert-line": { description: "Draw a straight reference or annotation line on the active graph." },
  "insert-rect": { description: "Draw a rectangular region or callout on the active graph." },
  "insert-ellipse": { description: "Draw an elliptical region or callout on the active graph." },
  "insert-textbox": { description: "Place a movable rich-text annotation box on the active graph.", keywords: "annotate label note caption" },
  "insert-sig-bracket": { description: "Click two groups of a box, violin, strip or bar plot to put a significance bracket between them." },
  "insert-inset": { description: "A small graph of any data, on its own axes, over the graph." },
  "insert-image": { description: "A PNG, JPEG or SVG image on the graph." },
  "insert-table": { description: "A small table, typed or from worksheet rows, on the graph." },
};

/** `actions` with each core command's description and keywords merged in. */
export function withCommandDocs(actions: readonly Action[]): Action[] {
  return actions.map((action) =>
    Object.hasOwn(CORE_COMMAND_DOCS, action.id) ? { ...action, ...CORE_COMMAND_DOCS[action.id] } : action,
  );
}
