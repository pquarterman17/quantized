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

__all__ = [
    "LAYER_MARK",
    "PEAK_LABEL_MARK",
    "layer_hits",
    "note_boxes",
    "note_hits",
    "obstacle_hits",
]

LAYER_MARK = "_qz_layer"  # set on an inset or image a layer drew
PEAK_LABEL_MARK = "_qz_peak_label"  # a peak label the app placed, until it is laid out

_PAD_PX = 3.0


def note_boxes(fig: Any) -> list[Any]:
    """The boxes of every note, table, inset and image. An inset's is measured with its tick labels
    (slow): a search over many candidate boxes reads them once and passes them on. A peak label not
    laid out yet is left out: it is placed afterwards, clear of everything counted here."""
    rend = fig.canvas.get_renderer()
    out: list[Any] = []
    for ax in fig.axes:
        notes = [t for t in ax.texts if isinstance(t, Annotation)]
        notes = [t for t in notes if not isinstance(t, OriginLabel)]
        notes = [t for t in notes if getattr(t, PEAK_LABEL_MARK, None) is None]
        arts: list[Any] = list(notes)
        layers = [c for c in ax.child_axes if getattr(c, LAYER_MARK, False)]
        arts += list(ax.tables) + layers
        for a in arts:
            if not a.get_visible() or (isinstance(a, Annotation) and not a.get_text().strip()):
                continue
            # an inset's tick labels hang outside its plot area: they are part of what is in the way
            box = a.get_tightbbox(rend) if a in layers else a.get_window_extent(rend)
            if box is None:
                continue
            if box.width > 0 and box.height > 0:
                out.append(box)
    return out


def note_hits(fig: Any, bb: Any, boxes: list[Any] | None = None) -> int:
    """How many notes, tables, insets and images the legend box ``bb`` touches (``boxes``: theirs,
    from :func:`note_boxes`, when the caller has read them)."""
    grown = bb.padded(_PAD_PX)
    return sum(bool(grown.overlaps(b)) for b in (note_boxes(fig) if boxes is None else boxes))


def layer_hits(fig: Any, bb: Any) -> int:
    """How many insets and images (not notes or tables) the box ``bb`` touches."""
    rend = fig.canvas.get_renderer()
    n = 0
    for ax in fig.axes:
        for c in ax.child_axes:
            if getattr(c, LAYER_MARK, False) and c.get_visible():
                box = c.get_tightbbox(rend)
                n += bool(box is not None and bb.padded(_PAD_PX).overlaps(box))
    return n


def obstacle_hits(fig: Any, bb: Any) -> int:
    """Everything a legend must keep off besides the curves: Origin bar labels, notes, layers."""
    return bar_label_hits(fig, bb) + note_hits(fig, bb)
