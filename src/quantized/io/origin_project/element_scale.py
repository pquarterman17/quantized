"""``layer.factor``: how much smaller Origin draws the symbols and lines of a layer (F-1540).

Plot Details, Size tab, "Scale elements": Origin multiplies every size of a layer (symbols, plot
lines, borders, axis lines) by one factor, either typed ("Fixed factor") or its own ("Scale with
layer frame": below 1 on a small panel). A symbol of 8 pt on a page of eight panels is drawn 3 pt
wide, so a page imported with the numbers alone has symbols that cover the curves.

The layer record holds both: the factor is the f64 at 139, "Fixed factor" is bit ``0x40`` of byte 2
(the ``.opj`` layer block and the expanded ``.opju`` record alike). Origin's own pictures of one
symbol and one line at factors 1, 0.5 and 0.25 follow it exactly; COM ``layer.factor`` is the judge
of the decode (ledger F-1540).

What is claimed: a fixed factor, and an automatic one below 1. An automatic 1 or more is what
Origin computes anew when it opens the file (1.1 reads back 1.0), so it says nothing. An older
project (``.opj``) saved with an automatic factor below 1 on a layer that covers about a quarter of
the page or more is recomputed to 1 too: it says nothing either (:data:`_WIDE`).

The sizes on the wire are the DRAWN ones (:func:`apply_element_scale`, once, after every fold).
"""

from __future__ import annotations

import struct
from collections.abc import Sequence
from typing import Any

__all__ = ["SCALE_RECORD", "apply_element_scale", "element_scale", "opj_element_scale"]

_FACTOR_OFFSET = 139
SCALE_RECORD = _FACTOR_OFFSET + 8  # bytes of the layer record this module reads
_FIXED_OFFSET, _FIXED = 2, 0x40
_RANGE = (0.02, 50.0)
_WIDE = 0.23  # share of the page's area from which Origin's own factor is 1 (its curve: 0.24)
_SIZES = (
    "symbolSize",
    "lineWidth",
    "barEdgeWidth",
    "barPatternWidth",
    "boxEdgeWidth",
    "dropWidth",
    "markerEdgeWidth",
)


def element_scale(layer: bytes | None, *, wide: bool = False) -> dict[str, float]:
    """``{"element_scale": factor}`` of the layer record, or ``{}`` when it is 1 or not claimed;
    ``wide`` = an automatic factor is not claimed (module docstring)."""
    if layer is None or len(layer) < SCALE_RECORD:
        return {}
    factor = float(struct.unpack_from("<d", layer, _FACTOR_OFFSET)[0])
    if not _RANGE[0] <= factor <= _RANGE[1] or abs(factor - 1.0) < 1e-6:
        return {}
    if not layer[_FIXED_OFFSET] & _FIXED and (wide or factor > 1.0):
        return {}
    return {"element_scale": round(factor, 4)}


def opj_element_scale(
    layer: bytes, frame: Sequence[float] | None, page: Sequence[float] | None
) -> dict[str, float]:
    """:func:`element_scale` of an ``.opj`` layer block with its frame (left, top, right, bottom)
    and page (width, height): an automatic factor needs both, to tell that the layer is small."""
    if frame is None or not page:
        return element_scale(layer, wide=True)
    share = (frame[2] - frame[0]) * (frame[3] - frame[1]) / (page[0] * page[1])
    return element_scale(layer, wide=share >= _WIDE)


def apply_element_scale(figs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """``figs`` with the symbol sizes and line widths of each layer's curves as Origin draws."""
    out = []
    for fig in figs:
        k = fig.get("element_scale")
        if k is None or not fig.get("curves"):
            out.append(fig)
            continue
        curves = [
            {**c, **{s: round(c[s] * k, 4) for s in _SIZES if isinstance(c.get(s), (int, float))}}
            for c in fig["curves"]
        ]
        out.append({**fig, "curves": curves})
    return out
