"""The even-X sampling interval of an ``.opju`` worksheet column (F-484).

A column can carry an interval (Origin: "Set Sampling Interval", LabTalk ``wks.colN.xinit`` /
``.xinc``). A plot of it with no X column is drawn against ``x0 + i * dx`` (row ``i`` 0-based), not
the row numbers 1, 2, ...; with the defaults ``(1, 1)`` the two are the same numbers.

The column's storage header (``opju_blocks.find_headers``, 147 bytes once its token stream is
expanded) holds both as plain little-endian float64: ``x0`` at offset 37 and ``dx`` at offset 45.
Evidence (Origin 2026b Student COM, new workbooks saved to ``origin_specimens_w46/sampling``,
``tools/plot_corpus/sampling_specimens.py``): the control column reads ``(1, 1)``; ``(0.5, 0.25)``,
``(0, 1e-4)``, ``(10, 2)`` and ``(1, 1)`` set through ``wks.colN.xinit`` / ``.xinc`` appear at
exactly those two places in all six specimen columns, and ``DataPlot::GetDataPoints`` of each plot
reads ``x0 + i * dx``. The sampling name and unit (``xname`` / ``xunits``) are NOT in the header:
they sit in a label-like record and are not decoded here.

Fail closed: a header that does not expand to 147 bytes, or whose pair is not finite with
``dx != 0``, gives None -- and a caller must not then draw row numbers for the column.
"""

from __future__ import annotations

import math
import struct

from quantized.io.origin_project.opju_blocks import DatasetHeader, rle_expand
from quantized.io.origin_project.opju_curve_range import column_header

__all__ = ["INTERVAL_UNREAD", "column_interval", "interval_fields"]

# the omission reason: never row numbers for a column whose interval is unknown
INTERVAL_UNREAD = "x_interval_unread"

_X0, _DX, _HEADER = 37, 45, 147


def column_interval(b: bytes, h: DatasetHeader) -> tuple[float, float] | None:
    """``(x0, dx)`` of the column ``h`` (``(1.0, 1.0)`` = none set), or None."""
    if h.end - h.start < 3 or b[h.start : h.start + 1] != b"\x80":
        return None
    e = rle_expand(b, h.start + 2, h.end - h.start - 2)
    if e is None or len(e) != _HEADER:
        return None
    x0 = struct.unpack_from("<d", e, _X0)[0]
    dx = struct.unpack_from("<d", e, _DX)[0]
    if not (math.isfinite(x0) and math.isfinite(dx)) or dx == 0.0:
        return None
    return x0, dx


def interval_fields(b: bytes, sheet: str, y_col: str) -> dict[str, float] | None:
    """The curve fields of a plot of ``y_col`` against its own X: ``{}`` for row numbers 1, 2, ...
    (no interval, or the default one), ``{"xStart": x0, "xStep": dx}`` for an interval, None when
    the column's interval cannot be read (the caller leaves the curve out)."""
    h = column_header(b, sheet, y_col)
    got = None if h is None else column_interval(b, h)
    if got is None:
        return None
    return {} if got == (1.0, 1.0) else {"xStart": got[0], "xStep": got[1]}
