"""A caption under a plot panel of a figure page (split out of ``figure_page_panel``).

A picture or table block prints its caption as the cell's own X label. A VECTOR figure panel (a
result chart sent to the page from a report) already has an X label and tick numbers, so its
caption is an annotation anchored to that X label's bounding box and hung below it: it follows the
label at draw time, and, being a child of the axes, the layout engine counts it when it reserves
room, so it can neither overlap the ticks and title above nor the next row below.

Pure matplotlib on an axes it is handed; no fastapi or pydantic imports.
"""

from __future__ import annotations

from typing import Any

from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_styles import FigureStyle

__all__ = ["add_panel_caption"]

_MIN_PT = 4.5
_GAP_PT = 2.0  # between the X title and the first caption line


def add_panel_caption(ax: Any, caption: str, st: FigureStyle) -> None:
    """Hang ``caption`` (lines split on newlines) centred under ``ax``'s X title."""
    text = "\n".join(safe_mathtext_label(t) for t in caption.split("\n") if t)
    if not text:
        return
    ax.annotate(
        text,
        xy=(0.5, 0.0),
        xycoords=ax.xaxis.label,  # the box of the X title: below it, whatever its height
        xytext=(0.0, -_GAP_PT),
        textcoords="offset points",
        ha="center",
        va="top",
        fontsize=max(st.font_size * 0.8, _MIN_PT),
        color="#444444",
        linespacing=1.25,
        annotation_clip=False,
    )
