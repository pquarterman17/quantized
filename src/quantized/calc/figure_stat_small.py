"""A statistics plot's glyphs shrink with a small export (the 3.5 in journal column).

The box edges, whiskers, mean and outlier symbols and significance brackets are drawn in points
for the default 6 in figure. At 3.5 in the boxes are 40 % narrower and the same-size symbols stand
out of them (a mean circle hiding the median, outlier dots as wide as a box). They are scaled by
the width over ``REF_WIDTH_IN``, never enlarged, never below ``MIN_LINE_PT`` for a line. Text, ticks
and spines belong to the style and are not touched. Sizes an Origin page set are scaled too: this
path has no page scale (``figure_page_scale``) of its own. Pure layer.
"""

from __future__ import annotations

from typing import Any

import numpy as np

__all__ = ["MIN_LINE_PT", "REF_WIDTH_IN", "shrink_for_small_figure"]

REF_WIDTH_IN = 6.0  # the default style's width (15.2 cm)
MIN_LINE_PT = 0.5


def shrink_for_small_figure(ax: Any, width_in: float) -> float:
    """Scale the glyphs of ``ax`` for a figure ``width_in`` wide; returns the factor used."""
    k = min(1.0, float(width_in) / REF_WIDTH_IN)
    if k >= 1.0:
        return 1.0
    for line in ax.get_lines():
        line.set_linewidth(max(MIN_LINE_PT, line.get_linewidth() * k))
        line.set_markersize(line.get_markersize() * k)
        line.set_markeredgewidth(line.get_markeredgewidth() * k)
    for coll in ax.collections:
        coll.set_linewidth([max(0.0, w * k) for w in coll.get_linewidth()])
        sizes = np.asarray(coll.get_sizes(), dtype=float)
        if sizes.size:
            coll.set_sizes(sizes * k * k)  # a scatter's size is an area
    for patch in ax.patches:
        patch.set_linewidth(max(MIN_LINE_PT, patch.get_linewidth() * k))
    return k
