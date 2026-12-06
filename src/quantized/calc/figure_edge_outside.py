"""Symbols whose centre is outside the frame are ABSENT in the export, as on the canvas and in Origin.

A symbol centred on the frame is drawn whole (``figure_edge_symbols``); a symbol centred outside
the frame must not be drawn half: matplotlib clips it to a sliver in the corner, and a text symbol
(drawn unclipped so the ones on the frame stay whole) would stand outside the axes. This module
finds the points that are outside yet reach in (:func:`cut_mask`), hides the text symbols that are
outside (:func:`hide_outside_texts`), and tells a gapped line which rows carry a symbol
(:data:`ROWS_ATTR`) so its gap stops at the frame, not short of a symbol that is not drawn.
Pure layer.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np

__all__ = ["ROWS_ATTR", "cut_mask", "hide_outside_texts"]

#: Set on a line for the length of a draw: a bool array, the rows that really carry a symbol.
ROWS_ATTR = "_qz_symbol_rows"
_EPS = 0.75  # px: a point on the frame is inside


def cut_mask(xy: Any, inside: Any, radius: Any, extents: tuple[float, float, float, float]) -> Any:
    """Mask of the points centred outside the frame whose symbol (``radius`` px) reaches into it,
    ``None`` when there is none."""
    x0, y0, x1, y1 = extents
    finite = np.isfinite(xy).all(axis=1)
    safe = np.where(finite[:, None], xy, 0.0)
    dx = np.maximum.reduce([x0 - safe[:, 0], np.zeros(len(safe)), safe[:, 0] - x1])
    dy = np.maximum.reduce([y0 - safe[:, 1], np.zeros(len(safe)), safe[:, 1] - y1])
    cut = finite & ~inside & (np.hypot(dx, dy) < radius)
    return cut if cut.any() else None


def hide_outside_texts(ax: Any) -> list[Callable[[], None]]:
    """Hide, for one draw, the text symbols whose anchor lies outside the frame; the undo steps."""
    x0, y0, x1, y1 = ax.bbox.extents
    undo: list[Callable[[], None]] = []
    for text in list(ax.texts):
        if text.get_gid() != "text-symbol" or not text.get_visible():
            continue
        px, py = text.get_transform().transform(text.get_position())
        if (
            np.isfinite(px)
            and np.isfinite(py)
            and x0 - _EPS <= px <= x1 + _EPS
            and y0 - _EPS <= py <= y1 + _EPS
        ):
            continue
        text.set_visible(False)
        undo.append(lambda t=text: t.set_visible(True))  # type: ignore[misc]
    return undo
