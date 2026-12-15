# `.opj` plots of loose datasets (F-1030, 2026-12-13)

Three public `.opj` template projects (`Tsui-laba_origin-template-studio/templates/` `CV-TEST`, `XRD1`, `XRD3`)
hold datasets but NO workbook window, so no column property block: `column_id_map` was empty and every plot of
their graphs was left out as `column_not_resolved` (the pages opened empty). Origin 2026b lists the plots as
`[??]!Book1_B` and draws their points.

## Read-back (Origin.Application, copies, nothing saved)

`empty_pages_oracle.py` for the plot list and `ordinal_ids_oracle.py` for the points; compared with the decoded
columns (`parse_opj`), NaN rows included, rtol 1e-12:

| Project | Page / layer: X, Y (points) |
|---|---|
| CV-TEST | Graph1 L1: A,B (291), C,D (323), E,F (365) |
| XRD1 | Graph1 L1 M,N (7001); L2 C,D (7001); L4 M,N (7001); L5 I,J (64); L6 K,L (15) |
| XRD3 | Graph4 L1 A,B (207); L2 E,F (2502) |

10 of 10 plots equal. The Origin dataset name of each plot equals the dataset at the plotted id's place among
the file's datasets in file order.

## Distribution

52 of the 54 corpus `.opj` that carry any recorded column id have every one at its own dataset's place. The two
others (`column-dataid-collision`, `test`) spell a name another way and fail the gate (nothing is read there).

## Left out

`3dband-origin.opj` Graph1 / 4 / 5 / 6 (plot type 242 over one-cell datasets whose ids 1 to 4 are not worksheet
columns): still `column_not_resolved`. `strings_testing.opj` Graph1: 2 plots on a fit sheet, unchanged.

## Drop lines (F-1032, F-1040)

Two of the pages above (XRD1 Graph1 layers 5 and 6, XRD3 Graph4 layer 1) carry vertical drop lines (curve record
byte 28 = 1). An `.opj` plot with the flag draws them as the app's `dropLines` series style (solid, the plot's colour,
0.5 pt or the whole-point width stored at `u16@164` (500 per pt; F-1120 corrected the first reading, `u16@282`); a plot that draws no line and no symbol is the sticks
alone (`style: "drops"`). The `.opju` container reads the same bit (bit 0 of byte 28 of the same 519-byte record, F-1068), so
`drop_lines_not_drawn` is no longer written by either reader. Bit 2 of byte 28 is the HORIZONTAL drop lines
(`-lh`, drawn to the left plot edge; width u16@148, colour u32@150), and Origin draws none on a column / bar plot (F-1120, F-1121).
