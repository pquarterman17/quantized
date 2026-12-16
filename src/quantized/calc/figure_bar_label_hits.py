"""Origin bar labels as obstacles for a legend (F-1270): the one place that counts them.

``figure_legend_fit`` asks how many labels of an imported Origin bar plot a legend box lies over,
exactly as it asks how many curves and symbols (``curve_hits``, ``marker_hits``). A label counts
when it would be written were no legend there (``OriginLabel.free``: inside the plot, touching no
other label), so a legend that moves out of the way never hides one. A figure without Origin bar
labels counts none, and nothing else about its legend changes. Pure layer.
"""

from __future__ import annotations

from typing import Any

from quantized.calc.figure_bar_value_origin_draw import OriginLabel

__all__ = ["bar_label_hits"]

_PAD_EM = 0.15  # the draw's clearance (``figure_bar_value_origin_draw``)


def bar_label_hits(fig: Any, bb: Any) -> int:
    """How many Origin bar labels that would be written have their box touching ``bb`` or lying
    within the label's own clearance of it (the draw hides a label a legend comes that close to)."""
    n = 0
    for ax in fig.axes:
        for text in ax.texts:
            if not isinstance(text, OriginLabel) or text.rect is None or not text.free:
                continue
            pad = _PAD_EM * float(text.get_fontsize()) * float(fig.dpi) / 72.0
            n += bool(bb.padded(pad).overlaps(text.rect))
    return n
