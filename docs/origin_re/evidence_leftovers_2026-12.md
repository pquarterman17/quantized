# Evidence leftovers: split violin, flow contour X, SchulzFlory errors (2026-12-15, F-1180 to F-1182)

Origin 2026b, an owned `Origin.Application` (`tools/plot_corpus/origin_session.py`), scratch copies only. Three items
that earlier lanes left "blocked on evidence"; each got new angles, none reached a wired decode. All three are
documented negatives with the new facts below.

## 1. Split violin (F-890 follow-up, F-1180)

New, proven over COM and by reload:

- The group column IS stored by identity, not by position and not by a rule. A split violin of `[Y1, Y2, G]` was saved,
  a column was INSERTED between Y2 and G (`wks.insert(3)`, filled with other levels), the file saved and reloaded in a
  fresh session, the data touched to force a redraw: the legend still follows G (title and levels), edits to the
  inserted column change nothing, edits to G change the picture. Not the last text column either (`[Y1, Y2, G, T]` with
  an unselected text column T after the group stays on G), not the last column of the sheet.
- The group is the LAST column of the selection at creation: `[Y1, Y2, Ga, Gb]` selected whole plots Y1, Y2 AND Ga as
  three Y plots (three plot records, byte 4 = 1, 2, 3) and groups by Gb. So a group column has NO plot record.
- Where it is NOT in the file (byte-compared with `opju_unpack_diff.py` and a per-record compare, same data, only the
  group's place or identity changed): the 519-byte plot records are byte-identical between `[Y1,Y2,G]`, the same book with
  a column inserted before G, and `[Y1,Y2,Gb,Ga]` selected to the last column (their byte 222 is `100 + plots left`,
  not a column); the book's column records of a group column and of an unplotted text column differ only by their index,
  name letter and the selection byte (offset 1); the layer, window and `InnerSplit` format tree did not move; the
  name table that ends the file (a sorted pool `<long names>\0Sheet1\0Book\0`, a 4-byte count before it) holds every
  long name of the book whether plotted or not, so it names no group.
- So the reference sits in a record this lane did not locate. Wiring it needs the record, and the level order (which
  level is the left half) is still unread. The importer keeps leaving the split violin out (`box_kind_not_decoded`).

## 2. Flow contours Graph6 / Graph10 (F-915 follow-up, F-1181)

New facts:

- "The loose datasets have no column records" is true, but each loose dataset keeps its 147-byte DATASET HEADER, and that
  header carries the designation marker at bytes 22 to 23 exactly like a column record: `21 51` X, `21 61` Y,
  `20 61` Z. Tilapia `Book2_A@3` / `Book2_B@3` / `Book2_C@3` read X / Y / Z (both projects). The X IS in the file.
- Reproduced without the corpus: an XYZ contour (plot type 243) of `[X,Y,Z]` with the book then deleted (`win -c`)
  reads back `[??]!Book_C` like the tilapia pages, and the headers keep the markers. A Y column's X is the NEAREST
  X-designated column to its left (a sheet with only a column to the right plots row numbers 1..n, not that column).
  After reload the axis titles follow that same nearest-left pairing in four two-X layouts.
- NOT proven, so nothing is wired: in those two-X layouts the DATA drawn after a delete / save / reload was not the data
  of the named column in two of four cases (the two X columns' data appear swapped), an Origin quirk of saved loose sets
  that makes a data-binding rule unsafe. The overlay (function plots), the contour level table and the vector layer
  (gaps 2 to 4 of [flow_contour_2026-12.md](flow_contour_2026-12.md)) are untouched, so the page stays out under
  `map_plot_not_decoded`. Gap 1 reads: the X is derivable by the nearest-left rule from the dataset header marker.

## 3. SchulzFlory standard errors (STD_ERRORS_DIFFER, F-1182)

Added to the ruled-out list of `test_origin_oracle_schulzflory_errors.py`:

- A user FDF copy with the formula written in base-10 form, placed in `Documents/OriginLab/User Files/fitfunc/` before
  Origin started (type User-Defined, empty source): `nlbegin func:=<name>` still returns False. The harness cannot
  fit a function with fixed parameters, so J stays unprobed.
- The report names the function `Gauss` while the curve is SchulzFlory's (a label, not a model change).
- The mixing constants refit at full precision are `a` = 1.33013, `b/a` = 0.28300, `c/a` = -2.03476 (second
  reflection root: `c/a` 2.0345 with the same `a`): `a` is NOT `10^w` (1.2948) and `c/A` is -4.797, so the "about 10^w" of
  #1311 is not a closed form; the mixing fit residual stays 2e-5 (not exact). No transform could be proven on
  SchulzFlory, so no second log-parameterised function was tried and the calc code and the strict xfail are unchanged.
