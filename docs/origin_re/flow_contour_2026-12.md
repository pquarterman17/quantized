# The tilapia flow pages Graph6 / Graph10: what they are in Origin, why they stay out (2026-12-11, F-915)

Follows [ordinal_ids_2026-12.md](ordinal_ids_2026-12.md) (F-914 left these two pages out). Origin 2026b, owned
`Origin.Application`, a copy of each project, nothing saved, none left running; read-back of the format tree, the
data reference and every drawn point of both pages (`30流场.opju` Graph6, `50流场.opju` Graph10; same figure on the
first and the third sheet).

## What each page is

Two layers. **Layer 1**: an XYZ contour (plot type 243, `GetPlotType`) of the loose dataset `Book2_C` (Graph10:
`Book2_C@3`; reference `[??]!Book2_C`) plus two function plots (type 200, `F11` / `F12`, `F15` / `F16`: 100 points
each). **Layer 2**: a vector plot (218) and a line, on `Book1` ("Q=30" / "Q=50"), which the importer already draws as
its own figure. The contour's drawn (x, y) equal `Book2_A`, `Book2_B` (228 rows, 12 rows missing in A and B, 10 in C:
the blank separator rows of a 19-row grid); its Z is `Book2_C`. The decoded values of all three columns equal
Origin's to 1e-12 (NaN rows included).

## Graph10: which X, and why it was not proven

Origin's X is `Book2_A@3`, its Y `Book2_B@3` (read back). The importer read `sheet_x_not_found` because the line
binder looks for an X-designated column of the sheet `Book2@3`, and a loose sheet has none (no column records: F-911).
But a map plot has no X column to find: the reason named an X the plot does not have. Graph6 (first sheet: the
binder's `A` fallback) read the true reason, `map_plot_not_decoded`.

**Fixed (F-915, the class):** a heatmap / contour / image plot (types 105, 220, 226, 243) is never an XY line, so
`opju_plot_kinds.stat_x_reason` now names it `map_plot_not_decoded` whatever sheet or X reason came first. Corpus
reach: exactly one omission, Graph10 (`gate.py --origin`: 1 change in 1 project, 0 curves gained or lost).

## Graph6 / Graph10 stay out: the exact gaps

The renderer exists (an XYZ contour draws as a `map` with `kind: contour`). Binding this page needs all of:

1. **The X column is not in the file.** A Z column's plot record holds its Y id (token offset 35 = 14 = `Book2_B`,
   marker `20 61`), and the Y column's own record holds the X id (F-058). The loose datasets have no column records,
   so `A` as X is read from Origin only. A rule ("X is the column before Y") has two pages of one project behind it and
   no other XYZ contour with a record in the whole local corpus (the 243 tokens of the corpus are these two).
2. **The overlay.** Two function plots (F11 / F12) are drawn on the contour layer; a map beside XY plots fails closed
   (`opju_map_plots`: the layer keeps `map_plot_not_decoded`), and function datasets have no column.
3. **The colour scale.** Origin: filled contour, 16 major levels, `Min` -9, `Max` 35, increment 2.75, a custom
   palette (`Colors`), above / below colour automatic. A contour's level table is not decoded (the level table is read
   for heatmaps only, `decode_map_scale`; the doubles are not in the layer record in plain form), so the figure would
   carry Origin's data on quantized's own colours.
4. **The composite.** The vector layer is drawn over the contour in Origin; the importer holds one figure per layer.

Nothing was bound: 0 curves in either direction.
