"""A decoded colour scale is drawn only when it can be the one the page used (ledger F-682).

A heat-map page keeps its colour scale (``map_scale``: a range and a ramp, ``opju_map_scale``) from
the file. The record that holds it is read by position, and a page whose scale lies in a *different*
range from its data cannot have been painted with it: ``Fig3_b`` Graph1 to Graph5 carry the range
0.134 to 0.98 over cells that are only -1 and +1, so no cell lies in it, and Origin's picture of the
page shares no pixel with the decoded ramp.

The corpus fixes the cut. Over every heat map with a decoded scale and a saved picture, the share of
finite cells inside the scale's range is 0 on the five refused pages (0 of 5,000 to 6,700 saturated
pixels near the ramp) and 0.2 or more on every other (at least 75 % of the saturated pixels near the
ramp, and 90 % on the 0.2 page: its range 0 to 1 sits under data up to 38 and Origin draws it so).
``MIN_SHARE`` lies in that gap. A scale refused here becomes ``map_scale_not_decoded``: quantized
draws its own colormap over the data's range, and says so.

A cell outside the levels is drawn by the app in the end band's colour, so it is kept only when
Origin paints it the same: above ``zmax`` needs ``above`` equal to the last colour, below ``z1``
needs ``below`` equal to the first (Origin's "none" is neither). ``above`` / ``below`` are checked
here and not passed on.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np

__all__ = ["MIN_SHARE", "outside_is_drawn", "refuse_unfit_scales", "scale_share"]

#: Smallest share of finite cells that must lie in the scale's range (the corpus: 0 or >= 0.2).
MIN_SHARE = 0.1


def _cells(values: np.ndarray) -> np.ndarray:
    """The finite Z cells (third column, or a flat array)."""
    z = np.asarray(values, dtype=float)
    z = z[:, 2] if z.ndim == 2 and z.shape[1] >= 3 else z.ravel()
    return np.asarray(z[np.isfinite(z)], dtype=float)


def outside_is_drawn(values: np.ndarray, scale: dict[str, Any]) -> bool:
    """True when every cell outside the scale's levels has the colour the app gives it."""
    z = _cells(values)
    (lo, hi), colors = scale["range"], scale["colors"]
    over = bool((z > hi).any()) and scale.get("above", colors[-1]) != colors[-1]
    under = bool((z < lo).any()) and scale.get("below", colors[0]) != colors[0]
    return not (over or under)


def scale_share(values: np.ndarray, lo: float, hi: float) -> float:
    """Share of the finite Z cells (third column) inside ``[lo, hi]``; 0 when none is finite."""
    z = _cells(values)
    return float(((z >= lo) & (z <= hi)).mean()) if z.size else 0.0


def refuse_unfit_scales(figs: list[dict[str, Any]], books: Sequence[Any]) -> list[dict[str, Any]]:
    """``figs`` with each ``map_scale`` that holds under ``MIN_SHARE`` of its matrix's cells
    replaced by ``map_scale_not_decoded``. A scale whose matrix book is not found is left to
    ``bind_map_books``."""
    cells: dict[str, np.ndarray] = {}
    for bk in books:
        meta = getattr(bk, "metadata", {}) or {}
        name = str(meta.get("origin_book") or "")
        if name and meta.get("origin_matrix") and "@" not in name:
            cells.setdefault(name, np.asarray(bk.values, dtype=float))
    out: list[dict[str, Any]] = []
    for fig in figs:
        scale, spec = fig.get("map_scale"), fig.get("map")
        vals = cells.get(str((spec or {}).get("book"))) if isinstance(scale, dict) else None
        if vals is None or not isinstance(scale, dict):
            out.append(fig)
            continue
        lo, hi = scale["range"]
        fits = scale_share(vals, float(lo), float(hi)) >= MIN_SHARE
        if fits and outside_is_drawn(vals, scale):
            kept = {k: v for k, v in scale.items() if k not in ("above", "below")}
            out.append({**fig, "map_scale": kept})
            continue
        out.append(
            {**{k: v for k, v in fig.items() if k != "map_scale"}, "map_scale_not_decoded": True}
        )
    return out
