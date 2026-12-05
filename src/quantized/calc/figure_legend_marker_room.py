"""A legend whose markers are large keeps them off each other and off their text.

matplotlib sizes a legend row from the text and a fixed handle box (2 em wide, 0.7 em high) and
centres a one-point marker in it, whatever the marker's size. Origin pages carry symbols in
Origin's own points (a 12 pt circle beside an 8 pt font), so a row's marker can be wider than its
handle (it then reaches the label) or taller than the row gap (neighbouring markers touch).

:func:`fit_kwargs` answers the ``ax.legend`` keywords that fix that, and ONLY when a marker needs
them: a legend whose markers fit the default handle and row gap gets no key, so its export is
byte-identical to before.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

from quantized.heavy_import import heavy_imports

__all__ = ["fit_kwargs", "marker_extent"]

_TEXT_EM = 1.0  # height of one legend text line in ems, a little under matplotlib's (1.0 to 1.1)
_MIN_GAP_EM = 0.3  # the least clear space kept between two markers of neighbouring rows


def marker_extent(handle: Any) -> tuple[float, float] | None:
    """Width and height in points of ``handle``'s marker with its edge, or ``None`` without one."""
    with heavy_imports("matplotlib.lines", "matplotlib.markers"):
        from matplotlib.lines import Line2D
        from matplotlib.markers import MarkerStyle

    if not isinstance(handle, Line2D):
        return None
    marker = handle.get_marker()
    if marker in (None, "None", "none", "", " ", "NONE"):
        return None
    size = float(handle.get_markersize())
    if not size > 0:
        return None
    try:
        ms = MarkerStyle(marker)
        verts = np.asarray(ms.get_path().transformed(ms.get_transform()).vertices, dtype=float)
    except Exception:  # an unknown marker object: leave the legend as it is
        return None
    if not len(verts):
        return None
    edge = max(float(handle.get_markeredgewidth()), 0.0)
    w = float(verts[:, 0].max() - verts[:, 0].min())
    h = float(verts[:, 1].max() - verts[:, 1].min())
    return size * w + edge, size * h + edge


def _font_points(kw: Mapping[str, Any]) -> float:
    with heavy_imports("matplotlib", "matplotlib.font_manager"):
        import matplotlib as mpl
        from matplotlib.font_manager import FontProperties

    size = kw.get("fontsize")
    if size is None:
        size = mpl.rcParams["legend.fontsize"]
    return float(FontProperties(size=size).get_size_in_points())


def fit_kwargs(handles: Sequence[Any], kw: Mapping[str, Any]) -> dict[str, Any]:
    """``handlelength`` and ``labelspacing`` that keep the largest marker of ``handles`` inside its
    handle box and clear of its neighbours; empty when the defaults (or ``kw``) already do."""
    with heavy_imports("matplotlib"):
        import matplotlib as mpl

    extents = [e for e in (marker_extent(h) for h in handles) if e is not None]
    if not extents:
        return {}
    fs = _font_points(kw)
    if not fs > 0:
        return {}
    widest = max(w for w, _ in extents)
    tallest = max(h for _, h in extents)
    out: dict[str, Any] = {}
    length = float(kw.get("handlelength", mpl.rcParams["legend.handlelength"]))
    if widest / fs > length:
        out["handlelength"] = round(widest / fs, 3)
    if len(handles) > 1:
        gap = float(kw.get("labelspacing", mpl.rcParams["legend.labelspacing"]))
        need = (tallest / fs) + _MIN_GAP_EM - _TEXT_EM
        if need > gap:
            out["labelspacing"] = round(need, 3)
    return out
