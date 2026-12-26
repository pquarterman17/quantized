"""A cheap stand-in for a figure, to measure its text on: shares the data, hides the data artists.

``figure_render.savefig_bytes`` looks for colliding titles and tick numbers on a COPY of the
figure (a measuring draw on the figure itself is not neutral: a second layout pass can move a
legend or a tick, and a clear figure must be written byte for byte as before). Only text and
frames are measured, so the copy does not need the data:

* the big arrays the artists hold (line data, image cells, collection offsets, path vertices) are
  SHARED with the original through ``deepcopy``'s memo, never duplicated;
* lines, collections, images and patches of the axes are hidden, so the measuring draw does not
  rasterise a million points. Axis limits and ticks are already set, so the text lands where it
  will in the real figure.

Pure layer.
"""

from __future__ import annotations

import copy
from typing import Any

import numpy as np
from matplotlib.figure import Figure

from quantized.calc.figure_layout_canvas import LayoutCanvas

__all__ = ["probe_of"]

_BIG = 1000  # elements: an array above this is shared, not copied


def _share_arrays(fig: Figure) -> dict[int, Any]:
    memo: dict[int, Any] = {}
    for art in fig.findobj():
        for val in list(vars(art).values()):
            if isinstance(val, np.ndarray) and val.size > _BIG:
                memo[id(val)] = val
        for path in getattr(art, "_paths", None) or ():
            verts = getattr(path, "_vertices", None)
            if isinstance(verts, np.ndarray) and verts.size > _BIG:
                memo[id(verts)] = verts
    return memo


def probe_of(fig: Figure) -> Figure:
    """A copy of ``fig`` that shares its big arrays and draws no data; raises if it cannot copy."""
    probe = copy.deepcopy(fig, _share_arrays(fig))
    LayoutCanvas(probe)  # only measured: its text is placed, not painted
    for ax in probe.axes:
        for art in (*ax.lines, *ax.collections, *ax.images, *ax.patches):
            art._qz_shown = art.get_visible()  # type: ignore[attr-defined]  # what the real figure draws (the legend fit asks)
            art.set_visible(False)
    return probe
