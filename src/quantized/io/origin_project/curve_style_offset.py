"""A curve's own Y offset: where Origin draws it, not what its data are (wave 46, ``curve-shape``
lane; ledger F-450).

Origin's "Stack Lines" (and the Offset tab of Plot Details) shift each plot of a group by a number
in DATA units: the group's format tree holds four lists (``Groups/All/Offset/X``, ``Y``,
``XScaler``, ``YScaler``, base64 arrays of f64, one entry per plot of the group), and the
plot's own entry is stored in its curve record, the same fixed record ``curve_style_color`` reads
(the ``.opj`` anchor, or the ``.opju`` token after ``opju_style_record``):

* **offset 458 -- the plot's Y offset** (f64, data units). 0 for a plot in no group and for the
  first plot of a stack. The XRD template's ``Graph1`` holds 0, 560.29 and 1130.40 for its three
  patterns: Origin draws the second and third that much higher than their data.
* **offsets 442, 450, 466 and 474** hold 1.0 in every record that carries the block: the X and
  Y scalers of the plot's entry. The block is trusted only where all four read exactly 1.0. A
  record whose layout differs (373 of 6,551 compared records, a different record length) holds
  other numbers there, and nothing is read from it.

Census (``curve_style_oracle.py`` read-back of every plot of every ``.opju``, the lists above):
4,561 grouped plots, 291 with a non-zero own Y offset (285 under ``Stack/Offset`` 2: Etna
``origin.opju`` ``Graph1`` and three ``cleaned_data`` pages; 6 under 3: the XRD template), none with
a non-zero X offset and none with a scaler other than 1.

The offset changes where the curve is drawn and never its data: the app draws it as the curve's own
Y offset (``SeriesStyle.yOffset``) on a linear Y axis. Where the figure's Y axis is logarithmic
Origin's unit is not proven, so the figure carries ``yOffset`` and says so (``fidelity``,
``curve_offset_not_drawn``). Pure library: bytes in, a dict out.
"""

from __future__ import annotations

import math
import struct

__all__ = ["LINE_FAMILY", "SCALER_OFFS", "STYLE_BYTE_OFF", "Y_OFFSET_OFF", "offset_fields"]

Y_OFFSET_OFF = 458
SCALER_OFFS = (442, 450, 466, 474)
LINE_FAMILY = frozenset({0xC8, 0xC9, 0xCA})  # plot:=200 line, 201 scatter, 202 line + symbol
STYLE_BYTE_OFF = 76


def offset_fields(record: bytes) -> dict[str, float]:
    """``{"yOffset": value}`` for a line / scatter record that carries a non-zero Y offset in an
    aligned offset block, else ``{}``."""
    if len(record) < Y_OFFSET_OFF + 8 or record[STYLE_BYTE_OFF] not in LINE_FAMILY:
        return {}
    if any(struct.unpack_from("<d", record, o)[0] != 1.0 for o in SCALER_OFFS):
        return {}
    value = struct.unpack_from("<d", record, Y_OFFSET_OFF)[0]
    if value == 0.0 or not math.isfinite(value) or abs(value) > 1e30:
        return {}
    return {"yOffset": value}
