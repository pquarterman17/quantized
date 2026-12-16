"""The connect lines of a box layer: the mean line's flag, colour, width and dash (F-1300).

``BoxChart/ConnectLine`` of Origin's Plot Details holds four lines (mean, median, data points,
percentiles). They sit in the head plot's ``_HISTOGRAM`` stream (``opju_box_connect``) as four
records of 8 bytes BEFORE the ``01 3c`` flags, ``i`` the index of the ``01`` in the expanded
stream::

    i - 31   mean         colour u32 LE, width u16 LE (1/500 pt), dash u8, then 0x01
    i - 23   median       the same
    i - 15   data points  the same (``opju_box_connect_line``, F-1240)
    i - 7    percentiles  the same (the last one's ``01`` is the flags' own)

and ``flags`` bit ``0x01`` is ``ShowMeanLine``, ``0x04`` ``ShowDataLine`` (F-1230), ``0x08``
``ShowPercentilesLine`` and ``0x20`` ``ConnectbySubgroup``.

**Evidence.** COM read-back (``tools/plot_corpus/box_settings_oracle.py``, the same ``ConnectLine``
leaves of every plot) against these bytes on every box layer of the owner corpus: see the ledger
row F-1300 for the counts; ``tools/plot_corpus/box_lines_judge.py`` reproduces them.

**What is returned.** ``{"color": "#RRGGBB" | "auto", "width": pt, "dash": 0}`` for the mean line
of a layer whose flag is set and whose line is solid; ``auto`` is ocolor ``0xFFFFFFF7`` (-9),
Origin's "follow the plot" colour; a palette index or a direct colour reads as its hex. A colour
map, a dash, a width outside 0.1 to 10 pt or a stream that does not read is ``None``: the page
keeps the line it had, never a guessed one.

Pure library: bytes in, values out.
"""

from __future__ import annotations

import struct
from typing import Any

from quantized.io.origin_project.curve_style_color import ORIGIN_PALETTE, ocolor_to_rgb
from quantized.io.origin_project.opju_box_connect import head_stream, layer_heads

__all__ = ["AUTO", "data_line", "layer_data_lines", "layer_mean_lines", "mean_line"]

AUTO = "auto"
_AUTO = 0xFFFFFFF7
_MEAN_AT = 31
_DATA_AT = 15
_SHOW_DATA = 0x04
_SHOW_MEAN = 0x01
_PER_POINT = 500
_RANGE = (0.1, 10.0)


def _colour(raw: int) -> str | None:
    if raw == _AUTO:
        return AUTO
    kind = raw >> 24
    if kind == 1:
        return ocolor_to_rgb(raw)
    if kind == 0 and raw < len(ORIGIN_PALETTE):
        return ORIGIN_PALETTE[raw]
    return None


def _line(b: bytes, name_at: int, at: int, bit: int) -> dict[str, Any] | None:
    got = head_stream(b, name_at)
    if got is None or got[1] < _MEAN_AT:
        return None
    x, i = got
    if not x[i + 2] & bit:
        return None
    colour = _colour(struct.unpack_from("<I", x, i - at)[0])
    width = struct.unpack_from("<H", x, i - at + 4)[0] / _PER_POINT
    if colour is None or x[i - at + 6] != 0 or not _RANGE[0] <= width <= _RANGE[1]:
        return None
    return {"color": colour, "width": width}


def mean_line(b: bytes, name_at: int) -> dict[str, Any] | None:
    """The mean line of the ``_HISTOGRAM`` object whose name starts at ``name_at`` when its switch
    is on and it is a plain solid line, else ``None`` (module docstring)."""
    return _line(b, name_at, _MEAN_AT, _SHOW_MEAN)


def data_line(b: bytes, name_at: int) -> dict[str, Any] | None:
    """The same for the data-points line (record ``i - 15``, switch ``0x04``); unlike
    ``opju_box_connect_line`` an automatic colour reads as ``"auto"``."""
    return _line(b, name_at, _DATA_AT, _SHOW_DATA)


def layer_mean_lines(page: bytes) -> list[dict[str, Any] | None]:
    """Per layer of the page bytes (one per ``_BCO2``, in file order): its head plot's mean line,
    or ``None``."""
    return [None if at is None else mean_line(page, at) for at in layer_heads(page)]


def layer_data_lines(page: bytes) -> list[dict[str, Any] | None]:
    """Per layer: its head plot's data-points line (``data_line``), or ``None``."""
    return [None if at is None else data_line(page, at) for at in layer_heads(page)]
