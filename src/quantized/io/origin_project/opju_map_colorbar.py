"""A heatmap page's second layer is its colour bar, not a panel (F-376).

Origin draws a heatmap's colour bar as a second graph layer plotting a small
matrix: a ramp of the scale's levels, ``n`` rows by 2 columns, on a layer whose
Y axis is the scale (``jiahehu2000`` gallery: ``Matrix02``, 256 x 2, layer 2 Y
``0..1`` step 0.2 or ``0..3`` step 0.6, its one note the bar's title).

A layer is marked ``map_colorbar_of: <layer>`` only when ALL of these hold, so
that an ordinary second heatmap stays a panel:

* the page has exactly two layers, both heatmaps over a matrix with a decoded
  ``map_scale``, and the two scales are equal;
* the bar's matrix is >= 16 rows by 2 columns, its two columns equal, its Z
  strictly ascending down the rows from the scale's low level to its high one;
* the bar layer's Y axis spans exactly the scale's range.

The scale layer then carries ``map_colorbar_title`` (the bar's one note, when
it has exactly one). Evidence: the four ``jiahehu2000`` pages (8 map layers),
whose saved previews draw one map with a bar labelled that way (PREV); NEG: the
generator's two-layer heatmap pages with no scale table are never marked.

Pure library: figure dicts and books in, figure dicts out.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

__all__ = ["mark_colorbars"]

_MIN_ROWS = 16


def _is_scale_heatmap(fig: Mapping[str, Any]) -> bool:
    spec = fig.get("map")
    return (
        isinstance(spec, dict)
        and spec.get("kind") == "heatmap"
        and "z" not in spec
        and isinstance(fig.get("map_scale"), dict)
        and not fig.get("curves")
    )


def _ramp(books: Sequence[Any], book: str, lo: float, hi: float) -> bool:
    """True when matrix ``book`` is the 2-column ramp from ``lo`` to ``hi``."""
    for bk in books:
        meta = getattr(bk, "metadata", {}) or {}
        if str(meta.get("origin_book") or "") != book:
            continue
        shape = meta.get("map_shape")
        vals = np.asarray(bk.values, dtype=float)
        if not (isinstance(shape, list) and len(shape) == 2) or vals.ndim != 2 or vals.shape[1] < 3:
            return False
        ny, nx = int(shape[0]), int(shape[1])
        if nx != 2 or ny < _MIN_ROWS or ny * nx != vals.shape[0]:
            return False
        z = vals[:, 2].reshape(ny, nx)
        tol = 1e-9 * max(abs(hi - lo), 1e-300)
        return bool(
            np.all(np.isfinite(z))
            and np.array_equal(z[:, 0], z[:, 1])
            and np.all(np.diff(z[:, 0]) > 0)
            and abs(z[0, 0] - lo) <= tol
            and abs(z[-1, 0] - hi) <= tol
        )
    return False


def mark_colorbars(figs: list[dict[str, Any]], books: Sequence[Any]) -> list[dict[str, Any]]:
    """``figs`` with each proven colour-bar layer tagged (module docstring)."""
    pages: dict[str, list[int]] = {}
    for i, fig in enumerate(figs):
        pages.setdefault(str(fig.get("name") or ""), []).append(i)
    out = [dict(f) for f in figs]
    for name, idx in pages.items():
        if not name or len(idx) != 2:
            continue
        a, b = (out[i] for i in sorted(idx, key=lambda k: int(figs[k].get("layer") or 0)))
        if not (_is_scale_heatmap(a) and _is_scale_heatmap(b)):
            continue
        lo, hi = a["map_scale"]["range"]
        if b["map_scale"] != a["map_scale"]:
            continue
        span = abs(hi - lo)
        if abs(float(b["y_from"]) - lo) > 1e-9 * span or abs(float(b["y_to"]) - hi) > 1e-9 * span:
            continue
        if not _ramp(books, str(b["map"]["book"]), lo, hi):
            continue
        b["map_colorbar_of"] = a["layer"]
        notes = [t for t in (b.get("annotations") or []) if isinstance(t, str) and t.strip()]
        if len(notes) == 1:
            a["map_colorbar_title"] = notes[0].strip()
    return out
