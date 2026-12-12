# Column ids with no record, read from their dataset's place (2026-12-11, F-911)

Follows [empty_pages_2026-12.md](empty_pages_2026-12.md): the 20 class-c1 pages plot data the file holds but no
worksheet window owns. This splits them by mechanism, proves which ids are readable, and records what stays open.

## The 20 pages by mechanism (Origin read-back of each plot's data reference)

| Mechanism | Pages | Origin's reference | Readable by place? |
|---|---|---|---|
| Loose dataset of a deleted / renamed book | 10: tech_gabp Graph2/3; RSOS_TC K/S/dis; RSOS_SC K/S/dis; tilapia flow Graph6 / Graph10 (one layer each) | `[??]!Book1A_D`, `[??]!Book1BCAA_F`, `[??]!Book2_C` | TC, tech_gabp, flow pages: yes (7 pages). RSOS_SC: no (the project has no column-id table: no recorded id to prove the file) |
| Loose function / virtual-matrix dataset | 3: SOP_meas Graph82 (`F35..F37`), fig_dSOP_dSOC (`VM26..VM33`), 2020_cupcts Graph5 (`VM1`) | `[??]!F35`, `[??]!VM33` | No: not column datasets (no header); the recorded ids of these files also disagree |
| Fit curve result sheet | 5: Minis FitLine63; tilapia FitLine1, 3, 4, 5 | `[Book1]FitPolynomialCurve2!B` (`Book1_B@7`) | No: the token ids (35850 to 37385, 8892) are past the file's headers (404, 5018); no record carries them |
| Pareto bin sheet | 2: MCM Graph1B, Graph2A | `[Book1B]ParetoRaw2!B` (`Book1B_B@3`) | Yes (4 ids, columns B and C of two sheets) |

## The rule that proves the readable ones

The dataset headers are stored in column-id order: a column's id is its 1-based place among the file's column
dataset headers. Over the 359 corpus `.opju`, 318 have every recorded id at its own header's place; the other 41 are
files with a header of another name at that place, or no record to compare. `opju_ordinal_ids.ordinal_columns` reads an
unrecorded id only in a file where at least 2 recorded ids all agree and none is past the last header (a deleted
dataset would shift the rest). `tech_gabp`: ids 1-4 are `Book1` A-D, 5-8 are the loose `Book1A_A, Book1A_D,
Book1B_A, Book1B_D`, and Graph2 plots id 6, Graph3 id 8. `MCM`: 520 recorded ids agree over 545 headers; the four
unrecorded plotted ids 399, 400, 402, 403 are `Book2B_B@3`, `Book2B_C@3`, `Book1B_B@3`, `Book1B_C@3`.

## Origin read-back (Origin 2026b, owned `Origin.Application`, a copy, nothing saved, none left running)

`tools/plot_corpus/ordinal_ids_oracle.py` (+ `qz_xyall.c`) records the dataset and every (x, y) point each plot draws;
`ordinal_ids_compare.py` holds the decoded columns to them; the importer's own notes are compared to Origin's dataset
set per page.

- 11 pages (tech_gabp x2, RSOS_TC x3, MCM x2, tilapia flow x2 and their other layer): every plot's dataset equals the
  name the importer reads (the importer's note set equals Origin's set; the only differences are the function datasets
  `F11`, `F12`, `F15`, `F16`, which have no column and are not claimed).
- y values: 26 of 34 plots equal Origin's y points to 1e-12 (all 10 RSOS_TC_dis loose columns, 10324 to 59901 points;
  the Pareto columns B and C; tech_gabp). The other 8 are not column plots: 2 Y-error plots (type 231, Origin reports
  the decorated plot's Y), 2 contour plots (type 243) and 4 function plots.

## What changes in the import (and what does not)

Nothing is bound: curves 10567 to 10567 over the whole corpus (before and after `gate.py --origin`: 0 unexplained
against the `empty-pages.json` allow-file). Per layer, with the reading off and on, over every `.opju`: exactly 11
layers of 4 projects change, none in its curves, only in its note: loose datasets are named (`loose_dataset`: book,
column, sheet key), Pareto sheet columns are bound through the usual binder and left out as `x_not_imported`.

## Decisions needed

1. **Loose datasets (7 pages).** F-037 keeps them out of the books on purpose. Binding needs a decision: a hidden,
   read-only "data only" book (not in the Library tree, not a Library workbook) the figure can bind to. Nothing was
   invented. Values are proven equal for every loose plot above.
2. **Pareto sheets (2 pages).** The existing Pareto fold (F-181) proves the `ParetoRaw` sheet shape (counts, then
   `[0, cumulative %]`, X at `0.5, 1.5, ...`). The MCM sheets are `ParetoBin` (Count, Cumulative Frequency, X at
   `0, 1, 2, ...`). A text-X column plot stays out by policy until the fold proves this shape too; that needs its own
   specimen and the Origin picture. **Answered 2026-12-11** ([paretobin_2026-12.md](paretobin_2026-12.md), F-912,
   F-913): the sheet shape is an older layout the Stat Pareto mode cannot draw as Origin does; booked, left out.
3. **Fit curve sheets (5 pages).** No record or header names the id; unreadable until the file's source for those ids
   is found (they are past the dataset headers).

## Decision taken (2026-12-11, F-914)

Decision 1 is made: a loose dataset a figure plots goes into a hidden, read-only data-only book the figure binds to. Origin read-back of the drawn x AND y (13 plots, tech_gabp and RSOS_TC_all): equal to 1e-12. Pages that draw: tech_gabp Graph2 / Graph3, RSOS_TC K / S / dis. The two tilapia flow pages stay left out for their own reasons (a colour-mapped plot; an unproven sheet X). Decisions 2 and 3 stay open.

## Fit curve sheets answered (2026-12-11, F-916)

Decision 3 is closed: the data was never missing. The five fit pages (Minis FitLine63; tilapia FitLine1, 3, 4, 5) sit in one LZ4 `_SEPD` attachment each, which also holds the fit's `Residual` page. The raw curve-token search read compressed bytes, which is where the ids 35846 to 37385 and 8892 came from; the unpacked page holds ordinary ids: tilapia `FitLine1` plots id 7 (`Book1_C`, the fitted data) and id 54 (`Book1_B@7`, the fit curve sheet `FitPolynomialCurve2!B`, a dataset header the file holds, 1000 points). Origin read-back (`ordinal_ids_oracle.py`, own `Origin.Application`, a copy, nothing saved): every plot's dataset and its x AND y points equal the drawn column to rtol 1e-12 (9 of 9; Origin lists no other plot on the page, and only one on `FitLine5`). The binding reads the page named like the figure (the attachment's `Residual` page has five more plots Origin does not list on the fit page). The first version took the whole attachment and then its first page; the Hc2 data layer `A6221Lockin5` (an anchor in an attachment of other pages) showed that only the name proves the page.
