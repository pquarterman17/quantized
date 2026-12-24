# Origin project format (`.opj` / `.opju`) — the authoritative reference

Single consolidated knowledge base for the clean-room Origin project reader
(`src/quantized/io/origin_project/`). This document supersedes the three
separate reverse-engineering reports formerly in `docs/origin_re/`
(`opj_windows_section.md`, `opj_figures.md`, `opju_container.md` — their
narrative history is preserved in git; each now carries a short pointer
here). `docs/origin_re/validation_log.md` remains a separate, live log of
real-Origin validation runs — it is not folded in here.

We do **not** use the GPL `liborigin` or the R package `Ropj` — this repo is
Apache-2.0 (`.claude/rules/architecture-guards.md` #3, #10). Published format
*facts* (byte layouts, OriginLab's own text-escape/plot-designation
documentation) are not copyrightable and may be cited; GPL *source code* is
never read into or copied by this implementation. All findings below come
from inspecting a private local corpus (`../test-data/origin/`, never
committed, never uploaded) and from Origin-generated ground truth (a 2026b
trial license + a persistent student license, via COM).

Where this document and the code disagree, **the code is truth** — RE
findings sometimes get refined after the report that first proposed them was
written (annotated inline below).

## Table of contents

1. [Status summary](#1-status-summary)
2. [Container family](#2-container-family)
3. [Worksheet data](#3-worksheet-data)
   - 3.1 [`.opj` (CPYA) worksheet columns](#31-opj-cpya-worksheet-columns)
     - 3.1.1 [Matrix books (`.opj`)](#311-matrix-books-opj)
   - 3.2 [Non-double column values (`.opj`)](#32-non-double-column-values-opj)
   - 3.3 [`.opju` (CPYUA) worksheet columns — the FPC codec](#33-opju-cpyua-worksheet-columns--the-fpc-codec)
   - 3.4 [Non-double column values (`.opju`) — report-sheet residue](#34-non-double-column-values-opju--report-sheet-residue)
   - 3.5 [`.opju` (CPYUA) dataset records — the structural grammar](#35-opju-cpyua-dataset-records--the-structural-grammar)
   - 3.6 [`.opju` matrix books](#36-opju-matrix-books)
   - 3.7 [Two findings from wave 23](#37-two-findings-from-wave-23-opju-lib-ledger-f-124-f-125)
4. [Windows-section metadata (names/units/designations)](#4-windows-section-metadata-namesunitsdesignations)
   - 4.1 [`.opj` windows section](#41-opj-windows-section)
   - 4.2 [`.opju` windows section](#42-opju-windows-section)
5. [Sheet hierarchy (`Book@N` pseudo-books)](#5-sheet-hierarchy-bookn-pseudo-books)
6. [Figures (graph windows)](#6-figures-graph-windows)
   - 6.1 [`.opj` figures — Graph → Layer → Curve](#61-opj-figures--graph--layer--curve)
     - 6.1.1 [Curve→column binding (item 11, `.opj`, solved)](#611-curvecolumn-binding-item-11-opj-solved)
   - 6.2 [`.opju` figures](#62-opju-figures)
     - 6.2.1 [Curve→column binding (item 35, `.opju` only, CLOSED)](#621-curvecolumn-binding-item-35-opju-only-closed)
   - 6.3 [Origin → quantized figure mapping + gap list](#63-origin--quantized-figure-mapping--gap-list)
   - 6.4 [Graph templates (`.otp`/`.otpu`) → quantized `GraphTemplate`](#64-graph-templates-otpotpu--quantized-graphtemplate-decode-plan-21-gap-ecosystem-item-5)
7. [Notes windows & results-log recovery](#7-notes-windows--results-log-recovery)
8. [Export: writing Origin projects](#8-export-writing-origin-projects)
9. [Testing & corpus](#9-testing--corpus)
10. [Clean-room provenance & references](#10-clean-room-provenance--references)
11. [Open items](#11-open-items)

See also: **[`docs/opening_origin_files.md`](opening_origin_files.md)** — the
short user-facing page ("what do I get when I import an Origin file").

---

## 1. Status summary

**`.opj` (CPYA):** worksheet data for every book and extra sheet (as
`Book@N` pseudo-books), real column names/units/designations, book display
titles, figures as plot-state snapshots, notes-window text, the results log,
import-all-books flow, and export (a native `.opj` writer + multi-book
`.ogs` scripts). Since 2026-11-13 the worksheet reader is **header-driven**
(§3.1): each dataset header states its cell type, row width and used-row
range, so double / float / int8-16-32 / complex / Text / Text & Numeric
columns all decode as declared (verified cell by cell against the Altaxo,
liborigin and LabPlot test expectations), unused allocated rows are no
longer returned, Origin 7 / Origin 8 era projects (115/123/140-byte headers) read,
and matrix books import as maps (§3.1.1). [The sentences below predate
that: "int/float32 needed no work" was wrong — see §3.2's note.] The
inline-text sentinel shape decodes
(`origin_text_columns`), and the FitLinear/NLFit
auto-generated report-sheet reference-string family decodes too
(`origin_report_sheets`, §3.2), closing the item's "never garbage" AND
"decode the content" halves; only the fit's own *computed number* (not its
cell reference) stays unrecovered.

**`.opju` (CPYUA):** worksheet data decodes completely (canonical Burtscher
FPC codec, bit-exact vs. Origin's own ground-truth export — 210/210 oracle
columns). Column names/units/comments decode (151/151 names, 130/130 units,
17/17 comments across the oracle corpus). Figures decode via two record
shapes covering both synthetic-specimen graphs and real-corpus graphs
(14/14 real-corpus anchors + 6/6 specimen layers). Notes windows and the
results log are recovered the same way as `.opj` (one byte-level scanner
serves both containers). Report-sheet columns decode too (§3.4,
`origin_report_sheets`) via a different record grammar than `.opj`'s (a
`0x01` tag byte + ZigZag-varint string segments, not a wider fixed-width
record) — pinned against a new known-content oracle
(`specimens/fitreport2.opju`) and confirmed at scale against the real
`Hc2 data.opju` corpus file (1096 columns, 100% clean).

**`.opju` worksheet reader, 2026-11-13 (§3.5, §3.6):** the worksheet path no
longer depends on one record signature. Each column is read from its own
storage header through a record grammar covering Text&Numeric cells (mixed
text/number, short and gapped columns), plain doubles, float32, the integer
widths, complex and Text columns, the used-row extent, and builds back to
4.3268 — proven cell-for-cell against 14 third-party projects that exist in
both containers (127/127 records), then measured on a 274-file public
corpus: 59 of 75 previously failing files now import (199 → 258), book
columns 25,356 → 33,413. Of the columns the old reader returned, 24,787
are unchanged, 97 gained the rows after their first numeric run, 140 lost
cells that lie beyond the used-row extent, and one — a mislabelled column —
changed a value (§3.5 "Corpus distribution"). What is not read is reported
per import in `metadata["origin_worksheet_fidelity"]`. Matrix books import
with shape and coordinate ranges (§3.6).

**Known, permanent gaps** (see [§11](#11-open-items) for detail): the
DataPlot curve→column selector (which exact columns a curve plots) is
undecoded in `.opj`; `.opju`'s IS decoded, at 100% precision and 100%
oracle-covered recall (§6.2.1, item 35 CLOSED) — but a per-*figure*
attribution gap remains: which decoded figure a correctly-resolved
`(book, column)` pair gets attached to is still a best-effort heuristic, so
a curve can land on the wrong figure within a file even though the pair
itself is never wrong. A native `.opj` writer
DataPlot curve→column selector is now decoded in **both** containers — `.opj`
solved 2026-07-04 (§6.1.1, item 11: every curve's own global column id,
independently confirmed against that column's own workbook-storage block;
100% precision, 45/70 combined Moke+XRD refs, the rest structurally
unreachable) and `.opju` (§6.2.1, item 35: an 8-byte per-curve ordinal token,
100% precision; the 2026-07-05 global column-id-table rework (§6.2.2) then
raised `.opju` oracle-covered recall to 100% (36/36) and, via `0a`-framed
page-span scoping, closed the former per-figure attribution gap — only
`Graph5` (a duplicate-window graph carrying no binding token) remains a
documented negative. [Superseded note: earlier text in this section and §11
still quote the pre-rework 30.6% figure; §6.2.2 and `opju_figure_curves.py`
are authoritative. See `docs/origin_re/ORIGIN_CONVENTIONS.md` §6.1.] A native `.opj` writer
round-trips through our own reader and loads in real Origin (item 34,
CLOSED 2026-07-07 — see §8 and §11); full sheet-hierarchy UI (nested Book→Sheet trees) is out
of scope by design — extra sheets surface as flat pseudo-books instead.
`.opj`'s once-undecoded mixed column (`Moke.opj Book3_A`: text labels
beside blank rows in one column) is the wide Text & Numeric layout the
header-driven reader decodes (§3.2; by layout — that file itself has not
been re-read); neither container recovers a report cell's actual
*computed value* (only which statistic it represents).

---

## 2. Container family

Every Origin project/template file begins with an ASCII magic + version
line:

| Ext | Magic | Meaning |
|-----|-------|---------|
| `.opj` | `CPYA 4.3380 188 W64 #` | project, **ANSI** strings |
| `.opju` | `CPYUA 4.3380 188` (also seen: `4.3227`, `4.3811`) | project, **Unicode** strings |
| `.otp` / `.otpu` | `CPYA` / `CPYUA` … | graph/analysis **templates** (same family; RE not yet extended here — plan item 21) |

**Key insight:** `.opju` is `CPYUA` — the Unicode sibling of the same `CPYA`
family, not an unrelated format. Both share the worksheet-data /
windows-section / figures conceptual layering below; the concrete framing
differs (see §3.1 vs §3.3, §4.1 vs §4.2).

### 2.1 `.opj` (CPYA) whole-file section layout

The entire file (after the header line) is a stream of size-framed blocks:

```
block = <uint32 size LE> <0x0A> <payload (size bytes)> <0x0A>
        (size==0 → a 5-byte spacer "00 00 00 00 0A", no payload, no trailer)
```

Implemented in `container.py::walk_blocks`. For `Moke.opj` (1,071,289
bytes), the regions are:

| Region | Byte range | Content |
|--------|-----------|---------|
| Header line | `0x00`–`0x15` | `CPYA 4.3380 188 W64 #\n` |
| File-header block | `0x16` | fixed 123-byte project header |
| **Datasets subsection** | `0x9c`–`0x20e73` | per-column *data* (§3.1) |
| **Windows subsection** | `0x20e7d`–`0x9d92c` | worksheet + graph window defs (§4.1, §6.1) |
| Framing break (`0x9d92c`, 60.2%) | — | trailing global storage begins |
| Trailing global storage | `0x9d92c`–EOF | `IMGEXP`/`AXISTYPE` export settings, plain-text `ResultsLog` (§7), a `GraphInfo` XML tree, project tree |

`walk_blocks` stops the moment the size-prefix framing breaks — evidenced by
a run of size-0 spacers giving way to an ASCII section tag where a size
would be:

```
0009d91c  0a 00 00 00 00 0a 00 00 00 00 0a 00 00 00 00 0a   ................
0009d92c  49 4d 47 45 58 50 0a 00 00 00 00 00 00 00 00 0a   IMGEXP..........
0009d93c  41 58 49 53 54 59 50 45 0a ...                    AXISTYPE.
```

(`walk_blocks` reads `49 4d 47 45` as a would-be size and finds the next
byte isn't `0x0A` → it returns cleanly.) That boundary separates
**datasets+windows** from **trailing storage** — worksheet windows and
*every* graph window sit before it, inside the one walkable stream
(datasets, windows, and figures are **not** separate sections; §4.1 and §6.1
share this same block stream). The trailing storage holds the results log
and analysis-log text (unreliable, free-text provenance — §7) but never the
structured window/figure definitions themselves.

### 2.2 `.opju` (CPYUA) container differences

`.opju` does **not** reuse `.opj`'s `<u32><0x0A>` block framing. After the
header line comes a `PrvwOPJU` preview preamble (a graph/preview bitmap,
zlib-compressed — `78 9c`/`78 da` streams, ~92 KB inflated; **worksheet
column data is never zlib-compressed**, only preview/graph images are), then
a separate tag/length framing this codebase does not fully parse as a
generic walker. Instead, each subsystem locates its own records directly in
the byte stream:

- **Worksheet data** — each dataset is a run-length-coded 147-byte column
  header followed by its record; headers are found by that 147-byte +
  name gate and the record decoded by storage class (§3.5). The older scan
  for a `0a 05 <varint> ff ff` signature (§3.3) is kept, frozen, as the
  column universe the curve binding counts over.
- **Windows-section metadata** — a 2-byte plot-designation marker per
  column, located directly (no generic block walk) (§4.2).
- **Figures** — a 4-byte anchor `03 00 00 1f` per graph layer, located
  directly (§6.2).
- **Notes windows / results log** — plain text, found by content shape
  alone (byte-level scan, not row/record framing) — the same scanner
  serves both containers (§7).

---

## 3. Worksheet data

### 3.1 `.opj` (CPYA) worksheet columns

> **Rewritten 2026-11-13** (reader handoff, `docs/origin_re/validation_log.md`
> same date). The earlier text of §3.1-§3.2 said every worksheet cell is a
> 10-byte record and that no header byte states the column type. Both were
> generalisations from one kind of column (Text & Numeric, Origin's default)
> in one corpus; an oracle-backed public specimen corpus disproved them.
> What follows is the header-driven layout the reader now uses
> (`opj_datasets.py`, `opj_scan.py`).

**The datasets section** is a run of `[header][data][NULL]` triples, closed
by one more NULL (the windows section follows). A dataset that holds no
data yet keeps its slot with a NULL where the data block would be
(`[header][NULL][NULL]`). A worksheet column is the dataset
`"<Book>_<Col>"` (other sheets: `"<Book>_<Col>@N"`, N a sheet **id** — §5);
a matrix sheet is the dataset `"<Book>"` (§3.1.1); anything else (Origin's
function plots, loose datasets) is not a worksheet object.

The grammar is positional, and the reader relies on it (`opj_scan`): block
0 is the file header, block 1 a NULL, the first dataset header is block 2,
and every one of the 48 real `.opj` files in the public corpus then runs
`[header][data | NULL][NULL]` without exception up to the closing NULL,
which a window header follows. So a non-NULL block in a header slot **is**
a dataset header whether or not the reader recognises it. An unrecognised
one is recorded (by name when it has a printable one at `0x58`), its data
block and terminator are stepped over, and the walk carries on; if what
follows does not fit the grammar the walk resumes at the next block that
parses as a header and reports how many blocks it could not place. It is
never passed over in silence, and it never ends the read early.

**The dataset header** is 115 bytes at CPYA 4.2656 (a specimen named
`…-7.0.opj`), 123 at 4.2673, 140 at 4.2878 and 4.2946 (LabPlot's
`origin8_…` specimens are 4.2878) and 147 from 4.3116 through 4.3778.
(Build numbers are what the files state; which Origin release each one is
has not been established beyond those two names.) The fields the reader uses sit at the same offsets in all four:

| Offset | Field | Meaning |
|-------:|-------|---------|
| `0x16` | u8 type flags | `0x20` set on string-capable columns (Text, Text & Numeric, char); `0x02` on the "half width" numerics (float32, int16) |
| `0x17` | u8 kind flags | high nibble = plot-designation class (`5` X, `6` Y, `4` disregard, …); **low nibble = value kind**: `0` real (or Text when `0x16 & 0x20`), `1` Text & Numeric, `2` complex, `8` integer |
| `0x19` | u32 | allocated rows |
| `0x1D` | u32 | first used row |
| `0x21` | u32 | used-row end (one past the last used row) |
| `0x3D` | u8 | **bytes per row** |
| `0x3F` | u8 | `0x08` = unsigned (integer kinds) |
| `0x58` | cstring | dataset name |

`parse_dataset_header` recognises a header structurally (name at `0x58`;
the bytes that are zero in every corpus header — `0x00-0x01`, `0x12-0x13`,
`0x40-0x47`, `0x54-0x57` — are zero), not by its length, so a future length
still parses.

**Cell layouts** (all little-endian), selected by kind + bytes-per-row:

| Column type (Origin UI) | `0x16 0x17` | bytes/row | Cell |
|---|---|---:|---|
| Numeric — double (also Date, Time, Month, Day of week) | `01 60` | 8 | float64; blank = `ORIGIN_MISSING` |
| Numeric — real (float) | `03 60` | 4 | float32; no blank |
| Numeric — short / ushort | `03 68` | 2 | int16 / uint16 (`0x3F & 8`) |
| Numeric — long / ulong | `01 68` | 4 | int32 / uint32 |
| Numeric — char / byte | `21 68` | 1 | int8 / uint8 |
| Numeric — complex | `01 62` | 16 | float64 real, float64 imaginary |
| Text | `21 60` | N (e.g. 50) | NUL-terminated string |
| Text & Numeric (the default) | `21 61` / `21 51` | 10 (wider for long strings) | `<u16 tag>` + float64 (tag 0) or NUL-terminated string (tag 1) |

Only the low nibble of `0x17`, bit `0x20` of `0x16`, the row width and the
unsigned bit select the decoder; the designation nibble and the other
`0x16` bits vary freely (e.g. `00 60`, `10 60`, `01 50`, `01 70` are all
8-byte doubles). A combination outside this table is **not decoded** (the
corpus has one: kind nibble `4`, two datasets named `SBin_`).

**The positive control:** `len(data) == allocated_rows * bytes_per_row`.
It holds for every worksheet and matrix dataset in the public corpus (1338
of 1358 headers across 48 files and 14 CPYA versions; the other 20 are 12
empty slots and 8 function datasets whose block is 8 or 15 bytes against a
header claiming 800+). A header whose data block is any other size is
never decoded — that is how Origin's function datasets are kept out.

**`.opju`: the header's rows are not the last word.** `0x1D` / `0x21` usually
equal the column's display range, but an operation on a row range can leave its
own range there. The column property record in the worksheet window holds the
true one (u32 begin at 7, u32 end at 11; ledger F-1524), and the reader takes
it. With a narrowed header and no record, the stored cells are all imported and
the import says so.

The same record decides in an `.opj` (F-1530). Numbers stored outside the range
are hidden by Origin, not deleted: they are imported as masked cells (F-1532).

**Blank cells and the used-row range.** Origin allocates more rows than it
uses (typically 30 or 32 for a hand-typed sheet). Rows at or past the
used-row end are allocation: across the corpus they hold *only* blanks —
never a value (0 of ~88,000 such cells) — and the reader does not return
them. Rows before the first used row are blank. The reader treats the
range as a claim that may only remove blank cells (`_row_range`): if a
cell past the used-row end holds a value, the rows run to the last such
cell instead, and a used-row end past the allocation is clamped to it.
No Origin-written specimen needs this; **files from quantized's own
`.opj` writer before 2026-11-13 do** — `writer_blocks.col_header` filled
the allocated-row field and left `0x21` at the constant its template
carried (161), and real Origin loaded those files in full all the same.
(The writer now sets all three row fields; the reader keeps the safety
for the files already written.) Inside the range a blank
is: the `ORIGIN_MISSING` double (`-1.23456789e-300`, bit pattern
`0e 2c 13 1c fe 74 aa 81`) in a double or complex cell and in a tag-0 Text
& Numeric cell; or a tag-1 Text & Numeric cell with an empty string. Both
Text & Numeric encodings occur in files of every era (tag-0 dominates
through CPYA 4.3295, tag-1 from 4.3380, and several files hold both).
float32 and integer cells have no blank
representation (an empty cell reads 0). All blanks decode to NaN.

**Where the cells land** (`opj.py` module docstring): numbers → `.values`
(float32 / integers widen to float64 exactly); text →
`metadata["origin_text_columns"]`, with the column's long name and unit in
`metadata["origin_text_column_labels"]`; a Text & Numeric column holding
both → its numbers in `.values` (text cells NaN) *and* its full text view
in the sidecar (numeric cells rendered `%.15g`); a complex column → real
part in `.values`, imaginary part in `metadata["origin_complex_imaginary"]`;
a book with no numeric column at all → a row-index `.time`,
`x_column_recovered: False`, its text columns intact.

**Fail closed.** A dataset that cannot be decoded as its header describes
(unknown kind, size mismatch, an unknown Text & Numeric tag), or whose
header is not recognised at all, is omitted and listed in
`metadata["origin_data_diagnostics"]`; the import route merges that into
the project's `origin_fidelity` manifest (`fidelity.with_data_diagnostics`).

A lost column also constrains its book's X axis. With no designation to go
by, the reader's convention is "the first column is X" — which is only
true if the first column was read. When a column that could not be decoded
precedes the book's first decoded numeric column (or a dataset was lost
with no name to say whose it was), no column is promoted: `.time` is the
row index and `x_column_recovered` is `False`, exactly as when a
*designated* X fails to decode.

**Implausible float64 cells** (denormals, magnitudes past 1e290) are
blanked one cell at a time and counted in the diagnostics. They never
remove the column: the header declares float64 and the block is the
declared size, so the plausibility test is a per-cell backstop, not the
type detector it had to be for the header-less legacy walk. (Before
2026-11-13 one cell of `1e-300` dropped a whole five-row column.)

**Evidence (independent oracles; expected values read from the test
sources of GPL readers, never their code — §10):**

| Claim | Oracle | Result |
|---|---|---|
| 8-byte double / 4-byte float / int8-16-32 signed+unsigned / complex cells | Altaxo `WksDifferentNumericColumns`, `RepresentationOfNaN`, `DateTimeColumns`, `WksDifferentNumericFormattings`, `WksThreeGroups`, `WksDifferentDiagramAssoc` | every asserted cell matches |
| Text and Text & Numeric cells (numbers, strings, mixed) | Altaxo `TwoWorksheets`, `WksDifferentColumnTypes`; LabPlot `testOriginTextNumericColumns` | every asserted cell matches |
| used-row end, leading blank rows | Altaxo `EndRow` / `BeginRow` assertions; liborigin `*.dat.orig` (5 books: nothing but blanks past our last row) | match |
| 115 / 123 / 140-byte headers use the same offsets | liborigin `data+graph-7.0`; LabPlot `origin8_test_workbook` (cell by cell), `origin8_test_tree_import` | match |

What the oracles do **not** assert directly: columns C-G of Altaxo's
`WksDifferentNumericFormattings` (its test checks A and B cell by cell and
the others only by type and row count), so those five columns rest on the
same decode path as the asserted ones, not on a stated value.

147 of Altaxo's straight-line assertions, the 5 liborigin exports and
LabPlot's workbook test are replayed against the reader by
`tests/test_io_origin_opj_corpus.py` (realdata; values are read from the
oracle files at test time, none is committed).

**Legacy walk.** A project in which no dataset header parses (the synthetic
fixtures of the older tests) is read by `opj._columns`: every data block as
10-byte `<u16><float64>` records, content-sniffed for text. It is unchanged
and never used for a file the header-driven path recognises. Because it
guesses each column's type from its bytes, it says so: every book it
returns carries `metadata["origin_decode"] = "content_sniffing"`, and the
project's diagnostics (hence `origin_fidelity.omissions`) carry a line
telling the user that values and column types may be unreliable.

**Not known / not done:**

- What the remaining bits of `0x16` and the byte at `0x3F` (values
  `0x10`/`0x20`/`0x30` on Text & Numeric columns) mean. They do not affect
  the cell layout in any corpus file.
- Text is decoded as latin-1 (as everywhere in this reader); a project
  saved under another ANSI code page (the corpus has GBK-era templates)
  shows mojibake in text cells and labels. No oracle states the code page.
- Date / Time / Month / Day-of-week columns are returned as Origin stores
  them — float64 numbers — with a per-column **format hint** in
  `metadata["origin_column_formats"]` saying how to read them (§4.1,
  "Column format"). They are not converted to timestamps, and which
  weekday a day-of-week `1` is has no oracle.
- Column order within a book is dataset order in the file, not the sheet's
  display order (§4.1 notes the two can differ).
- The native writer now writes the allocated / first / used-end row
  fields the way Origin's own files carry them (it used to leave the
  used-row end at 161). That brings its headers in line with every real
  specimen, but the change has **not** been re-probed against a real
  Origin loader (§8's acceptance run predates it) — do that at the next
  license window.

#### 3.1.1 Matrix books (`.opj`)

A matrix sheet's cells are one dataset named after its window (`MBook1`;
another sheet is `MBook1@N`, where N is the sheet's **id**, not its
position — §5), `rows × cols` values **row-major**, in any numeric cell
type of §3.1. A matrix dataset carries no reference that names its sheet,
so the id is bound only where it can be nothing else — ids 1..n on an
n-sheet window (LabPlot's `MBook2`), or one id and one sheet; any other
matrix is omitted and reported, never bound by position. The shape is in the window's sheet sub-header
(§4.1): byte 2 has `0x80` set on a matrix sheet (`0xDE`; a worksheet sheet
is `0x5E`), **u16 at `0x2B` = columns, u32 at `0x52` = rows**. The X/Y
mapping follows as four named records (`X1`, `X2`, `Y1`, `Y2` at offset
`0x46` of a 133-byte record; 111 bytes at CPYA 4.2878), each followed by a
block holding that number as text.

`opj_matrix.py` decodes a matrix only when `rows × cols` equals the
dataset's cell count exactly, into the map point cloud every other 2-D
importer returns (`io/_map_schema.py`): one row per cell, columns `X`, `Y`,
`Z` (plus `Z (imaginary)` for a complex matrix), `metadata.is2D`,
`map_shape = [rows, cols]`, and `metadata["origin_matrix"]`. X runs
linearly X1→X2 across the columns and Y from Y1→Y2 down the rows; when the
coordinate records are missing the axes are the 1-based cell index,
`coordinates_recovered` is `False`, and the project's diagnostics carry a
line naming the matrix (so the fidelity manifest says its axes are cell
indices, not Origin's coordinates — 4 of the 16 corpus matrices, 3 of them untouched all-blank defaults).

Oracle: Altaxo `Matrix71x29`, `Matrix137x179` (dimensions, all four
coordinate bounds, individual cells by `[row, column]`),
`OneWorksheetOneMatrix` (every cell), `Matrix2x3OfDifferentTypes` (nine
cell types incl. complex) — all match. Corpus: 16 matrix datasets in 6
files, all 16 shape-exact and decoded.

Not proven: a matrix sheet holding more than one matrix *object*; the
dataset naming of that case is unobserved, and a shape that does not match
is reported (`"N matrix book(s) not imported"`), never reshaped. Matrix
windows at CPYA 4.2673 carry the same sub-header (one corpus file) but no
oracle covers their values.

### 3.2 Non-double column values (`.opj`)

> **Superseded in part 2026-11-13.** This section used to state that the
> column-storage header "does not carry a byte offset that reliably
> distinguishes a double column from a non-double one", that "every
> worksheet cell is the same 10-byte record", and that int/float32 columns
> "needed no code change". All three are wrong in general (§3.1): the
> header states the type at `0x17`/`0x3D`, a Numeric column is 8/4/2/1
> bytes per row, and int/float32 columns were being dropped or misread.
> The 1242-vs-58 `hc2convert.opj` header comparison behind the first claim
> compared columns that are **all** Text & Numeric (the same declared type)
> — it could not have found a discriminating byte, and its "secondary
> signal" (`0x3d` is `0x0a` on those, "varied" on report-sheet columns) was
> the row width itself.

What remains true, and how it maps onto the header-driven reader:

- **Inline text in a number slot.** `hc2convert.opj`'s 58 Hc2-extraction
  columns hold Origin's literal `"NaN"` as `4e 61 4e 00 01 00 00 00` in the
  8-byte value of a record whose tag word is 0 (112,887 records). No public
  specimen has this shape, so it is kept exactly as pinned:
  `opj_datasets._legacy_inline_text` treats a tag-0 cell as text only when
  its float64 reading is implausible *and* its bytes are
  `<printable><NUL><00|01><zeros>`. Result unchanged:
  `metadata["origin_text_columns"]`, never `.values`.
- **Report-sheet columns** (FitLinear/NLFit "Notes"/"Parameters"/"RegStats"
  /"Summary"/"ANOVA": `cell://<Section>.<Row>.<Field>` and
  `embedding:<Graph>` references) are Text & Numeric columns whose every
  allocated row is a string **and that hold at least one `cell://`
  reference**. They keep their own bucket,
  `metadata["origin_report_sheets"]`, **never** `.values`/`.labels`; a
  sheet made only of such columns still surfaces as an empty-data
  pseudo-book. The marker is the reference, not the row width: all 26 wide
  all-text columns of the public corpus (LabPlot's `strings_testing.opj`,
  rows 21-56 bytes) carry a `cell://` cell and no other column does, but a
  wide all-text column of the user's own labels is an ordinary text column
  (until 2026-11-13 "wider than 10 bytes and all text" alone filed it as a
  report sheet). The owner-corpus pin (`hc2convert.opj`, 407 report
  columns) was fitted to the old rule and has **not** been re-run against
  this one.
- **The mixed label column** this section listed as the one still-dropped
  family (`Moke.opj Book3_A`: long text labels beside blank rows) is the
  wide Text & Numeric row with mixed tags, and now decodes as any mixed
  column does (§3.1) — by layout; that specific file has not been re-read.
- **Still not recovered: the fit's computed number.** A report cell names
  *which* statistic it shows; the value itself is not in the dataset.

**Corpus census (owner's `.opj` files, pre-2026-11 reader):** `hc2convert`
1242 double / 58 text / 407 report; `Moke` 71/0/24 (+1 dropped, above);
`XRD` 17/0/0; `XMCD` 554/0/0; `MnN_Diffusion_PNR` 179/0/12;
`SuperlatticeFits` 107/0/0. The "still-dropped" residue those counts
reported as name-regex false matches on window-section blocks cannot occur
on the header-driven path, which reads the datasets section only. These
files are not in the public corpus and the counts have not been re-measured
with the new reader.

### 3.3 `.opju` (CPYUA) worksheet columns — the FPC codec

> **Scope note (2026-11-13).** This section is the FPC stream codec and the
> original *marker-anchored* record scan. The codec is unchanged and is what
> every numeric record uses. The marker scan sees only one record form and
> only the first numeric run of it; worksheet data is now read through the
> full record grammar in [§3.5](#35-opju-cpyua-dataset-records--the-structural-grammar).

**Solved and shipping** (`opju_codec.py`). The codec is **canonical
Burtscher FPC** (Burtscher & Ratanaworabhan, *FPC: A High-Speed Compressor
for Double-Precision Floating-Point Data*, IEEE TC 2009) — NOT the
XOR-delta/PREV-PRED scheme the early recon guessed (kept below in
[§3.3.1](#331-historical-re-trail-why-the-early-model-looked-right) for
provenance). Validated bit-exact against Origin's own ground-truth export:
every `XAS.opju` column (243/243 values), hundreds of columns across
`RockingCurve`/`UnpolPlots`/`Fixed Lambdas SI`/`Hc2 data` — **210/210
oracle columns total**.

#### Record framing

Each column record: `0a 05 <varint> ff ff <nrows:varint> 00 <segment list>`.
`0xff 0xff` also occurs *inside* residual data, so `opju_codec.scan_columns`
walks candidate markers with a cursor that jumps past each decoded record's
own bytes, skipping the false in-stream hits. Every real record is labelled
by the nearest preceding length-prefixed `<Book>_<Col>` dataset name.

**Segment grammar (ZigZag varint):** the field between the row-count `00`
and the stream was originally misread as a mysterious "`2·nrows−1`
size-ish field" — it is a **ZigZag-varint segment list**
(`2·nrows−1` is exactly `zigzag(−nrows)`, the one-segment plain case):

- **negative −m** → m FPC-coded rows: `0x0c` + the stream follow *inline*,
  with a **fresh predictor state per stream**;
- **positive +k** → k rows of one repeated value; a value-spec tag
  follows: `0x50` + float64, `0x1a`/`0x11` + the double's top 2/1 bytes
  (rest zero — round values like 1.0/2.0/5.0), or bare `0x64` = 0.0.

Origin run-length-compresses constant runs *outside* the FPC stream: a
reflectivity total-reflection plateau becomes `[+11][0x50 1.00355…][−140]`,
an all-zero column `[+n][0x64]`, and a fully constant column is a single
repeat segment with **no stream at all**. **Segments interleave freely**
(logger columns alternate hold-runs and FPC bursts — the "chunked
staircase" generalization, item 32, closed): `[+5][50 a][+4][50 b][−3]
[0c s1][+13][50 b][−7][0c s2]…`, each FPC segment's stream sitting inline
right after its count, each stream starting with a fresh predictor state
(an earlier "continuous state" reading was a phantom-byte misalignment
artifact). Pinned by a truth-guided backtracking parser against Origin's
own CSV dumps (`RockingCurve Nb_B`, 937 integer counts; `Hc2
A6221Lockin4_D`, 1995 rows / 134 segments).

#### The FPC codec itself

Per value, two predictors race:

- **FCM** (value predictor): `pred = fcm[fh]`
- **DFCM** (stride predictor): `pred = last + dfcm[dh]`

The encoder XORs the true float64 bits against the closer prediction and
stores the low `k` non-zero bytes (LE; dropped high bytes are the leading
zeros). Each value carries a 4-bit code; two codes pack into one control
byte, **low nibble first**:

- **bit 3** selects the predictor (`0` = FCM, `1` = DFCM),
- **bits 0-2** give the residual byte-count with the **canonical FPC bcode
  mapping**: codes 0-3 store 0-3 bytes; codes 4-7 store 5-8 (a leading-zero
  count of exactly 4 is unsupported, per the paper). Code 0 with either
  selector (`0x0`/`0x8`) is the predictor-exact, zero-byte case.

> **2026-07-04 width-rule correction** (now reflected in `opju_codec.py`,
> supersedes an earlier draft of this doc): the decoder first shipped with
> `(code & 7) + 1`, which *coincides* with the canonical mapping for codes
> ≥ 4 — the only codes clean ramps and most instrument data ever emit — so
> hundreds of columns validated bit-exact while ultra-smooth data (codes
> 0-3: sub-3-byte residuals) misparsed. Every earlier "DFCM-collision"
> divergence was a phantom-byte misalignment artifact of that width table;
> the predictor model itself was right all along. Fixed by a corpus census
> vs. Origin's own dumps (61 → 6 missing columns, then to 0 after the
> segment-grammar fix below).

Both hash tables hold **2^12 = 4096 entries** (bigger tables decode
strictly worse — the collisions are load-bearing) and update the textbook
FPC way:

```
fh = ((fh << 6) ^ (value  >> 48)) & 0xFFF
dh = ((dh << 2) ^ (stride >> 40)) & 0xFFF
```

**How it was pinned:** designed bit-flip probes localized the hash key to
the high mantissa/exponent bits (flipping stride bits ≥50 changed the
slot, bits ≤48 didn't), then a joint oracle-fit across three XAS
columns — each stressing a different bit range — fixed the exact
shifts/masks where any single column left them underdetermined. This is
why cracking this codec needed *multiple* known-content specimens
(`tools/origin_trial/`), not one.

#### 3.3.1 Historical RE trail (why the early model looked right)

Kept for provenance — not how the shipped decoder works. The first working
hypothesis (an XOR-delta stream with PREV/PRED predictors selected by a
4-bit nibble code, `E`=7-byte residual, `F`=8-byte, `8`=predictor-exact,
`A`=2-byte truncated literal) decoded several specimen columns byte-exact
(ascending/descending integers, 0.1–0.8 messy mantissas, a geometric
column). It was a special-case illusion: near-linear/simple data
coincidentally matches a PREV/PRED schedule because the FPC DFCM table's
few active entries happen to hold ≈ the same stride. The "unified width
rule `(n&7)+1`" and the "nibble `C` is a DFCM stride-hash predictor" steps
were genuine intermediate progress toward the same conclusion the FPC
identification later confirmed outright (bit-flip probes against 2^12
hash tables). No code from this stage remains; it is preserved only so a
future RE session doesn't waste time re-deriving PREV/PRED and rediscover
it's a dead end for the general case.

### 3.4 Non-double column values (`.opju`) — report-sheet residue

**Solved and shipping** (`opju_reports.py::scan_report_columns`), the
`.opju` sibling of §3.2's `decode_report_strings`. Same conceptual content
(the FitLinear/NLFit auto-generated `cell://<Section>.<Row>.<Field>`
reference-string family) but a completely different on-disk shape — CPYUA
doesn't reuse `.opj`'s fixed-record framing anywhere, so this needed its own
grammar, pinned against `../test-data/origin/specimens/fitreport2.opju` (a
licensed-trial specimen with a KNOWN linear fit: x=1..8,
D=`[8.0,6.5,5.0,3.5,2.0,0.5,-1.0,-2.5]` ⇒ slope=-1.5, intercept=9.5; whose
`FitBook` has `Sheet1` (A,B) + the auto-generated report sheets `FitNL1` (28
columns, A..AB) + `FitNLCurve1` (11 columns, A..K) —
`tools/origin_trial/generate_specimens3.py`'s `fitreport2` case; ground
truth at `specimens/ground_truth/fitreport2/structure.json`).

**The grammar.** A report column shares `opju_codec`'s record header
exactly up through the row-count varint (`0a 05 <varint> ff ff
<varint>`) — but where a plain numeric column always has `0x00` right
after that second varint (`opju_codec._decode_record`'s own check), a
report column has **`0x01`** there instead. This is the outright
discriminator, checked at the exact byte position the numeric codec
already gates on, so the two decoders are mutually exclusive by
construction — `opju_reports.scan_report_columns` never intercepts a
record `opju_codec.scan_columns` would otherwise decode, and vice versa;
no cursor coordination between the two passes is needed. After the `0x01`
tag: a single ZigZag-varint segment count `n`. When `n` is **negative**
(`-m`), `m` consecutive `<len:u8><ASCII bytes>` strings follow (`len=0` is
a valid *blank* report cell — most report columns populate only a handful
of a sheet's rows). A **positive** `n` was observed on exactly 2 of
`FitNL1`'s 28 columns (its first two, "A" and "B", with no `cell://`
content at all) and its shape is not understood; those 2 columns are
honestly dropped, never guessed at.

**Book/sheet anchoring fix (shared with `opju_codec.scan_columns`).**
`fitreport2.opju` was the corpus's first `.opju` specimen with more than
one sheet inside a single book, and it exposed that `opju_codec._NAME` (the
dataset-name regex both `scan_columns` and `scan_report_columns` anchor
records to) lacked the `(?:@\d{1,2})?` sheet-suffix group `.opj`'s
`container.NAME_RE` already has. Every extra-sheet column was silently
mis-anchored to whichever **sheet-1** name came last before it (e.g. every
`FitNL1`/`FitNLCurve1` column collapsing onto `"FitBook_B"`) — not merely a
labelling cosmetic: `opj._group_named` groups columns by parsing the name's
`@N` suffix, so every mis-anchored column landed in the WRONG (or the
primary) pseudo-book, overwriting the previous one in the resulting dict.
Fixed by adding the same optional suffix group to `_NAME`; verified as a
pure fix (no matches change for any single-sheet file in the corpus, since
the added group is optional and every existing name lacks a literal `@`).

**Validation.** All 26 populated `FitNL1` columns decode to exactly the
reference strings `generate_specimens3.py`'s `fitreport2` case is known to
have produced (`Notes.*`, `Input.R1/R2.C1..C4`,
`Parameters.A/B/xintercept.{Value,Error,tValue,Prob,Dependency}`,
`RegStats.C1.*`, `Summary.R1.*`, `ANOVAs.*`); the 2 positive-segment columns
honestly drop. The real-corpus `Hc2 data.opju` (16 MB, 80 books — the
`.opju` sibling of `hc2convert.opj`, same Hc2-extraction naming) independently
confirms the grammar at scale: 1096 report columns, 2920 non-empty strings,
**100% `cell://`/`embedding:` prefixed** (zero garbage, zero validation
failures) — this file has no curated ground truth, so it is a soundness
check, not an exact-count anchor. `Fixed Lambdas SI`/`RockingCurve`/
`UnpolPlots`/`XAS.opju` (no fit-report sheets) all report zero report
columns — the grammar is not falsely triggering on ordinary worksheet data.

**Same open sub-gap as `.opj` (§3.2):** the fit's actual computed number
(e.g. Slope = -1.5, Intercept = 9.5) is not recoverable this way — checked
directly against `fitreport2.opju`'s byte range for both the raw and
FPC-top-N-byte-compact encodings of 9.5/-1.5, no match. The reference
string only names *which* statistic a report cell represents; Origin's
cache of the *value* lives somewhere this module does not decode.

**Link-table books (`TableN`).** In an `.opju` the small fit-parameter
tables Origin writes beside a fit (a column of row labels such as
`Intercept` / `Slope`, a column of `cell://[Book1]FitLinear1!Parameters.Slope.Value+Error`
links) arrive through the ordinary text path (`origin_text_columns`), not
`origin_report_sheets`. A book with no numbers whose text cells are only such
links and short row labels in link rows is stamped
`metadata["origin_link_table"]` (`link_tables.is_origin_link_table`, ledger F-118) and the
Library groups it; the links themselves are not resolved (the fit's value behind
each one is still not decoded) and nothing is dropped.

### 3.5 `.opju` (CPYUA) dataset records — the structural grammar

**Solved and shipping** (`opju_blocks.py`, `opju_values.py`,
`opju_records.py`, `opju_worksheet.py`; 2026-11-13). §3.3 describes how a
column was *originally* found — by scanning for one byte signature,
`0a 05 <rows> ff ff`. That signature is only the opening of ONE record form
(an all-numeric Text&Numeric column), so every other form was invisible: a
public-corpus audit (274 real `.opju` files) found 75 that raised "no
worksheet columns" and 41 more that loaded while silently missing columns.
This section is the grammar of the whole record. `opju.py` now reads
worksheet data through it; the marker scan survives only as a fallback and
as the frozen column universe the curve binding counts over (see "What did
NOT change" below).

**Clean-room note.** Nothing here was taken from another reader's source.
The oracle is the *test side* of two GPL projects kept in the local-only
corpus (`test-data/origin/public/gh_Altaxo_LibOriginCSharp`): their
`.opj`/`.opju` specimen pairs and the expected values in their test file.
Only byte evidence and those expected values were used; no specimen file and
no value read from one is committed (the tests compute every expectation at
run time — `tests/test_io_origin_opju_public_corpus.py`).

#### The controlled specimen: the same project in both containers

Fourteen test projects exist as both `X.opj` and `X.opju`. The `.opj` stores
every cell as a fixed-width record at the width its 147-byte header declares
(§3.1), so its content is readable without any codec. That makes each pair a
controlled specimen for the `.opju` encoding of *known* cells:

| check | result |
|---|---|
| `.opju` headers that run-length-expand to exactly 147 bytes with the dataset name at `0x58` | 127 / 127 |
| expanded header = paired `.opj` header in every byte the reader uses (≤ 3 other bytes differ, at `0x3e`, `0x73`, `0x74`, `0x7a`) | 127 / 127 |
| `.opju` records decoded | 127 / 127 |
| decoded cells (number, missing, text) = paired `.opj` cells over the used rows | 127 / 127 records |
| matrix shape and X/Y ranges = the oracle project's published expectations | 12 / 12 matrix objects |

The 127 records cover every storage class below. The corpus then supplies
scale and the forms the specimens do not exercise.

#### Run-length blocks and the column header

A dataset begins with a run-length block, `80 <clen:varint> <tokens>`:

| token | meaning |
|---|---|
| `t < 0x80` | `t` literal bytes follow |
| `0x80 \| k` (`k` 0..63) | `k + 3` zero bytes |
| `0xC0 \| k` + one byte | `k + 3` copies of that byte |

A column header expands to exactly the `.opj` 147-byte column-storage header.
The length-plus-name gate (147 bytes, an identifier NUL-terminated at
`0x58`) is how headers are found — no signature scan, and no assumption about
what precedes them. Fields used:

| offset | meaning | pinned by |
|---|---|---|
| `0x17` | storage-class bits: `&0x01` Text&Numeric, `&0x02` complex, `&0x08` integer | every storage class of the paired specimens |
| `0x19` (u32) | allocated rows; equals the record's own row varint | 127 / 127, and every decoded corpus record |
| `0x21` (u32) | **used-row extent** | the oracle's per-column end row, 127 / 127 |
| `0x3D` | element width: 10 Text&Numeric, 8 double, 4 float32/int32, 2 int16, 1 int8, 16 complex; anything else a fixed-width Text column | paired specimens |
| `0x3F` | `&0x08` unsigned (integer classes) | uint8 / uint16 / uint32 columns holding 255 / 65535 / 4294967295 |
| `0x58` | dataset name — `Book_Col[@sheet]`, or a bare book name for a matrix object | — |

**The header name is the whole name.** A name containing three or more equal
characters in a row is itself run-length coded (an invented `runQ444z_A`
is `runQ` + a fill run of three `4` + `z_A`), so its tail becomes a separate
length-prefixed literal. The marker scan labels a record by the nearest
preceding length-prefixed name and therefore saw only the tail (`z_A`) — which merged unrelated books under a
truncated name. The structural path reads the name from the expanded header.

#### Record framing

```
[18 | u64 24 | u64 body_len | u32 A | u32 B]   absent before build 4.33
<0a | 00> <mode: 04 | 05> <rows:varint> <body>
```

`body_len` counts from the mode byte to the body's last byte. It turns a
decode into a *proof*: a body that does not end exactly where its header
says is rejected. The 16 bytes after `u64 24` are `0x22`-filled for the
storage classes that carry no length (float32, the integers, Text). Mode
`04` marks a record followed by a string-heap attachment, `05` one without.

**The record checksum** (`opju_blocks.record_checksum`). `A` and `B` are a
Fletcher-style pair over the body (mode byte through its declared end) read
as little-endian u32 words, the last zero-padded: `A` = Σ words, `B` = Σ of
the running sums, both mod 2^32. Found by elimination: two report columns
of one corpus project whose bodies differed in four bytes (+1 each, at
offsets ≡ 1, 0, 3, 2 mod 4) had `A` differ by exactly `0x01010101` and equal
checksums wherever the bodies were equal (the header is not covered); CRC32,
CRC32C, Adler-32, xxHash32/64/XXH3, MurmurHash3 and FNV-1/1a over
body / lead+body / header+body ranges matched nothing. Verified on all
37,189 length-checked records of the 274-file public corpus (0 mismatches;
the 442 length-less records store `0x22` fill there). A mismatch never
refuses a record: it is decoded and reported as `checksum_failed` ("values
may be corrupt").

Confidence is recorded per column and surfaced in the fidelity summary:

- **`length_checked`** — the body ended exactly at `body_len`.
- **`grammar_only`** — no length was available (the `0x22` classes, and
  every record of a pre-4.33 file). Accepted when the grammar consumes
  exactly `rows` rows (plus the `ce fa` terminator for Text&Numeric) and the
  values pass the magnitude gate. The magnitude gate is NOT applied to
  length-checked columns: real data does go below 1e-290 (measured in the
  public corpus), and the gate would wrongly drop it.

#### Bodies, by storage class

**Value-spec** — one tag byte, then a payload:

| tag | meaning |
|---|---|
| `8 + 9·n`, n = 1..8 (`11 1a 23 2c 35 3e 47 50`) | the double's TOP `n` bytes follow; the low `8 − n` are zero |
| `64` | 0.0 |
| `65` | the missing-value sentinel → NaN |

Origin emits the smallest `n` that loses nothing (2.0 = `11 40`, 1.0 =
`1a f0 3f`). Evidence for the rule, per `n`:

- n = 1, 2 and both bare tags occur in the paired specimens (118 values) and
  decode to the paired `.opj` cell.
- n = 8 (`50` + the full double) was already pinned by Origin's own exports
  (§3.3) and accounts for 82,470 length-checked corpus values.
- n = 3..7 do not occur in the pairs. They are pinned by the length field:
  2,660 such values sit in length-checked corpus records, where a
  wrong payload width would move the body's end off its declared length.
- Minimality, as an independent check: across the 103,110 tagged
  values with n > 1 in length-checked records, not one payload begins with a
  zero byte (the byte a shorter tag would have dropped). Random payload
  bytes would show about 1 in 256.

Any other tag byte is not a value-spec and rejects the record. (The marker
scan knew only `11`, `1a`, `50`, `64`; `23` alone accounted for 1,622 dropped
columns in the audit.)

**Float64 segment list** — repeated until `rows` are covered; each segment
opens with a ZigZag varint:

- **−m** then `0c` — an FPC stream of m rows (§3.3), fresh predictor state;
- **−1** then a value-spec tag instead of `0c` — one literal row. Seen only
  with a count of −1 (73 times, all in length-checked
  records, none in the paired specimens — e.g. a lone value between two
  repeat runs); any other count without `0c`
  is rejected;
- **+k** — k rows of one repeated value-spec.

**Text&Numeric** (width 10) — a stream of cells until `rows` are consumed,
then the terminator `ce fa`. A cell opens with a u16:

| cell | meaning |
|---|---|
| `00 00` + value-spec | one number |
| `01 00` + varint | one text reference |
| `ff ff <n:varint> 00` + float64 segment list | a run of n numbers |
| `ff ff <n:varint> 01` + reference segment list | a run of n text references (ZigZag varint: −m = m varint references, +k = k copies of one) |

A text reference is 1 + the string's byte offset in the column's string
heap; **reference 0 is an empty cell**. The record §3.3 describes —
`ff ff <rows> 00 <segments>` — is simply the one-run case. The "short
column" form the audit could not read is literal cells followed by an empty
run: `00 00 1a f0 3f | 00 00 11 40 | 00 00 1a 08 40 | ff ff 1d 01 3a 00 |
ce fa` is 1, 2, 3 and 29 empty cells.

**String heap** — a mode-`04` record is followed by an attachment block,
`<length:varint> <entries>`. A column can carry several named entries
(`SYSTEM`, `_Storage_Cell_Ref_Data_`, …), so the heap is located by its name
*within the declared length* and never beyond it:
`"#_MSER_STRINGS_PSET" 05 01 <n:varint> 00 <u32 size>` then an `n − 4`-byte
raw LZ4 block (the published block format) expanding to `size` bytes: magic
`77 11 11 11`, 20 header bytes (the u32 at +16 is the heap length), then
NUL-terminated strings. (`n` is a varint: a one-byte reading resolves the
small heaps of the paired specimens and fails on every heap over 127 bytes —
496 corpus columns, all resolved once read as a varint.)

**double** (width 8) — one float64 segment list, no cell framing.
**complex** (width 16) — the same with two value-specs / two doubles per
row, re then im (F-998); the real part enters `.values` and the imaginary part
`metadata["origin_complex_imaginary"]` when the record is length-checked; a record with no
length field (before build 4.33) keeps the real part only and is listed under
`complex_imaginary_omitted`.

**float32, int8, int16, uint8, uint16** — ZigZag-counted segments of raw
little-endian elements: −m = m elements, +k = k copies of one.
**int32, uint32** — the same counts, each element a varint (ZigZag-coded
when signed).

**Text** (any other width) — `rows` length-prefixed byte strings, 0 = empty.

**Report-sheet columns** (Text&Numeric bit set, width ≠ 10) are left to
`opju_reports` (§3.4) and counted as `report_columns`.

#### The used-row extent, and stale cells

Origin allocates rows ahead of the data (a 3-row column is stored as 32) and
does **not** clear cells when a column shrinks. The decoded cells are
therefore cut at the header's used-row extent. Two corpus observations show
why this is a correction and not a preference:

- a ramp column followed by 29 allocated rows of numeric `0.0` — the marker
  scan returned every allocated row, i.e. 29 fabricated zeros;
- a sheet whose sibling sheets hold a 16-row ramp, with used = 1 and the
  same 16 cells of which only the first differs — one live value written
  over the head of sixteen stale ones.

Columns with filled cells beyond the extent are counted as
`stale_cells_beyond_extent` rather than silently trimmed.

#### What the reader reports (`metadata["origin_worksheet_fidelity"]`)

The primary book of an `.opju` import (only that one — it is a project-wide
report) carries the worksheet summary: `datasets_total`, `columns_numeric`,
`columns_text`, `confidence` (counts of `length_checked` / `grammar_only` /
`marker_fallback` / `marker_unanchored`), `report_columns`, `undecoded` (one
entry per `(form, reason)` with a count and example names), `matrix_datasets`,
`complex_imaginary_omitted`, `stale_cells_beyond_extent`, `text_unresolved`,
`columns_without_header`, `over_decode_budget`, `records_without_header` and
`empty_books_omitted`. A project with nothing decodable raises with that
census in the message instead of a bare "no worksheet columns".

Every book also carries its OWN losses, `metadata["origin_worksheet_losses"]`
= `{kind: {"count", "columns"}}` (at most 20 short names per kind; the count
is exact) with kinds `undecoded`, `unread_dataset`, `complex_imaginary`,
`stale_cells`, `text_unresolved`, `no_header` and `grammar_only` (the last is
not a loss — read without a length check). The import route folds a bounded
summary of the project report into `origin_fidelity["worksheet"]`
(`io/origin_project/worksheet_fidelity.py`: `status` complete / unverified /
partial, `columns_imported`, `unverified_columns`, `losses[]` of
`{code, count, examples≤5}`), which the import toast, the Library's Origin
fidelity entry and each book's Origin provenance card show. An allocated but
never-filled book is not a loss and is not listed there.

#### Fail-closed rules added by the 2026-11-13 review

- **A Y is never promoted to X** (`opju_book_checks.x_unconfirmed`). With no
  column designated X, `_build_book` takes the first decoded column as the X
  — Origin's default. In a `.opju` book that default is applied only when
  that column is the book's first column: if a Text, undecoded or report
  column precedes it (in file order, or in short-name order A < B …), or the
  column's own known designation is not X, the book gets the row-index axis,
  every decoded column stays a Y series, and
  `metadata["x_column_unrecovered_reason"]` says why. A sheet book
  (`Book@N`) has no designations of its own in the windows section (its
  anchor is never found), and sheet 1's do not describe it, so only the order
  check protects it. Header byte `0x17`'s high nibble was measured against
  the windows-section designation over the corpus and does NOT determine it
  (X columns spread over nibbles 4–7, Y over 2 and 4–6), so it is not used.
- **Decode budget.** Each walk over a file (structural records, the marker
  scan, the tail walk) may materialize at most `DECODE_BUDGET_CELLS` = 2^24
  cells; the largest corpus project declares 2.6 M in total. A record that
  would cross it is refused before anything is allocated — reported as
  undecoded with reason "exceeds the import's decode budget" — and a record
  that is then rejected gives its cells back. A string heap is materialized
  only when its declared size is ≤ 255 × its compressed bytes (LZ4's
  ceiling) and ≤ 64 MiB; LZ4 matches copy in slices; a repeated text
  reference shares one string; used-extent slices are copies, so the unused
  allocated tail is freed.
- **No silent header misses.** The marker scan always runs (its FPC decodes
  are shared with the structural pass, so it costs no second decode), so a
  numeric record whose header is not recognized is still imported and
  reported under `columns_without_header`. The block length is read as a
  varint: one byte (`0x10`..`0x7f`) or the two-byte form `[80-ff] 01`
  (128..255 — a 147-byte header's token stream is at most 149 bytes). The
  corpus's longest header stream is 78 bytes, so only the one-byte form is
  exercised by real files; an acceptance still has to pass the 147-byte +
  name gate. A 147-byte header whose name is not a dataset name this reader
  knows (31 corpus records, all `Book_Col.Y2`: a dataset attached to a
  column) is reported, not read; and a 4.33+ record length block followed by
  a record lead that follows NO header (a damaged header) is counted as
  `records_without_header` (0 in every intact corpus file).
- **Text past the numeric rows.** A Text column longer than every numeric
  column of its book pads the numeric rows with NaN, so its cells keep their
  row.

Text never enters `.values`: a Text column, and the text cells of a mixed
Text&Numeric column, go to `metadata["origin_text_columns"]` (`""` marks a
numeric or empty cell).

**Which book is primary.** Still the largest first-sheet book, now with one
refinement: a book with a single numeric column has an X and no value
series, so it is primary only when no book with a value column exists (a
lone tick-position column beside its text labels was the "largest" book of
ten corpus projects whose data books hold one row each). 33 of the 199
previously importing corpus files present a different primary book than
before: 24 because "largest" is now computed on complete books, 9 through
this refinement. A project in which *every* book has exactly one numeric
column still yields a primary with no value series (1 corpus file; 24
before) — `_build_book` makes a book's first column its X, and that shared
builder was not changed here.

#### What did NOT change: the curve-binding column universe

`opju_curves` resolves a curve's `y_ord` as an ordinal over "the columns
`opju_codec.scan_columns` decoded, in book-appearance order" (§6.2.1). That
definition was validated against the marker scan's output, so the marker
scan is **frozen** — it does not learn the new tags or forms, and
`windows_opju`'s `tail_start` bound is unchanged. Consequences, stated
plainly:

- figure curves bind to exactly the columns they bound to before;
- in a file where the marker scan mislabelled a book (the truncated-name
  case above), a curve still names the truncated book, which no longer
  exists among the imported books — the reference fails closed instead of
  resolving to a merged pseudo-book;
- whether `y_ord` really counts *decoded* columns or *all datasets in stream
  order* (the `.opj` writer probes in `validation_log.md` found the latter
  for `.opj`) is now testable — every dataset header is known — but it is a
  graph-semantics question and needs its own oracle and handoff.

The same care applies to column long-names and units. `windows_opju`
associates label records with columns positionally, and its answer depends
on *which* column list it is asked about: handed the fuller list, it settled
on a different marker run for some books and 80 previously correct labels
changed or vanished in the corpus run. So `opju.py` asks twice. The lookup
with the marker scan's list — the one that was validated — wins wherever it
resolves a book. The lookup with the full list only *adds*: books the old
lookup never resolved, and, where it agrees with the old lookup on every
shared column (evidence both read the same marker run), the columns the
marker scan never saw. Measured after that change: 0 real labels lost,
value columns with a decoded long name 2,901 → 4,454.

#### Corpus distribution (274 public `.opju` files)

| | before | after |
|---|---|---|
| files that import | 199 | 258 |
| files that fail | 75 | 16 (59 of the 75 now import) |
| books | 2,509 | 3,457 |
| book columns | 25,356 | 33,413 |
| value columns carrying a decoded long name | 2,901 | 4,454 |

Per Origin build (dataset records found, and how each column record was
accepted):

| build | files | import before | import after | dataset records | length-checked | grammar-only | report family (§3.4) | undecoded |
|---|---|---|---|---|---|---|---|---|
| 4.3268 | 17 | 0 | 15 | 1,443 | 0 | 1,141 | 290 | 12 |
| 4.3318 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| 4.3330 | 4 | 4 | 4 | 708 | 647 | 1 | 60 | 0 |
| 4.3380 | 15 | 2 | 15 | 215 | 167 | 32 | 0 | 0 |
| 4.3445 | 36 | 32 | 36 | 2,468 | 2,336 | 81 | 41 | 2 |
| 4.3522 | 45 | 42 | 45 | 7,843 | 7,326 | 0 | 511 | 6 |
| 4.3551 | 1 | 1 | 1 | 36 | 36 | 0 | 0 | 0 |
| 4.3598 | 3 | 3 | 3 | 1,072 | 1,069 | 0 | 0 | 1 |
| 4.3641 | 4 | 4 | 4 | 5,510 | 2,406 | 0 | 3,104 | 0 |
| 4.3668 | 38 | 36 | 38 | 12,257 | 11,984 | 85 | 147 | 41 |
| 4.3683 | 13 | 8 | 13 | 196 | 192 | 3 | 0 | 0 |
| 4.3721 | 5 | 5 | 5 | 4,201 | 3,803 | 12 | 240 | 146 |
| 4.3748 | 6 | 0 | 5 | 12 | 2 | 10 | 0 | 0 |
| 4.3751 | 9 | 9 | 9 | 1,047 | 917 | 9 | 121 | 0 |
| 4.3778 | 62 | 49 | 61 | 1,408 | 1,408 | 0 | 0 | 0 |
| 4.3811 | 4 | 4 | 4 | 612 | 377 | 0 | 235 | 0 |
| not a CPYUA 4.3 file | 8 | 0 | 0 | — | — | — | — | — |
| **total** | **274** | **199** | **258** | **39,028** | **32,670** | **1,374** | **4,749** | **208** |

The marker scan contributed nothing the structural path did not also decode
(`marker_fallback` 0, `marker_unanchored` 0), and no text reference was left
unresolved (0 of 1,004 text columns).

What became of the 25,356 columns the old reader returned (matched by book
and column name):

| outcome | columns |
|---|---|
| every finite value identical | 24,787 |
| values added only — rows after the first numeric run, which the marker scan never read | 97 (2,714,766 cells) |
| values blanked only — cells beyond the header's used-row extent | 140 (2,394 cells; 60 columns left empty) |
| a finite value changed | 1 |
| no longer present under that name | 69 |
| report-only pseudo-book placeholder (never a column) | 262 |

The one changed value is a mislabel in the old output: the column the
marker scan called `…_ZZ` was really the next record, whose own name
(`…_AAA`) is run-length coded and so was not recognized; the real `…_ZZ`
opens with a `23` value tag the marker scan could not read. Of the 69 no
longer present under their old name, 40 are the same data under its correct
name (24 in books the marker scan had named by a truncated tail, 16
duplicate-named columns of the same kind) and 29 belong to books in which
every column has a used extent of 0 — now omitted as empty books and listed
under `empty_books_omitted`.

#### Still unknown

- **16 files still do not import.** 6 are not CPYUA files at all (Git-LFS
  pointer text, mock fixtures); 6 are another tool's synthetic test fixtures
  (`CPYUA 4.3318`, `CPYUA 4.0`) with no dataset record; 2 real 4.3268 files
  hold no dataset header (graph-only projects); 2 hold only workbooks whose
  every column has a used extent of 0 and are refused with that diagnosis.
- **Virtual and function datasets** — 206 records (`VM…` virtual-matrix
  series, `F…` function plots): the header declares a row count, the record
  stores one formula/descriptor row. Reported as undecoded; 2 more `VM…`
  series fail the segment grammar.
- **Columns with a used extent of 0 that still hold cells** (part of the 76
  `stale_cells_beyond_extent` columns). The header is treated as
  authoritative, on the strength of the 127/127 oracle agreement and the two
  stale-cell observations above; no specimen isolates the used-extent-0 case
  with non-empty cells, so this specific case rests on inference.
- **The first-row field** (header `0x1D`) is non-zero in 38 of 39,074
  headers (report tables). It is not applied; no specimen exercises it.
- **Pre-4.33 builds** have no length field: 1,141 columns of 4.3268 are
  accepted on grammar alone, with no value oracle.
- **Not interpreted:** the of mode `04` vs `05` beyond "an attachment follows", the other
  attachment entries (`SYSTEM`, `_Storage_Cell_Ref_Data_`), a Text column's
  category map, and the u32 at +12 of the string heap (0, 1 and 2 seen).
  Heap strings are decoded as UTF-8 with a latin-1 fallback; the oracle
  strings are ASCII, so the non-ASCII case is unproven.
- **Complex columns** (66): only the real part is imported.
- **The curve-binding column universe** (previous subsection).

### 3.6 `.opju` matrix books

**Import shape (2026-11-14).** A matrix whose shape is located imports
exactly like an `.opj` matrix — `opj_matrix.build_matrix_book`: one row per
cell with X, Y, Z (and `Z (imaginary)` for a complex matrix, which no longer
loses its imaginary part), `is2D`/`map_shape` so it opens as a map, and
`origin_matrix.coordinates_recovered` (False → the axes are 1-based cell
indices, also listed as the `matrix_coordinates` book loss). Oracle: every
matrix of the paired Altaxo projects (12 matrices in 4 files, every storage
type incl. complex) is cell-for-cell identical to its `.opj` twin
(`test_opju_matrix_books_equal_the_paired_opj_matrix_books`); the 23 corpus
matrix books keep every Z cell and Y coordinate of the previous wide form.

**Solved and shipping** (`opju_matrix.py`). A matrix object's cells are an
ordinary dataset record whose name is the bare book name (`MBook1`); it
decodes like any double / float32 / integer / complex column and holds
`rows × cols` values in row-major order. The shape is not in that record:

- the **window block** is a run-length block expanding to
  `00 00 <book name> 00 …`;
- the **layer block** that follows it holds the column count (u16 at `0x2B`)
  and the row count (u16 at `0x52`). The product must equal the dataset's
  cell count — the validity gate. A layer that does not multiply out leaves
  the matrix *reported* (`matrix_datasets`, `imported: false`) and not
  imported, never given a guessed shape;
- the **coordinate ranges** are four objects named `X1`, `X2`, `Y1`, `Y2`
  (name at `0x46` of their block), each followed by `00` and a block whose
  text is the number.

Oracle: the published expectations for a 71×29 matrix with ranges
5329..9999 / 731..999, a 137×179 matrix with 13..21 / 17..37, nine 2×3
matrices (one per element type) and a 3×5 matrix with 1..3 / 1..5 — shape,
ranges and cells all match, 12 / 12. All four specimens carry all four
coordinate objects, so nothing is assumed about a matrix that lacks one: its
ranges are then unknown and its axes fall back to 1-based indices.

A matrix imports as a book: `.time` is the Y coordinate of each row, each
matrix column is a channel labelled by its X coordinate, and
`metadata["origin_matrix"]` holds `rows`, `cols`, `x_range`, `y_range`.
Spacing the coordinates evenly between the two range ends is Origin's
documented matrix convention, not something the oracle's values test.

**Not covered:** a matrix book with more than one sheet or more than one
matrix object (no specimen; the dataset naming is unknown), and the corpus's
"virtual matrix" series (`VM…` datasets, 195 records), which have a
different record shape and are reported as undecoded.

### 3.7 Two findings from wave 23 (`opju-lib`; ledger F-124, F-125)

**A page that is "not in the library" may only be under a shut workbook.**
`PNR.opj` Graph33 (9 layers) and `MnN_Diffusion_PNR.opj` Graph22 (4 layers)
were reported missing after import (acceptance passes 19 and 20). They are
decoded, unfiltered and in the import payload (the window decoder, the route
and the Library store all hold them: 208 of 208 and 84 of 84 figures, checked
through the running app). The probe counted `.qzk-fig-name` rows in the DOM; a
project import lands COLLAPSED (UX-R3), so a page under a shut workbook has no
row, and the Library filter finds it at once. No decode was changed. A corpus
sweep (440 projects under 40 MB) finds no `.opj` window dropped; the 69 `.opju`
graph pages it does report are the already-diagnosed `unrecovered_graphs`
class, none of them these two files.

**Which worksheet a saved fit read (F-1521, F-1522; replaces the 2026 "Sheet1 only" rule).**
The fit tree's range text (`[FitBook]Beta!A`) is the sheet's name when the fit
ran. Origin never rewrites it: after `Beta` is renamed, moved or has its name
swapped with another sheet, recalculation still reads the same sheet object
while the text points elsewhere. So the text picks the book only.

With recalculation Auto or Manual (the operation's `autoupdate` is 1 or 2) the tree also holds `DataRangeUID="834"`, the
object id of a data-range record (`opju_data_ranges`): the X, Y (and weight)
sheet object ids, column positions and rows, all kept current by Origin. With
recalculation off there is no record, and the saved point count and residual
sum of squares are the only proof: exactly one worksheet must reproduce both.
Anything else stays unresolved, with the reason shown to the user.

`.opju` sheet names themselves are still not decoded (F-125); nothing here
needs them. Not reproduced: Origin's bounded fit can stop off the least-squares
optimum (a line with its slope held at the lower bound: A = 9.53 saved,
A = 7.85 optimal), so a rerun of such a fit differs. An operation that never
produced a report lists no fit, and neither does a fit that never completed
(Origin's missing value in `ssr`). The LabTalk that saves a Manual fit is
`nlend autoupdate:=au_on_command` (`au_manual` returns False and saves no
result).

---

### 3.8 A sheet's name and number (ledger F-1523)

Each worksheet of an `.opju` book opens, inside the book's window section, with its layer header as a
run-length token stream that starts `82 02 50 64` (five zeros, `Pd`). Token: `>= 0xC0` a run of one byte,
`>= 0x80` a run of zeros, else that many literal bytes. In the expanded header:

| Offset | Content |
|---|---|
| 5 | `Pd` |
| 98 | u32 `N - 1`: the number the sheet's datasets carry (`Book_Col@N`; no suffix for 1). Creation order, kept through renames and reorders |
| varies (158 to 289 in the corpus) | the sheet's name, an optional `\n`, NUL, then the first storage block `<varint length> 01 <name length> <NAME>` (`_SE...`, `__IMPCNGS1`, `XFTHEE_PLOTVM`) |

The name's offset differs between Origin versions, so it is found from its end. A range text inside a fit
tree (`[Book]Sheet2!A`) is the name at fit time and is not this name (F-125).

## 4. Windows-section metadata (names/units/designations)

### 4.1 `.opj` windows section

`window_metadata()` (`windows.py`) walks the same block stream as §2.1,
past the datasets subsection.

**Window-header block** (`00 00 <BookShort> 00 …`, ≥150 bytes) opens each
worksheet or graph window:

- **Book short name** — NUL-terminated string at **payload offset 0x02**
  (`Book5`). Used for dataset naming (`Book5_A`).
- **Book long name (display title)** — the window's *label*. The header's
  fixed region is **195 bytes** (the u16 at `0x6F` holds `0xC3` in every
  window header of all 14 CPYA versions in the public corpus); the label
  starts at `0xC3` and ends at a NUL or at the embedded-storage marker
  `@${[0|…]}` (`_book_label`). Its first line is the long name, the
  lines after it are the book's comments (ledger F-1533; an `.opju` window
  holds the same header packed). A header with nothing there (195- and
  196-byte headers) has **no label**: the short name is the title, which
  is what liborigin reports (`Label:` empty) for those books.
  *Corrected 2026-11-13:* the previous rule for a header without `@${` —
  "the last printable run past offset `0x60`" — returned **`"BA"`** for
  every label-less window (37 of 64 books the old reader imported from the
  public corpus): the header stores its creation and modification times
  as float64 Julian days at `0x73` and `0x7B`, and `.. 42 41` is how every
  such value in this era ends. Examples:
  Moke Book5 → `"Book2 - Copy"`; XRD Book1 → `"MD180412b_II_Theta2Theta.txt"`;
  XMCD → `"T106670001e"` (= short name when never renamed).
- **Discriminating worksheet vs. graph:** a worksheet window contains
  column-property blocks (below); a graph window does not (`figures.py`
  detects graphs via a following layer-continuation block instead — see
  §6.1). Version-robust structural test, not a template-name guess.

**Column-property block** (fixed size per CPYA version: 482 B at 4.2656,
486 at 4.2673, 489 at 4.2878, 493 at 4.2946, 515 at 4.3116-4.3295, 519
from 4.3380) followed
by its **label slot**: a label-text block, or a NULL block when the column
has no label text (`[prop][label][prop][NULL][prop][label]…`). The slot is
the block *immediately* after the property block — the reader used to
carry a label-less column across NULLs and take the next small block,
whatever it was, as its label:

| Offset | Field | Notes |
|-------:|-------|-------|
| `0x00` | uint32 | column display width/size (variable — not a fixed marker) |
| `0x04` | u16 | column **object id** (sequential per book, unique within the window); referenced by `0x23` of dependent columns, and by the u16 at `0x52` of a dataset header (§3.1) — which is how a dataset's `@N` sheet id is bound to its sheet (§5) |
| `0x06` | flag byte | `0x0B` on most columns, `0x09` plain sheet-1 column, `0x02`/`0x03` on Text / numeric-typed columns, optionally `| 0x80`. **Not** invariant (corrected 2026-11-13); never zero |
| `0x0b` | byte | flags (`0xa1` v4.3380 / `0x81` v4.3227) |
| **`0x11`** | **byte = plot designation** | 0=Y, 1=disregard, 2=Y-error, 3=X, 4=label, 5=Z, 6=X-error, 7=Group, 8=Subject (see below). **Authoritative.** |
| **`0x12`** | **short name** | ASCII, NUL-terminated, variable length (1-4+ chars: `A`, `EY`, `c9`, `i0es`). Maps to the dataset — §4.1.1 |
| `0x1E` | u8 column format | low nibble = the column's Format: `0` Numeric, `1` Text, `2` Time, `3` Date, `4` Month, `5` Day of week, `9` Text & Numeric; high nibble = numeric display (`0` decimal, `1` scientific, `2` engineering, `3` decimal with separators, `5` custom). See "Column format" below |
| `0x1F` | u8 | display sub-format of a Date/Time column (e.g. `0x09` on the "MM/DD/YYYY HH:mm" columns); not decoded |
| `0x23` | byte | X-column pointer: for Y/Y-error columns, the object-id (`0x04`) of the X column they plot against; `0x00` for X columns |
| `0x25` | u8 type flags | a copy of the dataset header's `0x16` (§3.1): `0x21` on a Text & Numeric column — which is why it once looked like a constant marker — `0x01`/`0x03`/`0x00`/`0x10` on Numeric columns, `0x20`/`0x30` on some text ones |
| `0x26` | u8 kind flags | a copy of the dataset header's `0x17`: high nibble = designation class (X→`5`, Y→`6`, disregard→`4`), low nibble = value kind (`0`/`1`/`2`/`8`) |

**Column-block detector** (version-independent, `_is_column_block`):
`480 ≤ len ≤ 600 AND payload[0x06]` is a non-zero subset of the flag bits
`0x8B` `AND payload[0x11] ≤ 8 AND payload[0x12]` is printable
ASCII. (`0x26` is not a gate: a column of a value kind the data reader
cannot decode is still a column.) Measured on the public corpus: all 1297 blocks that pass sit under
a worksheet (or Excel) sheet sub-header and 1295 of them name a dataset
that exists in the same file; all 38 same-sized blocks that fail are graph
curve records or lie outside any window (they hold `0x0F`/`0x11`/`0x69`/
`0xE9` at `0x11`, or zero / non-flag bits at `0x06`).
*Corrected 2026-11-13:* the previous detector (`len ≥ 500 AND 0x06 ==
0x0B/0x09 AND 0x25 in (0x21, 0x30)`) only knew Text & Numeric columns of
CPYA ≥ 4.3116 — every Numeric / Date / Time column, and every column of
an older project, lost its designation, long name, unit and comment.
(Keying on `payload[0:4]==10 00 00 00` fails — that's the width field, and
it varies, e.g. XRD col B is `10 01 00 00`.)

**Label-text block** — the column's label rows, `\r\n`-separated,
NUL-terminated: `LongName\r\nUnit\r\nComment[\r\n extra…]\0[@${…}]`. Split
on `\r\n`: index 0 = Long Name, 1 = Unit, 2+ = Comment (the Comments cell
is multi-line: the reader joins every line from the third on with `\n`,
which is what Altaxo's oracle expects for a two-line comment; label rows a
user adds *below* Comments — user parameters, "Sparklines" — are not
distinguished from further comment lines). Empty rows are preserved
(`\r\n\r\n` → empty Unit). Cut at `@${` before parsing (embedded
sparkline/object + `key="val"` label params may follow the NUL).
Non-ASCII bytes are Windows ANSI (latin-1): e.g. `325 \xb0C` = `325 °C`.

**Origin's published worksheet plot-designation enum** (format fact, not
GPL code):

| Value | Designation | Observed in corpus |
|------:|-------------|:--:|
| 0 | Y | yes |
| 1 | disregard / None | yes (FitLinear1 text columns) |
| 2 | Y Error | yes (FitLinear1 `Standard Error`/`Intercept` err) |
| 3 | X | yes (all `H`, `2Theta` columns) |
| 4 | Label | public corpus (Altaxo `WksDifferentDiagramAssoc`) |
| 5 | Z | public corpus (same) |
| 6 | X Error | public corpus (same) |
| 7 | Group | public corpus (same) → `"group"` |
| 8 | Subject | public corpus (same) → `"subject"` |

All nine codes are confirmed by Altaxo's `WksDifferentDiagramAssoc` test,
which names the designation of each of nine columns in four books. Group
and Subject are the factor designations of Origin's statistics tools
(which group / which subject a row belongs to); they are in the
designation vocabulary shared with the frontend
(`tests/fixtures/wire/origin_designations.json`) as `"group"` and
`"subject"`, get a header badge, and are never auto-plotted as a series.
(The native `.opj` writer's own designation table does not carry them
yet: exporting such a column writes it as Y.)

**Column format (Date / Time / Month / Day of week).** These columns are
plain 8-byte doubles in the datasets section (§3.1: `01 60`, like any
Numeric column); only the property block's `0x1E` says the numbers are a
calendar quantity. The reader surfaces that as
`metadata["origin_column_formats"][<short>]` and leaves the values alone:

| Format | hint | meaning of the stored number |
|---|---|---|
| Date (`3`) | `{"kind": "datetime", "unit": "origin_day_number", "unix_epoch_day": 2440587.0}` | an instant, as Origin's Julian day number. Origin starts its day numbers at **midnight** — astronomical JD − 0.5 — so `unix_seconds = (value − 2440587.0) × 86400` |
| Time (`2`) | `{"kind": "time", "unit": "days"}` | a time of day, as a fraction of a day (0.5 = 12:00) |
| Month (`4`) | `{"kind": "month"}` | month number 1-12 |
| Day of week (`5`) | `{"kind": "day_of_week"}` | weekday number (numbering not established) |

Oracle: Altaxo's `ValueType` assertions name the format of each column in
`DateTimeColumns` and `WksDifferentColumnTypes`, and its tests state the
calendar date-time behind seven stored day numbers (1999-2033) and the
clock time behind three stored fractions; the midnight-based epoch
reproduces all of them to the minute (the astronomical epoch is 12 h off
on every one). Corpus: the `0x1E` low nibble agrees with the dataset
header's cell kind on all 1297 columns (`9` ↔ Text & Numeric, `1` ↔ Text,
`0`/`2`-`5` ↔ numeric cells). Whether a Date column was displayed with
or without the time of day is the `0x1F` sub-format, which is not decoded:
the hint is `datetime` either way, since the fraction is always stored.

**Sheet (layer) structure.** Books can hold multiple sheets (`Moke.opj`
`Book4` has three: `Sheet1`, `FitLinear1`, `FitLinearCurve1`). Each sheet is
opened by a layer-header block (payload `00 00 5e …`; **255-409 bytes
depending on the CPYA version** — 255 at 4.2656, 261, 341, 345, 361, 365
at 4.3380, 385, 393, 409 at 4.3778 — so its size is not a usable test; `_is_sheet_header`
keys on the `Pd` marker at `0xD0` alone. Byte 2 is `0x5E` for a worksheet
sheet, `0xDE` for a matrix sheet (§3.1.1), `0x1F`/`0x5F`/… for graph
layers) followed by sheet-level storage/format blocks, then that
sheet's own column-property list. Sheet name sits at layer-header payload
offset `0xD2`, format `… 50 64 <Name> 00` — the `50 64` ("Pd") 2-byte
prefix precedes every sheet name (`PdSheet1`, `PdFitLinear1`,
`PdFitLinearCurve1`); since auto-generated names like `FitLinear1` can't
have a user-typed `Pd` prefix, this is very likely a separate 2-byte field
(medium confidence — the field's own meaning is unpinned). Column-property
storage order is the sheet's *display* order, not necessarily A,B,C,… — map
by the short-name field (`0x12`), not position.

#### 4.1.1 Column ↔ dataset mapping rule (validated)

> For each worksheet window (book short name `B`), and each column-property
> block in the **primary sheet**, the short-name string `S` (offset `0x12`)
> identifies the dataset named `"<B>_<S>"`. The block's designation and its
> following label block (Long Name/Unit/Comment) attach to that dataset
> column.

Confirmed at scale on `XMCD.opj` (172 books): multi-char short names `EY`,
`c9`, `i0es`, `c13` join to real datasets `T106670001e_EY`/`_c9`/`_i0es`/
`_c13`. `windows.py::window_metadata` implements exactly this rule and
stops collecting once a repeated short name signals sheet 2+ has begun (see
§5 — full multi-sheet metadata is out of scope; only sheet-1 gets real
names/units).

### 4.2 `.opju` windows section

**Solved and shipping** (`windows_opju.py`). The CPYUA windows section is
*not* `.opj`'s CPY block stream — it's a separate tag/length framing this
module does not fully parse; what's pinned (validated end-to-end through
`read_origin_books`, across XAS/RockingCurve/UnpolPlots/"Fixed Lambdas SI" +
the `rosetta_*` specimens — **151/151 names, 130/130 units, 17/17
comments**):

**1. A 2-byte plot-designation marker per column**, reusing `.opj`'s own
marker-byte + display-code convention (§4.1 offsets `0x25`/`0x26`) inside
CPYUA's framing:

| marker | designation (record offset 17 decides) |
|--------|-------------|
| `21 51` | X |
| `21 61` | Y (or group / subject) |
| `30 61` | Y-error **or X-error** |
| `20 61` | label **or Z** |
| `21 41` | disregard |

The marker does not name the designation; the record's offset-17 code does
(`opju_marker_designations.py`, decode-plan item 72, 2026-11-15). A marker
whose record does not prove its code reads by the marker only when that is
unambiguous (X, Y, disregard); an unproven `30 61` / `20 61` keeps counting
its column but carries no designation. The marker bytes also occur in label
text (`20 61` = " a", `30 61` = "0a", `21 61` = "!a"), so a run read by
POSITION shifts every later column's label after one stray marker. Since
decode-plan item 73 (2026-11-15) a sheet is labelled from its own column
records BY NAME (offset 18, searched only inside the book's own window
span), and a positional reading a record of that span contradicts is
dropped; on 113 COM-checked files that left 0 wrong designations, long
names or units (`opju_record_meta.py`, `opju._bind_by_record`).

**These markers exist only for Text & Numeric columns (2026-11-15).** The
column record is the `.opj` column property block in CPYUA's sparse grammar;
expanded from its first chunk the fields sit at fixed offsets: `4` u16 id,
`17` designation code, `18..28` short name (11 chars + NUL; Origin cuts a
longer name there), `30` display format (0 numeric, 1 text, 3 date, 9 text &
numeric), `35` u16 associated column id, `37`/`38` flags. The bytes read
above as "markers" are offsets 37-38: bit `0x20` of 37 and bit `0x01` of 38
are set only for a text-capable format, `0x10` of 37 marks an error column,
and 38's high nibble is 5 for X, 4 for disregard, 6 otherwise. A Numeric
column (every book filled over COM / LabTalk) therefore writes `01 50` /
`01 60` / `10 60` and no `09` byte. Designation codes, from a COM matched
pair (same book, format 1 vs 9) and `wks.col.type` of `designations.opju` /
Altaxo `WksDifferentDiagramAssoc.opju`: **0 Y, 1 disregard, 2 Y-error, 3 X,
4 label, 5 Z, 6 X-error, 7 group, 8 subject** (LabTalk `wks.col.type` 1-9
in the order 1 2 3 4 5 6 7 8 9 -> codes 0 1 2 3 4 5 6 7 8; COM specimen books
with all nine, saved Numeric / Text&Numeric / mixed, 42 of 42 columns,
2026-11-15). The `21 41` = label / `20 61` + code 4 = Z / code 5 = X-error
reading the marker scan used until then was wrong: `21 41` is disregard,
code 4 label, 5 Z, and a real X-error column (code 6) carries `30 61`
(fixed, decode-plan item 72). Note a column whose LabTalk `format` is set to
9 by COM in Origin 2026b stores offset 30 = 14 with no `0x01` bit in 38 --
no T&N marker; the real corpus's T&N columns store 9. Readers:
`opju_column_fixed.py`, `opju_record_meta.py`, `opju_marker_designations.py`.

**2. A fixed-shape run of default column-format doubles follows every
marker**, then an OPTIONAL length-prefixed embedded blob
(`<len:u8><tag=0x01><bytes><NUL>`) holding that column's `ColumnInfo`/
`ImportFile` storage (present only for imported-file columns), then the
REAL label record in the **same** `<len:u8><tag:u8><text><NUL>` shape
(`len` counts tag+text+NUL). `text` splits on `\r\n` into
long_name/unit/comment (0-3 rows); a zero-length text means "no label"; a
bare long name with no `\r\n` at all is a valid single-row form. Examples
from the real corpus:

```
XAS.opju      @28536: 0c 0b "Energy\r\neV"                  (len=12, tag=0x0b)
XAS.opju      @29116: 1a 0b "Intensity\r\narb. units\r\nCo"  (multi-row + comment)
UnpolPlots    @214403+27: 03 02 "Q"                          (bare long-name, no \r\n)
rosetta_min   @2469:  0b 0a "Field\r\nOe"                    (original head-start find)
SBook (2books)@4795+27: 02 01 ""                             (empty text = no label)
```

The `tag` byte (observed 0x01/0x06/0x0a/0x0b/0x0c/0x0d/0x1a/0x43/0x62/…, no
discernible per-column scheme) is **not** meaningful for association — only
used to detect "is this a real label" vs. skip.

**3. Every column emits its own marker (+ optional label) record, in true
sheet column order (A, B, C, ...) — INCLUDING columns that never decode as
worksheet data** (e.g. `RockingCurve.opju`'s `NbAl` book: only column A
decodes via `opju_codec.scan_columns`, but the windows section still emits
markers for B and C). Association is therefore by **ordinal position**
within one book's *contiguous* marker run (mapped through standard A/B/C/…
lettering), not an internal short-name field — no such field was pinned for
CPYUA (`.opj` has one at property-block offset `0x12`; CPYUA's equivalent,
if it exists, was not found).

**4. Each book's own marker run is anchored** via one of:

- the embedded `ColumnInfo`/`ImportFile` path's filename, alnum-stripped
  and matched against the book's known short name (handles Origin dropping
  underscores when deriving a book short name from an imported filename,
  `bl11_YIGPy_032.dat` → book `bl11YIGPy032`); or
- a `<len=namelen+2> 00 00 <name>` window/book-header reference that
  appears even for books never imported from a file (e.g. `rosetta_*`
  specimens — `80 78 07 00 00 52 42 6f 6f 6b 91 0c` for `RBook`, where
  `07 = len("RBook") + 2`).

Positional guessing is **not** used to *detect* a label — every accepted
record matches the exact `<len><tag><text><NUL>` byte count PLUS a
character-class + known-internal-token filter (rejects embedded blob
fragments like a truncated `ResultsLog`/`OriginStorage` token). Association
across a book's columns *is* positional, but only after that book's
boundary is independently confirmed by anchor (a) or (b) — never by
scanning the whole file for ASCII runs. When no anchor is found, or the
marker run doesn't cover every column `scan_columns` actually decoded, the
book is left out of the metadata entirely (A/B/C fallback stays in force)
rather than guessed at.

**Corpus validation** (through the shipped `read_origin_books`, counting
only columns that decode as worksheet data):

| file | names | units | comments |
|------|-------|-------|----------|
| XAS | 6/6 | 6/6 | 3/3 |
| RockingCurve | 8/8 | 8/8 | 3/3 |
| UnpolPlots | 23/23 | 2/2 | 1/1 |
| "Fixed Lambdas SI" | 108/108 | 108/108 | 10/10 |
| rosetta_min/lname/2books | 2/2 each | 2/2 each | — |
| **total** | **151/151** | **130/130** | **17/17** |

`Hc2 data.opju` (16 MB, 80 books, 1390 columns) has no consolidated
`index.json` oracle but runs clean (no crash, no false positives) in
~2.3 s; only 9/1390 columns land a label there (expected — most of that
file's books are logger exports whose window section matches neither
anchor, so they correctly keep the A/B/C fallback).

---

## 5. Sheet hierarchy (`Book@N` pseudo-books)

Sheets other than a book's first-created one are recovered as separate
pseudo-books rather than a nested Book→Sheet tree. The dataset-naming
convention marks them: `"<Book>_<Col>@<N>"` (e.g. `Book4_A@3`).
`opj_books._group_named` (shared by numeric and text column grouping)
splits on `@` and renames the pseudo-book `"<Book>@<N>"`; `_build_book`
then gives it a display title `"<Book long name> (sheet N)"`.

**`.opj`: N is a sheet ID, not a position.** Origin numbers sheets as they
are created and never renumbers them. Public specimens show a single-sheet
book whose only sheet is id 3 (`Book1_A@3`, no bare `Book1_A` at all), a
two-sheet book with ids 6 and 7, and a 24-sheet book whose ids run 1-23
with gaps and whose first sheet in the window is id 20. Reading N as "the
Nth sheet of the window" gave those books another sheet's column names and
designations, or none.

The sheet sub-header carries no id that has been found. What binds a
dataset to its sheet is the **column object id** (`opj_sheets.py`):

- every column-property block has a u16 object id at `0x04` (§4.1), unique
  within its window (no duplicate among the 1297 blocks of the corpus);
- a dataset header names at `0x52` (u16) the object id of the column it is
  plotted against — a Y names its X, a Y-error its Y; 0 for none.

A dataset of sheet id N that names object id K puts id N on the sheet whose
property blocks include K. Corpus measurement: 1058 references resolve (20
more name no property block of their window, and are ignored); the
named column is a dataset of the same sheet id every time (one 11-character
name truncation aside); no sheet id resolves to two sheets; and on every
book whose ids are 1..n over n sheets the binding equals the position (56
of 56) — the one case independent oracles cover (Altaxo
`OneWorksheetWithTwoSheets`, LabPlot `Book2` / `MBook2`). On the 24-sheet
specimen it recovers a permutation no positional rule could.

Binding rules, in order, per window: **reference** (the sheet the id's
column references name, when they agree and no other id claims it);
**dense** (ids exactly 1..n on an n-sheet window: id k is sheet k);
**elimination** (one id and one sheet left). An id none of them binds is
imported **without** column names, units or designations and listed in the
diagnostics (`N sheet(s) imported without column names, units or
designations`) — never bound by position. Every bound sheet, not just the
first, now gets its long names, units, comments, designations and format
hints, so a `Book@N` pseudo-book has a real X column and real labels.

**A book that is down to one sheet is that book.** When every dataset of a
book carries the same id N and its window holds exactly one sheet (the
earlier sheets were deleted), the datasets are imported as `<Book>`, not as
a `<Book>@N` pseudo-book of a `<Book>` that does not exist
(`opj._sole_sheet_books`). That is also the name a graph curve record gives
the book (curves name the book without a sheet), so those graphs now find
their data. One public specimen has such a book; its values are unchanged.

What is not established: no oracle states a sheet id directly (the
evidence is the internal consistency above plus the three positional
oracles), and matrix sheets have no column reference at all (§3.1.1).

**`.opju` scope note (unchanged):** only the **primary sheet** gets real
names/units — the windows-section column-property list for sheet 2+ is not
consumed by `opju_window_metadata`, so its extra-sheet pseudo-books fall
back to the plain Origin short designation (A, B, C, …) for labels. Full
Book→Sheet nesting in the UI was a deliberate descope (frontend
pseudo-books read `"Book@N (sheet N)"`).

### 5.1 `.opju` loose datasets are not books (2026-11-15)

A `<Book>_<Col>[@N]` dataset whose `<Book>` is the name of **no window**
in the file is a *loose* dataset: Origin's own book list (COM
`WorksheetPages`, `doc -e W`) does not hold it. `opju_loose_books` drops
such groups from the book list (`metadata["origin_worksheet_fidelity"]
["loose_books_omitted"]` names them). Window names come from
`tree_opju.iter_opju_windows` and compare **case-insensitively**, as
Origin's do — window `CuSCH3vac` owns datasets `Cusch3vac_B` … `@5`
(renamed in case only) and its graphs plot them.

Sources seen (Origin 2026b COM, plot corpus + real corpus):

- **Stacked area / column / bar** write their cumulative sums to
  `CS_1` … `CS_n`; the graph plots the source sheet (`%Z` never names `CS`).
- **A deleted sheet** leaves its datasets under a new window-less name:
  sheet `Gone` (id 2) of `Del` becomes `DelA_A@2`; the live sheets keep
  `Del_A` / `Del_A@3`, so the sheet ids of the survivors are Origin's own
  dataset ids (`doc -e S`) and keep their `Del@3` key.
- `TableN`-style and `<Book>A` / `<Book>B` leftovers of renamed or
  deleted books.

Fail closed: nothing is dropped when the file has no window header, or when
every book is loose (graph-only projects: the loose data is all there is).
Real corpus (359 `.opju`): 111 books dropped in 22 files, **0** of them a
COM `WorksheetPages` book, **0** COM books vanished, **0** decoded curves
changed. 4 dropped datasets are plotted by Origin graphs whose curves the
figure decode does not bind (open item, `ORIGIN_PLOT_TYPE_PARITY_PLAN`
item 5).

---

## 6. Figures (graph windows)

### 6.1 `.opj` figures — Graph → Layer → Curve

`figures.py::extract_figures`. Graph windows live in the **same** block
stream as the worksheet datasets and windows (§2.1) — not a separate
section; `walk_blocks` already traverses them.

**Detecting a graph window:** a window-header block (`00 00 <Name> 00`,
shared detector with §4.1) is a *graph* header — as opposed to a worksheet
— when the immediately following block is a **layer-continuation block**
(head `00 00 1f 00`, ≥90 bytes holding the axis-range triples below).
Corpus counts: Moke 12, XRD 1, SuperlatticeFits 22, `SLD_DoubleY.otp` 1 (of
105 raw "Graph" token hits in Moke, only 12 are real window headers — the
rest are XML/notes references).

**Containment** (canonical layout, Moke `Graph3`, blocks 294–365):

```
GRAPH HEADER      "\0\0Graph3\0" + template token "LINE" + INI store
LAYER-CONT        axis ranges (X @15/23/31, Y @58/66/74)
obj hdr 0x23      "__LayerInfoStorage"
LAYER OBJECT      @${[0|5|_cart_object|...]} + AxesDlgSettings
axis tick-label text objects (×2, X and Y)
Y-axis TITLE      "%(?Y)" (auto)
X-axis TITLE      "%(?X)" (auto)
axis-config object (ticks/grid, __BCO2)
LEGEND            "\l(1) %(1)\r\n\l(2) %(2)\r\n\l(3) %(3)"
CURVE #1 (hdr 0x07 + 427-byte style + DataPlot record)
CURVE #2 …
```

**The 133-byte object header** is the universal graph-child-element
record. Byte at payload offset 2 is a type tag:

| type@2 | meaning | examples |
|-------:|---------|----------|
| `0x00` | text / axis-title / legend | `Text*`, `XB`,`XT`,`YL`,`YR`, `Legend`/`legend` |
| `0x06` | composite-layout axis-break sub-object | `OB`, `OL`, `OR`, `X1`, `X2` |
| `0x07` | curve / DataPlot | `_202`, `_232` |
| `0x22` | line/arrow annotation | `Line`, `Line1` |
| `0x23` | storage/config object | `__LayerInfoStorage`, `__BCO2` |
| `0x31` | filled region-shape object (decoded — see "Region-shape objects" below) | `Rect`, `Rect1`… |

Two further tag values are observed but uncharacterized (their objects are
skipped, never guessed): `0x21` (MnN_Diffusion_PNR, 23 instances) and
`0x10` (XMCD, 25 instances).

Object name is an ASCII run near offset ~64; two `float64`s at offsets 19
and 27 hold its position — axis-title objects carry it in **data
coordinates** (e.g. XRD `YL` @19=11.76, inside the log-Y range 0.5–1e8),
text annotations carry **normalized (0–1) layer coordinates** (XRD `Text2`
"Si (004)" @19=0.585). The data-vs-normalized selector flag is not located.

**Layer object** (`_cart_object`, a Cartesian coordinate system): a storage
block with `@${[0|<k>|<name>|<len>|<hash>]}` object-storage references
(name/payload-length/checksum) including `AxesDlgSettings` (axis-dialog
option bitfields — paired `{...},{...}` for two axes — but **not** the
numeric ranges) and `_Storage_Ebdded_pages_Data_` (embedded data-range
storage). **Double-Y = two overlaid `_cart_object` layers sharing the same
X range**, each with its own Y scale and curves — validated on
`SLD_DoubleY.otp` (two layer-continuation blocks, same X `(2950,3700,100)`,
Y `(-1.0,10.0,2.0)` vs. `(-0.5,2.5,0.5)`). Origin's general model allows N
free-positioned layers; double-Y and stacked panels are special cases.

**Multi-layer figure emission — solved 2026-07-04 (item 36).** A graph
window is one figure to Origin's user but `extract_figures` previously
emitted only its FIRST layer (the layer-continuation block immediately
after the window header), silently dropping every additional layer's own
axis range and curves. Fixed: every layer-continuation block found inside
a window's span (from its header to the next window header, of either
kind) now yields its own figure dict, with a new 1-based `"layer"` key;
`"name"` repeats the window name across all its layers.

*Layer-record repetition — three head-byte values, not one.* The
layer-continuation block's 3rd payload byte is normally `0x1f` — every
window's first layer, AND every subsequent **overlaid** layer (a double-Y
graph's 2nd Y-axis on the *same* panel: validated on Moke's `Graph7`, both
layers `0x1f`, and independently on `SLD_DoubleY.otp`'s double-Y template,
also both `0x1f`). A second, much rarer value, `0x17`, marks a subsequent
**stacked/tiled-panel** layer (Origin's "N Panels" layout — a structurally
different multi-layer mechanism, a separate panel rather than an overlay
on the same axes) — isolated on Moke's `Graph4`: layer 1 head `0x1f`
`(0.9, 3.1, -50, 3000)`, layer 2 head `0x17` `(0.9, 3.1, 400, 1500)`, the
2nd layer's Y range matching the oracle exactly. A corpus-wide grep across
every local `.opj` (Moke, XRD, SuperlatticeFits, PNR, hc2convert, XMCD,
MnN_Diffusion_PNR) finds `0x17` nowhere except those 2 exact occurrences
(`Graph4` and its copy inside the composite `Graph10`) — never outside a
graph window's own span.

A THIRD value, `0x5f` (= `0x1f | 0x40`), marks **every** layer of an
Origin "Merge Graph Windows" result (decode-plan item 40, isolated
2026-07-09 on `PNR.opj`) — unlike `0x17`, which only ever appears as a
*subsequent* layer, `0x5f` appears as the FIRST post-header block too, so
before this was recognized the window-vs-worksheet gate in
`extract_figures` rejected these windows outright (their first
post-header block didn't look like a layer at all) and they produced
**zero** figures — the real-corpus gap behind `Graph30`-`Graph33`/
`PNRDWMerge`/`PNRmerge_Jan16` (6 graph windows, invisible end to end).
Confirmed genuine (not axis-shaped noise) two ways: the decoded axis
ranges are physically sane reflectivity ranges (Q 0-0.15/0.18, log R
1e-7/1e-10 to 2/10) and tile into a non-overlapping page-frame grid
(`opj_layer_frame`'s existing plausibility gate), AND the independent
`extract_curves` anchor scan resolves every merged layer's curves against
REAL, currently-imported books (e.g. `PNRDWMerge`'s 48 curves all bind to
`DW*` books; `Graph31`'s 18 curves all bind to `Book35`/`Book36`/
`Book37`) — not synthetic garbage. `_LAYER_HEAD_BYTES` now accepts
`{0x1f, 0x17, 0x5f}`; all three decode identically otherwise (same
axis-triple/hint/Y-scale-flag offsets). A merge window's `source_hint`
(the layer-continuation payload's cstring at offset 208) is NOT
meaningful — every merge window in the corpus reads the same stray `"Pd"`
(see §6.3's per-curve/source-hint gap note below), consistent with a
merge having no single "source book" of its own; the per-curve book
binding (§6.1.1) is what actually resolves each merged panel. `figures.py`'s
`_is_layer_block` accepts exactly `{0x1f, 0x17, 0x5f}` and nothing else —
a window's first layer is always one of these three (used to distinguish
a graph header from a worksheet header in the first place), so this
widening cannot affect that detection.

*Curve/text/annotation attribution — positional, validated exactly.*
Layer records and curve anchors are sequential within a window's block
span, so every curve anchor (§6.1.1), 133-byte curve-count object, and
annotation text between one layer-continuation block and the next belongs
to that layer; `n_curves`/`annotations` are scoped the same way. Validated
on Moke's three multi-layer windows, both layer count and the *exact*
per-layer `(book, column)` curve sets against `ground_truth/Moke/
index.json`:

| graph | layers | curves/layer | note |
|-------|-------:|--------------|------|
| `Graph4` | 2 | 2, 2 | stacked panels (`0x1f`, `0x17`) |
| `Graph7` | 2 | 3, 3 | double-Y overlay (`0x1f`, `0x1f`) |
| `Graph10` | 4 | 3, 3, 2, 2 | composite — literally `Graph7`'s 2 layers then `Graph4`'s 2, both source graphs' curves reproduced with no cross-layer bleed |

No fallback was needed — positional attribution matched the oracle
exactly once the `0x17` head byte was recognized as a real layer boundary
(the earlier failure was a layer-*detection* gap, not an attribution
failure); had it not matched, the documented fallback is to attach the
whole window's curves to layer 1 only, same as the pre-item-36 behavior,
rather than guess. Single-layer windows are unaffected — they still yield
exactly one figure dict, now carrying `"layer": 1`, byte-identical to the
pre-split decode otherwise. `.opju`'s `extract_figures_opju` (§6.2) already
emitted one dict per layer (its container has no window-grouping to
recover in the first place — see §6.2); it now also carries `"layer": 1`
as a constant on every dict, for shape parity with `.opj`, not a decoded
per-window index.

**Axis range — validated.** The layer-continuation block stores each axis
as a `float64 (from, to, step)` triple at fixed offsets:

| axis | from | to | step |
|------|-----:|---:|-----:|
| X | @15 | @23 | @31 |
| Y | @58 | @66 | @74 |

Validated across 4 files / 37 graphs (Moke 12, XRD 1, SuperlatticeFits 22,
OTP 1+1 layers) without a single misparse:

| graph | X (from,to,step) | Y (from,to,step) | physics check |
|-------|-------------------|--------------------|----------------|
| Moke `Graph3` | (-7000, 7000, 2000) | (-1.25, 1.25, 0.5) | field-symmetric MOKE loop ✓ |
| XRD `Graph1` | (18, 100, 5) | (0.5, 1e8, 1.0) | 2θ range ✓, log intensity ✓ |
| SuperlatticeFits g1 | (0.03, 0.5, 0.1) | (0, 1.25, 1.0) | Q range (Å⁻¹) ✓ |
| SLD_DoubleY.otp | (2950, 3700, 100) | (-1, 10, 2) | template defaults |

**Y-scale type (lin/log) — solved 2026-07-04, exact.** The candidate flag
bytes tried right after each step (X @43, Y @86) never worked (value `0x08`
occurs for both log and linear across all 22 SuperlatticeFits graphs). The
real flag is 2 bytes at **payload offset 98/99**: `01 00` = linear, `08 01`
= log10 (`figures.py`'s `_y_scale_flag`). Isolated by byte-diffing XRD's
single log-Y `Graph1` layer-continuation block against all 15 recovered
linear-Y layers in `Moke.opj` — identical at every byte except 98/99 and a
second candidate at 189 that a wider scan ruled out as noise (mixed values
for both scale types). Validated against the *entire* `.opj` corpus (PNR,
MnN_Diffusion_PNR, XMCD, hc2convert, SuperlatticeFits, Moke, XRD): 111 log +
236 linear layers, **only these two byte values ever occur** — no third
state, no exceptions. Several instances are flag-log but
heuristic-linear (reflectivity R(Q) curves zoomed to a sub-decade log
range, e.g. Y=(0.977, 1.292), or Y=(3.29e-6, 2.09e-3) spanning under 3
decades) — cases the old heuristic got wrong that the flag resolves
correctly; `_y_scale_flag` is tried first and the decade heuristic is only
a fallback for the (so far unseen) unrecognized-byte-pair case. Same two
byte values, independently discovered via `.opju`'s real-corpus form (see
§6.2) — strong cross-container corroboration this is a real, dedicated
field rather than coincidence.

**X-scale type — still heuristic only in `.opj`.** No isolated X flag was
found anywhere near the layer-continuation block during this pass (the
search that found Y's flag did not surface an analogous one for X); an axis
reads as **log10** when `from > 0` and `to/from ≳ 10^3` with an integer
`step` (decade ticks) — correctly flags XRD intensity, SuperlatticeFits
reflectivity R(Q), and leaves MOKE/2θ linear. *(Note: `.opju` grew an EXACT
X flag on 2026-07-06 — §6.2, `_real_x_log_flag`, the same `01`/`08 01` byte
values as this container's Y flag — but the `.opj` corpus is all-linear in
X and the trial Origin cannot write `.opj` (a `.opj` save silently becomes
`.opju`, attempted 2026-07-06), so no oracle exists to isolate an `.opj`
twin from constants; X stays a documented `.opj` gap.)* Confidence: range
HIGH, Y-scale HIGH (exact), X-scale MEDIUM (heuristic).

**Axis titles.** `type=0x00` objects named `XB`/`XT`/`YL`/`YR`. **Auto:**
`%(?X)`/`%(?Y)` — Origin builds the title from the plotted column's
long-name + units at render time (ties figure rendering to the
windows-section name recovery, §4.1). **Literal:** recovered verbatim,
e.g. `Intensity (arb. units)`, `2\g(q \(40))degrees)` → "2θ (°)". Origin
text escapes (public OriginLab syntax, cited as fact, not GPL source):

| escape | meaning |
|--------|---------|
| `\+(...)` | superscript |
| `\-(...)` | subscript |
| `\g(...)` | Greek/Symbol font (`\g(q)` = θ) |
| `\b(...)`, `\i(...)`, `\u(...)` | bold / italic / underline |
| `\f:Name(...)` | font |
| `\c<n>(...)` | numbered colour |
| `\(NN)` | character by decimal code (ANSI/Latin-1, e.g. `\(197)` = Å) |
| `\(xHHHH)` | character by hex code — Origin's Unicode escape (`.opj` Save-As form, e.g. `\(x2225)` = ∥) |
| `%(?X)`, `%(?Y)`, `%(?Z)` | auto axis title from the X/Y/Z dataset |
| `%(n)`, `%(layer.plot)` | auto legend text for a curve |
| `\l(n)`, `\l(layer.plot)` | legend line/symbol sample for a curve |

Decoded by `origin_richtext.clean_richtext` (2026-07-05, extended
2026-07-09) — a small recursive-descent renderer, not a regex table, so
nested runs resolve inside-out (`\g(\i(m))` → italic-of-nothing "m" →
Greek-mapped "μ", seen live in `Hc2 data.opju`'s
`\g(\i(m))\-(0)\i(H) (T)` x-title). Styling escapes (`\b`/`\i`/`\u`/
`\f:`/`\c<n>`) drop the formatting and keep the inner text — canvas
`fillText` can't style a substring, and content matters more than
markup. **Any run whose control code isn't recognized degrades the same
way** (keep the inner text, drop the wrapper) rather than raising or
leaking the raw escape — confirmed live on `MnN_Diffusion_PNR.opj`'s
`\ad(A)` (an undocumented 2-letter control, meaning not identified; degrades
to bare "A", matching the plain-"A" spelling used elsewhere in the same
project for the same unit — see the authoring-inconsistency note below).

Column Long Name / Unit / Comment (§4) and a book's own display title are
the *same* LabTalk label syntax as an axis title — Origin lets a user type
these escapes into a worksheet's column properties exactly as freely as
into a graph's axis title. Both containers decode them through this one
`clean_richtext` call, at `opj.py`'s `_build_book`/`_label_for`/
`_book_long_name`/`_inventory` (shared verbatim by `.opju` — the single
chokepoint feeds `.labels`, `.units`, `x_unit`/`x_column_unit`,
`x_column_long`, `origin_book_long`, and `column_comments`, i.e. every
frontend axis-label/legend/worksheet/Inspector consumer). Confirmed live:
`MnN_Diffusion_PNR.opj`'s "Nuclear SLD" books carry a column Unit of
`10\+(-6) A\+(-2)` — before 2026-07-09 this leaked the raw escape straight
into the frontend's `${label} (${unit})` axis/legend text composition
(`uplotOpts.ts`, `PlotLegend.tsx`, `clipboard.ts`) whenever a graph's own
axis title was blank (Origin's "Auto" title, which falls back to the
bound column's Long Name + Unit) — the likely source of the "raw escape
codes in the axis label" bug report that prompted this fix.

**Authoring inconsistency, not a decode bug:** the same
`MnN_Diffusion_PNR.opj` project spells "Å⁻¹" three different ways across
sibling books/columns for the identical physical unit — a literal ASCII
`A` (byte-hex confirmed: `0x41`, not `0xC5`) in most Nuclear-SLD units,
the proper `\(197)` char-code escape in a few, and plain unescaped text
(`"A-1"`, no backslash at all) in a couple of `Q`-column units. This is
the source file's own inconsistent hand-typing (or copy/paste drift)
across duplicated graphs, not a container/decode issue — the byte-level
evidence rules out a mis-decoded high-byte character (see git history for
the hex dump). Per the "samples are not standards" / "don't guess a
heuristic Graph25 already rejected" precedent, this is decoded faithfully
(whatever the project actually stored) and not "corrected" to Å.

**Legend.** A `type=0x00` object named `Legend`; one line per curve, e.g.
`\l(1) %(1)\r\n\l(2) %(2)\r\n\l(3) %(3)` (single-layer) or
`\l(1.1) %(1.1)  \l(2.1) %(2.1)  \l(2.2) %(2.2)` (multi-layer, `layer.plot`
indexing — the authoritative curve enumeration and the cleanest way to
count curves per layer). Entries can be hand-edited to literal text
(overriding the `%(n)` auto text) — seen as XRD sample-temperature labels.

**Composite (multi-layer) legends — decoded 2026-07-11 (decode-plan item
41).** Every multi-layer window in the corpus that captions several
layers' curves does it with ONE legend object that is (a) named lowercase
`legend` (20 instances across PNR/Moke/MnN_Diffusion_PNR/SLD_DoubleY.otp —
the exact-match `Legend` routing silently dropped them all) and (b)
written in the dotted `\l(layer.plot)` form. Both are now decoded: the
object-name match is case-insensitive, and `extract_figures` runs a
window-level pass (`figure_text.distribute_legend_layers`) that groups
dotted entries per layer, re-indexes same-layer auto templates to the
target layer's own curve ordinals (`%(2.1)` → `%(1)`, so the existing
per-figure `%(n)` resolver applies unchanged), and fills each layer dict's
empty `legend_labels` — never overwriting a plain-parsed one. Validated on
PNR.opj `Graph1` (layer 1 `["%(1)"]`, layer 2 `["%(1)".."%(4)"]`) and
Moke's `Graph4`/`Graph7`/`Graph10` (incl. hand-edited dotted entries,
"As-deposited"/"525"). Corpus impact: 49 figures gained legend labels, 19
gained a legend position (the lowercase objects' header fractions now
route to `legend_pos`); zero other field changes corpus-wide.

Two of those newly-decoded legend positions (Moke's stacked-panel `Graph4`
L1 and its `Graph10` L3 copy) exposed an **attach-unit mode**: the COM
oracle reports their `Legend.x1/y1` in LAYER FRACTIONS (x from the left, y
from the top), not data coords — the decoded data-coord point maps back to
the oracle fraction to 4-5 significant figures on both instances, i.e. the
same visual position in a different unit. The oracle comparison test
accepts either interpretation (`test_realdata_legend_positions_match_com_oracle`,
now 55 exact / 0 wrong / 0 missed).

**Legend title (`legend_title`) — decode #52, 2026-07-16.** An Origin legend
object may carry a **title**: a line in the Legend object's OWN text that has
no `\l(n)` swatch marker, which Origin draws as a bold header above the
per-curve entries. `_parse_legend_labels` keeps only the swatch lines, so a
title line would otherwise be dropped; `figure_text._parse_legend_title` routes
the Legend object's non-swatch line(s) to a new `legend_title` field (multi-line
PRESERVED — the corpus has no internal-title instance to decide first-line vs
all, so the least-lossy choice is kept; `%(...)` auto-template lines are entry
codes, excluded).

Two deliberate scope decisions, both evidence-driven:

- **`.opju` only.** The `.opju` legend bucket is filled from VALIDATED framed
  text runs (NUL-terminated, strict UTF-8) owned by a `Legend` header. The
  `.opj` bucket is filled by a HEURISTIC printable scan (`_texts_in`) that
  admits non-swatch noise a title parse cannot separate from a real header — a
  full-corpus sweep surfaced exactly two such `.opj` false positives:
  `hc2convert.opj` Graph33 → `146="differentiate"` (a results-log operation
  record) and `XMCD.opj` Graph17 → `3vl:` (binary junk), both alongside genuine
  `\l(n)` entries. So `.opj` ships `legend_title == ""` (an honest gap, Graph25
  precedent); `.opju` emits the title, where the same sweep found zero false
  positives.

- **A neighbouring `Text` object is NOT a legend title.** The owner-reported
  anchor — `RockingCurve.opju`'s `NbAuRocking`, whose Origin render shows a
  bold "Nb/Au" atop the legend — was VERIFIED at the byte level: that "Nb/Au"
  is a SEPARATE `Text` object (bucket=annotations, its own decoded position
  above the legend box), NOT a line inside the `Legend` object (which holds
  only its two `\l(n)` swatch entries). Sibling `Graph1`/`Graph2` carry the
  same "Nb"/"Nb/Al" label object with NO legend at all — confirming these are
  floating sample-name annotations, not legend titles. So the structural decode
  keeps "Nb/Au" as a positioned `annotation_marks` entry and `legend_title`
  stays `""`. Attaching a nearby Text to the legend by proximity would be an
  unproven guess AND would move the text off its true position; the "renders as
  the legend title" outcome is instead achieved on the render side (faithful
  positioning + the static legend), not by reclassification. Corpus sweep of
  the `legend_title` change: 618 figures, 0 titles recovered (no proven
  internal title anywhere), **0 annotation-mark deltas, 0 legend-label deltas**
  vs base — a purely additive, precise change.

**What `%(n)` resolves to — column Comment first.** Origin's auto legend
text for a curve substitutes the bound Y column's **Comment** when one is
set, falling back to the Long Name: PNR.opj `Graph1`'s rendered legend
(live-COM PNG oracle) reads "Nuclear SLD" / "700 mT" / "1.5 mT from
700mT" — all column Comments (`\A149` in the windows-section series
records; the Long Names are `rho`/`rhoM`). The frontend resolver follows
the same chain (comment → long name → short name).

**Region-shape objects (`Rect*`) — decoded 2026-07-11 (decode-plan item
41).** A filled rectangle dropped on a layer (the corpus uses them as
film-stack region bands — PNR.opj `Graph1`'s SiO2/Pt/YIG/Py/Ru/Air
vertical bands): a 133-byte object header with type tag **`0x31`** and
name `Rect`/`RectN`, followed by a **130-byte body** and a 1-byte
terminator. Body layout (`opj_shapes.py`):

| offset | field |
|-------:|-------|
| 7 | fill colour low byte (mirrors the u32 at 66 for palette fills) |
| 10 (f64) | left edge, layer-frame fraction (== header fraction @19) |
| 18 (f64) | top edge fraction, measured from the frame TOP |
| 26 (f64) | width fraction |
| 34 (f64) | height fraction |
| 66 (u32) | fill **ocolor**: high byte `0x00` = 0-based classic-palette index (same disk convention as curve colours), `0x01` = direct COLORREF `0x01BBGGRR` |

Corpus evidence: 329 instances across 4 files (PNR 156, SuperlatticeFits
151, MnN_Diffusion_PNR 16, SLD_DoubleY.otp 6) — every one named `Rect*`,
every body exactly 130 bytes, every fraction quad plausible; the width
fraction reproduces the header's page-unit box width / frame width exactly
(Graph1 `Rect5`: 207/4913 = 0.04213 = the offset-26 double). Fills
validated 6/6 against the live-Origin PNG oracle on `Graph1` (Ru=1 red,
Air/SiO2=0x12 light gray, Py=0x0b olive, YIG=3 blue, Pt=0x0e orange,
0-based); 29 corpus instances are direct-COLORREF (e.g. `0x012DAFE6` →
#E6AF2D). Shipped per layer as `region_shades: [{x1,x2,y1,y2,fill}]` in
data coordinates (`frac_to_data`, log axes in log10 space). **Honest
gaps:** no fill-transparency field could be isolated (all instances in any
one graph share whatever it is; no body byte reads like an alpha across
files) — render opacity is a documented frontend presentation choice; the
rare non-zero bytes at body offsets 49-65 (6 instances) and the 3-value
u16 at 114-115 are uncharacterized; no `Circle*`/other shape name exists
anywhere in the corpus, and no real `.opju` carries shape objects at all
(only the `SLDdouble.otpu` template twin) — the CPYUA framing of this
record is therefore not decoded (no real-corpus instance to validate
against).

**Curves (DataPlots).** A `type=0x07` object (auto-named `_NNN`) + a
427-byte style block + one or more **DataPlot records** ("X-blocks"),
recognizable by an 8-byte prefix + length field:

```
58 00 00 00  98 03 40 b3   af 02 00 00  06 00 00 00
af 02 00 00  03 00 00 00   ...
```

`0x58` marker byte, constant magic `0xB3400398`, then `<u32 bodyLen>`
(confirmed `size - bodyLen == 89` on every DataPlot across the corpus — so
the record is an **89-byte header + variable body**), a small enum
(6 in all curves seen — plot-type/style?), a repeated `bodyLen`, another
small enum (3 or 6 — color/axis?). This first `type=0x07` + style +
DataPlot pair is a **fixed template**, always exactly 2 per layer
regardless of the real curve count (confirmed: Moke's `Graph2`/`Graph8`/
`Graph9`, 1 real curve each, and `Graph3`, 3 real curves, all show exactly
2) — its DataPlot body carries no column selector (no ASCII, no plain
indices found) and its purpose is not otherwise characterized here. The
**real, per-plotted-curve selector lives in a separate record** — see
§6.1.1, solved 2026-07-04.

**How a curve references its dataset — what IS known:** workbook binding
is at the **layer level**, by display short-name (the layer-continuation
block names its source book once, e.g. Moke `Pd1` @~offset 208, XRD `Pd`)
— *not* the internal `BookN`; resolving `Pd1 → Book4/Book5` needs the book
short-name ↔ internal-name map from §4.1. Curve count/identity is
authoritative from the legend `\l()` list + the count of `type=0x07`
objects (`figures.py`'s `n_curves`, unchanged by §6.1.1). *Which* columns
of the book are X/Y **is now decoded exactly** — see §6.1.1.

#### 6.1.1 Curve→column binding (item 11, `.opj`, solved 2026-07-04)

`opj_curves.py`, wired into `figures.extract_figures`'s `"curves"` field
(same `{"book", "x", "y"}` shape as `.opju`'s §6.2.1). Long presumed
*permanently* undecoded (the DataPlot body genuinely carries no selector,
per §6.1 above) — solved by looking one level up from the DataPlot, at a
previously un-investigated record immediately in front of it:

```
01 00 00 00  <id:u16 LE>  00 01 00 00  00 00 a1 00  ...
```

The first 6 bytes are the whole story: a fixed `01 00 00 00` marker, then a
little-endian `u16` that is the plotted column's own **global, project-wide,
monotonically-assigned serial id** — the same id independently stamped in
that column's own workbook-storage block (§4.1), at the identical offset
(4, u16 LE). **Book and column resolve together via this one id — there is
no separate book selector to find**, since ids are assigned once per column
across the whole project, never restarted per book.

**Detecting a real curve anchor** is content-based, not size-based: the
record's overall size is a per-file/build constant (519 B in `Moke.opj`,
515 B in `XRD.opj`) that carries no meaning, so the detector instead
requires the `01 00 00 00` marker to be *immediately followed* by a block
opening with the DataPlot magic itself (`58 00 00 00 98 03 40 b3`, the exact
bytes documented above) — this pairing is what a real curve looks like, and
nothing else in a graph window matches both halves at once.

**How this was found (the designed experiment).** Moke's `Graph8` and
`Graph9` both plot `[Book4]Sheet1!B` and have byte-identical block-size
sequences end to end. Diffing them block-by-block isolates pure *noise*:
every difference was a per-graph object/window creation-order serial
counter (a small, per-window-pair constant offset, e.g. always +7 between
these two windows — the same "creation-order counter, confirmed unrelated
to column choice" profile item 35 already documented for `.opju`'s `flag`
byte) or the window's own creation index (off by exactly 1 between
adjacent windows). Diffing `Graph8` against `Graph2` (same book, different
column `O`, same block-size alignment) with the same method isolates
exactly one block that is IDENTICAL between `Graph8`/`Graph9` (the noise
pair) but DIFFERENT between `Graph8`/`Graph2` (the signal pair): the
519-byte curve-anchor block. Its first differing byte looked, at first,
like a per-book column ordinal — Book2's `D`/`H`/`L` curves read 12/16/20
(exactly `letter_position + 8`) and Book3's `B`/`C`/`D`/`E` read 26/27/28/29
(exactly `letter_position + 24`) — but Book4 broke that model outright:
`B`=31, `H`=94, `O`=93, `M`=53, `N`=92, and no additive constant (letter
position or creation-order position) fits all five. The values were still
**unique per (book, column) pair** across all 15 pairs tested (8
independently-authored graphs, including `Graph7`/`Graph10` which each mix
`Book4` and `Book5` curves in one window) — exactly the profile of a real
per-column identifier, just not one derivable from position within its own
book. Cross-checking the same 16-bit value against each column's own
≥500-byte storage block in the windows section (located independently, via
that column's `"<Book>_<Col>\0"` dataset-name string — nothing to do with
any graph) found it verbatim at the identical relative offset — 5-for-5 on
the first pass, then every one of the 45 validated curves below.

**X is a structural inference**, exactly mirroring `.opju`'s §6.2.1: no
oracle (Moke's or XRD's `index.json`) records which column is plotted as X,
only the axis *range* — so `x` is inferred as the book's own designated-X
column (primary sheet, `windows.py`'s designation enum value `3`), falling
back to the sheet's first column when none is explicitly marked. This is
**not verified against any oracle**, here or in `.opju` — a documented
structural assumption, not a decoded value.

**Validation (2026-07-04, both required oracle files):**

| file | oracle refs | correct | wrong | recall | unreachable (why) |
|------|------------:|--------:|------:|-------:|--------------------|
| `Moke.opj` | 46 | 39 | **0** | 84.8% | `FitLine`/`Residual` (7 refs) — the FitLinear analysis's own auto-generated report graphs have no `00 00 <Name> 00` window header anywhere in the block stream (confirmed by an exhaustive string search); they live in the FitLinear analysis's own embedded storage |
| `XRD.opj` | 24 | 6 | **0** | 25.0% | 18 `sparkline*` refs — a structurally different feature (per-COLUMN inline mini-plots embedded in the worksheet, not separate Graph windows; no header, and a whole-file scan for the curve-anchor pattern finds exactly 6 hits total in the entire file, all inside `Graph1`) |
| **aggregate** | **70** | **45** | **0** | **64.3%** | two structurally distinct, out-of-scope window kinds, not undecoded curves |

Precision is **100%** on every reachable curve — every graph a
`00 00 <Name> 00` window header can locate at all decodes exactly, including
multi-curve (`Graph3`: 3 curves, Book2 `D`/`H`/`L`), multi-layer
(`Graph4`/`Graph10`: 2-4 layers), and cross-book-in-one-window
(`Graph7`/`Graph10`: `Book5` + `Book4` curves in the same window; XRD
`Graph1`: 6 curves across 6 different books) cases. The 25-ref shortfall is
entirely accounted for by two window kinds this decoder cannot see at all
(not curves it saw and mis-decoded) — a recall gap with a known, structural
cause, not an open decoding question. Precision/recall reproducible via
`tools/origin_trial/score_curve_bindings_opj.py` (a standalone rescorer,
sibling to `.opju`'s `score_curve_bindings.py`) and asserted by
`tests/test_io_origin_figures_opj_curves.py`.

**A pre-existing, unrelated bug surfaced along the way, not fixed here.**
`windows.window_metadata`'s column-block detector
(`windows._is_column_block`) requires `payload[0x06] == 0x0B`, which most of
`Moke.opj`'s `Book4`/`Book1` Sheet1 columns fail (they carry `0x09` there
instead — only a handful, e.g. `Book4`'s `H`, carry `0x0B`). Because so few
of Book4's real primary-sheet columns are ever "seen", the "sheet 2
restarted" guard that stops `window_metadata` from overwriting primary-sheet
data with a later sheet's never triggers for Book4 — so when its
`FitLinear1` report sheet's columns (which DO pass, since their header byte
is `0x0B`) come along, they get committed as if they were still primary-sheet
data, silently mislabeling `Book4`'s `A`-`G` designations/long-names with
`FitLinear1`'s instead. This is orthogonal to the id-based curve/column
decode above (`opj_curves.py` uses its own, more permissive column detector
and never calls into `windows.py`) and out of scope for item 11 — recorded
here as a discovered side-finding per the "surface it, fix deliberately,
never silently" porting principle, not patched in this pass.

**Annotations.** Text (`type=0x00`, `Text`/`Text1`/`Text2` — e.g. XRD Bragg
peak labels `Si (004)`, `MnN (004)`) and line (`type=0x22`, e.g. XRD
vertical peak-position markers) objects; a 133-byte header (position
@19/@27) + format block + content. Axis grid/tick config (`__BCO2`, the
873/546-byte blocks) is unmapped (low import value).

**Axis tick numbers (F-1066, 2026-12-13).** The tail of every graph layer holds twelve plain 519-byte axis
records (byte 6 = `0x0B`): X then Y, per axis two side-flag records and the axis record, the same
layout an `.opju` packs as runs (F-883). Byte 38 of a side record (records 2, 4 for X, 8, 10 for Y;
`f7 ff` at 15) is that side's "show numbers" flag: `0x40` / `0x80` shown, 0 hidden. An axis with both
sides 0 is `layer.x|y.showLabels` = 0 and the figure says `tick_labels_hidden`. 284 layers read
back by COM: every call equals Origin's.

**Axis tick marks (F-1067, 2026-12-14).** The axis record after an axis' first side record (record 3 for X,
9 for Y of the twelve) holds the tick style in the high nibble of byte 37, Origin's own `layer.x|y.ticks` bit field:
1 major IN, 2 major OUT, 4 minor IN, 8 minor OUT (default 10). Corpus values 10, 5, 1, 0; byte 37 >> 4 equals the
COM read-back on all 898 axes of 449 layers. Byte 37 of the record after the SECOND side record (5 for X, 11 for Y)
is the top / right side's own style (0 or 80 in the corpus; not read, the app draws no opposite ticks of an imported
figure). The `.opju` container packs the same records; not yet read there.

#### 6.1.x Plot type, window kind, and unrecovered graph windows (2026-11-13)

* **Plot type — curve anchor u8 @76** (`opj_curves._PLOT_TYPES`). Origin's
  plot-type id: `200` line, `201` scatter, `202` line+symbol (the existing
  line/marker style), `203` **column** (vertical bars), `215` **bar**
  (horizontal bars), `219` **histogram**. The three new ids are decoded as
  `plotType` on the curve; the oracle is LabPlot's `ProjectImportTest`
  (`testOriginBarPlot`: `bar-column.opj` Graph1 vertical, Graph2
  horizontal; `testOriginHistogram`), checked at run time by the realdata
  test `test_bar_column_and_histogram_plot_types_match_labplot`. Other ids
  seen in the corpus (206, 231, 242) are left undecoded. On restore,
  column and bar draw as XY bars from zero at each X (`SeriesStyle.bars`,
  screen and export). A bar (215) turns the plot on its side as Origin
  draws it — X up the left axis, values along the bottom (`bars:
  "horizontal"`: uPlot scale orientation on screen, `lib/uplotOrient.ts`;
  a transposing Axes proxy on export, `calc/figure_orient.py`, with a
  secondary Y along the top). Overlays turn with the plot: reference lines
  (and off-scale markers, arrows turned), region shades, annotations, error
  bars/spans and colour-mapped series land where the turned plot shows their
  values, on screen (`orientPlugins`: an upright view for each draw hook)
  and on export (the proxy swaps spans, patches, annotations and blended
  text). The cursor readout is unchanged (it reads the data index). Tools
  that read raw pointer positions — pan, region/select, measure, stats,
  integrate, FWHM, gadgets, wheel zoom — and dragging lines, labels or
  shapes are off on a turned plot; the toolbar shows why and the apply says
  so. A histogram opens in Stat Stage's histogram mode.
* **Window kind — window header u8 @0x42** (`opj_graph_windows`). Public
  corpus (49 unique `.opj`): `2` on all 77 worksheet / matrix / notes
  windows, `0` or `6` on all 43 recovered graph windows; @0x32 separates
  the same way but is not used. No oracle names the field — it is the
  corpus distribution, with both groups as controls.
* **Unrecovered graph windows are named, never decoded.** A window whose
  kind is not `2` and whose first block is neither a recognised layer
  (`00 00 <0x1f|0x17|0x5f> 00`) nor a sheet head (`0x5e`/`0xde`/`0x7e`) is
  reported in the fidelity manifest the same way as `.opju` graph pages
  (`unrecovered_graph_count`, `unrecovered_graphs` by `page_name`, omission
  `graphs_not_recovered` replacing `no_graph_records`). In the
  public corpus exactly one such window exists: `3dband-origin.opj`'s
  `Graph2` (first block head `0x47`). Every other `.opj` without a graph
  row has no graph window at all (worksheet/matrix-only projects).

### 6.2 `.opju` figures

**Graph pages present but not recovered (2026-11-14, `opju_graph_pages`).**
A page that owns no columns in the column-id table and whose span holds a
`_cart_object` record is a graph page. Of the 980 pages the figure decoder
recovers, 979 carry it (the exception, a layout page, is therefore never
reported); worksheet/matrix-only projects (the Altaxo and synthetic
fixtures) carry none. Over the 274 public `.opju` files: 158 have ≥ 1
recovered graph; 319 further graph pages in 119 files are not recovered
(281 named `Graph<N>`, none an imported workbook) — 293 of them with
Origin's saved PNG attributable under the item-51 rule (exactly one valid
PNG in the page's span); in 17 more files graph objects exist but no page
isolates them (`graph_content_unattributed`); 32 files hold no graph
content at all. These are reported in `origin_fidelity`
(`graphs_not_recovered`, `unrecovered_graph_count`, `unrecovered_graphs`
with the saved image), never decoded: their layer records use forms the
axis decoder does not read (e.g. no `03 00 00 1f` anchor in a bar chart),
and curve binding is unchanged.

**Solved and shipping** (`figures_opju.py::extract_figures_opju`). CPYUA
stores a graph layer's axis descriptor as a self-contained record, found by
scanning for the 4-byte marker `03 00 00 1f` (validated: opens every axis
record tested — controlled specimens *and* real corpus files, across both
CPYUA builds seen, `4.3380` and `4.3811`). **Two record forms exist, both
decoded:**

#### Specimen form (default-dialog graphs, item 14)

After the marker: X `(from, to)`, a step field, a fixed 8-byte marker
`81 04 06 00 00 01 c3 66`, then Y `(from, to)` + step. Values are a 2-byte
tag + 8-byte LE float64 literal, a bare literal, or a 2-byte tag + 1-3
significant bytes (the double's big-endian top-N bytes, stored reversed);
an exactly-zero `from` is elided entirely. The tag byte itself was never
cracked, so every admissible split of a value span is tried and accepted
only when exactly one split parses plausibly and consumes the span
exactly.

**The byte right after the `81 04 06 00 00 01 c3 66` marker is a combined
axis-scale flag** — this fact was pinned *after*, and is not present in,
the original item-11/item-14 RE reports; it lives only in
`figures_opju.py`'s module docstring and is reproduced here as the
authoritative version:

| byte | meaning |
|-----:|---------|
| `0x03` | X-lin, Y-lin (both linear) |
| `0x04` | X-log, Y-lin |
| `0x0d` | Y-log (**X is NOT encoded once Y is log** — the tempting additive guess "`0x0e` = both-log" was measured **false**) |

Pinned from four controlled single/dual-variable Origin-trial specimens
(`fig_lin`/`fig_log` toggling Y only, `fig_linx`/`fig_logx` toggling X
only, `fig_xylog` toggling both). **Y-scale is therefore always exact**
(`0x0d` ⟺ log, else linear). **X-scale is exact too — solved 2026-07-06**,
but from the NEXT field, not this byte: the "`7b 40 01` filler" after the
type byte is really `7b 40` + a 2-value X-scale field, `01` = linear /
`08 01` = log10 (fig_log vs fig_xylog byte-diff; the same encoding the real
form carries before its Y span, `_real_x_log_flag`). That field is what
encodes X when the combined byte reads `0x0d` — both-log is `0x0d` + flag
`08 01`, closing what used to be a documented limitation (`fig_xylog`'s X
formerly fell to the decade heuristic). The byte's `0x03`/`0x04` X reading
remains as fallback corroboration for an unrecognized filler.

#### Real-corpus form (bound curves / non-default axis dialogs, item 33)

Real corpus graphs (the actual shape of every real `.opju` file in the
corpus, as opposed to the synthetic specimens above) don't share the
specimen form's fixed transition marker. Pinned against a 4-file
ground-truth oracle (RockingCurve, XAS, UnpolPlots, "Fixed Lambdas SI" —
14 anchors):

```
03 00 00 1f                       layer anchor (03 00 00 5f = 1f|0x40 for
                                  panel/composite multi-layer windows,
                                  2026-07-06; same grammar after it)
[optional flag token]             see length rule below
[X from] [X to] [X step]          value tokens; "from" ELIDED when 0.0
81 <id> <plen> 00 00 01 <geometry…>   separator; <id>/<plen> VARY
                                  (0x04/0x0d/0x10 …, plen 7/8/10/14 seen);
                                  plen is only a search-window HINT
[X-scale flag] [00-pads]          geometry TAIL: 01=lin / 08 01=log10,
                                  then 0-2 pad 00s (solved 2026-07-06)
[Y from] [Y to] [Y step]          value tokens (tagged/RLE; bare literals
                                  only via the flag-authenticated retry)
81 <id> <plen> 00 00 01 …         end separator (id 0x35 in 3 files, 0x04
                                  in "Fixed Lambdas SI")
```

**Value token encodings** (superset of the specimen form's):

1. **Tagged compact** `8T nn <nn bytes>` — tag byte `0x81..0x8f`, `nn` =
   payload length 1-8; payload reversed = the double's BE top-`nn`.
2. **Bare raw8** — 8 LE double bytes, no tag (never starts with a byte in
   `0x81..0x8f` in the corpus — used to reject flag positions).
3. **Bare compact** — 1-3 significant bytes with NO tag, right after a
   flag token (`f0 3f` = 1.0, `d0 3f` = 0.25).
4. **RLE-compressed raw8** — a byte-run inside the 8 LE double bytes
   collapses to a `c2`/`c3` escape. **Count law (solved by a
   constraint-fit across every `c2`/`c3` instance in all 4 files):
   `c2` = a run of exactly 5 repeated bytes, `c3` = exactly 6.** The byte
   after the repeated byte is a context/tag byte — NOT a count (01/02/03/0a
   observed for identical run structures) — and is skipped; literal suffix
   bytes then complete the 8. Two alignments:
   - lead form `<lead> c2/c3 <rep> <ctx> <suffix…>` — run covers double
     bytes 1..N (`9a c2 99 02 c9 3f` = 0.2; `9a c3 99 01 3f` = 0.025);
   - run-first form `c2/c3 <rep> <ctx> <suffix…>` — run covers bytes 0..N-1
     (`c3 66 03 f6 3f` = 1.4 — this also explains the `c3 66` inside the
     specimen form's transition marker: the same escape, repeating `0x66`).

**Flag tokens** (X span only, skipped via a deterministic length rule):
absent when the record opens with a tagged value; `89 01`/`89 18`/
`97 03`/`91 09` = 2 bytes; a bare `91` immediately followed by a run-first
RLE value = 1 byte. Semantics undecoded — across the oracle, every flagged
X axis is GT-linear, so these leading flags do **not** correlate with axis
type. (The `85 02 f0 3f` sequence once suspected to be a y-log flag is in
fact a tagged `y_from = 1.0`, whole-span exact-fill + GT confirm; the real
X-scale flag lives at the geometry TAIL instead — next paragraph.)

**X-scale flag — solved 2026-07-06.** The same rf_* by-construction quad
(below), byte-diffed pairwise on the X toggle (`rf_logx` vs `rf_linlin`,
`rf_loglog` vs `rf_logy`): the first separator's geometry payload ENDS with
an X-scale field right before the Y span's first token — `01` = linear,
`08 01` = log10 (the Y flag's own byte values), followed by 0-2 pad `00`s
whose count varies with the Y token encoding. `opju_axis_real_form.py`'s
`_real_x_log_flag` reads it backward from the decoded Y-span start; an
unrecognized tail returns `None` → decade heuristic (never guessed).
Corpus proof: all 9 by-construction specimens exact (rf quad,
fig_linx/logx/xylog, axis_custom); the corpus' one REAL log-x graph,
"Fixed Lambdas SI" `Graph6` (2 panel layers, GT `layer.x.type=2`, a 3.8x
span the decade heuristic mislabels linear) reads `08 01`; every GT-linear
real record (~70 across Hc2/RockingCurve/XAS/UnpolPlots/Fixed Lambdas)
reads `01`; zero false positives. Six Hc2 records read `02` — unrecognized,
heuristic kept. The specimen form carries the SAME field as the tail of its
"`7b 40 01` filler" (§6.2's Specimen form).

**Y-scale flag — solved 2026-07-04.** Unlike X, this form DOES carry an
isolated, exact Y flag, found via a new 4-file by-construction oracle:
`rf_linlin`/`rf_logx`/`rf_logy`/`rf_loglog.opju` — the SAME single-curve
graph with identical custom ranges `x=[0.2,20]`/`y=[50,2000]`, differing
ONLY in `layer.x.type`/`layer.y.type` (1=linear, 2=log10). The end
separator's geometry payload is followed by a fixed 4-byte layer-style
marker `00 10 10 00`; the 2 bytes immediately before it are the flag: `01
00` linear, `08 01` log10 — independent of the geometry payload's own
(variable) shape/length and of X's own type/encoding (which shifts the
marker's absolute position but never the flag's value or its relationship
to the marker). `opju_axis_real_form.py`'s `_real_y_log_flag`. Validated
exact against all 14 real-corpus anchors (RockingCurve's 3 log-Y layers
read `08 01`; XAS 3 + UnpolPlots 4 + "Fixed Lambdas SI" 4, all linear-Y,
read `01 00`) — the same two byte values, in the same order, as the
independently-discovered `.opj` flag (§6.1's `_y_scale_flag`, a different
fixed offset in a different container) — strong cross-container
corroboration this is a real, dedicated field.

Byte-diffing the oracle quad also surfaced a latent bug: all four
specimens carry the specimen-form's `81 04 06 00 00 01 c3 66`
Y-transition marker even though their X values use this form's RLE/tagged
encoding, so `_parse_specimen_record` was spuriously "succeeding" on the
two X-linear members (`rf_linlin`, `rf_logy`) with a **corrupted
`x_from`** (`0.19539186479597628` instead of `0.2`): a bare-raw8 candidate
in `_value_candidates` was accidentally decoding the leading `89 01`
flag-token + part of the RLE-encoded `x_from` as a plausible-looking
literal, and losing the real Y flag along with it (the specimen path's
`type_byte` only ever reflects X in this shape). Fixed with a guard
mirroring `_real_bare8`'s existing one: reject a bare (no-tag) raw8
candidate whose leading byte falls in the real-form flag range
`0x81..0x8f` — a genuine specimen-form literal never starts there. All
four oracle files, and `axis_custom.opju` (a fifth, independently
generated data point, byte-identical to `rf_logx` at the axis record),
now route through the real-form parser and decode `x_from` exactly.

**Span decoding is exact-fill**, mirroring the item-14 philosophy: X tries
`[from, to, step]` then `[to, step]` (from elided) after the flag skip; Y
(whose start position floats — `plen` is only a hint) scans forward for the
first position from which tagged/RLE tokens alone exactly fill the span.
Any arity whose fill set is non-unique is dropped, never guessed.

**Validation:** all real-corpus anchors match GT layers at 1e-9 rel with
correct lin/log — the original 14 `1f` anchors (RockingCurve 3, XAS 3,
UnpolPlots 4, "Fixed Lambdas SI" 4) plus, since 2026-07-06, the `5f`
panel-layer anchors (RockingCurve `Graph3` 3, UnpolPlots `Graph3` 4,
"Fixed Lambdas SI" `Graph5`/`Graph6` 2+2 — `Graph6` being the corpus' only
REAL log-x graph, x exact from the flag where the heuristic would mislabel
it linear). Fixed Lambdas' panel layers encode Y as bare literals: decoded
via a last-resort bare retry accepted only where the X-flag bytes
authenticate the Y-span start (a `y_start` pointing at a pad `00` is
rejected — letting a bare literal absorb the pads mis-decoded Graph5 L2's
`y_from` as -0.0488.. for -0.05 during development; measured, fixed,
regression-tested). The 6 specimen layers (`fig_lin`/`fig_log`/
`fig_pairs`) still decode via the specimen-form path, and the rf_* quad +
`axis_custom` (5 more files) decode exact ranges with both X and Y exact
from the flags. The same retry also surfaced 4 additional Hc2 records
(`Graph19` + 3 report-embedded graphs) absent from the page-limit-truncated
Hc2 GT capture — their bound-curve data brackets the decoded ranges
(internally consistent), but they are honestly unverifiable against GT.

**Curve/source resolution:** `source_hint` is filled from the
`<BKNAME>...</BKNAME>` OriginStorage XML tag when one appears near the
graph (unambiguous, low-false-positive — unlike blind name scanning); the
per-layer window name (Origin's "Graph1" etc.) is not recoverable, so
`name` is always `""` for `.opju` figures (unlike `.opj`, where the window
header supplies it directly). Unlike `.opj`, the DataPlot column selector
itself IS partially decoded — see §6.2.1.

#### 6.2.1 Curve→column binding (item 35, `.opju` only, CLOSED)

`opju_curves.py::extract_curves`, wired into
`figures_opju.extract_figures_opju`'s `"curves"` field. Every curve
(`DataPlot`) object carries its own copy of the generic CPYUA "graph
object" header (`58 80 09 98 03 40 B3 <u32 bodyLen>` — the same shape
axis/legend/config objects use, so it isn't curve-exclusive and can't be
located by the magic bytes alone). Diffing `fig_pairs.opju` (one project,
4 graphs isolating the selector: A-B scatter / A-B scatter logY / **A-C
scatter** — the deliberate diff — / A-B line; see
`tools/origin_trial/generate_specimens.py`'s `fig_pairs` section — its
`plotxy iy:=` calls are the ground truth, since Origin's own GT exporter
has no oracle for this, see below) against itself isolated an 8-byte
per-curve token:

```
<flag:1> 01 <konst:1> 01 80 03 <y_ord:1> 00
```

`flag` is a per-curve creation-order/style counter (confirmed unrelated to
column choice). `y_ord` is a **1-based ordinal counted cumulatively across
every column of every workbook `opju_codec.scan_columns` actually decoded,
in book-appearance order** (a book with zero decodable columns — e.g. an
unused default "Book1" — doesn't participate in the count); it changed from
`0x02` to `0x03` in lockstep with fig_pairs' deliberate B→C swap, and only
then. `konst` — the position a naive by-symmetry read would expect an
X-column ordinal to occupy — was `0x01` in *every one* of ~44 samples
(specimen + full real corpus), including cases whose Y column belongs to a
different workbook than sibling curves in the same file; zero variation
means neither "X is always column A" nor "this byte is unrelated" can be
confirmed, so **X is not decoded** from the byte record at all. Instead the
shipped `"x"` is a structural inference: the Y column's own workbook's
first column (Origin's near-universal per-sheet X designation,
independently confirmed via §4.2's designation markers for every corpus
book checked).

**The real oracle (2026-07-04 rework).**
`tools/origin_trial/export_ground_truth.py`'s per-plot dump (`layer.nplots`
+ `range __rp = {pi}; ... __rp.name$`) came back **empty** (`"plots": []`)
for every project in this corpus — a LabTalk/COM issue in that trial-window
script. `tools/origin_trial/export_plot_refs.py` found a working recipe
instead (`range -w __rw = {pi}; "%(__rw)"`, probing `pi` upward), writing
`specimens/ground_truth/<stem>/plots.json` =
`{"<graph>": {"<layer>": ["[Book]Sheet!Col\"LongName\"", ...]}}` for every
stem including the real corpus (not just `fig_pairs`). This is the
strongest oracle available and is used file-wide (every `(book, column)`
pair a project plots anywhere) by
`tests/test_io_origin_figures_opju.py::test_realdata_curve_bindings_vs_plots_oracle`.

**False positive found and fixed — the `__BCO` boilerplate.** Against this
new oracle, `UnpolPlots` decoded two *wrong* pairs: `(PrNiO3STOprof, C)` and
`(PrNiO3STOrefl, C)` — neither book's column C is plotted at all (the real
bindings are `B` and `G`/`H`/`I`). Root cause: the whole-file regex scan
also matches the tail of a completely unrelated, fixed ~365-byte-long
per-book record that starts at a length-prefixed `__BCO2` string — one per
book, byte-identical across every book in every file checked (`XAS`,
`UnpolPlots`, `"Fixed Lambdas SI"`) apart from a few small varying
counter/row-count fields. This record's last 8 bytes always happen to fit
the curve-token shape and always resolve to **local column 3** ("C") of its
own book, regardless of what (if anything) is plotted there. It went
undetected before this oracle existed because every XAS book happens to
plot column C as its real curve (`Intensity`), making the artifact
"correct" by coincidence. `opju_curves._is_bco_boilerplate` now excludes a
match only when **both** hold: the resolved column is local index 2, *and*
a `__BCO` marker sits 340-380 bytes before the match (the exact span
measured across every confirmed instance is 357-360 bytes). Neither signal
alone is safe — `fig_pairs`' by-construction A-C diff curve also resolves
to local column 3, but at a ~1288-byte distance from any `__BCO` marker,
and must stay. This removes the 2 `UnpolPlots` false positives and,
necessarily, the 2 previously-"correct" `XAS` pairs, which were never
soundly decoded, only luckily right.

**Validation against the real oracle (file-wide `(book, column)` sets,
after the fix — see the module's docstring in `opju_curves.py` for the
byte-level trail):**

| stem | oracle pairs | decoded | correct | wrong | recall |
|------|-------------:|--------:|--------:|------:|-------:|
| `fig_pairs` (by-construction) | 2 | 2 | 2 | **0** | 100% |
| `curves_multi` (by-construction, new 2026-07-04) | 3 | 3 | 3 | **0** | 100% |
| `curves_2books` (by-construction, new 2026-07-04) | 2 | 2 | 2 | **0** | 100% |
| `XAS` | 3 | 0 | 0 | **0** | 0% |
| `RockingCurve` | 4 | 2 | 2 | **0** | 50% |
| `UnpolPlots` | 8 | 0 | 0 | **0** | 0% (was 2 wrong before the `__BCO` fix) |
| `"Fixed Lambdas SI"` | 14 | 2 | 2 | **0** | 14% |
| **aggregate** | **36** | **11** | **11** | **0** | **30.6%** (was 19.4% / 6/31 before the two new specimens) |

Precision is 100% on every oracle-covered file (mandatory, asserted
unconditionally; reconfirmed by the standalone scorer
`tools/origin_trial/score_curve_bindings.py`, run against the absolute
corpus path). Recall stays low and open on the real corpus — see the two
findings below.

**Two new controlled specimens (`curves_multi`, `curves_2books`, item 35
recall push, 2026-07-04) confirm the multi-curve/multi-book layout is
already solved correctly, with no code change.** `curves_multi` (one graph,
one layer, three curves — `MBook` B/C/D vs A) shows that multiple curves in
one layer are simply back-to-back, fully self-contained ~750-900-byte
per-curve objects, each with its own independent copy of the 8-byte token
(`y_ord` = `0x02`/`0x03`/`0x04`, strictly increasing, no wrapper/count
record). `curves_2books` (`BookOne!B` + `BookTwo!C`) confirms the
cumulative-ordinal base correctly carries a book boundary (`BookOne`'s 2
columns are counted before `BookTwo`'s 3 start at ordinal 3, exactly what
`_global_column_map` already computes). Both decode at 100%
precision/recall via the unmodified pipeline — see
`test_realdata_curves_multi_bindings` /
`test_realdata_curves_2books_bindings`. This raised the aggregate recall
from 6/31 (19.4%) to 11/36 (30.6%), but real-corpus recall itself did not
move — the investigation these specimens motivated (below) found a second
confirmed-excluded near-miss shape, not a new decodable signal.

**A second near-miss shape found and confirmed excluded — the per-book
"column candidate list."** Chasing why real-corpus recall stays far below
what `curves_multi`/`curves_2books` suggest turned up a decoy structurally
distinct from `__BCO`, found near *every* book reference in *every* file
checked (both new specimens included):

```
<flag:1> 01 <marker:1> 80 03 <ord:1> 00
```

One byte shorter than the real curve token — a single `0x01` (position 1)
straight into `80 03`, never the real token's double `0x01` (`.. 01 .. 01
80 03 ..`) — so `_CURVE_RE` structurally can never match it (confirmed by
direct inspection, not just by construction; regression-guarded by
`test_synthetic_column_enum_list_not_mistaken_for_curve_token`). It enumerates
every column of a referenced book in order (e.g. "Fixed Lambdas SI"'s
`PNRNbAu100nm` A→K, 11 entries). Its items were checked byte-for-byte for
any independent "this one is selected" marker (tail bytes compared across
several real-corpus runs) — none exists; items are shape-identical apart
from the running ordinal. The columns actually plotted always turn out to
be the run's *last* one to three entries, but that is a **corpus
convention** (derived "SA"/"dSA"/"Theory SA" columns are habitually
appended last), not a decodable structural signal — using "trust the tail
of the list" was considered and rejected as exactly the kind of guess this
decoder's precision-first design forbids.

**Known gap at the time — per-figure attribution AND multi-curve recall.**
Scoping a curve to *which* decoded figure it belongs to was, and remains, a
best-effort `[anchor, next_anchor)` byte-range heuristic (unchanged by the
work below — see "Remaining gap" at the end of this section). But the
*recall* half of this gap — most of a real graph's curve tokens being
simply unlocatable — turned out NOT to be permanent: `RockingCurve`'s
`Graph1` (`Nb!B`) and `Graph2` (`NbAl!B`), and essentially all of XAS's and
UnpolPlots's oracle-required curves, had **neither** the real 8-byte 0x03
token **nor** a column-candidate-list tail match anywhere in the file —
these are ordinary, single-curve, default-dialog graphs (unlike
`NbAuRocking`'s custom-styled multi-curve layer, or "Fixed Lambdas SI"'s
"Theory SA" reference-overlay curves, both of which DO carry the 0x03
token) — meaning Origin encodes their column choice a *third* way. The
next two subsections are that search: first a negative result, then (same
day, reworked) the actual answer.

**The "third encoding" search — first pass, negative result (2026-07-04).**
Three hypotheses were chased for the default-dialog column selector; none
validated in that pass:

1. **Version-pair diff, refuted.** `specimens/converted/*.opju` (the same
   corpus projects re-saved by the trial-writer's Origin build 4.3811 from
   the corpus's native 4.3380 build) looked like a hoped-for Rosetta stone
   but wasn't one — the apparent "new token" it surfaces at `Co!C` is the
   same `__BCO` boilerplate coincidence, just version-shifted outside the
   `[340, 380)` filter window by luck, and conversion adds a further
   false-positive cluster the native corpus doesn't have.
2. **Window-local alternate encoding — found the real shape, but decoded
   it through the wrong map.** Anchoring on a length-prefixed workbook
   short-name string in `RockingCurve`'s curve-object body located a
   look-alike sequence in the *unsolved* `Graph1`/`Graph2` objects sharing
   the real token's first 5 bytes (`<flag> 01 01 01 80`) but with subtype
   `0x01` instead of `0x03` and no fixed `0x00` terminator. Decoding its
   value (`9` for `Nb!B`, `14` for `NbAl!B`) through the already-validated
   FPC-decoded-only ordinal map (`_global_column_map`) gave `Nb!C` (wrong)
   and an out-of-range result — so the lead was set aside as "a real field,
   wrong numbering rule, not worth the risk." It was actually the right
   field, decoded through the wrong map (see below).
3. **Legend / `__FRAMESRCDATAINFOS` backrefs, dead end.** Decodes as
   multi-panel frame layout geometry, not a per-curve dataset backref;
   confirmed unrelated.

**The third encoding — FOUND (same-day rework).** Re-anchoring on lead #2's
byte pattern itself, rather than the book-name string that made it look
`RockingCurve`-specific, finds it corpus-wide:

```
<flag:1> 01 01 01 80 01 <val:1>
```

Same family as the shipped token, same fixed `01 01`, subtype `0x01`
instead of `0x03`, no fixed terminator. The earlier rejection was a
**counting-convention bug, not a wrong shape**: `val` is NOT
`_global_column_map`'s FPC-decoded-only ordinal — it's a 1-based ordinal
counted cumulatively across **every allocated column of every workbook,
including empty/undecoded books and columns**, in file book-appearance
order. Decoding `RockingCurve`'s `9`/`14` through this all-columns map
(counting `NbAu`'s all 7 columns, including one FPC never decodes, before
`Nb` starts) resolves to exactly `Nb!B`/`NbAl!B` — correct. The same
re-decoding closes every other file:

* `XAS` (`Book1`=2 cols, an empty default book FPC never touches, then
  `Co`=3, `bl11YIGPy032`=3, `bl11YIGPy033`=3): `val` = 5, 8, 11 → exactly
  `Co!C`, `bl11YIGPy032!C`, `bl11YIGPy033!C`.
* `UnpolPlots` (`Book1`=2, `J315NdNiO3STO`=3, `J315NdNiO3ST1`=9,
  `PrNiO3STOprof`=3, `PrNiO3STOrefl`=9): 16 hits collapse (each doubled by
  a composite-window re-reference) to the file's 8 unique oracle pairs.
* `"Fixed Lambdas SI"` (`Book1`=2, then 10 PNR books × 11 cols): 28 hits
  collapse to exactly the file's 14 unique oracle pairs.

**Building the all-columns map without ground truth.**
`opju_codec._NAME` matches a length-prefixed dataset name for every
allocated column, including empty ones, but also binary noise. The map
builder (`opju_curves_allcols._allocated_column_map`) filters this to a
clean, `index.json`-matching inventory with three checks: (1) reuse
`scan_columns`'s length-prefix anchor; (2) keep only pure-letter,
1-2-char column suffixes and drop any `@N` sheet-suffixed match; (3) group
by book and require the column-letter set to be an exact contiguous run
starting at `A`. Book order is first-appearance order in the byte stream
— matches every stem's `index.json` book order exactly (guarded by
`test_realdata_allocated_column_map_matches_index`).

**No designation gate for this token — a deliberate, checked difference.**
The shipped 0x03 path drops any column unless its independently-validated
designation is exactly `"Y"`. Applying that same gate to the 0x01 token
was checked against every oracle-confirmed binding it resolves and would
**wrongly reject four of them**: `UnpolPlots`'s `J315NdNiO3ST1!H` /
`PrNiO3STOrefl!H` ("dR Fresnel") and `"Fixed Lambdas SI"`'s
`PNRNbAl80nm!J` / `PNRNbAu100nm!J` ("dSA") are genuinely plotted per
`plots.json` but independently designated `"Y-error"` — a legitimate
Origin usage (plotting an uncertainty column as its own curve) the
designation gate can't distinguish from the `__BCO` artifact. Since the
raw 7-byte token is already 100% precise file-wide with no cross-check at
all (confirmed by scanning every `.opju` in the corpus — the token has
**zero** hits anywhere except the four files that need it), the 0x01 path
applies only a structural safety check (an unresolvable `val` is dropped)
and skips the designation gate entirely. See `opju_curves_allcols.py`'s
module docstring for the full byte-level trail (flag-byte and tail-byte
characterization included).

**Final validation (file-wide `(book, column)` sets, both token families
merged and deduped):**

| stem | oracle pairs | decoded | correct | wrong | recall |
|------|-------------:|--------:|--------:|------:|-------:|
| `fig_pairs` (by-construction) | 2 | 2 | 2 | **0** | 100% |
| `curves_multi` (by-construction) | 3 | 3 | 3 | **0** | 100% |
| `curves_2books` (by-construction) | 2 | 2 | 2 | **0** | 100% |
| `XAS` | 3 | 3 | 3 | **0** | **100%** (was 0%) |
| `RockingCurve` | 4 | 4 | 4 | **0** | **100%** (was 50%) |
| `UnpolPlots` | 8 | 8 | 8 | **0** | **100%** (was 0%) |
| `"Fixed Lambdas SI"` | 14 | 14 | 14 | **0** | **100%** (was 14%) |
| **aggregate** | **36** | **36** | **36** | **0** | **100%** (was 30.6% / 11/36) |

Precision stays 100% (mandatory, asserted unconditionally); aggregate
recall goes from 30.6% to **100%** — reconfirmed by
`tools/origin_trial/score_curve_bindings.py` against the absolute corpus
path and `tests/test_io_origin_figures_opju.py::
test_realdata_curve_bindings_vs_plots_oracle`.

**Remaining gap — per-figure attribution (not a soundness gap).** Which
*specific* decoded figure a curve is attributed to is still a best-effort
`[anchor, next_anchor)` window heuristic (unchanged by this rework): e.g.
"Fixed Lambdas SI"'s last anchor spans to EOF and physically contains all
28 hits for both of its book families, so that one figure's `"curves"`
list absorbs bindings that structurally belong to an earlier, already-
closed figure. Every `(book, column)` pair reported is still correct —
this only affects *which* figure it's attached to, never fabricating or
mis-typing a binding.

#### 6.2.2 The global column-id table — the real curve-binding semantics (2026-07-05)

The Hc2 per-graph pass (`Hc2 data.opju`, the first corpus export whose
`index.json` `graphs[].layers[].plots` came back populated — 59 graphs /
200 plot refs, truncated by Origin's eval page limit) **falsified the
counting model above** and replaced it: on that project the merged counting
decoders produced 14 file-level bindings of which only 2 were in the oracle
union. The token value is not an ordinal to count — it is the plotted
column's **global, project-wide, creation-order serial id**, the exact
CPYUA analogue of `.opj`'s curve-anchor id (§6.1). The two "families" are
one encoding with a variable-width tagged integer:

```
<flag:1> 01 01 01 80 <width:01|03> <payload>
    width 0x01 -> <id:u8>
    width 0x03 -> <id:u16 LE> <flag:1>     (3rd byte 01/09/0b/0c/11/21 — not id)
```

The old `0x03` regex's "trailing `00`" was the u16's high byte, so counting
only ever worked on <256-column, never-edited projects (where creation
order == layout order — every pre-Hc2 corpus file). The id itself is stored
in every worksheet column's own windows-section record, two forms:

```
form A:  80 <serial> 01 10 80 03 <id:u16 LE> <pb> <fields…>
form B:  80 <serial> 07 10 01 00 00 <id:u16 LE> <pb> <fields…>   (rare)
form A1: 80 <serial> 01 10 80 01 <id:u8> <fields…>              (no <pb>)
form B1: 80 <serial> 05 10 01 00 00 <id:u8> <fields…>           (no <pb>)
```

Forms A1/B1 (2026-11-15, plan item 68) carry the curve token's own u8 id
width. 54 records corpus-wide (53 A1 + 1 B1), all in
`pedotpss_IV_2019-08-01.opju` (`Book1` B..AB on two sheets); every other
match of those lead bytes in the 359-file corpus fails the field walk.
Admitting them decodes the 54 columns Origin 2026b plots in Graph2/Graph7
(`%Z` and plotted values compared over COM, all identical).

**Second sheet signal for `.opju` (2026-11-15, plan item 67).** The id
record has no sheet; `opju_curve_sheets` proves one by RANK (k-th smallest
id of a name = k-th `Book_Col[@N]` dataset in file order), which fails when
the id and dataset counts of a name differ (a deleted sheet, an unparsed
record). Two independent signals then decide (`opju_sheet_signals`):
**H** — the dataset header's u16 at `0x52` is a column id (the column the
dataset is plotted against, as in `.opj` §5), and that id is on the
dataset's own sheet: 8,642 rank-proven references agree, 0 disagree, over
the 359 `.opju` files (references to another book's id — `Residual*`
report pages — are ignored). **P** — a Y column is on its stored X
partner's sheet: 15,556 rank-proven pairs agree, 0 disagree. A result is
kept only if both signals that speak agree, the `Book_Col@N` dataset
exists, and no other id of the name lands on that sheet. Corpus effect
(vs the token-X decoder of `opju_curve_token_x`): 828 more curves drawn,
`sheet_unknown` omissions down to 133; the re-bound curves in the
COM-checked layers match Origin's `%Z` sheet and plotted values. The sheet
proves the Y, not the X Origin draws it against: a curve placed only this
way is still omitted when it plots an X-designated column
(`y_is_x_column`) or when a `<id:u16> 21 61` reference in its token record
— or, if it names none, in another token of the layer — names a different
column of the book (`x_token_differs`), or when its token's plot-type tag
(`8f 01 <type> 83`) is not 200-203 line/scatter/line+symbol/column
(`plot_type_not_drawn`; 219 `0xdb` is a histogram). Without the two X
gates 12 more newly drawn, COM-checked curves drew the wrong X.

**Zero-low-byte column ids (2026-11-15, plan items 67-68,
`opju_zero_low_ids`).** The id sits at offset 4 of both the column record
and the curve token's sparse record, after the 3 zeros an `80` chunk
skips. When the id's LOW byte is 0 (256, 512, 3072, …) the writer folds it
into the skip: `81 02 <hi> <next>` (`81 01 <hi>` when `<next>` is 0 too) —
`01 10 81 02 <hi> <pb> <fields…>` in the column record,
`<flag> 01 01 01 81 0[12] <hi>` in the token. Neither form was read, so
every such column was missing from the id table (107 records corpus-wide,
all passing the same field walk) and every curve plotting one was never
decoded; one missing id is enough to break the rank alignment of its
whole `(book, column)` name (`PerceivedRisk` `Book1D`: 26 `D` ids against
27 `Book1D_D[@N]` datasets).

**The id chunk at every length (2026-11-15, plan item 68,
`opju_curve_token`).** `80 <len>` is a literal run, not a field width: the
writer emits literals from offset 4 up to the last non-zero byte it wants,
so the same id appears as `80 01 <u8>`, `80 02 <u16>` (flag byte 0),
`80 03 <u16> <flag>` and `80 04+ <u16> <flag> …` (the run continues into
the record's next fields). Only lengths 1 and 3 (plus lane #694's `81`
forms) were read. Corpus: `80` lengths 1/2/3/4/5/9/10 = 1,125 / 875 /
11,250 / 15 / 1 / 26 / 12 graph-page tokens; 850 length-2 and 13 length-4
ids name a column. Column records use the same grammar (`01 10 80 04 <id>
<pb> 0c` for Discretewithsum `Mid1_I` / `Mid2_I`). `opju_curve_token` is
the one decoder for every `80`/`81` form, used by the id table, the token
reader and the sheet segments; where a shipped form (`80 01|03`, `81
01|02`) and a newly read one name the same id in a layer, the shipped
token keeps the curve (Figure2-c Graph2 plots `Book2_D` twice: the dedup
keeps one, with the colour it had). A Y-error column with no X of its own
read through a new length keeps the book's first X only when the curve
before it on the same sheet uses that X (optimal_MOI Graph5: Origin plots
`Book29_D` against `Book29_B`, the X of the curve before it).

**Plot row range (2026-11-15, `opju_curve_range`).** The curve record's
offsets 7-10 (u32) are the first plotted row (0-based) and 11-14 the end
row (exclusive): Origin's per-plot data range. A non-zero first row is
also why a token's id chunk runs past 3 literals. COM: `Figure_20` Graph3
records `(15, 901)`, Origin plots 886 of 901 rows; `SOP_meas` `old`
layers `(0, 2154)` for 13,143/14,403-row columns, Origin plots 2,154;
`origin.opju` Graph1 `(0, 844)` of 4,096 rows; `fig_6_b` Graph1 `(0, 12)`
of 24; Analiza Graph6 `(10, 6)` (empty) and Origin plots none. quantized's
binding has no row range, so a curve whose range leaves out a filled row
is omitted (`plot_row_range`).

**Column display range (2026-11-15, plan item 71, `opju_display_range`).**
Header `0x1D` (u32) is the column's first row (0-based) -- Origin's "Set as
Begin" -- beside `0x19` allocated and `0x21` used rows. Rows above it stay
stored but are not in the dataset: `col[i]` reads missing, `sum()` and
plots skip them. Over 7,364 COM-swept columns `0x1D` = `get -b` - 1 and
`0x21` = `get -e` on every one (including all 38 corpus columns with a
non-zero first row); those cells now decode as missing (Discretewithsum
`Mid1_I@5` / `Mid2_I@3` rows 1-12, stored ~1e-57).

**Row masks (2026-11-15, plan item 71; whole-row case applied 2026-11-24).** PerceivedRisk
`Book1D_F@27` row 1 (stored 0.0) reads missing because it is MASKED
(`ismasked(1, range)` = 1 over COM). The mask is stored after the record
as `<len> 06 <5 bytes> <rle stream>` (header RLE grammar, `rle_expand`):
the stream expands to `81 <u16>`, 28 zeros, then one byte per allocated
row (+4), `01` on a masked row. In the swept PerceivedRisk columns it is
present on all 12 swept columns with an Origin-missing stored value and on
none of 788 others; the flagged rows equal Origin's (rows 1 / 1 and 61).
quantized has no per-cell mask, so these cells keep their stored values;
since 2026-11-24 the mask is read (`opju_row_masks`, ledger F-120) and
stamped on the book as `metadata.origin_masked_rows` (column -> 0-based
rows), with no change to values. Owner decision 2026-11-24 (ledger B-38):
masked rows become quantized row exclusions, but quantized excludes WHOLE
rows, so only a row masked in every column holding a value there is stamped
(`metadata.origin_excluded_rows`) and imported as excluded. Every public
mask is partial (2-3 of 16 columns), so none is excluded and their plots
are unchanged; a per-cell display is open (provisional, owner to confirm).

**Third sheet signal S (2026-11-15, plan item 67,
`opju_sheet_segments`).** A book's window section writes its sheets in
window order, each opened by a sheet header whose sparse stream carries
the `Pd` field (`82 02 50 64`, the 2-byte prefix of the `.opj` layer
header's sheet name, §4.1) and followed by that sheet's column records.
Every record between one marker and the next is on one sheet. The segment
names no sheet id (ids are creation ids: `Catchment A`'s second window
sheet is `@7`), so it is anchored by its rank/H/P-proven ids. Over the 32
multi-sheet books of the 16 COM-checked files the marker count equals the
sheet count and each segment holds its sheet's name; over the 359-file
corpus, 3,598 segments, 35,128 proven ids: 0 segments whose proven ids
disagree, 0 sheets claimed by two segments. Report sheets (`FitNL1`,
`FitLinear1`) write no id records, which is why their extra datasets break
the rank alignment (`SOP_meas` `figSOPvsR`: 4 ids, 7 datasets).

**Worksheet data filter (2026-11-15).** A book page whose span holds a
`__STGCOLFILTER` storage block (the filter column's name and a condition
text such as `0.07` follow it) has an Origin data filter: rows the
condition rejects read as missing in Origin (`sum()` count) and are left
out of every plot. `likelihood_profile.opju` (COM): the 5 filtered books
plot 48/2/5/16/290 of 3000/1000/1010/1000/1000 rows, the unfiltered one
all 1000; `simulated-IFN-pretreatment-longer.opju` 1549 of 1600. The
condition is decoded since 2026-11-24 (`opju_worksheet_filter`, ledger
F-119 and F-1535: op bytes 0 to 6 are `=`, `!=`, `>`, `>=`, `<`, `<=`, `abs(x) =`;
the decoded conditions reproduce all six COM counts) and stamped on the book
as `metadata.origin_worksheet_filter`. Owner decision 2026-11-24 (ledger
B-37): a curve of a book whose condition is proven (ops 2 to 5) carries it as
`curve.rowFilter` and is drawn from only the kept rows
(`opju_curve_row_filter`, frontend `lib/originRowFilter.ts`):
simulated-IFN Graph1 now draws its 5 curves, 1549 rows each, as Origin
does, and `likelihood_profile` its filtered plots. Ops 0, 1 and 6 and a
condition typed as LabTalk stay omitted (`worksheet_filter`). The worksheet data itself still imports in full.

`<fields…>` = tagged fields `<tag:0x80-0x9f> <len> <payload>`: the column
short name (payload = optional `0x03`-X / `0x02`-Y-error designation prefix
+ ASCII name; found as the first alnum-payload field whose next field's
payload opens `0x09`), a fixed `<tag> 01 09` separator, then the field
whose payload ends with the §4.2 designation marker (`21 51`/`21 61`/
`30 61`); a Y column's marker field is exactly `<x_partner_id:u16 LE>
21 61`, storing the column's own designated **X partner** (validated:
Hc2's `Derivative Y1` AH, id 132, pairs with `Derivative X1` AG id 131 —
not column A; decoded `x` now uses this, falling back to the book's
X-designated column, then `"A"`). Form B is exactly the four bindings the
form-A-only table missed (RockingCurve `NbAu!D`/`NbAl!B`, UnpolPlots
`PrNiO3STOprof!B`/`PrNiO3STOrefl!I`); the two forms' id sets never overlap
(0 collisions in 28 corpus files). Records are attributed to books by
containing **page span** (the `0a`-framed page headers `tree_opju`
validated byte-exact vs COM), which also gives each figure its real window
`name` ("Graph1" …: a page owning zero column records is a graph page) and
page-bounded curve windows — killing the cross-window attribution leak in
the "Remaining gap" note above. Implementation: `opju_figure_curves.py`;
the counting decoders remain only as the fallback for id-table-less
streams (synthetic fixtures, templates).

**Page-header `<type>` is a varint (2026-11-14) — phantom layers.** The page
header is `0a [00] 80 <type> <namelen+2> 00 00 <name> <hi>`; `<type>` is a
LEB128-style varint — one byte below `0x80`, else two (`80 01` … `95 01` seen) —
a per-window serial counting up through the file. The scan used to read it as
one byte, so every window past the 127th (`0a 80 87 01 08 00 00 Graph2`: the
`01` was taken as the length) was never enumerated. That is the whole
"phantom layer" mechanism: the missing window's layer anchors fell inside the
PREVIOUS page's span and were emitted as extra layers of that page (a 1-layer
`Graph3` carried `Graph2`'s four), with the previous page's workbook bound to
the curves and, for workbook pages, the column records attributed to the wrong
book. Origin 2026b COM is the oracle: on 23 files phantoms go 2 → 0 and
`ground_truth/<stem>/curve_style.json` curve bindings go 2 right / 9 wrong → 15
right / 0 wrong (UnpolPlots, Hc2 data). 88 more files now resolve a folder tree
whose window ordinals cover the enumerated windows exactly. No page-header
form with a one-byte type `>= 0x80` exists in the 359-file corpus.

**Embedded report-graph headers do not end a book (2026-11-15, plan item
69).** An NLFit report embeds small graphs (`Residual<N>`) inside its host
workbook, each with a full page header — so each one opened a new span and
the host's later column records (its report sheet and every sheet after it)
were attributed to `Residual<N>`, a book the importer never produces. The
embedded header is `fb 0a 80 01 …`: window type `01` (real windows carry a
counting serial, `0x69` … `0x95 01`) AND the byte before the `0a` is `fb`
(it sits inside the host's report record; a real header follows zero padding
or a thumbnail's `IEND ae 42 60 82`). Over 359 files / 3,800 headers the 21
type-`01` headers are exactly the 21 `fb`-preceded ones, all `Residual*` of
`Figure 3 and 4 amplitude - rise time data.opju`, each right after its host
(`Residual39` after `Book40`). `opju_pages` now drops them
(`opju_embedded_pages.py`); the folder tree still counts them as windows.
Their records then belong to the host book, whose sheet for them is decided
like any other column (§5; in that file the dataset counts do not align, so
the curves are omitted `sheet_unknown` — Origin plots `Book40_B@3` etc., and
quantized no longer draws `Residual37/64/65_B` there).

**The curve token stores its own X (2026-11-15, plan item 70).** The token
is the sparse form of the 519-byte curve record (§6.2 style notes); record
offsets 35-36 hold the plotted X column's id (u16 LE) and 37-38 the pair
`21 61` (or `21 21`) — the same `<x id> 21 61` shape a Y column record uses
for its designated partner. The decoder used the designated partner; Origin
plots the record's X. COM `%(iX,@D)` agrees with the record on every checked
case (Figure4 Graph1 X `Book1_B` = id 2; ResonatorData RawAndFit#2
`S2136_K`/`_L` = ids 43/44; Hc2 data's lockin graphs `…_AE`/`…_AC`/`…_R`
rather than `A`; EIS Graph1 `Book1_E` via a `21 21` token; SOP_meas Graph73
`A@5` = 2365). Corpus diff vs main (359 files): 298 drawn curves change X,
255 are omitted (236 `x_not_a_column`, 19 `x_column_unknown`), 3 re-bound
curves newly drawn (`2x glass Epoxy` — their record X is on the curve's
sheet, the designated partner was not); scored per curve against Origin on
all 22 affected files (Y values + paired (x, y) fingerprint): 380 wrong-X
curves on main → 0 on the branch, 271 newly match, 0 new wrong, 0 phantom. X id `0` = no X column: Origin draws Graph72
against Row Numbers and Graph16 / Graph41#6 (binned distribution layers)
with no X dataset at all. Decode (`opju_curve_token_x.py`): the walk must
reach offset 39 and offsets 37-38 must read `21 61` or `21 21`, else the field is
undecoded and the partner stands (no regression); id `0` →
omit `x_not_a_column`; an id the table does not hold → omit
`x_column_unknown` (Figure4's `Book1_B` has no column record); another
book's column → omit `x_other_book`. Other pairs at 37-38 (`30 61`
on Y-error tokens) are not decoded. The `.opj` curve-anchor record
is the same layout, so `.opj` very likely carries the X at offset 35 too —
unverified there.

**Separator 5th byte is a flag field (2026-11-14).** In
`81|80 <id> <plen> 00 <flag> 01`, `<flag>` is not constant. Over the 244
records that parse only with a free 5th byte: 00 ×44, 40 ×71, 80 ×82, c0 ×21,
41 ×6, 01 ×7, 08 ×6, 30 ×3, 88 ×3, 48 ×1 (bit combinations: c0 = 40|80, 88 =
08|80). The retry-only wide separator admits only oracle-CONFIRMED values. On
2026-11-14 that was 00/40/80/88/c0 (60 records match Origin's axes exactly). 01/08/30/41/48 were
admitted 2026-11-15 once the 103-file oracle covered them: every corpus record
carrying them (01 ×7, 08 ×6, 30 ×3, 41 ×6, 48 ×1, all 23 in oracle files)
decodes onto Origin's exact axes, and every other record in the 359-file corpus
is byte-identical. Admitting any 5th byte recovers the same 23 and nothing
more; other values stay unadmitted (fail closed).

**Layer numbering is the anchor ordinal (2026-11-14).** A graph page's layer
`N` is its `N`-th layer anchor (`03 00 00 1f` / `5f`), counted whether or not
that anchor's record decodes. An undecodable layer therefore leaves a GAP
(`layer` 1 absent, 2 present) instead of renumbering every later layer down —
which would have labelled Origin's layer 2 as layer 1. Oracle check
(`test-data/origin/ground_truth_public/axis_ranges.json`, 47 projects, 1,426
Origin graph pages incl. two 434-page projects with up to 27 layers per page):
of the 1,106 oracle pages that have any layer anchor, 1,102 have exactly as many
anchors as Origin has layers; the other 320 pages (`sparkline*`, `Residual*`,
`FitLine*`) have no anchor and nothing is emitted for them. The four
disagreements: `SOP_meas` `Graph6` (2 anchors, Origin 1; layer 1 decoded and
correct), `histogram_released_viruses` `Graph1` (2 anchors, Origin 1; neither
decodes), and `Graph221` in both `PerceivedRiskandPrediction` projects (4
anchors, Origin 2: the extra two are the un-enumerated page `Graph222`, see the
page-name escape below). So an anchor ordinal can over-count a page when a
neighbouring header is missed or a layer is anchored twice; on this oracle it
never under-counts. A missed header remains the residual risk (it shifts the
following page's anchors onto the previous page) and is pinned as a known gap.

**Retry separator search tries every candidate (2026-11-14).** The wide retry
no longer takes the first `8x ?? ?? 00 <flag> 01` hit inside the search span:
each candidate is tried in order and the first whose X span exact-fills up to
it, and whose Y span exact-fills up to the following one, wins (a lookalike in
a value token or the geometry filler can no longer shadow the real
separator). The strict pass still takes only its first hit. Whole-corpus
measurement: 0 of 2,153 (page, layer) values changed.

**Page-header name field: run escapes and 23-24 char names (2026-11-15).**
Three name-field forms follow `0a [00] 80 <type> <namelen+2> 00 00`
(`tree_opju._window_name`; surveyed over every header in the 359-file corpus):

- SHORT, names of up to 22 chars: `<namelen bytes> <trail >= 80>`.
- RUN ESCAPE: `<namelen bytes> c0 <ch> [<n> <n chars>] <trail 80-bf>`. `c0 <ch>`
  is `<ch>` x3 (Origin run-length-codes a char repeating three times); the
  optional literal after it is counted without the +2. `Graph c0 31 8e` =
  `Graph111`, `Graph1B c0 41 8c` = `Graph1BAAA`, `fig_ c0 43 06 Verror 89` =
  `fig_CCCVerror`, `D c0 41 01 B 91` = `DAAAB`, `T0dbde c0 39 04 e9a5 89` =
  `T0dbde999e9a5` (a 13-char hash-named book). The old reading took `c0` for the
  trail: the name came out truncated (`Graph`, `D`, `T0dbde`) when the escape
  closed the namelen run, and the page was not enumerated at all when it did not.
- LONG, 23-24 chars (Origin's short-name limit): the byte after the type is no
  longer the name length (`0x27` and `0x2a` seen) and there is no hi-bit trail;
  the name is the whole charset run, ended by `00`
  (`fig_SOPestimation_US06ou`, `ModulationTCRGraph_TEMPL`).

Two escapes in one name, an escape not followed by a trail, and runs outside
23-24 chars have no corpus evidence and are not read (fail closed). A missed
header is the same phantom-layer mechanism as the varint type: its anchors fall
into the previous page's span.

Oracle (Origin 2026b `%H`, `axis_ranges.json`, 96 projects, 2,187 graph pages):
pages the reader did not enumerate 17 -> 0 (the 686 `FitLine*`/`Residual*`/
`sparkline*` child graphs that carry no `0a`-framed header are a separate
documented gap); named figure pages Origin does not list 3 -> 0; per-(page,
layer) decoded layers 1,718 match / 2 wrong / 18 phantom -> 1,753 / 2 / 0. The
two wrong values (`OriginLab_Battery_Aging_Project` `Graph2` Y and `Graph3` X, a
span value shifted a slot) are identical on main and are pinned in
`KNOWN_DEFECTS`. Folder trees: 8 files that were flat now resolve (the window
ordinals cover the enumerated windows exactly); 3 keep their shape with
corrected window names (`T0dbde` -> `T0dbde999e9a5`).

Axis-record grammar extensions found in the same pass
(`opju_axis_real_form.py`): the span separator's lead byte can be `80` as
well as `81` (strict-`81` is tried first so every pre-2026-07-05 record
parses byte-identically); a span's final (step) token can carry one
trailing subfield byte (`83 03 14 40 02` = 5.0 + trailer `02`, vs Graph4's
`83 02 14 40`; only ever admitted in a span's last slot so `from`/`to`
splits are unaffected); and the Y-start scan reaches one byte further
(plen=5 records carry an 11-byte geometry payload the old 6-byte scan
missed by exactly one). Result: 51 of Hc2's anchors decode (was 32),
covering 38 of its 40 graph pages.

**X-span value-token grammar: length-headed first value, 1-byte flag
(2026-11-15).** Two X-span misreads, both pinned earlier as "value-token
defects", were one mechanism: the flag/header bytes in front of the first X
value were skipped by a fixed 2-byte rule and the value bytes then re-split by
the exact-fill search, which prefers three tokens over two.

- **`9T nn <nn bytes>` with `T + nn == 9`** (`96 03`, `97 02`; the only forms in
  the 359-file corpus, 98 01 once, undecoded): the first X value is `nn` compact
  bytes (reversed BE top bytes) delimited by its own header. `96 03 80 56 40 83
  02 24 40` is `to` = `0x405680` = 90, step 10 (`from` elided), but the fill
  search split it `80` + `56 40` = `-0.0`, 88 (three tokens, unique, accepted).
  Same for `96 03 40 60 40` (130 read as `[2, 128]`), `80 61 40` (140 read
  136), `40 9f 40` (2000 read `[2, 1984]`) and `97 02 3f 40` (31 read
  `[3.05e-5, 2]`).
- **A single `81..9f` flag byte before a run-first RLE value** (was: `91`
  only): `89 c3 ff 02 ef 3f 83 02 10 40 83 02 f0 3f` is `from` = `ff*6 ef 3f` =
  0.9999999999999999 (Origin's own `layer.x.from`), `to` 4.0, step 1.0; the
  2-byte rule swallowed the `c3` marker and read the tail as a bare double
  (4.0025). The hybrid reader's COM-verified `89 c3 33 03 eb 3f` (0.85,
  `symbol_kinds`) is the same token.

Whole corpus (359 files, every layer anchor, 4,199): 90 records change, all
with a first X token of one of these forms. Against Origin's axis ranges (47
files): 8 wrong values become correct (`histogram_released_viruses` `Graph2`;
`SOP_meas` `fig_SOPvsHPPC_A123`, `Graph3`, `Graph24`, `Graph12`, `Graph30`,
`Graph58` layer 10, `fig_AgingSummary`), 1 previously unrecovered layer is
recovered correctly (`Bqqbar` `Graph2`), 2 stay wrong only on Y
(`origin_scientific_colors` `ColorPage1` 7 / `ColorPage2` 12; X now 180 not 176)
and 2 phantoms keep their (page-name-escape) identity with corrected X. Every
record that matched Origin before is byte-identical. Of the 90, 77 have no
oracle: 56 `x_to` 88/54/124-style values become 90/55/125-style, and 21
undecoded layers now decode to round Origin-style spans (e.g. `[0, 800]`,
`[0.7, 3.3]` step 1).

**Y-span start grammar (2026-11-15).** The 13 Y-span misreads in the 76-file
oracle were three mechanisms, all visible in the bytes after the second
separator (`81 id plen 00 flag 01`):

- **The geometry payload opens with its own value token.** `82 03 fc 8c 40`
  (= 927.5) or `c3 66 02 7b 40` (= 438.4) is the layer-geometry double, not a
  Y value. The start scan began at the payload's first byte, so with `y_from`
  elided (0) the 3-token fill `[geometry, to, step]` beat the true 2-token
  fill and `y_from` read 927.5 / 438.4 / 731.17. The Y span now starts at or
  after the end of the first tagged/RLE token at `y_lo` (never inside it). All
  15 records the old scan started at `y_lo` were inverted (`from > to`) or
  Origin-wrong. This also fixed `y_to` 2 vs 4 and 1.0 vs 0.0 in the specimen
  family below.
- **A tagged value's literal run carries the next token's lead byte.** The
  stream is chunked: `8T nn <nn literals>` or `c2/c3 <byte> ctx <ctx
  literals>`; a lead-form RLE value's first byte is the last literal of the
  PREVIOUS chunk. `85 03 e8 3f` + `cd c2 cc 03 f0 3f 9a c2 99 02 a9 3f` is
  `y_from` 0.75 (`e8 3f`), `y_to` 1.05, step 0.05: nn = 3 counts `e8 3f` AND
  the `cd` that leads the RLE 1.05, so `e8 3f cd` is not a value (implausible,
  rejected). Read as `nn - 1` compact bytes + lead, accepted only when the
  byte after the run is `c2`/`c3` and the plain `nn`-byte reading failed.
  Evidence: 27 of 27 oracle-covered records this affects match Origin
  exactly (hyperspectral Graph4 + 26 previously-undecoded layers).
- **Specimen skeleton, no X-scale trailer.** `c3 66 <ctx> 7b 40 [ctx-2
  literals]`: ctx 02 = no `01`/`08 01` scale trailer, so the Y span's first tag
  (`8d`, `86`, `8e`) follows `7b 40` directly. `_parse_specimen_record` assumed
  `7b 40 01` and skipped 3 filler bytes, eating the tag (`8d 03 40 6e 40` =
  242 read as 240; `86 02 e0 bf` -0.5 read as +-3.05e-05). It now declines
  when the third filler byte is a value tag; the real-form reader decodes
  these. The corpus has 6 such records and 33 true specimen ones (`7b 40
  01`, `7b 40 08 01`) -- unchanged.

Oracle (76 files, decoded layers): 1549 match / 13 wrong / 16 phantom before
-> 1588 / 0 / 16 after (phantoms are the page-name-escape class above, unchanged).

**RLE value inside a specimen skeleton (2026-11-15).** XRD_no_card's Y span
`85 02 e0 bf | c3 66 02 25 40 | 83 02 f0 3f` is -0.5, 10.7, step 1.0 (the run
`c3 66` = six `66`s, ctx `02`, suffix `25 40` = 0x4025666666666666). The
specimen reader (`_parse_pair`/`_value_candidates`) offers a "skip 2 tag
bytes, read 1-3 compact bytes" candidate at every token start; at `c3` that
skipped the run marker and read `02 25 40` as a compact = 0x4025020000000000 =
10.50390625 -- the mantissa cut after two bytes. `c2`/`c3` at a token start is
an RLE marker, never a tag, so the skip candidates are not offered there; the
specimen reader then declines (it has no RLE token) and the real form decodes
the record (also yielding the tick steps, 10 and 1). Over all 359 `.opju` files
exactly one decoded record changes (this one); Origin 2026b COM, 102 oracle
files: 1773 match / 3 wrong -> 1774 / 2 wrong (the two left are the Battery
Aging value-shift defects, unchanged).

**Layer anchor = length-prefixed (2026-11-15).** A real layer anchor follows its
record-length varint (`b9 01`: a byte `>= 0x80`, then a final byte `1..0x7f`).
All 2,752 anchors in oracle pages whose anchor count equals Origin's layer
count carry it. The only two count mismatches in the 102-file oracle (`SOP_meas`
Graph6, `histogram_released_viruses` Graph1: 2 anchors, 1 Origin layer) are a
bare `03 00 00 5f` without it (`c0 ff` / `06 62` before). Corpus-wide, 6 anchors
inside graph pages lack it and none decodes; four are outside the oracle -- in
`Figure 6 Currents vary parameters` Graph3, anchors 10 and 11 are an id table
(`03 00 00 20 03 00 00 21 ...`) sitting BEFORE the real 10th layer, which was
numbered 12. A graph page that has at least one prefixed anchor now counts only
those in the layer ordinal (pages with none keep counting every match). The
layer frame is NOT a usable signal: 6 real anchors in oracle pages have no
`12 00 20 22` frame (composite/embedded layers).

**The axis record is run-length compressed; a 0.0 endpoint has no token
(2026-11-15, items 64-65).** Read as a byte stream from the anchor, a control
`0x80 | k` is a run of `k + 3` zero bytes, `0xc0 | k` a run of `k + 3` copies
of the next byte, each followed by a literal count and that many literals
(runs shorter than 3 stay literal, which is why separators carry bare `00 00`).
The anchor's own `03` is a literal count (`00 00 1f`). A tagged value `8T nn
<nn>` is a zero run plus the double's top `nn` bytes; `c2`/`c3` are the
repeat runs; the `9T` X lead is a zero run long enough (`0x10 | T`) to include
the record prefix. Expanded, the X span's `from` sits at offset 15 of the
record in every layout checked (Figure 6 Graph3, Battery Aging Graph1:
`8f 02 59 c0` = 18 zeros + `59 c0`, i.e. 12 prefix bytes and -100's 6). Two
consequences, both proven against Origin 2026b COM `layer.x/y.from/to`:

- **Which endpoint is zero (item 64).** A 0.0 endpoint's 8 zeros merge into
  the next token's run, so the span has only two value tokens, and the reader
  always took the zero to be `from`. The step token says which: its run
  covers its own value's low zeros plus whatever zero bytes precede it.
  Figure 6 Graph3 layer 9's Y is `85 02 54 c0 | 8b 02 34 40`: the step run is
  14 = 20.0's 6 + 8, so `to` is the zero, Y = (-80, 0), step 20 (Origin:
  -80, 0); it had decoded (0, -80). The value's share of the run is 8 minus
  its literal count (a literal `00` is not a run byte). A surplus of 0 is the
  historical from-elided reading; any other surplus, or fills that disagree,
  declines the whole record, not just that span start, so a later misaligned
  start cannot decode instead (`opju_axis_zero_slot.py`). Corpus: exactly 9 records change, all
  `(0, -a)` -> `(-a, 0)`: the 5 pinned Figure 6 layers, plus BD_SC_all,
  BD_TC_all, RSOS_SC_all and RSOS_TC_all (Y (-66.76, 0)); no record drops.
- **The specimen step tag (item 65).** `_parse_specimen_record` found the X
  and Y steps by searching for `83 02`, but that is how ANY value with two
  significant bytes encodes after a token ending non-zero: `83 02 48 40` is
  48.0. Battery Aging Graph3's X `8f 02 28 40 | 83 02 48 40 | 84 01 40` (12,
  48, step 2) was read (0, 12); Graph2's Y `85 02 e0 bf | 83 02 08 40 | 83 02
  f0 3f` (-0.5, 3, step 1) was read (0, -0.5). The step token must now end
  where the next field begins: X's step is the `83 02` token ending at
  `_Y_TRANSITION` (else the specimen parser declines and the real form, which
  decodes the full span, takes the record); Y's is the first `83 02` token
  followed by an end separator (the real form's admitted-flag `_SEP_WIDE`
  gate), so a tag-shaped `to` is stepped over. The hybrid parser shares both
  checks. Corpus: 11 records
  change (both Battery layers, Hc2 data Graph33 (x2 copies), airfoil Graph1,
  the five OriginAgent `demo*` projects, Fiber_CSV Graph1), all from a
  one-slot-early `(0, a)` to a full span; the 21 records where both parsers
  agree are untouched.

Oracle (103 files): 1,777 match / 7 wrong / 0 phantom -> 1,784 / 0 / 0. The 13
changed records it does not score were checked over COM separately, and all
match Origin (`docs/origin_re/validation_log.md`, 2026-11-15).

- **Category-axis layers: the END separator ends `02` (2026-11-15,
  ORIGIN_PLOT_TYPE_PARITY item 6).** Box / violin / strip layers write
  `8x <id> <plen> 00 <flag> 01` before the Y span as usual but
  `8x 35 08 00 00 02` after it. A fourth, retry-only pass of
  `_parse_real_record` admits `02` on the end separator only
  (`opju_axis_sep_last.SEP_END_02`); `02` on BOTH separators (59
  workbook-embedded graph records) stays undecoded. Plot corpus: 30 / 33 box /
  violin / strip layers now decode, every one equal to Origin's
  `layer.x/y.from/to`; real corpus: 50 new layers in 9 files, 50 / 50 equal
  to COM, 0 changed records.
- **Curve record byte 76 is the plot type in `.opju` too.** The byte
  `opju_plot_gates` reads for error bars equals Origin C
  `DataPlot::GetPlotType()` on every plot of the 231 built plot-corpus
  specimens (25 types). 206 (box, violin, strip -- one code; the page
  template tells them apart, `opju_stat_plots`) and 219 (histogram) curves
  carry record X id 0 (`xof` = `_A`, no X column) and import from their Y
  alone (`x == ""`, `plotType`); 203 column curves carry `plotType: column`
  when they are the only column series of their layer.

**Validation.** File-level `plots.json`: unchanged 36/36, 0 wrong (table
above, now resolved via ids). Per-graph vs the populated `index.json`
oracles (`tools/origin_trial/score_curve_bindings.py`'s per-graph section +
`test_realdata_hc2_per_graph_bindings_vs_index_oracle`):

| oracle graph (Hc2) | oracle plots | decoded | verdict |
|---|---|---|---|
| Graph1 | DA!E/G/I | same | **exact** (axis ranges also exact) |
| Graph2 | DA!AH (id 132, added post-hoc) | same | **exact** |
| Graph4/6/8/10/11 | E/G/I of D3/D8/L2/L4/D5 | same | **exact** (Graph8/10 ids > 255) |
| Graph5 | D3!I | none | **missing-only**, 0 wrong (see below) |
| FitLine*/Residual*/G (51) | Book2 fit-report refs | unnamed embedded figures | unverifiable per-graph; their decoded tokens (Book2!C/D/E) are in-oracle |

0 wrong bindings anywhere. Documented negatives — do not re-chase without
new evidence:

* **Graph5** — a duplicate-window graph whose curve objects carry no id
  token at all. Its `_202`/`_232` sub-objects contain
  `90 00 80 <tag> 01 89` bytes whose `0x89` *coincidentally* equals its
  true column id 137 — the same constant appears in every graph page of
  the corpus (`_202`/`_232`-named style objects, values 0x89/0x02)
  regardless of what is plotted: style boilerplate, chased and refuted.
* The embedded fit-report graphs' fit-CURVE overlays (`FitNLCurveN!B` …)
  are not token-encoded anywhere in the byte stream.
* Graph19 / Graph34's axis records still fail both separator forms
  (flag-token + bare-literal X spans that defeat the exact-fill).

#### 6.2.3 Map plots: matrix objects and Z columns (2026-11-15)

A heatmap (105) / contour (226) / image (220) token names the matrix
object's own column record in the matrix book's page span: designation
code 0, an EMPTY short name, offset-38/37 flags `0x60`/`0x01`, associated
id 0 -- one per one-matrix book. An XYZ contour (243) or a scatter on a
`Ternary`-template page names a Z column (code 5, flags `0x60`/`0x00`)
whose offset-35 associated id is its Y and whose Y's is its X: Origin's
range is `(X, Y, Z)` / `(A, B, C)`. COM-proven on the plot corpus and on
the 5 decodable real matrix maps (`opju_map_plots`; plan
`ORIGIN_PLOT_TYPE_PARITY_PLAN` item 7). The colour map (Plot Details
`ColorMap` Min / Max / levels) follows ~560 bytes after the token,
outside the 519-byte curve record, and is not decoded yet.

**Colour scale of a heat map (ledger F-1525).** In the expanded sparse stream after the plot's curve token (first
within 4096 bytes):

| Offset | Content |
|---|---|
| +0 | `u32 0x60` |
| +4 | `u32 N + 25` |
| +8 | `u32 N`, the number of colours |
| +28 | `00 00 00 00 fc 08 00 00 04 00 00 00` |
| +290 | `N + 3` entries of 64 bytes: `u32` colour, `f64` level at +8 |

The entries are: a head (not read), the below-range colour, `N` pairs of colour `k` and level `z_k`, and the
above-range colour with `zmax`. A colour is `0x01BBGGRR`, a 0-based index into Origin's 24 colours, or
`0xFFFFFFFC` for none. Band `k` is `[z_k, z_k+1)`; the last band includes `zmax`. A value is compared with the
stored level itself: Origin stores 3.33e-16 where 0 was meant on some pages, and draws zero cells in the lower band.
The evidence that the index is 0-based (17 is white) is Origin's own picture of the pages, which shows white and no
pink there; `layer.cmap.color` reads the raw index back.

### 6.3 Origin → quantized figure mapping + gap list

Both readers emit a flat list of plot-state snapshot dicts (`name`, `layer`,
`x_from`/`x_to`/`x_log`, `y_from`/`y_to`/`y_log`, `source_hint`,
`n_curves`, `annotations`) — one dict per LAYER, not per window (item 36) —
shipped in the import payload
(`figures.extract_figures` / `figures_opju.extract_figures_opju`), surfaced
in the frontend's Library "Figures" section
(`frontend/src/components/Library/FiguresSection.tsx`). Resolving a
figure's `source_hint` to an actual imported dataset is a heuristic
(`lib/originFigures.resolveFigureDataset`); an unresolved figure shows
disabled with the hint in its tooltip rather than guessing.

**A stale `source_hint` is a genuine dangling reference, not a decode
bug (decode-plan item 40, confirmed 2026-07-09).** `PNR.opj`'s `0p023`
and `Graph46` both decode a clean, isolated, correctly-NUL-terminated
`source_hint` of `"Pd"` (no garbage around it) that never resolves to any
imported dataset. Confirmed genuinely unresolvable, not a decode error: a
full scan of every window header in the raw file (223 total, both graph
and worksheet) finds no book or sheet named `"Pd"` or containing it
anywhere, in this or any other window — the source book these two graphs
were built from was deleted from the project after the graphs were made
(Origin does not purge a graph's own stale display-name field when its
source worksheet goes away), and their curve anchors don't resolve either
(their column ids no longer exist in `column_id_map`). Correctly
surfaces as unresolved in the Library; nothing to fix.

**Proposed mapping** (design target for a richer FigureDoc entity, per
`ORIGIN_GAP_PLAN.md` #12 — partially realized by the shipped
plot-state-snapshot dicts above):

| Origin (recovered) | quantized target |
|--------------------|-------------------|
| Graph window name | figure name (`.opj` only — `.opju` has no recoverable name) |
| Layer (`_cart_object`) | one plot/panel |
| 2 layers, shared X, 2 Y ranges | dual-Y |
| Curve (`type 0x07` + DataPlot) | a plotted series |
| Layer source book short-name | resolved dataset (via `source_hint` heuristic); `.opju`'s curve tokens additionally give exact `{book, x, y}` pairs (100% precision/recall against the oracle, §6.2.1) attached wherever the per-figure attribution heuristic finds a home for them |
| X/Y range | axis limits |
| X/Y scale log | axis log flag (exact where solved, heuristic otherwise) |
| Axis title | axis label (Origin escapes stripped) |
| Legend | series labels / curve count (incl. composite `\l(layer.plot)` legends, distributed per layer — §6.1) |
| Text/line annotations | annotation list |
| `Rect*` region shapes | per-layer `region_shades` (data-coord extents + fill — §6.1) |

**Permanent gaps** (Origin features quantized cannot express / recover
yet):

- **Curve→column binding.** `.opj`'s DataPlot column selector is
  permanently undecoded — restored figures resolve to a *book*, not exact
  column pairs. `.opju`'s curve token IS decoded (§6.2.1, item 35 CLOSED,
  100% precision/100% oracle-covered recall) but per-figure *attribution*
  (which curve belongs to which decoded figure) remains a lossy heuristic
  — a correctly-resolved `(book, column)` pair can still land on the wrong
  figure within a file, or all pile onto one composite/last figure, so
  restored figures don't always split curves exactly the way Origin's own
  layer layout would.
- ~~**Curve→column binding (`.opj`)**~~ — **solved 2026-07-04** (§6.1.1,
  item 11): every curve's own global column id, independently confirmed
  against that id stamped in the column's own workbook-storage block. 100%
  precision, 45/70 (64.3%) of the combined Moke+XRD oracle — the remaining
  25 refs are two structurally distinct, out-of-reach window kinds
  (FitLinear report graphs; per-column sparklines), not undecoded curves.
  No longer a gap for `.opj`.
- **Curve→column binding (`.opju`) — per-figure attribution.** `.opju`'s
  curve token IS decoded (§6.2.1) but per-figure *attribution* (which curve
  belongs to which decoded figure) is a lossy heuristic that drops most
  curves for composite/derived real-corpus graphs — so `.opju` figures
  commonly still restore to the whole book rather than each curve's
  specific X/Y pair (plan item 35, open: no oracle exists to close the
  attribution gap). Unlike `.opj` (whose curves are scoped by the same
  window-based walk the rest of the figure decode already uses), this
  attribution problem is specific to `.opju`'s regex/anchor-based scan.
- ~~**Multi-layer window recovery (`.opj`)**~~ — **solved 2026-07-04**
  (item 36, §6.1): every layer of a graph window (not just its first) is
  now recovered as its own figure dict — axis range, curves, curve count,
  and annotations all scoped to that layer, positionally attributed and
  validated exactly against Moke's `Graph4`/`Graph7`/`Graph10` (2/2/4
  layers). What remains open is UI *representation*, not backend
  *recovery*: quantized's plot surface still has no dual-Y/stacked-panel
  view to render N linked layers as Origin composed them — the recovered
  dicts are there, one per layer, for a future frontend feature to consume.
- **Multi-layer free layout (UI target).** Backend recovery of every layer is
  no longer the gap (see above). The frontend now preserves N independently
  positioned/sized layers, including overlaps and insets, when every layer
  has a validated page-relative rectangle; missing/invalid geometry still
  fails closed to an ordinal stack. Arbitrary >2-axis semantics remain lossy
  *to render*, not to decode.
- **>2 Y axes / independent top-right axes** (`XT`,`YR` with own scales).
- **Rich text** (super/subscript, Greek, per-run font/color/size) — best
  effort via an escape→Unicode transform, dropping per-run styling.
- **Non-linear scales beyond log10** (probability, reciprocal, ln, log2,
  axis breaks) — not representable.
- **Per-curve fill-under, drop lines, split symbol edge/fill, connect
  style** (spline/step/B-spline) — partially or not modelled.
- **Per-curve hidden/visibility flag (`.opj`) — investigated 2026-07-09,
  UNRESOLVED (decode-plan item 42).** `PNR.opj`'s reflectivity graphs
  (`Graph25` and its `40Oe`/`7kOe`/etc. siblings, all built from the same
  `R++`/`R--`/`T++`/`T--` book layout) each carry 6 curve anchors per
  layer (`C`=R++, `E`=R--, both `style="scatter"`, genuinely plotted;
  `D`=dR++, `F`=dR--, `Y-error`-designated, correctly hidden already by
  the dataset-level `originHiddenChannels`/`Y-error` mechanism, unrelated
  to this gap; `G`=T++, `H`=T--, plain `Y`-designated `style="line"`
  curves that Origin's own render does NOT draw at all — visible only as
  a flat legend swatch — confirmed against the live-Origin PNG oracle on
  multiple siblings, not just `Graph25`). quantized currently plots `G`/`H`
  as two extra visible series since nothing marks them hidden. Searched
  for a byte-level flag by diffing the confirmed-hidden `G`/`H` anchor
  records against the confirmed-visible `C`/`D`/`E`/`F` anchors in the
  same layer, AND against 5 confirmed-visible `style="line"` curves
  elsewhere in the same file (`Graph1`'s 4-layer SLD profile, oracle
  labelled "Nuclear SLD" and genuinely drawn) as an independent positive
  control: the group-role byte (offset 6), the style byte (offset 76,
  already the decoded line/scatter field), symbol-kind (offset 23), and
  two exploratory bytes (offsets 15/17) were all checked — none separates
  hidden from visible (offset 17 read `0x01` on BOTH the hidden `G`/`H`
  pair AND every visible `Graph1` line curve, ruling it out). No
  byte-proven mechanism found; left undecoded rather than guessed. A
  future pass needs more independent hidden-vs-visible ground truth
  (ideally a COM oracle querying `layer.plotN` visibility across many
  curves) to isolate the real flag.
  - **Re-investigated 2026-07-11, still UNRESOLVED, confound now proven
    total.** A far larger controlled byte-diff: gathered *every* resolved
    curve anchor in `PNR.opj` (1096) and bucketed the reflectivity ones by
    the visual oracle into HIDDEN-LINE (`T++`/`T--`, 218 anchors),
    VISIBLE-SCATTER (`R++`/`R--`, 218) and VISIBLE-LINE (`Graph1`'s SLD
    profile, 5) — the style byte @76 confirms line=`0xC8` for both line
    groups, scatter=`0xC9`, so style is controlled. The decisive test: a
    real visibility flag must read one value for HIDDEN and the SAME other
    value for BOTH visible groups (regardless of style/book). **No anchor
    byte (0–518) passes it** — every offset that separates HIDDEN-LINE from
    VISIBLE-LINE (12, 27, 29–31, 105, and the colour region 306–314) is
    confounded: VISIBLE-SCATTER matches HIDDEN there, so those bytes track
    book-family or style, not visibility. The colour fields are the
    strongest single difference (HIDDEN `T++`/`T--` symbol-colour u32 @306 =
    `0x00000000`, VISIBLE-LINE @306 = the `0xFFFFFFF7` auto sentinel) but
    are unusable as a flag: HIDDEN-LINE and VISIBLE-LINE coincide *exactly*
    with book-family (every hidden line is a `T`-column in a reflectivity
    book; every visible line is an SLD column in a profile book), so nothing
    in the corpus separates "hidden" from "which book authored it". Remains
    an honest gap: no fix ships without ground truth that breaks the
    book/visibility confound (a `layer.plotN.show` COM sweep, or a project
    with a hidden line-curve in a profile book / a visible line-curve in a
    reflectivity book).
- **Axis-title unit vs. worksheet-column unit mismatch (`.opj`) —
  investigated 2026-07-09, UNRESOLVED (decode-plan item 42).** The same
  `PNR.opj` reflectivity graphs' decoded X range (e.g. `Graph25`:
  `(0.0005, 0.15)`) is exactly the book's own raw `Q` column values
  (`origin_column_names`' X column, metadata `x_unit = "A-1"`, i.e.
  Å⁻¹) — but the figure's own manually-typed `x_title` reads
  `"Q (nm⁻¹)"`, and the live-Origin PNG oracle's real rendered axis
  spans roughly 10× wider (~0-1.6, confirmed by a direct zoomed-pixel
  read of the tick labels, ruling out an initial misreading of the same
  image) — exactly the Å⁻¹→nm⁻¹ conversion factor (1 Å⁻¹ = 10 nm⁻¹).
  The decoded axis-range OFFSETS themselves (15/23 X, 58/66 Y) are not in
  question — they are oracle-verified exact on Moke/XRD/hc2convert, and
  a project-wide grep confirms the `x_unit`/`x_title` mismatch is
  consistent (real Å⁻¹ data, an nm⁻¹-labelled axis) across this whole
  PNR project. Origin evidently renders using a real unit conversion
  quantized does not apply; no scale-factor byte field was found in the
  layer-continuation record to decode this generally (the two candidate
  numbers, from-worksheet-unit-string and from-axis-title-string, are
  both plain text, not a binary field), and a blind "always ×10 when the
  unit strings look like a length mismatch" heuristic was rejected as
  unproven/overfit for a single project rather than shipped. Left
  undecoded; the plan item narrows to this evidenced-but-unfixed root
  cause rather than "wrong layer"/"wrong offset", both of which are ruled
  out.
  - **Re-investigated 2026-07-11, still UNRESOLVED, "no stored factor" now
    proven.** Two exhaustive scans closed the two remaining places a rescale
    could hide. (1) Every LE float64 in the layer-continuation block was
    enumerated for `Graph25`/`40Oe`/`7kOe`: the block holds *only* the raw
    Å⁻¹ range (@15/@23) and step — no double reads the rendered range
    (~1.5–1.7 nm⁻¹) and none reads a bare ×10 (the `10.0` at layer offset 66
    is the *Y* range, e.g. `40Oe` Y=(1e-8, 10)). (2) The `__BCO2` axis-config
    storage (the 546-byte block) *does* contain a literal `10.0` (@368) and a
    `1.5` (@48) — but a byte-diff proved them CONSTANT boilerplate: they read
    identically in non-rescaled controls (`Moke`'s Oe-axis `Graph3`, `XRD`'s
    2θ `Graph1`), and the two 546-byte blocks are byte-identical in every
    double field between a rescaled and a non-rescaled graph — no field
    encodes a per-graph factor. This is the exact "mistook a constant for a
    scale" trap the line-width RE already documented. Conclusion: Origin
    renders the ×10 from the axis UNIT itself (its built-in Å↔nm knowledge:
    the column is `A-1`, the axis title is typed `nm⁻¹`), not from any stored
    numeric field. Recovering it would require a unit-string→factor
    conversion table keyed off those two text strings — precisely the blind
    heuristic rejected above and by the Graph25-×10 precedent — so nothing
    ships. Note the same Å↔nm rescale also affects `Graph1` (Z stored in Å
    `2950–3700`, rendered ~295–370 nm, i.e. ÷10) — it is a project-wide unit
    convention, not a `Graph25` quirk, reinforcing that a per-graph byte was
    never the mechanism.
- **Arrow/line annotations with arrowheads** — quantized `refLines` are
  axis-parallel only; `Line*` objects (type `0x22`) ship their text (if
  any) but not their geometry. ~~Box/region annotations~~ — **decoded
  2026-07-11** (item 41, `Rect*` type-`0x31` region shapes → per-layer
  `region_shades`, see §6.1); fill *transparency* remains undecoded
  (render-side presentation choice, documented in §6.1).
- **X-scale type bit (`.opj` only)** — still heuristic-only there: no
  `.opj` log-x graph exists in the corpus and Origin ≥2023 can't write
  `.opj` to make one, so the `.opju` X flag's twin (if any) can't be
  isolated from constants. `.opju` X-scale is EXACT since 2026-07-06
  (`_real_x_log_flag`, both record forms); see §6.1/§6.2.
- ~~**Y-scale type bit**~~ — **solved 2026-07-04** for both containers (no
  longer a gap): `.opj` payload offset 98/99 (§6.1) and `.opju`'s real-form
  Y flag before the `00 10 10 00` marker (§6.2) are both exact, `01 00`
  linear / `08 01` log10, validated against >300 layers corpus-wide.

### 6.4 Graph templates (`.otp`/`.otpu`) → quantized `GraphTemplate` (decode-plan #21, gap-ecosystem item 5)

**Container: confirmed, not a new family.** `io/origin_project/templates.py`.
Both template extensions are the SAME CPY container family §2 already
documents — `.otp` opens with `CPYA` (the corpus's `SLD_DoubleY.otp` is
`CPYA 4.3227`, an older sub-version of the family the `.opj` reader already
handles), `.otpu` with `CPYUA` (all four corpus `.otpu` files are
`CPYUA 4.3380`, byte-identical preamble to a real `.opju` up through the
`PrvwOPJU` preview preamble of §2.2). No new container RE was needed.

**What decodes with ZERO new byte-level RE — the existing figure decoders,
pointed at a template's raw bytes.** `figures.extract_figures`/
`figures_opju.extract_figures_opju` take raw file bytes, not a parsed
workbook — a template's graph window(s) are laid out exactly like a
project's own, so axis ranges, log flags, titles, legend text/labels, frame
and page geometry all decode verbatim against 4 of the 5 corpus templates
(`SLD_DoubleY.otp`, `PNR-SF.otpu`, `SLDdouble.otpu`, `UnpolFresnelNR.otpu`).

**What does NOT decode via the existing curve-binding path: curve style —
solved differently.** A template carries no workbook columns, so
`opj_curves.extract_curves`/`opju_figure_curves.extract_curves_by_id` (which
bind a curve to `(book, x, y)` via a global column-id lookup built by
scanning the project's OWN column-storage blocks — §6.1.1/§6.2.1) always
find an empty id map for a template file, silently dropping every curve
even though its raw style record is present and fully decodable on disk.
Confirmed by direct byte-level recon: every corpus template carries real
`curve_style_color.style_fields`-decodable records (explicit RGB colors,
line/scatter, line width, symbol size) with **no book/column resolution
required at all** — the style lives entirely inside the curve's own anchor
record (`.otp`) / sparse id token (`.otpu`), the identical record
`curve_style_color.py` already decodes for real projects. `templates.py`
reuses ONLY the style half of those two decoders — `_template_curve_styles_opj`
scans for the same `01 00 00 00 <id>` anchor + DataPlot-magic pairing
§6.1.1 documents but skips the `id_map`/`x_columns` binding step entirely;
`_template_curve_styles_opju` finds every `opju_figure_curves._CURVE_TOKEN`
match and reconstructs its style record via the existing
`curve_style_color.opju_style_record`, independent of
`opju_figure_curves.column_id_table` (empty for a template by construction —
no workbook column ever assigns the token's id). Book/x/y stay permanently
absent for a template's curves by design, not by gap — there is no dataset
for them to name.

**`PNR.otpu`'s axis record (decoded since 2026-11-20).** Its single axis
anchor (`03 00 00 1f`) parsed as `None` under all three token-at-a-time
`.opju` forms (specimen, real, hybrid). It is the sparse-encoded `.opj`
layer block that `opju_layer_record` reads at fixed offsets
(`docs/origin_re/opju_layer_record.md`), so the template now decodes in
full. A template whose axis record no form reads still degrades to a
styles-only partial (`overrides: null`, `seriesStyles` populated) rather
than failing the whole import or guessing an axis record.

**Mapping to `GraphTemplate` (`frontend/src/lib/figuredoc.ts`) — honestly
partial.** `name` is the file stem; `style` stays the fixed string
`"default"` (Origin templates carry no quantized preset concept to
recover). `overrides` (`FigureOverrides`) comes from the template's FIRST
decoded graph layer only:

| Decoded (figure-layer dict) | `FigureOverrides` key | Notes |
|---|---|---|
| `x_from`/`x_to` | `x_lim` | only when both finite and distinct |
| `y_from`/`y_to` | `y_lim` | only when both finite and distinct |
| `legend_labels`/`legend_pos` | `legend.show`/`legend.loc` | `loc` = nearest-quadrant string (`"upper right"` etc.), mirroring `frontend/src/lib/originFigures.ts`'s `originLegendPos` |

A template with >1 layer (a double-Y style like `SLD_DoubleY.otp`/
`SLDdouble.otpu`) has no way to carry its 2nd layer's own Y range in this
shape — `GraphTemplate` itself has no multi-layer/y2 concept — so that
layer's style is simply not represented; this is a target-**shape**
limitation, not a decode failure. Every other `FigureOverrides` key (`grid`,
`ticks`, `spines`, `margins`, `font_size`/`font_name`, `annotations`) has no
isolated on-disk field this codebase decodes (§6.3's permanent-gaps list
already covers grid/ticks/font) and stays absent.

`seriesStyles` (`ExportSeriesStyle[]`) is built from EVERY decoded curve
style record found in the file, in on-disk order — since `GraphTemplate.
seriesStyles` is already one flat list with no per-layer grouping, collapsing
a multi-layer template's curves into one file-wide list matches the target
shape's own limitation rather than adding a new one:

| Decoded (`curve_style_color.style_fields`) | `ExportSeriesStyle` key | Notes |
|---|---|---|
| `style == "scatter"` | `marker: true, width: 0` | hides the connecting line, mirrors `originCurveSeriesStyle` |
| `style == "line"` | `width: 1.5` | overridden by a decoded `lineWidth` below |
| `color` (`#RRGGBB`) | `color` | direct |
| `symbol` (any shape) | `marker: true` | **no shape field exists in `ExportSeriesStyle`** — a decoded marker glyph (square/circle/triangle/…) only turns the marker on; the glyph itself is a genuine, permanent target-shape gap |
| `lineWidth` (pt) | `width` | only when `style != "scatter"` |
| `symbolSize` (pt) | `marker_size` | only once a marker is already on |

**Corpus summary (5 template files, all local-only, never committed):**

| File | Container | Layer(s) decoded | Curve styles decoded | Notes |
|---|---|---|---|---|
| `SLD_DoubleY.otp` | CPYA 4.3227 | 2 (double-Y) | 5 | full template |
| `PNR.otpu` | CPYUA 4.3380 | 1 | 6 | full template (axis record via `opju_layer_record`, 2026-11-20) |
| `PNR-SF.otpu` | CPYUA 4.3380 | 1 | 12 | full template |
| `SLDdouble.otpu` | CPYUA 4.3380 | 1 | 5 | full template |
| `UnpolFresnelNR.otpu` | CPYUA 4.3380 | 1 | 3 | full template, legend position resolved |

**Import surface.** `GET /api/import/template?path=...` (server-visible
path, same containment guard as `routes/parsers.py`'s `/import`) and
`POST /api/import/template/upload` (`routes/import_template.py`) — a
SEPARATE surface from `routes/parsers.py`'s dataset importers, since a
template carries no `DataStruct` at all; `.otp`/`.otpu` are deliberately
**never** registered in `io/registry.py` (the single-registry rule governs
data parsers, not style presets). The frontend wrapper (an `api.ts` client
method + an "Import Origin template…" UI hook-in landing the result in the
saved graph-templates store) is explicitly out of scope for this item and
stays booked in `plans/GAP_ECOSYSTEM_PLAN.md`.

---

## 7. Notes windows & results-log recovery

**Shipped** (`notes.py`; both containers share one byte-level scanner).

**Results log.** Origin's *results log* — the running record of every
analysis operation (fits, subtractions, smoothing) with parameters and
outputs — is plain text in both containers' windows/trailing-storage area,
shaped as timestamped records:

```
[5/6/2019 15:16:34 "" (2458609)]
subtract_line(subtract_line)
  Input
    iy(Input) = [Book4]Sheet1!(C"H",M)
    ...
```

`results_log()` collects printable runs (≥40 chars) containing at least one
timestamp-record header (`[D/D/YYYY H:MM:SS ...]`) — OriginStorage XML,
LabTalk scripts, and other internal text never match that shape, so
nothing is scraped speculatively. Lands in
`metadata['origin_results_log']`. This is fit *provenance*, not data — and
the *unreliable* source (contrast with the structured windows-section
metadata of §4, which is authoritative for names/units).

**Notes windows** (free-form user text pages) sit in the `.opju` (CPYUA)
windows section as a tight, contiguous pair of length-prefixed records:

```
93 <nl> <window-name> 00   0a <tl> <note-text> 00
```

— a `0x93` window-name record (`nl` counts name+NUL) whose NUL butts
directly against a `0x0a` text record (`tl` counts text+NUL). Validated
against a known-content specimen (`notes_probe.opju`, planted text
"QZNOTE line one/two"): the pattern recovers the exact two lines AND
matches **zero** records across the whole real corpus (none of which carry
a notes window), so it attaches nothing speculatively. Notes land in
`metadata['origin_notes']` as `{window_name: text}`. The scan is
byte-level, so it also runs over `.opj` (CPYA) — likewise
false-positive-clean on the corpus, but with no known-content oracle
(Origin 2023+ cannot write `.opj`, so no notes-window specimen can be
produced for it).

Both scans run once per file (`origin_project/__init__.py::_with_provenance`)
and ride only the primary dataset (and the first book of a multi-book
read) — they're project-global, not per-book.

---

## 8. Export: writing Origin projects

**Cross-platform path (recommended, always works):** `io/origin.py`'s
`format_origin_script` (single dataset) / `format_origin_project_script`
(multi-book) produce a CSV + a LabTalk `.ogs` script that rebuilds
designations, long names, units, and an optional graph when re-run inside
Origin. Route-exposed at `POST /api/export/origin` and
`POST /api/export/origin-project`. This path has no version dependency and
is MATLAB-parity tested.

**Native `.opj` writer** (`writer.py::opj_bytes`/`write_opj`, route
`POST /api/export/opj`): Origin ≥2023 dropped *writing* `.opj` but still
*reads* it, so a native CPYA writer reaches every Origin version — the
highest-value export lever.

**Status: LOADS IN REAL ORIGIN (2026-07-07, plan item 34 closed).** The
loader's full requirement set was pinned by the PN/PJ/PK/PT/PU/PW COM
probe series (`docs/origin_re/validation_log.md`, 2026-07-07 entry) and
the writer emits exactly that shape (`writer_blocks.py` holds the
sanitized byte templates + the measured field model):

* **stream** — header line + 123-byte fh block; per column
  `[NULL][147B column header][data block]` (name @88, filled/allocated
  row u32s @25/@6); `NULL NULL`; per book a window section: window header
  (short name @2, long name at the 195-byte prefix's end anchored by
  `@${`), the 365-byte `Pd` sheet sub-header (row count u16 @82), the
  `__LayerInfoStorage` record group (a window section must carry at least
  ONE `133B/72B/content` record group or the load is refused), then per
  column a 519-byte property block + a `LongName\r\nUnit\r\nComment`
  label block. **Worksheet window sections are separated by SIX null
  blocks** (two folds the next book into the previous one); three nulls
  close the stream.
* **column ↔ dataset binding** — the 519B property block's u16 serial @4
  is matched against the dataset's **1-based ordinal in the file's stream
  order**; @30 is the constant 9; @35 carries the associated X column's
  serial (0 on X/disregard columns); @38 is 0x51 X / 0x61 Y / 0x41
  disregard; @51 is the 1-based X-group index. Wrong values here do NOT
  refuse the load — the columns silently render EMPTY (the PU5 probe's
  failure mode), so this block is the writer's most safety-critical spot.
* **tail** — params section, NULL + project record, a note list that
  CONTAINS a `ResultsLog` note (presence required, content free), NULL,
  the `37 + len(tree)` scalar, the constant 16-byte id blob, the folder
  tree, and a global-storage section of exactly 8 indexed records
  (content lax — three constant records + five empties suffice; even
  dialog-state XML referencing nonexistent windows is accepted); plus the
  file-size u32 at fh offset 115. Everything else measured lax (fh's
  seven `rand()`-like u32s, tree window ordinals, storage content).

Verified live on Origin 2026b: single-book, multi-book, and synthetic
(NaN-cell) writer outputs all `app.Load` = True with the right book
count, and expASC re-exports are **value-exact with correct names and
units** (`tools/origin_trial/probe_opj_loader.py verify`). Re-verify per
license window via the validation-log checklist.

**Interchange audit follow-ups (2026-11), writer side only — reader parse
rules unchanged:**

* Value columns carry their declared designation (`column_designations` +
  the live `error_roles`, `io/_column_roles.py`): Y, Y-error, X-error,
  label, disregard, Z, or a further X, which opens the next X group (@51
  its 1-based index; the reader's nearest-preceding-X rule). @35 is the
  associated column's serial: a Y column's X; a Y-error / X-error / label
  / Z column's nearest-preceding Y; 0 on X and disregard. Measured over
  every `.opj` in the local corpus (64 files): Y → its X in 977/989
  columns with a preceding X; Y-error/label/Z/X-error → the preceding Y in
  40/40; those four designations all carry @38 = 0x61 (or 0x60). X
  columns carry @35 = 0 in 120/149 — the 29 nonzero values are not
  understood and the writer always writes 0.
  **UNVERIFIED IN ORIGIN:** every shape in this list round-trips through
  our reader in CI and matches the corpus where stated, but the live probe
  series above loaded only single-X books of X/Y columns. A multi-X,
  error, label, disregard or Z column, a comment row, or an escaped title
  has not been opened in real Origin.
* The label block's third row carries the column comment; text outside
  Latin-1 is written as Origin's `\(xHHHH)` escape (μ → µ, Å-sign → Å
  first), never `?`. A literal `@${` in user text (the storage marker the
  reader cuts at) is written `\(64)${`. Book TITLES escape Latin-1
  letters too (`Å` → `\(x00C5)`): Origin stores ANSI characters raw
  there, but our reader accepts a title only when every byte is printable
  ASCII, so the raw form cannot round-trip (no corpus title contains a
  high byte, so neither form is measured).
* The window header ALWAYS uses the `@${` marker form, repeating the short
  name when there is no long name: the 197-byte no-marker variant sent the
  reader to its v4.3227 printable-run fallback, which titled such books
  `BA` (template bytes). Book short names are ASCII letters/digits with a
  leading letter (Origin's Short Name rule), ≤16 characters so
  `<book>_<column>` fits the 147B header's 23-byte name field.
* The fh file-size u32 also backs an import-side completeness diagnostic
  (`integrity.py`): an `.opj` shorter than its recorded size is reported
  as truncated (`file_truncated` in the fidelity manifest). The fh block
  grows across versions but the u32 stays at payload offset 115 —
  measured (files matching exactly / files): 4.3295 123 B 1/1; 4.3380
  123 B 28/28; 4.3386 123 B 1/1; 4.3445 124 B 11/11; 4.3478 124 B 2/2;
  4.3522 132 B 1/1; 4.3551 132 B 6/6; 4.3778 146 B 2/2. Versions 4.2673
  (39 B), 4.2946 (107 B) and 4.3116 (111 B) have no such field. The check
  is gated to exactly the eight measured versions; `.opju` is unchecked.

---

**Multi-sheet books and names (2026-11-13).** `opj_bytes(books, groups)`
writes the sheets of one workbook as ONE window section (one window header
per book, then a sheet sub-header + layer group per sheet, five null blocks
between sheets); sheet datasets are named `Book_A@k`. The sheet sub-header
carries its 0-based sheet index at u8 **@0x12D** (sheet id − 1 on 75/75
bound sheets in the public corpus) and its name at @0xD2. Book short names
follow Origin's numbering (`Book1` taken → `Book2`, never `Book12`).

**Matrix books (2026-11-14, `writer_matrix.py`) — OPT-IN.** By default a
matrix book is still written as X/Y/Z worksheet columns. With the opt-in
(`opj_bytes(..., matrices=True)`; route `matrices_as_matrix`; Preferences ▸
"Write matrix books as Origin matrices (not yet verified in Origin)") a
matrix the reader imported goes back out as an Origin matrix in the §3.1.1
layout: one cell
dataset named after the window, a sub-header with the matrix flag (byte 2
`0xDE`), columns u16 @0x2B and rows u32 @0x52, and the `Y2`/`X2`/`Y1`/`X1`
coordinate records. Census of the public corpus's matrix windows (9 files):
all 96 coordinate records are 133 bytes opening `00 00 06 00`, each followed
by its text block and two NULLs; all 24 matrix property blocks carry the
dataset serial at @4, 0 at @30/@35/@51/@0x11, `0x60` at @38 and no short
name — the writer emits exactly that, on its sanitized worksheet templates.
Only a dataset that is still the reader's grid is written this way; a
complex, edited (sorted/filtered) or workbook-shared matrix goes out as X/Y/Z
worksheet columns. In both modes every matrix written as columns is counted
in the `X-Opj-Matrix-Fallback` response header and the export toast says how
many and why. Evidence: the Altaxo matrix specimens
(`.opj` and `.opju`) round-trip exactly through the repo reader and still
meet Altaxo's cell and coordinate expectations
(`test_matrix_books_round_trip_through_the_opj_writer`,
`test_altaxo_matrix_cells_and_coordinates[written-back]`). **Not yet
probed in real Origin** — the worksheet window is (above). It stays opt-in
until a matrix export has been loaded by the real Origin loader (a
PN-style probe at the next licence window: the Altaxo matrices and a
worksheet + matrix project, checked for shape, coordinates and cells); a
window Origin rejects would refuse the whole project, so only then may it
become the default.

## 9. Testing & corpus

Real Origin projects may hold private research data, so the source corpus
lives outside the repository entirely, at **`../test-data/origin/`**
(sibling directory, never committed, never pushed) — 17 real files (6
`.opj`, 5 `.opju`, 5 templates, 1 `.emf`) plus
`../test-data/origin/specimens/` (Origin-trial-generated Rosetta specimens
and `specimens/ground_truth/` — Origin's own CSV/JSON exports used as the
oracle). Tests that need this corpus carry `@pytest.mark.realdata` and
auto-skip when it's absent, so CI and other machines stay green
(`tests/test_io_origin_ground_truth.py`, `tests/test_io_origin_fuzz.py`,
`tests/test_io_origin_project.py`, `tests/test_io_origin_figures_opju.py`,
`tests/test_realdata_corpus.py`).

A second, **public** specimen corpus (2026-11-13: 323 `.opj`/`.opju`
projects fetched from public GitHub repositories, including the test files
and expected-value tests of three independent readers — Altaxo
LibOriginCSharp, liborigin, LabPlot) lives at
`../test-data/origin/public/` (or `$QZ_ORIGIN_PUBLIC_CORPUS`). It is
third-party material with mixed or no licences: never committed, and no
value from it is copied into the repository — `tests/test_io_origin_opj_corpus.py`
reads its expectations out of the oracle files at test time.

A second local-only corpus, **`../test-data/origin/public/`**, holds real
projects fetched from public GitHub repositories (274 `.opju`), including
two reader projects whose test specimens and expected values serve as an
independent oracle. Licences are unclear or GPL, so nothing from it is
committed: `tests/test_io_origin_opju_public_corpus.py` computes every
expectation at run time from the specimen's paired `.opj` and from the
oracle project's own test source, and skips when the corpus is absent
(override the location with `QZ_ORIGIN_PUBLIC_CORPUS`).

CI-safe coverage comes from synthetic CPY fixtures built in-test (zero
private data; `tests/origin_opj_fixtures.py` models the real block layouts) plus a malformed-input/sweep/perf matrix (plan item 29) and
writer round-trip tests (item 30). Where possible, decoded values are
pinned as regression anchors against the real corpus (e.g.
`Moke.opj Book1_A` first point ≈ −6796.22 Oe).

---

## 10. Clean-room provenance & references

`liborigin` (GPL, SourceForge) and the R package `Ropj` are the prior
reverse-engineering efforts and a **format reference only** — their
existence and general claims (e.g. "Origin files use a block-based
container") were consulted as pointers, but no GPL source was read into or
copied by this implementation (Apache-2.0, `.claude/rules/architecture-
guards.md` #3). Every `.opju` finding here is original, derived from local
specimens and Origin's own COM-generated ground truth — and, for the record
grammar of §3.5/§3.6, from third-party *test material* used strictly as an
oracle: the `.opj`/`.opju` specimen pairs and the expected values in the
test file of a GPL C# reader project. Its reader source was not read; no
specimen and no value from one is in this repository.

**2026-11-13 addendum.** The header-driven `.opj` reader (§3.1, §3.1.1,
§4.1 corrections) used the *test suites* of three open readers as
independent oracles: the expected VALUES asserted in Altaxo
LibOriginCSharp's `OriginAnyParserTest.cs`, liborigin's `*.dat.orig` /
`*.out.orig` reference outputs, and LabPlot's `ProjectImportTest.cpp`,
together with the specimen files those tests read. Every byte offset in
this document was located by comparing specimen bytes against those
expected values (which cell holds which number, how many rows a column
has, what a book is called); the readers' parsing source was not read or
copied. The oracle files are not redistributed and no value from them is
committed.

Format *facts* cited as public vendor documentation, not GPL code: the
Origin worksheet plot-designation enumeration (Y, disregard, Y-Err, X,
Label, Z, X-Err) and the text-label/legend escape syntax (`%(?X)`, `\l()`,
`\g()`, `\+()`/`\-()`).

Burtscher, M. and Ratanaworabhan, P., *FPC: A High-Speed Compressor for
Double-Precision Floating-Point Data*, IEEE Transactions on Computers,
2009 — the published algorithm identified (not reverse-engineered) as the
`.opju` worksheet-column codec.

---

## 11. Open items

Tracked in `plans/ORIGIN_FILE_DECODE_PLAN.md`; summarized here for anyone
reading only this doc:

- **`.opju` worksheet residue after the 2026-11-13 structural reader**
  (§3.5 "Still unknown", §3.6 "Not covered"): the curve-binding column
  universe is deliberately frozen on the old marker scan and should be
  re-derived against dataset stream order under its own handoff; virtual-
  matrix and function datasets, multi-object matrix books and the
  imaginary part of complex columns are reported but not imported; the
  owner's own ground-truth suite (`specimens/ground_truth`) was not
  available where this was built and must be re-run.
- **Item 34 — `.opj` writer real-Origin load, CLOSED 2026-07-07.** The
  writer's output loads in real Origin (2026b) and re-exports value-exact;
  the loader requirement set is documented in §8 and
  `docs/origin_re/validation_log.md`.
- **Item 35 — figure curve→dataset column binding, CLOSED 2026-07-04.**
  BOTH containers decode. `.opj` (§6.1.1, `opj_curves.py`): the per-curve
  anchor record's global column serial id — 100% precision, 45/70 (64.3%)
  of the combined Moke+XRD oracle, the shortfall being two structurally
  out-of-reach window kinds (FitLinear report graphs; per-column
  sparklines), not undecoded curves. `.opju` (§6.2.1, `opju_curves.py` +
  `opju_curves_allcols.py`): two merged token subtypes — 0x03
  (custom-styled/multi-curve graphs, gated on independently-validated
  `"Y"` designation) and 0x01 (ordinary single-curve default-dialog
  graphs, an all-columns cumulative ordinal, deliberately NOT
  designation-gated; the one-time "third encoding" fell to this
  counting-convention fix). Reworked against the real per-plot
  `plots.json` oracle (`tools/origin_trial/export_plot_refs.py`), which
  also exposed and killed the `__BCO` boilerplate false positive.
  **Precision 100%, aggregate oracle-covered recall 100% (36/36)** — up
  from 30.6% — pinned by `test_realdata_curve_bindings_vs_plots_oracle`'s
  per-stem floors (all 1.0). Per-figure *attribution* (which curve
  belongs to which decoded figure) remains a best-effort heuristic — a
  narrower, documented remaining gap, not a soundness one.
- **Item 36 — Y-axis lin/log scale-flag byte (both containers), CLOSED
  2026-07-04.** Both `.opj` (§6.1, `figures.py`'s `_y_scale_flag`, payload
  offset 98/99) and `.opju`'s real-corpus form (§6.2,
  `opju_axis_real_form.py`'s `_real_y_log_flag`) now decode Y-scale exactly
  (`01 00` linear / `08 01` log10), validated against 14 real-corpus
  `.opju` anchors and >300 `.opj` layers corpus-wide. **X-scale followed on
  2026-07-06 for `.opju` only** (`_real_x_log_flag`, the geometry-tail
  `01`/`08 01` field, exact in both record forms — §6.2); `.opj` X stays on
  the decade heuristic (no log-x oracle exists or can be generated) — a
  documented, narrower remaining gap.
- **Item 4 (report-sheet family) — non-double column values.** CLOSED for
  the reference-string family: FitLinear/NLFit auto-generated report-sheet
  columns decode in both containers (`origin_report_sheets` — §3.2 for
  `.opj`'s `decode_report_strings`, §3.4 for `.opju`'s
  `opju_reports.scan_report_columns`). Two residues remain, both
  documented as separate, smaller gaps rather than reopening this item:
  (1) the fit's actual *computed number* (e.g. Slope = -1.5) is not
  recoverable — only the `cell://...` reference naming which statistic a
  cell represents; (2) one still-undecoded non-double shape,
  `Moke.opj Book3_A` (mixed text-label/numeric-sentinel rows within a
  single column — a different real-world worksheet family, not a
  FitLinear/NLFit report). [2026-11-13: (2) is the wide Text & Numeric
  layout the header-driven `.opj` reader decodes — §3.1/§3.2; that file
  itself has not been re-read.]
- **`.opj` header-driven reader, open points (2026-11-13)** — listed in
  §3.1 "Not known / not done" and §3.1.1: the owner-corpus realdata pins
  have not been re-run against it; multi-object matrix sheets; text code
  page.
- **Sheet-name exact bytes** (§4.1's `50 64` prefix) and **extra-sheet
  suffix numbering** (§5) — medium confidence, not exhaustively pinned.
- **Templates (`.otp`/`.otpu`)** — same CPY family, not yet RE'd as a
  quantized style-preset source (plan item 21).
- **Analysis-log structured parsing — CLOSED 2026-07-04** (plan item 22):
  the results log (§7) parses into structured per-fit records; the
  US-locale timestamp assumption is the documented residue.
