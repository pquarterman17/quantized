# Figures and publication

Every plot window in Quantized is backed by one **figure document**. The same document drives the interactive plot, the saved figure, the Publication preview and the exported file, so nothing is silently reduced between what you edit and what you publish. Export is server-rendered and **vector-first** (PDF / SVG by default).

Related pages: [[Plotting|Plotting]] · [[Statistics Plots|Statistics-Plots]] · [[Origin Interop|Origin-Interop]] · [[Projects and Reproducibility|Workspaces-and-Reproducibility]]

## The figure document

A figure document holds data bindings, channels, secondary and further Y axes, error bars, series order and visibility, styles, annotations, shapes, axis breaks, page setup and output settings.

- **Plot ▸ Templates ▸ Save figure** / **Save figure as…** stores it. Reopening restores an equivalent editable plot (errors, extra axes, styles, legend, annotations).
- The window chrome shows a dirty marker; closing a saved figure with unsaved edits asks first.
- Projects (`.dwk`) persist figures with everything else. A figure that a newer build saved with features this build does not know degrades per figure with a warning rather than refusing the whole file. See [[Projects and Reproducibility|Workspaces-and-Reproducibility]].

## Library sections

Three different things live in three Library sections (plus pages):

| Section | What it is | Reuse |
|---|---|---|
| **Saved plot recipes** | Graph Builder data-role mappings (X / Y / Group / Facet) | Apply to compatible data to build new plots |
| **Editable figures** | Complete, reopenable figure documents | Open for a full editable plot |
| **Publication figures** | Older export-preview configurations | Preview and export; promote a copy to an editable figure |
| **Saved pages** | Multi-panel Figure Pages (below) | Open, rename, duplicate, delete |

**Plot ▸ Templates ▸ Save as plot recipe…** saves the mapping instead of the figure.

## Publication preview

**Publication preview…** (from **Ctrl+K**) opens the focused plot as an editing session at output size.

- Live preview of format, style preset, DPI, fonts, tick direction and length, spines, margins, grid, legend (position, frame, title), axis limits and breaks, and an annotation editor (text, position, anchor, size, frame fill / stroke / opacity / padding).
- Direct manipulation: drag the legend or annotations, double-click titles and axis labels to edit, right-click any element for its menu.
- **Apply** commits everything as one undoable change to the real figure; **Cancel** discards (with a confirm if you changed something). If the plot changes behind the open dialog, Apply is blocked with an explanation instead of overwriting the newer state.
- Export is disabled with a specific reason when the figure cannot render (missing source data, incompatible settings). There are no silent fallbacks.
- Anything the export cannot honour is **reported, not swallowed**: warnings appear under the preview and as toasts after an export.

From Graph Builder the preview opens a detached draft; **Create Editable Figure** saves it, Cancel leaves everything untouched.

## Figure Page: multi-panel composer

**File ▸ Export ▸ Multi-panel figure…** opens the Figure Page composer: a Fig. 1(a)-(d)-style page assembled from open plot windows, saved Publication figures and saved Editable figures.

- Pick sources and drop or click them into slots of a grid (the grid fits itself to the panels you add). Panels are directly editable: double-click, context menu, drag a filled tile or Shift+Arrow to rearrange.
- Layout controls: row / column gap, linked X / Y axes, aligned labels, resize mode; panel-label format and position; style preset, DPI and page size.
- **Statistics figures on slots:** a statistics plot placed on a slot draws as its statistics plot in the preview, export and copy. A bar chart on a slot is refused, with the reason shown.
- Y3 and further axes are dropped on page panels with a note; insets skip the extra series.
- **Save** / **Save As** put the page under the Library's **Saved pages**; closing a saved page with edits asks first. **Copy** puts a 300-DPI PNG on the clipboard. File export stays vector (PDF) by default.

**Overlapping layers.** Pages whose layers stand partly over one another (typical of imported Origin pages) export with later layers drawn over earlier ones, as on screen. See the Export page section below.

## Export

There are two ways to export a figure. Both render through matplotlib on the server.

- **File ▸ Quick export**: one click, no dialog. It is also the **Export** button above the graph, which names the format, e.g. **Quick export (PDF)**.
- **File ▸ Export figure…** (**Ctrl+E**): the full window, where the format and every setting are chosen.

**Quick export.** The first time, it asks for your **Quick export format**: a figure format, or **Last used** (the format of your last figure export). Change it later under **Preferences ▸ Export**. Size, style, resolution and the rest are those of the graph's last export from the Export figure window since the app started; a graph not yet exported uses your Preferences defaults.

In a browser the file is downloaded. In the desktop app it is named after the graph's title and written, with no dialog, to the first of:

1. the folder of this graph's last export, if made in this project since the app started;
2. the folder of the project file;
3. for a project never saved, the folder the data was imported from;
4. otherwise a Save dialog asks.

A file that is already there is never replaced: the new one gets " (2)", " (3)" and so on. A message says where it was written.

| Option | Notes |
|---|---|
| Formats | PDF, SVG, EPS (vector); PNG, TIFF (raster, DPI 50-1200) |
| Size | One source of truth: the window's **Page setup** (cm / mm / in / px). Margins are outer padding, so labels, titles and outside legends always fit; the page is exactly the size you asked for |
| Style presets | `default`, `aps`, `aps_double`, `nature`, `nature_double`, `thesis`, `presentation`, `poster`, `report`, `web` (journal column widths and font sizes are calibrated values) |
| Fonts | One figure face, **Arimo** (metric-compatible with Arial, bundled), on screen and in export. Presets that name Arial / Helvetica embed the real font when the machine has it and fall back to Arimo with the same layout |
| Vector details | PDF / EPS embed TrueType (Type 42); SVG keeps text editable (a text-as-paths option removes the font dependency) |
| Defaults | **File ▸ Preferences…** has an Export tab (Quick export format, default format, size, DPI, transparency, SVG text as paths) |

**Screen = export fidelity.** The Publication preview and the export build from the same renderer arguments; autoscaled axes follow the canvas' own rule so data-anchored notes and shapes land in the same place; screen and export draw curves in the same order. Line widths and marker sizes are **points** in the export (controls say "pt"), so an exported figure looks heavier relative to the page than the screen preview; that is deliberate. Details: [figure_export_fidelity.md](https://github.com/pquarterman17/quantized/blob/main/docs/figure_export_fidelity.md) and [figure_field_ownership.md](https://github.com/pquarterman17/quantized/blob/main/docs/figure_field_ownership.md).

**Clipboard.** Copy figure puts a 300-DPI PNG, an HTML image and (where the browser allows) a text-as-paths SVG on the clipboard. Current Office versions paste the SVG as an editable vector graphic. EMF is deliberately not offered.

## Rich-text labels

Every figure text slot (titles, axis titles, legend entries, notes) accepts the same markup, and it renders identically on screen and in every export.

| Syntax | Result |
|---|---|
| `\+(text)` | superscript: `cm\+(-3)` gives cm⁻³ |
| `\-(text)` | subscript: `T\-(c)` |
| `\g(text)` | Greek (Origin Symbol-font letters): `2\g(q) (deg)` gives 2θ (deg) |
| `\b(text)` / `\i(text)` | bold / italic; runs nest: `\b(\g(m)\+(2))` |
| `$...$` | math subset: `_x`, `^{2}`, `\frac{a}{b}`, `\sqrt{x}`, Greek commands (`\alpha`...), `\AA`, `\times`, `\pm` and similar |
| `<color=#cc0000>..</color>`, `<size=18>..</size>`, `<font=Name>..</font>`, `<u>..</u>` | colour, size, font, underline for part of a title. Use the small toolbar in the Axis popup's title field; offered for X / Y / Y2 titles, the plot title and notes |

Text with characters outside the supported subset, an unterminated run or an unknown control is left **literally as typed**, never half-converted. Span tags are not offered on statistics, polar, small-multiples or stacked-panel plots (greyed out with the reason). Full contract: [rich_text_labels.md](https://github.com/pquarterman17/quantized/blob/main/docs/rich_text_labels.md).

## Export page (imported Origin pages)

An imported multi-panel Origin page can be exported as the page it was:

- **File ▸ Export ▸ Imported Origin page…** renders the panels at their true page coordinates. The dialog opens at the page's true size; markers, lines, notes, titles and legends keep Origin's size relative to the page at any size you choose. Type a width alone and the height follows; a size you type is never altered, and text that would come out under 5 pt is announced.
- **Export figure** keeps what the screen shows and uses the true page only when you set a page size or no frame is trusted.
- Pages whose layers stand partly over one another export with later layers over earlier ones. A page whose size cannot be read says why Export page is refused and points to Export figure.

How such pages open and what is recovered: [[Origin Interop|Origin-Interop]].
