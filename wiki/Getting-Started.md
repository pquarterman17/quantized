# Getting started

Import → explore → analyze → publish, in about five minutes. Install first
([[Installation]]), then run `qz`.

## 0. The welcome screen

Quantized opens on a **welcome screen**. Pick **Restore last project** to
carry on, open a file, or choose one of the **Try an example** datasets to
have something to plot immediately. (Prefer to skip it? **Preferences ▸
On startup ▸ Reopen last project**.)

The app uses the **window layout** by default: plots, the Data window, the
Style inspector and analysis tools are windows you can dock to an edge or
float. Prefer the older single-stage view? Toolbar **Classic layout**, or
**Preferences ▸ Interaction**.

## 1. Get data in

- **Drag files** onto the Library, or **Ctrl/⌘+I** to browse (Ctrl/⌘+O is Open…, which takes data files too).
- **Add demo dataset** on the welcome screen for an instant synthetic dataset.
- **Import wizard** for a guided preview with column roles and saved filters.
- **Paste data** to ingest a clipboard table (from Excel, a paper, …).

Quantum Design, Lake Shore, PANalytical, Rigaku, NCNR, refl1d, SIMS, CSV,
Excel and OriginPro files are recognised automatically; ambiguous
extensions like `.dat` are content-sniffed. Details:
[[Importing Data|Importing-Data]].

## 2. Explore

- The default tool is the **pointer**: click/drag plot text and legends,
  resize annotations, right-click anything for its menu. Drag on empty
  canvas = box zoom; **double-click = reset zoom**.
- **Double-click any text** on a plot (axis title, legend row, note) to
  edit it in place; Enter commits, Escape cancels.
- **Ctrl-click several datasets** in the Library → right-click → panel
  side by side / stacked / grid, or *Overlay in one plot*. A second unit
  family goes to the right axis automatically.
- The **Data window** shows the focused plot's worksheet: sort, filter,
  mask rows, add formula columns. Row exclusions apply to every plot and
  analysis. See [[Worksheets]].
- **Ctrl+Z / Ctrl+Shift+Z** undo/redo app-wide. **Ctrl/⌘+K** opens the
  command palette — every command is in there.

More: [[Plotting]], [[Keyboard Shortcuts|Keyboard-Shortcuts]].

## 3. Analyze

- The **Analysis window** (window toolbar) guides a dataset through
  *Inspect → Clean → Plot → Analyze → Report*, shows which steps are done
  or out of date, and lists the tools that suit the data's technique.
- Everything is also in the **Analyze** menu: curve fitting (70+ models,
  custom equations, AICc model scan), Peak Analyzer, baselines,
  reflectivity, RSM strain, Williamson-Hall, hysteresis, signal
  processing, statistics and more. Each tool opens as its own window and
  follows the focused plot.
- Restrict any tool to a **subset range** of rows; corrections are
  recorded as replayable pipeline steps that recalculate when inputs
  change.

More: [[Curve Fitting|Curve-Fitting]], [[Analysis Tools|Analysis-Tools]],
[[Statistics Plots|Statistics-Plots]].

## 4. Publish

- Your plot **is** a figure document — **Save** it and it reopens later
  exactly as you left it, under the Library's **Editable figures**.
- **Publication preview…** (from **Ctrl+K**) edits that figure at output size (fonts,
  ticks, margins, breaks, annotations), then **Apply** as one undoable
  change.
- Export vector **PDF/SVG** (PNG/TIFF on request) with journal presets and
  rich-text labels (**Help ▸ Text formatting**). Compose several plots into
  one Fig. 1(a)–(d) page with **File ▸ Export ▸ Multi-panel figure…**.
- Data out: CSV/Excel, Origin `.opj` or Origin-ASCII + `.ogs`, HDF5, and
  Word/PowerPoint reports.

More: [[Figures & Publication|Figures-and-Publication]],
[[Origin Interop|Origin-Interop]].

## 5. Save your work

Save everything — datasets, corrections, figures, notes, window layout —
to a single `.dwk` project. Autosave keeps a safety copy; **File ▸
Project ▸ Append project…** merges another one in. See
[[Projects & Reproducibility|Workspaces-and-Reproducibility]].
