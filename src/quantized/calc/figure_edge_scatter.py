"""A copy of a scatter's chosen points, for drawing the frame symbols whole (see
:mod:`quantized.calc.figure_edge_symbols`). Pure layer; matplotlib is imported lazily."""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.heavy_import import heavy_imports

__all__ = ["subset_of"]


def _take(values: Any, keep: NDArray[np.bool_], n: int) -> Any:
    """``values`` (one entry per point, or a single shared one) restricted to ``keep``."""
    arr = np.asarray(values)
    return arr[keep] if arr.ndim >= 1 and len(arr) == n else values


def subset_of(sc: Any, keep: NDArray[np.bool_], *, clip: bool) -> Any:
    """A scatter collection of ``sc``'s points where ``keep`` is true, drawn as ``sc`` draws them
    (colours as mapped at draw time: call ``sc.update_scalarmappable()`` first). ``clip=False``
    lets the symbols cross the frame. It never appears in a legend."""
    with heavy_imports("matplotlib.collections"):
        from matplotlib.collections import PathCollection
    raw: Any = np.ma.asarray(sc.get_offsets(), dtype=float)
    offsets: NDArray[np.float64] = np.ma.filled(raw, np.nan)
    n = len(offsets)
    out = PathCollection(
        sc.get_paths(),
        sizes=_take(sc.get_sizes(), keep, n),
        offsets=offsets[keep],
        offset_transform=sc.get_offset_transform(),
    )
    out.update_from(sc)
    out.set_array(None)  # the colours are the mapped ones, point by point
    face = np.asarray(sc.get_facecolor())
    out.set_facecolor(_take(face, keep, n) if len(face) else "none")
    edge = np.asarray(sc.get_edgecolor())
    out.set_edgecolor(_take(edge, keep, n) if len(edge) else "none")
    out.set_linewidths(_take(sc.get_linewidths(), keep, n))  # type: ignore[attr-defined]
    out.set_label("_nolegend_")
    out.set_zorder(sc.get_zorder())
    if not clip:
        out.set_clip_on(False)
        out.set_clip_path(None)
    return out
