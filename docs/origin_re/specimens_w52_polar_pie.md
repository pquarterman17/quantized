# Wave 52 specimens (polar and pie): the polar graph's options and the pie's start angle

One Origin session (`tools/plot_corpus/polar_pie_specimens.py`, `Origin.Application` through `OriginSession`, no other Origin
running, closed by its recorded PID, nothing saved over a corpus file). The specimens and Origin's own pictures are local and
outside the repository (`origin_specimens_w52/polar_pie`: per variant a `.opju`, the exported `.png`, the format trees and a tree
diff; `effects.json` lists every try). Ledger rows F-732 to F-739 are in `ledger/plot_kind_rows.md`.

**Method.** LabTalk has no property for a pie's start angle or a polar graph's angular unit, direction or zero, so the run dumps the
control page's format trees, sets every numeric node whose tag is named like the option on a fresh page, and exports Origin's own
picture. A `sha256` of the PNG cannot tell a change from noise (every try differed), so the pictures were ranked by the share of
pixels that moved against the control and then LOOKED at. The judge is the picture, not the read-back.

## What the run settled

| Option | Origin | In quantized |
|---|---|---|
| Polar default | 0 at 3 o'clock, the angle grows counter-clockwise, radius labels on the vertical axis (F-734) | the same |
| Angular unit | `DimAxes/DimAxis1/Scale/PeriodType`: 1 degrees, 2 radians (labels as multiples of pi), 3 gradians (F-733) | **not offered**: v0.46.0 would read a saved radians plot as degrees, so it cannot be a safe-drop; it needs the next file-version step. The renderer's `theta_unit` already takes `rad`. |
| Radius at the centre, at the rim, ring step | `layer.y.from` (may be negative), `layer.y.to`, `layer.y.inc` (F-735) | offered (popup) |
| Angle step | `layer.x.inc` (F-736) | offered (popup) |
| Radius scale | `layer.y.type = 2` is logarithmic (F-737) | offered, needs a positive centre |
| Angle range | `layer.x.from` / `to`: a half circle is possible (F-736) | not offered |
| Direction, where zero stands | no format-tree node moved the picture (F-738) | offered as quantized's own options (clockwise or not, zero at right, top, left, bottom or any angle); never read from a file |
| Where the radius labels stand | not tried | offered (eight positions or none) |

## What the run did not settle

- Nothing about the pie: it is settled by the second run, below.

## The pie's start angle and direction (second run, `--pie2d-only`)

The first run built the 3D `Pie` template (its `Geometry/Angle` is a tilt, F-732). The second run built the 2D `Pie2D`
template the corpus pies use and set `Geometry/Azimuth` to 45, 200 and 300 with `Geometry/CCW` 0 and 1, saving each with Origin's
own picture. The pictures: the first wedge starts at the azimuth counted CLOCKWISE from 3 o'clock (270 = 12 o'clock, the default) and
runs clockwise, or counter-clockwise when CCW is 1. The records: the azimuth is the u16 at bytes 154-155, the direction bit `0x20`
of byte 146, and byte 150 (90) did not move (F-730). All 34 corpus records hold 270 and a clear bit, and every corpus pie page's
saved preview starts at 12 o'clock and runs clockwise, so the importer reads both and no corpus figure changes.

## What the importer reads of a polar page

Nothing new (F-739): the corpus holds one Polar-template page, and no specimen decodes a polar field from the saved bytes. Not
decoded, so out of the import and listed here: the angular unit, the spoke step, the radius range and step, the radius scale, the
angle range, the label positions. A polar page opens as the plain polar plot (F-056, F-136).
