"""The curves of a series' ``connect`` for the publication renderer (plan item 55, Line tab).

The export half of ``frontend/src/lib/connectCurve.ts``; both are pinned to the same sampled
points by ``tests/fixtures/wire/connect_paths.json`` (written by the canvas test, asserted by
``tests/test_export_connect_paths.py``). Wire values of ``connect``:

* ``spline``    natural cubic spline through the points (scipy ``CubicSpline``); X strictly
  monotonic.
* ``monotone``  PCHIP through the points (scipy ``PchipInterpolator``), never overshooting;
  same X rule.
* ``bspline``   uniform cubic B-spline over the points as control points, the end points
  tripled so the curve starts and ends on the first and last point; it does not pass through
  the others. Any X order.
* ``segments2`` / ``segments3``  join the rows only inside their group of 2 / 3, by ROW index.

Rows with no finite X or Y split the series into runs; each run is joined alone and the runs
are separated by one NaN row, so a gap breaks every kind. A run shorter than three points is
drawn straight. ``SUBSTEPS`` samples per segment. A descending X is fitted reversed and handed
back in row order. A refused curve (X not monotonic for a spline / monotone, above
``SPLINE_MAX_ROWS`` points) is drawn straight in row order by the caller, with a warning.

Returns ``(x, y, knots)``: ``knots`` are the positions in the dense curve of the original rows
(where the markers sit); empty for a B-spline, whose markers stay on the rows themselves.

Pure layer: no fastapi/pydantic imports.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

from quantized.heavy_import import heavy_imports

__all__ = [
    "CONNECT_KINDS",
    "FITTED_KINDS",
    "ROWS_ATTR",
    "SPLINE_MAX_ROWS",
    "SUBSTEPS",
    "connect_dense",
    "connect_refusal",
    "function_refusal",
    "spline_dense",
]

#: A dense curve (NaN separators, extra samples) keeps the series' data rows under this attribute of
#: its ``Line2D``: the screen ranges and orders X by the rows, so the export reads them too.
ROWS_ATTR = "_qz_rows"
CONNECT_KINDS = ("spline", "monotone", "bspline", "segments2", "segments3")
FITTED_KINDS = ("spline", "monotone", "bspline")
#: Spline samples per segment -- ``lib/connectCurve.ts``'s ``SUBSTEPS``.
SUBSTEPS = 16
#: Above this many points a fitted curve is not offered (rows are denser than pixels).
SPLINE_MAX_ROWS = 20000

Arr = NDArray[np.float64]
Dense = tuple[Arr, Arr, list[int]]


def _runs(ok: NDArray[np.bool_]) -> list[tuple[int, int]]:
    """``(first, last)`` of each maximal run of True, vectorised."""
    edges = np.diff(np.concatenate(([0], ok.astype(np.int8), [0])))
    starts, ends = np.flatnonzero(edges == 1), np.flatnonzero(edges == -1) - 1
    return list(zip(starts.tolist(), ends.tolist(), strict=True))


def _clean(x: Arr, y: Arr) -> tuple[Arr, Arr, NDArray[np.bool_]]:
    n = min(len(x), len(y))
    xv, yv = np.asarray(x, dtype=float)[:n], np.asarray(y, dtype=float)[:n]
    return xv, yv, np.isfinite(xv) & np.isfinite(yv)


def function_refusal(x: Arr, y: Arr) -> str | None:
    """Why a function-of-X curve (spline, monotone) is refused: "loop", "long" or "short"."""
    xv, _yv, ok = _clean(x, y)
    d = np.diff(xv[ok])
    if not (np.all(d > 0) or np.all(d < 0)):  # strictly monotonic in EITHER direction
        return "loop"
    cnt = int(ok.sum())
    return "long" if cnt > SPLINE_MAX_ROWS else "short" if cnt < 3 else None


def connect_refusal(kind: str, x: Arr, y: Arr) -> str | None:
    """Why ``kind`` cannot be drawn for these rows (``connectRefusal``), or None."""
    if kind in ("spline", "monotone"):
        return function_refusal(x, y)
    if kind == "bspline":
        return "long" if int(_clean(x, y)[2].sum()) > SPLINE_MAX_ROWS else None
    return None


def _positions(x: Arr) -> Arr:
    t = np.arange(SUBSTEPS) / SUBSTEPS
    return np.concatenate(((x[:-1, None] + (x[1:] - x[:-1])[:, None] * t[None, :]).ravel(), x[-1:]))


def _fit_run(kind: str, x: Arr, y: Arr) -> tuple[Arr, Arr]:
    """A spline / monotone run. A DESCENDING run is fitted reversed and handed back in row
    order, so the path
    direction, the knots (same positions) and a fill stay aligned with the rows."""
    if x[0] > x[-1]:
        xd, yd = _fit_run(kind, x[::-1], y[::-1])
        return xd[::-1], yd[::-1]
    with heavy_imports("scipy.interpolate"):
        from scipy.interpolate import CubicSpline, PchipInterpolator
    xd = _positions(x)
    fit = PchipInterpolator(x, y) if kind == "monotone" else CubicSpline(x, y, bc_type="natural")
    return xd, np.asarray(fit(xd), dtype=float)


def _bspline_run(x: Arr, y: Arr) -> tuple[Arr, Arr]:
    def pad(v: Arr) -> Arr:
        return np.concatenate((v[:1], v[:1], v, v[-1:], v[-1:]))

    qx, qy = pad(x), pad(y)
    segs = len(qx) - 3
    t = np.concatenate((np.arange(SUBSTEPS) / SUBSTEPS, [1.0]))
    b = np.stack(
        [
            (1 - t) ** 3 / 6,
            (3 * t**3 - 6 * t**2 + 4) / 6,
            (-3 * t**3 + 3 * t**2 + 3 * t + 1) / 6,
            t**3 / 6,
        ]
    )  # basis (4, SUBSTEPS + 1)
    xs: list[Arr] = []
    ys: list[Arr] = []
    for i in range(segs):
        last = i == segs - 1
        cols = slice(None) if last else slice(0, SUBSTEPS)
        xs.append(b[:, cols].T @ qx[i : i + 4])
        ys.append(b[:, cols].T @ qy[i : i + 4])
    return np.concatenate(xs), np.concatenate(ys)


def _piece(kind: str, rx: Arr, ry: Arr) -> tuple[Arr, Arr, list[int]]:
    n = len(rx)
    if n < 3:  # too short for a cubic: straight, knots only
        return rx, ry, list(range(n))
    if kind == "bspline":
        dx, dy = _bspline_run(rx, ry)
        return dx, dy, []
    dx, dy = _fit_run(kind, rx, ry)
    return dx, dy, (np.arange(n) * SUBSTEPS).tolist()


def _segment_pieces(
    size: int, xv: Arr, yv: Arr, ok: NDArray[np.bool_]
) -> list[tuple[Arr, Arr, list[int]]]:
    """Rows of each group (by row index) that are finite and next to each other."""
    out: list[tuple[Arr, Arr, list[int]]] = []
    for a, b in _runs(ok):
        start = a
        while start <= b:
            end = min(b, (start // size + 1) * size - 1)
            rx, ry = xv[start : end + 1], yv[start : end + 1]
            out.append((rx, ry, list(range(len(rx)))))
            start = end + 1
    return out


def connect_dense(kind: str, x: Arr, y: Arr) -> Dense | None:
    """The curve of ``kind`` through the rows, or None when refused (:func:`connect_refusal`)."""
    if kind not in CONNECT_KINDS or connect_refusal(kind, x, y) is not None:
        return None
    xv, yv, ok = _clean(x, y)
    if kind in ("segments2", "segments3"):
        pieces = _segment_pieces(2 if kind == "segments2" else 3, xv, yv, ok)
    else:
        pieces = [_piece(kind, xv[a : b + 1], yv[a : b + 1]) for a, b in _runs(ok)]
    if not pieces:
        return np.array([]), np.array([]), []
    xs: list[Arr] = []
    ys: list[Arr] = []
    knots: list[int] = []
    offset = 0
    for px, py, pk in pieces:
        if xs:
            xs.append(np.array([np.nan]))
            ys.append(np.array([np.nan]))
            offset += 1
        knots.extend(offset + k for k in pk)
        xs.append(px)
        ys.append(py)
        offset += len(px)
    return np.concatenate(xs), np.concatenate(ys), knots


def spline_dense(x: Arr, y: Arr) -> Dense | None:
    """The natural cubic spline of the rows (the original ``connect: "spline"``), or None."""
    return connect_dense("spline", x, y)
