# Importing Data

Quantized reads instrument files directly, works out which parser a file needs
from its extension and (for ambiguous extensions) its content, and turns it
into a worksheet you can plot, fit and export. This page covers what it reads,
the ways to get a file in, and the tools for files that do not import cleanly.

Once data is in, see [[Worksheets]] for editing it and [[Plotting]] for
drawing it.

## Ways to get data in

| Way | How |
|---|---|
| **Import dialog** | **File ▸ Import data…** (Ctrl/Cmd+O), the **Import data…** button on the welcome card, or the Library's import button. All of them are one command. |
| **Drag and drop** | Drop one or more files anywhere on the window (not only on the Library). |
| **Paste** | **Edit ▸ Paste data** (Ctrl/Cmd+V), or **Paste from clipboard** on the empty-project card. Copy a block from Excel or a text editor. |
| **Several sheets of one book** | **File ▸ Import ▸ Import as sheets of one workbook…** |
| **Append** | **File ▸ Import ▸ Import & append as one dataset…** joins several files into one dataset. |
| **Wizard** | **File ▸ Import ▸ Import wizard…** (see below). |
| **Query a database** | **File ▸ Import ▸ Query SQLite database…** |
| **Recent** | **File ▸ Recent** reopens a recent file (in a browser, which cannot keep file paths, it reopens the picker instead). |

Workspaces (`.dwk`) are opened with **File ▸ Open workspace (.dwk)…**, not
imported; see [[Workspaces and Reproducibility|Workspaces-and-Reproducibility]].

## Supported formats

| Instrument / source | Extensions | Notes |
|---|---|---|
| Quantum Design VSM, PPMS, MPMS | `.dat` | Sniffed from the `[Header]` / `[Data]` layout; companion channels are read too |
| Lake Shore VSM | `.csv`, `.dat`, `.txt` | Recognised from its preamble |
| PANalytical XRD | `.xrdml` | 1-D scans, rocking curves, multi-scan files and 2-D reciprocal-space maps |
| Bruker XRD (DIFFRAC) | `.brml` | Line scans and RSM maps (a ZIP of XML) |
| Bruker / Siemens Diffrac-AT | `.raw` | Version RAW1.01, recognised by its magic bytes |
| Rigaku SmartLab | `.raw` | Recognised by its magic bytes |
| Generic XRD text | `.xy`, `.xye` | 2θ, intensity (and esd) columns |
| Quantized's own XRD export | `.csv`, `.txt` | Re-imports with the XRD technique tag and counting time kept |
| NCNR reflectometry (reductus) | `.refl`, `.pnr`, `.datA` `.datB` `.datC` `.datD` | Polarized neutron files included |
| refl1d output | `.dat`, `.refl` | Profile, reflectivity, slabs and steps |
| ORSO reflectivity | `.ort` | Standards 0.1 and 1.0; a file without the ORSO first line is refused with a reason |
| SIMS depth profiles | `.csv`, `.tsv`, `.txt`, `.xlsx` | Shared-depth and paired layouts |
| JCAMP-DX spectra | `.jdx`, `.dx` | IR, Raman, UV-Vis and similar |
| Bruker OPUS | `.opus`, numbered `sample.0`, `.1`, … | FTIR / NIR / Raman binary |
| GRAMS / Thermo | `.spc` | EDAX `.spc` (electron microscopy) is deliberately not read here |
| Anasys AFM-IR | `.axz` | Each infrared spectrum becomes a book; the file gives no units for its channels; images are not read |
| EMSA / MAS spectra | `.msa` | EDS, EELS and other spectra (ISO 22029 text) |
| Nanonis grid spectroscopy | `.3ds` | A spectrum at every grid point, in one table; filter on `Point` to see one curve. A second book lists the points |
| WSxM force volume | `.gsi` | A force curve at every pixel, in one table; filter on `Point` to see one curve. A second book lists the pixels and their height |
| NetCDF | `.nc`, `.cdf` | ANDI/AIA chromatography and generic NetCDF-3 / 4 |
| HDF5 / NeXus | `.h5`, `.hdf5`, `.nxs` | Quantized's own export, NeXus, and generic files; several datasets in one file become several books |
| MATLAB | `.mat` | v5 to v7 and v7.3; each variable or struct becomes a book |
| Igor Pro | `.ibw` | Binary waves, versions 2 and 5; a scan with a spectrum at every pixel is one table (filter on `Point`) |
| Pictures | `.png`, `.tif`, `.tiff`, `.jpg`, `.jpeg` | Read as a 2-D intensity map |
| Excel | `.xlsx`, `.xlsm`, `.xls` | See below |
| Delimited text | `.csv`, `.tsv`, `.txt`, `.dat` | The generic fallback for tables |
| Origin projects | `.opj`, `.opju` | See [[Origin Interop|Origin-Interop]] |
| Origin graph templates | `.otp`, `.otpu` | **File ▸ Import ▸ Import Origin template (.otp/.otpu)…** applies one to a plot; it holds no data |
| Crystal structures | `.cif` | Not a data series: it is added to the XRD lattice presets |

Plugins can register more parsers; see [[Plugins]]. Origin single-window and
package files (`.ogw`, `.ogg`, `.ogm`, `.opx` and their template variants) hold
no importable data; the error message tells you what to do instead.

Every parser returns the same structure (X, value columns, labels, units and
metadata), so everything downstream treats all formats alike.

## Content sniffing

Some extensions are shared by several formats, so Quantized looks inside the
file:

- **`.dat`**: Quantum Design, refl1d, PPMS, then Lake Shore; anything else that
  is plain text imports as a generic table.
- **`.csv` / `.txt`**: Quantized's XRD export, SIMS, Lake Shore, then the
  generic parser.
- **`.raw`**: Rigaku versus Bruker, by magic bytes.
- **`.refl`**: reductus versus refl1d.
- **`.xls`**: decided by content, not name. An old binary workbook, a renamed
  `.xlsx` and a tab-separated or HTML table saved as `.xls` all open.
- **`.h5` / `.nxs`**: must carry the HDF5 signature, else you get a plain
  explanation.

A binary file under a text extension gets a clear "no parser" error instead of
a table of garbage.

## Import wizard and saved filters

Use the wizard when a text file has an odd layout. It shows the file's raw
lines (numbered from 1) beside a live preview. You can set:

- delimiter and decimal separator (decimal-comma files are detected);
- data start line, header line, units line and label line;
- a missing-value code such as `-9999`, left out of every plot, fit and
  statistic;
- which columns are errors and what they belong to. The wizard offers inferred
  pairings as suggestions; nothing is applied automatically;
- categorical columns. A continuous column wrongly marked categorical is
  flagged before import.

Instrument preamble lines such as `Temperature: 300 K` are parsed into fields
you can read in the wizard.

**Save as filter…** stores the settings under a name and a file glob. A saved
filter is applied to a matching file automatically, but only for extensions
that are not unambiguous (a `.xrdml` always uses its own parser). Pick a saved
one later from **Apply saved filter** in the wizard, or delete it there.
**Preferences ▸ Data & files** has an option (off by default) to start the next
wizard import with the last delimiter and header lines.

After any import, the Inspector's "How this was imported" card lists what the
importer decided.

## Excel workbooks

`.xlsx`, `.xlsm` and legacy `.xls` share one reader: it finds the header and
data-start rows, treats the first column as X by default, and recognises date,
time and text columns. A workbook with several data sheets offers each sheet as
its own worksheet.

## Re-import and live graphs

- **Data ▸ Re-import active dataset** re-reads the dataset's source file.
  Graphs built from it with **Plot ▸ Create ▸ Overlay in one plot** follow.
- A workbook's right-click menu in the Library has **Re-import all** and
  **Re-import available sources**; the first refuses to change anything unless
  every source reads cleanly.
- **File ▸ Project ▸ Relink sources…** repairs moved files.

## Big Origin books load lazily

Opening a large `.opj` / `.opju` shows a downsampled preview first and fetches
each book's full data in the background (the status bar shows
"Loading full data k/N"). Analysis tools wait for the full data instead of
computing on the preview, and tell you why a run is waiting. Row exclusions and
filters on a book that has not finished loading are refused until it arrives.

## First run: try an example

With an empty Library, the welcome screen has **Try an example** buttons:
**Plot a curve**, **Compare groups** and **Inspect a map**. They generate small
datasets locally and never touch your files. **File ▸ Import ▸ Add demo
dataset** and **Load sample dataset (bundled)** do the same from the menu.

## Troubleshooting a bad import

- Wrong columns or a header read as data: open the wizard and set the lines.
- Numbers like `1,5` read as text: set the decimal separator.
- A format missing from the table: check [[Plugins]], then see
  [[Troubleshooting]].
