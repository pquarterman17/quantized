"""The packed objects that follow a curve record and say more about the plot (one call site).

``opju_figure_curves`` hands each curve here with the bytes up to the next curve's token: the plot a
fill-between fills to (``opju_fill_offset``, F-950) and the colour map of a gradient bar
(``opju_bar_gradient``, F-1360). One entry point keeps the (size-pinned) caller to one line.
"""

from __future__ import annotations

from collections.abc import MutableMapping
from typing import Any

from quantized.io.origin_project.opju_bar_gradient import apply_bar_gradient
from quantized.io.origin_project.opju_fill_offset import apply_fill_offset, link_fill_partners

__all__ = ["apply_curve_objects", "link_fill_partners"]


def apply_curve_objects(curve: MutableMapping[str, Any], b: bytes, start: int, end: int) -> None:
    apply_fill_offset(curve, b, start, end)
    apply_bar_gradient(curve, b, start, end)
