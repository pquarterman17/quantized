"""The omitted columns of a connected before-after page keep their own decoded look (F-1236).

A plot left out of its figure (``curve_sheet_omitted``) loses the style its curve record decoded.
The two reasons a connected pair's columns carry are the exception: their note keeps the decoded
curve under a transient key so that ``opju_connected_pairs`` can draw the page with Origin's own
markers and lines. That pass removes the key from every figure; nothing else reads it.

Pure library: dicts in, dicts out. It imports no curve reader (``opju_figure_curves`` imports it).
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

__all__ = ["CAPTION", "FIRST", "LOOK", "REST", "keep_captions", "with_look"]

FIRST, REST = "y_is_x_column", "plot_type_not_drawn"
CAPTION = "_caption"  # inside the look: the legend text the file holds for the plot
LOOK = "_curve"  # a transient key of an omission note: the omitted plot's own decoded curve


def with_look(note: dict[str, Any], curve: dict[str, Any], windowed: bool) -> dict[str, Any]:
    """``note`` carrying ``curve`` (its decoded look) when a connected pair may restore it."""
    if windowed and note.get("reason") in (FIRST, REST):
        return {**note, LOOK: curve}
    return note


def keep_captions(omitted: list[tuple[int, dict[str, Any]]], labels: Sequence[str]) -> None:
    """Add to each omitted note's kept look the legend text ``labels`` holds for its plot (the
    list is dense over ALL plots here, before the omitted ones' captions are removed)."""
    for i, note in omitted:
        if LOOK in note and i < len(labels):
            note[LOOK] = {**note[LOOK], CAPTION: labels[i]}
