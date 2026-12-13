# Workspaces and reproducibility

Quantized keeps your whole project in one `.dwk` workspace file, records the corrections and fits you apply as **pipeline steps**, and can replay those steps later: on the same data, on new files, or as a standalone Python script.

Related pages: [[Worksheets|Worksheets]] · [[Curve Fitting|Curve-Fitting]] · [[Scripting and API|Scripting-and-API]] · [[Figures and Publication|Figures-and-Publication]] · [[Origin Interop|Origin-Interop]]

## Workspaces (`.dwk`)

| Task | Menu |
|---|---|
| Save (quick save to the current project) | **File ▸ Save workspace** |
| Save under a new name or location | **File ▸ Save workspace as…** |
| Open (replaces the current workspace, with a confirm) | **File ▸ Open workspace (.dwk)…** |
| Open without restoring window layout (recovery from a bad layout) | **File ▸ Open without layout…** |
| Merge another workspace's datasets into this one | **File ▸ Append workspace (.dwk)…** |
| Bundle a project and its sources into a folder (desktop app only) | **File ▸ Pack project…** |
| Reopen recent projects | **File ▸ Recent** |

A workspace holds datasets and workbooks, figures and pages, fit and analysis results, corrections, formula columns, recipes and templates, notes and your window layout.

**Append workspace** merges datasets only; it does not replace your windows, so it is safe to use on a populated project.

### Format versions

- This build (0.49) **reads and writes `.dwk` versions up to 11**.
- A workspace is written at the **lowest version that can hold its contents**. Version 11 is used only when the project needs it (for example a curve with its own rows, a Category axis with items placed by level, a curve on the top X axis, a saved filter with conditions, a radar chart, complex columns, cell formatting, merged cells, a formula typed into a cell, a graph placed over cells, or a column that keeps its formula). Any other workspace keeps its older version byte for byte.
- **Older builds refuse a newer file** as unsupported instead of drawing it wrongly. If you share a project with someone on an older release, avoid the version-11 features or ask them to update. Files from older builds always open here and are migrated.
- Within a build, a figure with features it does not know degrades per figure with a warning.

### Autosave and recovery

- Edits are autosaved to a recovery copy after a short pause. After a crash or a closed tab, a **Recover unsaved work?** prompt offers **Recover autosave**.
- **File ▸ Preferences… ▸ General** sets the autosave delay (default 0.8 s), recovery copies kept (3) and retention (30 days), undo steps, recent-list sizes, **Warn before closing with unsaved changes** and **Confirm before replacing the workspace**.
- **File ▸ Clear autosaved workspace…** deletes the recovery copy.
- A dot in the title bar marks unsaved changes.

## Pipeline steps and recalculation

Corrections, formula columns, fits and transforms you apply are recorded as steps on the dataset. Derived worksheets and committed analysis outputs remember what they were computed from.

- **Recalculation DAG:** derived data is rebuilt upstream-first, so a derived worksheet is never built from a stale parent. A failed recalculation says so.
- **Data ▸ Recalculation ▸ Recalc mode (auto, manual, none)** cycles the mode: *Auto* rebuilds on change, *Manual* marks results **Out of date** until you ask, *None* tracks nothing.
- **Data ▸ Recalculation ▸ Recalculate now** rebuilds stale results on demand.
- Editing a cell, excluding rows, changing a filter, and Undo / Redo of those all notify recalculation the same way.

## Pipeline Studio

**Data ▸ Recalculation ▸ Pipeline…** opens **Pipeline studio**, which shows the recorded steps for the current input and edits them.

- Reorder, duplicate, enable / disable and delete steps; edit step parameters (formula, correction, fit model, transform).
- A preflight checks the plan before running and **fails closed**: no target worksheet, bad expression, missing fit model or background worksheet, malformed transform parameters, stale column references.
- Before a risky structural edit it previews the result (shape and first rows) on bounded copies, without touching your data or undo history.
- Steps replay from their structured `kind` and `params`, never from exported script text.

| Step kind | Replay in the app |
|---|---|
| expression | adds a calculated column (with uncertainty, also a sigma column) |
| correction / reset | applies / removes the recorded corrections |
| fit | replays recorded starts, bounds and held parameters; documented fallbacks when a recorded column is missing |
| transform | resample, smoothing, despike, FFT and similar; may create datasets |
| import | marks the recorded input; runs on the active worksheet |
| ui | kept for scripts, skipped on replay |

Contract: [pipeline-studio-replay.md](https://github.com/pquarterman17/quantized/blob/main/docs/pipeline-studio-replay.md).

## Macro recorder and script export

- **Macro recorder:** the Inspector's **Macro recorder** card has **Record** (then **Pause**), **Clear**, **Copy script** and **Download .py**. Act on the plot or data while recording; each action becomes a numbered step.
- **Pipeline export:** **Export script** in Pipeline studio writes the recorded pipeline as a runnable Python script built on the public `quantized.api`.

```bash
python pipeline.py [INPUT ...] [--out result.csv] [--background empty_cell.csv]
```

It needs only the `quantized` package (no app or server) and never touches the project open in the app. Inputs default to the files recorded at import. Anything it cannot reproduce exactly (cell edits, row operations, weighted fits, formulas outside the element-wise subset, joins and similar transforms) becomes a **comment saying why**, never stand-in code, followed by the app's own recorded line. See [[Scripting and API|Scripting-and-API]].

## Analysis templates and batch processing

- Save a pipeline as a **template** or transformation recipe in Pipeline studio (Templates section) or the Recipe Library. Templates carry the steps, not the data.
- **Apply to selected sheets…** (Pipeline studio) runs a recipe over several worksheets and writes a labelled summary. The run is cancellable from the status bar: finished files and their reports stay, the in-flight file is rolled back, and a partial summary is labelled (for example "3/10, cancelled").
- **Run analysis template on folder…** (right-click a Library folder that holds data, once a template is saved) applies a template to every dataset in the folder.
- **Headless:** `qz run recipe.json scans/*.csv --out results/ [--format csv|xlsx|dwk] [--figures pdf|svg|png] [--background FILE]` replays a saved template with no app. It refuses a template containing any step it cannot replay exactly, before reading a file, and writes `run-report.json`. Reference: [headless-recipes.md](https://github.com/pquarterman17/quantized/blob/main/docs/headless-recipes.md).
- App, exported script and `qz run` are tested to give the same numbers on one pipeline.

## Re-import from source

Datasets remember the file they came from.

- **Data ▸ Recalculation ▸ Re-import active dataset** reloads it from its source file.
- Right-click a workbook: **Re-import all** (all-or-nothing: refuses with a per-source report if any source cannot be read) or **Re-import available sources** (updates only the ones that load cleanly).
- Computed columns, error-column roles, figures and fit specs survive a re-import.

## Reading a workspace without the app

`.dwk` files can be read from Python with the public API (see [[Scripting and API|Scripting-and-API]] and the "Read a saved project from Python" section of [headless-recipes.md](https://github.com/pquarterman17/quantized/blob/main/docs/headless-recipes.md)). Find-in-project can also search a folder of saved `.dwk` files without opening them.
