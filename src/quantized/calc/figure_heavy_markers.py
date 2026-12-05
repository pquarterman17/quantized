"""A vector figure with very many point markers (SOP_meas Graph57: 107,473 rows
x 13 series, over a million markers) writes every marker as its own path: a
200 MB SVG, a 21 MB PDF, and a file no viewer opens. Vector stays the default:
such a figure is exported whole and says in its notes that the file will be
large. When the request sets ``rasterize_dense_markers`` (the export dialog's
"Rasterize dense markers") and one SVG, PDF or EPS figure has more than
:data:`HEAVY_MARKERS` markers, the marker series are rasterized
(``Artist.set_rasterized``): the markers and the line of each such series become
one picture inside the otherwise vector page (axes, ticks, text and every other
curve stay vector), drawn at :data:`RASTER_DPI`. A PNG or TIFF is a picture
already and is left alone. Only the drawing changes; the data never does.

The canvas twin is ``frontend/src/lib/uplotPixelThin.ts`` (one marker per device
pixel above 20,000 markers); the two thresholds agree.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from matplotlib.collections import PathCollection
from matplotlib.figure import Figure
from matplotlib.lines import Line2D

from quantized.calc.figure_dense_choice import rasterize_dense_chosen
from quantized.calc.figure_warnings import note_figure_warning

HEAVY_MARKERS = 20_000
RASTER_DPI = 300.0
_VECTOR = frozenset({"svg", "pdf", "eps", "ps"})
_NO_MARKER = ("", " ", "None", "none", None)


def _marker_artists(fig: Figure) -> list[tuple[Any, int]]:
    """Every artist that draws point markers, with how many it draws."""
    found: list[tuple[Any, int]] = []
    for ax in fig.axes:
        for line in ax.lines:
            if isinstance(line, Line2D) and line.get_marker() not in _NO_MARKER:
                found.append((line, int(np.size(line.get_xdata(orig=False)))))
        for coll in ax.collections:
            if isinstance(coll, PathCollection):
                found.append((coll, int(np.shape(coll.get_offsets())[0])))
    return found


def rasterize_heavy_markers(fig: Figure, fmt: str, kwargs: dict[str, Any]) -> int:
    """Rasterize the marker artists of ``fig`` when the request asked for it
    (``figure_dense_choice``), they draw more than
    :data:`HEAVY_MARKERS` markers in all and ``fmt`` is a vector format; raise
    the save ``dpi`` in ``kwargs`` to :data:`RASTER_DPI` for that picture.
    Returns the number of artists rasterized (0 = nothing changed)."""
    if fmt not in _VECTOR:
        return 0
    artists = _marker_artists(fig)
    total = sum(n for _, n in artists)
    if total <= HEAVY_MARKERS:
        return 0
    if not rasterize_dense_chosen():
        note_figure_warning(
            f"{total:,} point markers: this {fmt.upper()} stays fully vector and will be large; "
            "tick Rasterize dense markers in the export dialog to make it small"
        )
        return 0
    for artist, _ in artists:
        artist.set_rasterized(True)
    kwargs["dpi"] = max(float(kwargs.get("dpi") or fig.dpi), RASTER_DPI)
    note_figure_warning(
        f"{total:,} point markers: the markers and lines of those series are drawn as one "
        f"picture ({RASTER_DPI:g} dpi) inside the {fmt.upper()}; axes, text and the rest stay "
        "vector"
    )
    return len(artists)
