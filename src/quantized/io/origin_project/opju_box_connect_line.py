"""The line a box layer's "connect data points" draws: its colour, width and dash (F-1236).

``BoxChart/ConnectLine/DataPointsColor`` / ``DataPointsWidth`` / ``DataPointsStyle`` of Origin's
Plot Details sit in the same ``_HISTOGRAM`` stream as the switch (``opju_box_connect``), at FIXED
distances BEFORE the ``01 3c`` flags (``i`` = the index of the ``01``, in the expanded stream)::

    i - 15   colour   u32 LE   ocolor: ``0x00000000``..: palette index (0-based), ``0x01BBGGRR``
                               direct, ``0xFFFFFFF7`` automatic (-9), else a colour list / map
    i - 11   width    u16 LE   1/500 pt (``500`` = 1 pt)
    i - 9    dash     u8       0 solid, 2 / 3 / ... the dash kinds

**Evidence.** Specimens (``Origin.Application``, Graph1 of ``Degree of impact ...`` with ONE
setting moved, saved and diffed; read back from the tree): width 0.5 / 1 / 2.5 pt move exactly the
u16 (250 / 500 / 1250); style 2 and 3 move exactly the byte; colour 2 / 4 / -9 move exactly the u32
(``00000002`` / ``00000004`` / ``FFFFFFF7``). Corpus (COM read-back of the three connected pages):
Graph1 black 1 pt solid (colour 0, 500), Graph125 automatic 2 pt (``FFFFFFF7``, 1000), Graph306
layer 1 1.5 pt with a colour MAP (``0x00080066``, 750).

**What is returned.** ``{"width": pt, "color": "#RRGGBB"}`` only for a SOLID line whose colour is a
palette index or a direct colour and whose width is 0.1 to 10 pt; an automatic colour (the group's
or the plot's, Origin-side state), a colour map, a dash or a width outside that read ``None``:
the page keeps its omission, never a guessed line.

Pure library: bytes in, values out.
"""

from __future__ import annotations

import struct
from typing import Any

from quantized.io.origin_project.curve_style_color import ORIGIN_PALETTE, ocolor_to_rgb
from quantized.io.origin_project.opju_box_connect import head_stream, layer_heads

__all__ = ["connect_line", "layer_connect_lines"]

_COLOUR_AT, _WIDTH_AT, _DASH_AT = 15, 11, 9
_PER_POINT = 500
_RANGE = (0.1, 10.0)


def _colour(raw: int) -> str | None:
    kind = raw >> 24
    if kind == 1:
        return ocolor_to_rgb(raw)
    if kind == 0 and raw < len(ORIGIN_PALETTE):  # the disk index is 0-based (curve_style_color)
        return ORIGIN_PALETTE[raw]
    return None


def connect_line(b: bytes, name_at: int) -> dict[str, Any] | None:
    """The connect line of the ``_HISTOGRAM`` object whose name starts at ``name_at`` (module
    docstring), or ``None`` when it does not read or is not a plain solid line."""
    got = head_stream(b, name_at)
    if got is None or got[1] < _COLOUR_AT:
        return None
    x, i = got
    colour = _colour(struct.unpack_from("<I", x, i - _COLOUR_AT)[0])
    width = struct.unpack_from("<H", x, i - _WIDTH_AT)[0] / _PER_POINT
    if colour is None or x[i - _DASH_AT] != 0 or not _RANGE[0] <= width <= _RANGE[1]:
        return None
    return {"width": width, "color": colour}


def layer_connect_lines(page: bytes) -> list[dict[str, Any] | None]:
    """Per layer of the page bytes (one per ``_BCO2``, in file order): its head plot's connect line,
    or ``None``."""
    return [None if at is None else connect_line(page, at) for at in layer_heads(page)]
