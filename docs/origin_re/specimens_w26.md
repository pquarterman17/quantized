# Specimens of wave 26 (`origin-decodes`): bar gap, scale codes, date patterns

Evidence for F-789, F-795 and F-806 to F-810, `docs/origin_re/ledger/column_scale_date_rows.md`. Origin 2026b Student by COM
(`Origin.Application`, one owned instance per run, `tools/plot_corpus/origin_session.py`). Specimens live in
`~/origin_specimens_w26` and are never committed. Every comparison unpacks the records first
(`tools/plot_corpus/opju_unpack_diff.py`: every `80 <clen>` object through `opju_blocks.rle_expand`).

## 1. Column gap (`column_gap_w26.py`)

A column chart of 3 series over 8 categories, `worksheet -p 203 column`, then ONLY `set %C -vg <gap>;`.
Read-back: the plot's format tree `/Page/Layers/All/Groups/All/Spacing/Gap` (`qz_names.c` dump).

| gap | tree Gap | u16 at 282 of plot 1's record | other records |
|---|---|---|---|
| (control, twice) | 20 | 4000 | same |
| 0 | 0 | 5000 | 2 and 3: 4000 |
| 10 | 10 | 4500 | 2 and 3: 4000 |
| 50 | 50 | 2500 | 2 and 3: 4000 |
| 80 | 80 | 1000 | 2 and 3: 4000 |
| 100, 150 | 100 | 0 | 2 and 3: 4000 |

Other bytes that move in every variant (save time, 147-byte header byte 62, a 409-byte layer record byte 164,
the 519-byte record at 489/490) are the same in all variants and are not the gap. Byte 278 is 20 in every
variant. Picture (`column_gap_geometry_w26.py`, 1600 px, X 0.5 to 8.5): cluster / slot 7.96 (gap 0, bars merge
with the next category's), 0.813 (20), 0.513 (50), 0.015 (100), for one series and for three. Corpus:
`column_gap_corpus.py` (48 projects, 373 bar plots read through the importer's own binding) and
`column_gap_judge.py`: 116 group plots, `(100 - Gap) * 50` equal for 116 (Gap 20: 99, 0: 15, 55: 2).

Overlap and Width: see F-789 and F-806. Corpus overlap table (COM): Gap 22 / Overlap -50 on 17 plots
(records `3900`, i16 278 = 25000), Gap 20 / Overlap -50 on 4 (`4000`, 25000), Gap 5 / Overlap 50 on 12
(`4750`, 40536), Gap 20 / Overlap 20 on 38 (`4000`, 55536), Gap 10 and 40 / Overlap 0 (`4500`, `3000`, 0).

## 2. Scale codes (`axis_scale_w26.py`)

A scatter graph of nine points, range 2 to 98, `layer.x.type = k` or `layer.y.type = k` for k = 0 to 14
(30 files) and two saves of the untouched graph. Read-back `layer.x.type` / `layer.y.type` equals k (0 reads
1). The 409-byte layer record (second 409-byte object of the file):

| type | X bytes 55, 56 | Y bytes 98, 99 | other change |
|---|---|---|---|
| 1 (control) | 01 00 | 01 00 | none |
| 2 log10 | 08 01 | 08 01 | 37/38 (80/81): the tick step 20 becomes 1 |
| 3 probability | 01 02 | 01 02 | none |
| 4 probit | 01 03 | 01 03 | none |
| 5 reciprocal | 01 04 | 01 04 | none |
| 6 offset reciprocal | 01 05 | 01 05 | none |
| 7 logit | 01 06 | 01 06 | tick step |
| 8 ln | 08 07 | 08 07 | tick step |
| 9 log2 | 08 08 | 08 08 | tick step |
| 10 Weibull | 01 09 | 01 09 | none |
| 11, 12, 13, 14 | 01 0a, 0b, 0c, 0d | same | none |

The Y change is at exactly the X bytes plus 43. `axis_scale_judge.py` pairs the importer's layer anchors with
Origin's own `(x_type, y_type)` of `axis_reverse_oracle` (4,170 layers): decoded layers 3,350, `byte + 1` equal
to Origin's type on all of them (X 1: 3,292, X 2: 58, Y 1: 3,309, Y 2: 41); flag byte 55 reads 0, 1, 3 and 98
reads 0, 1, 2, 4, 8 on linear layers.

## 3. Date patterns (`date_pattern_w26.py`, `date_pattern_diff.py`)

A book with column B (and the untouched control C) holding 2459000.25, 2459031.75, 2459366.5;
`wks.col2.format = F; wks.col2.subformat = N`. The record of B moves at 6 (0x0b to 0x8b: a property was
set), 30 (format), 31 (N - 1; 0 stays 0), 37 (0x21 to 0x01) and 38 (0x61 to 0x60); C and the second control
save are identical. LabTalk format 3 = Time (30 = 2), 4 = Date (3), 5 = Month (4), 6 = Day of week (5);
1 numeric, 2 text, 7 Text & Numeric (the default of a PutWorksheet column). Display of N for the first
value (5/31/2020 06:00): Date 1 `5/31/2020`, 2 `Sunday, May 31, 2020`, 3 `May 31`, 4 `5/31`, 5 `31`, 6 `Sun`,
7 `S`, 8 `2020`, 9 `20`, 10 `5/31/2020 06:00`, 11 `5/31/2020 06:00:00`, 12 `200531`, 13 `200531 06:00`,
14 `200531 06:00:00`, 15 `200531 0600`, 16 `200531 060000`, 17 `May`, 18 `M`, 19 `Q2`, 20 `5-31-2020`,
21 `06:00:00.0000`, 22 `5/31/2020`, 23 `2020-W22`, 24 `2020-W22-7`; 25 and up read back N and show an empty
cell. Time 1 `06:00`, 2 `06`, 3 `06:00:00`, 4 `06:00:00.00`, 5 `06 AM`, 6 `06:00 AM`, 7 `00:00`, 8 `00:00.00`,
9 `0600`, 10 `060000`, 11 `06:00:00.000`, 12 `2459000`, 13 `2459000:06`, 14 to 17 day-hour forms,
19 `06:00:00.000`, 20 to 22 `06:00`. Month 1 `Aug`, 2 `August`, 3 `A`; Day of week 1 `Fri`, 2 `Friday`, 3 `F`.
A custom pattern string has no LabTalk property (twelve names tried); the Origin C
`Column::SetFormat(format, "pattern")` exists and was not exercised.

## 4. The `.opj` Date column and the `.ogs` format codes (`date_format_oracle.py`)

See F-809 and F-810. Origin cannot save `.opj`; the loaded results (columns: date X, number, clock):

| file | X | clock |
|---|---|---|
| writer now | format 4, `5/31/2020 00:00:00`, numbers 2459000, 2459031.75, 2459366.5 | format 3, `06:30:00`, 0.2708333 |
| nibble only (F-783's attempt) | `--` | `--` |
| no format (before) | format 7, `2459000` | `0.27083` |
| corpus `DateTimeColumns.opj` | Time `12:34`, Date (byte 31 = 9) `6/27/2031 14:19` (subformat 10), Month `Mar`, Day `Fri` | |

The old build's Date byte 9 reads as subformat 10 here: the same list is shifted by one (byte = subformat - 1).
