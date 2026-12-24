# Origin interop

Quantized **reads and writes** OriginPro files with clean-room code: no OriginPro licence, no external converter, no GPL library. Reading is thorough but not lossless; anything the reader cannot prove is **named and left out, never guessed**.

Related pages: [[Importing Data|Importing-Data]] · [[Figures and Publication|Figures-and-Publication]] · [[Statistics Plots|Statistics-Plots]] · [[Workspaces and Reproducibility|Workspaces-and-Reproducibility]]

## Reading `.opj` / `.opju`

Open a project like any other file (drag it in, or **File ▸ Import data…**). Both extensions are detected automatically.

| Recovered | Detail |
|---|---|
| **Workbooks and matrices** | Every book, not just the largest; real column names, units, comments and X / Y / Y-error roles; every numeric type, text cells, date and time columns; only used rows. `.opj` back to Origin 7. Large books load lazily |
| **Graph pages** | Every page Origin lists is accounted for: decoded, filtered, or reported with a reason. Axis ranges, scales and titles, per-curve `(book, X, Y)` bindings, hidden plots, line / symbol / colour looks, legends, notes, shapes |
| **Plot kinds** | Line, scatter, line+symbol, column and bar (grouped, stacked, text categories), area, step, **box / violin / strip**, **histogram** (Origin's own bins, cumulative), stacked area, bubble, colour-mapped, polar, heatmap / contour / image, XYZ contour, ternary, pie, Q-Q, Pareto, ridgeline, paired and half-violin |
| **Layout** | Double-Y and top-X layers, stacked multi-panel pages, insets, category X axes, panel labels, page-attached and rotated text |
| **Error bars** | Symmetric, asymmetric and X error bars attach to their curve; filled bands draw as bands |
| **Fit sessions** | An `.opju` names the function of each saved fit, lists it on the Origin provenance card, and can reopen it in Curve Fit with its start values |
| **Notes and folders** | Notes windows, Origin's results log (every fit / smooth operation with parameters) and the folder tree arrive as one Library folder |

Where a figure is placed in the Library: the project arrives as one folder of books and graphs below your existing items. The **Figures** section lists each recovered graph; the **Origin fidelity** section summarises what was left out and why (a **Recover…** window lists graphs whose curves could not be bound).

## How imported pages open

- **Clicking an imported book opens its worksheet** (it never disturbs your plots). Change this under **File ▸ Preferences…** (Data & files tab, "Origin book click opens").
- **Applying a Library figure** recreates the graph on the canvas, bound to the exact columns it plotted. Box, violin, histogram, Pareto, Q-Q and similar pages open as the matching **Stat plot**, in the author's fills, borders, colours and group names where the file proves them (see [[Statistics Plots|Statistics-Plots]]).
- **Multi-panel pages** open as panels you can edit: each panel has its own axes, curve and legend settings, applied to a row, a column or the whole page; panel axes can follow each other; **Arrange panels** places panels or lays them in a grid; panel labels (a, b, (c)) can be moved, edited and deleted.
- Edit in place: double-click an axis title, plot title, legend row, note or panel label and type; Enter commits as one undo step.
- Export a page at Origin's true size with **File ▸ Export ▸ Export page…** (see [[Figures and Publication|Figures-and-Publication]]).

A copy of an opened project is cached on disk so lazily loaded books can load later (`origin-uploads` in the per-user cache folder, 2 GiB cap, readable only by you). Clear it in **File ▸ Preferences…** (Interaction tab, "Origin upload cache") or with `qz upload-cache clear`.

## Batch conversion: `qz convert`

Convert archives of projects with no app and no Origin:

```bash
qz convert "archive/**/*.opj" "archive/**/*.opju" --to xlsx --out converted/
```

| `--to` | Output |
|---|---|
| `csv` | one file per sheet |
| `xlsx` | one workbook per Origin book, a tab per sheet |
| `dwk` | one Quantized workspace per project (names, folders, books, error-bar roles, figures, fidelity summary); open with **File ▸ Open workspace (.dwk)…** |

It **fails closed**: a book that lost data is reported and not written (a project with an unplaceable dataset writes nothing) unless you pass `--allow-partial`. It never overwrites existing outputs unless you pass `--overwrite`, and never writes into an input project. A `convert-report.json` lists every book, output and problem; the exit status is 0 only when everything converted completely. The same is available from Python (`quantized.api.convert_origin_project`).

## Writing to Origin

| Route | What you get |
|---|---|
| **File ▸ Export ▸ Export Origin project (.opj)…** | A native `.opj` that real Origin loads. Books of one X column plus Y columns open in OriginPro (verified live on Origin 2026b) with value-exact data, names and units. Column designations, comments and non-Latin-1 text are also written but have been checked only against Quantized's own reader. Date and Time columns are written the way Origin writes them (0.48). Current Origin still reads the classic `.opj`, so one file reaches every version |
| **File ▸ Export ▸ Export Origin (.ogs)…** | Origin-ASCII CSV plus a LabTalk `.ogs` script. Run inside Origin it imports the CSV and rebuilds designations (X, Y, yErr, xErr, Label, Disregard, Z), long names, units, comments and optionally a graph. Works with every Origin version. **Dates and times now open as dates and times** (fixed in 0.48, verified on Origin 2026b; 0.47 wrote the wrong formats) |
| **File ▸ Import Origin template (.otp/.otpu)…** | Brings Origin graph templates into the graph-template picker; then use **Plot ▸ Templates & format ▸ Apply graph template…** on any plot |

## Live bridge (optional, Windows only)

`pip install quantized-lab[origin-com]`, set `QZ_ORIGIN_COM=1`, run Origin locally, then use **File ▸ Export ▸ Send to Origin (COM)…**. It needs pywin32 and is mock-tested only; the cross-platform file-based routes above are the tested path.

## Honest gaps

- **Left out with a named reason:** some plot kinds (stacks on user templates, grouped horizontal bars, bar-of-pie, the three-plot floating column), some error-bar cases, split violin, lollipop and stacked histogram pages whose file does not prove the picture.
- **Not decoded:** `.opju` tick "Divide by", `.opj` saved preview images.
- **Report-sheet and fit-link tables:** auto-generated `cell://` reference columns are decoded as text and shown on the Origin card, not computed values; fit-link tables are grouped under "Origin link tables" in the Library.
- **Origin window and template files** (`.ogw`, `.ogg`, `.ogm`, `.otw`, `.otm`) are not projects; save the project as `.opj` in Origin.
- **Truncated `.opj`** is flagged only for the header versions it was measured on; any `.opju` truncation passes unflagged.
- **Non-Western code pages** may garble text cells and labels.
- **Log-axis detection** is inferred from the range when the exact flag is not recoverable.
- Extra sheets of a multi-sheet book arrive as separate `Book@N` datasets, not a nested tree.

Primary sources: [opening_origin_files.md](https://github.com/pquarterman17/quantized/blob/main/docs/opening_origin_files.md) · [origin_re/README.md](https://github.com/pquarterman17/quantized/blob/main/docs/origin_re/README.md) (status, ledger, evidence) · [origin_project_format.md](https://github.com/pquarterman17/quantized/blob/main/docs/origin_project_format.md) (byte-level format notes).
