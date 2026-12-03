"""The size of a box plot's outlier dots and jittered points in the export.

The screen draws a flier with a 2.5 px radius and a raw point with a 2 px radius, on a plot rect
that is a few hundred pixels wide. matplotlib's own flier is a 6 pt marker (about 8 px) whatever
the figure: on a crowded page (FedPB, hundreds of outliers) the dots merged into blobs. The export
now draws the screen's dot RELATIVE TO THE PLOT: its diameter is a fixed fraction of the axes
width (``FLIER_FRACTION`` / ``POINT_FRACTION``), the screen's pixel diameter over a reference plot
width of ``REFERENCE_PLOT_PX``. The same numbers are pinned by the wire fixture
``tests/fixtures/wire/stat_dot_size.json`` (the screen side asserts them in
``statDotSize.test.ts``).

Limits: the diameter is clamped to ``MIN_PT`` .. ``MAX_PT`` so a tiny inset or a very wide figure
never draws an invisible or a blob-sized dot.
"""

from __future__ import annotations

from typing import Any

__all__ = [
    "FLIER_FRACTION",
    "MAX_PT",
    "MIN_PT",
    "POINT_FRACTION",
    "REFERENCE_PLOT_PX",
    "flier_props",
    "point_area",
]

REFERENCE_PLOT_PX = 700.0
FLIER_FRACTION = 2 * 2.5 / REFERENCE_PLOT_PX  # the screen's 2.5 px radius
POINT_FRACTION = 2 * 2.0 / REFERENCE_PLOT_PX  # the screen's 2 px radius
MIN_PT = 1.5
MAX_PT = 8.0


def _diameter_pt(ax: Any, fraction: float) -> float:
    """``fraction`` of the axes width, in points, clamped."""
    width_pt = ax.figure.get_size_inches()[0] * ax.get_position().width * 72.0
    return float(min(MAX_PT, max(MIN_PT, fraction * width_pt)))


def flier_props(ax: Any) -> dict[str, Any]:
    """``boxplot``'s ``flierprops`` for the screen's flier size on ``ax``."""
    return {"marker": "o", "markersize": _diameter_pt(ax, FLIER_FRACTION), "markeredgewidth": 0.6}


def point_area(ax: Any) -> float:
    """``scatter``'s ``s`` (points squared) for the screen's raw-point size on ``ax``."""
    return _diameter_pt(ax, POINT_FRACTION) ** 2
