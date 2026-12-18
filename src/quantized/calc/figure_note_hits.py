"""Notes, tables, insets and images as obstacles for an automatic legend.

``figure_legend_fit`` already moves a legend off the curves, the symbols and the Origin bar
labels. A text note (a fit result), a table, an inset graph or an image drawn over the plot is
just as much in the way: a legend placed under a table is hidden, and one over a note makes both
unreadable. The screen keeps a legend clear of them; this counts them so the export does too.
A figure with none of these counts none, so nothing about its legend changes. Pure layer.
"""

from __future__ import annotations

from typing import Any

from matplotlib.text import Annotation

from quantized.calc.figure_bar_label_hits import bar_label_hits
from quantized.calc.figure_bar_value_origin_draw import OriginLabel

__all__ = ["LAYER_MARK", "note_hits", "obstacle_hits"]

LAYER_MARK = "_qz_layer"  # set on an inset or image a layer drew

_PAD_PX = 3.0


def _extents(fig: Any) -> list[Any]:
    rend = fig.canvas.get_renderer()
    out: list[Any] = []
    for ax in fig.axes:
        notes = [t for t in ax.texts if isinstance(t, Annotation)]
        notes = [t for t in notes if not isinstance(t, OriginLabel)]
        arts: list[Any] = list(notes)
        layers = [c for c in ax.child_axes if getattr(c, LAYER_MARK, False)]
        arts += list(ax.tables) + layers
        for a in arts:
            if not a.get_visible() or (isinstance(a, Annotation) and not a.get_text().strip()):
                continue
            box = a.get_window_extent(rend)
            if box.width > 0 and box.height > 0:
                out.append(box)
    return out


def note_hits(fig: Any, bb: Any) -> int:
    """How many notes, tables, insets and images the legend box ``bb`` touches."""
    return sum(bool(bb.padded(_PAD_PX).overlaps(box)) for box in _extents(fig))


def obstacle_hits(fig: Any, bb: Any) -> int:
    """Everything a legend must keep off besides the curves: Origin bar labels, notes, layers."""
    return bar_label_hits(fig, bb) + note_hits(fig, bb)
