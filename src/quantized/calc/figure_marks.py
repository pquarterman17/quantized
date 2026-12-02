"""Data-driven marks for the publication renderer (gap audit 3, N5 + N6).

* **Size-by (N5)** -- ``size_by`` (a per-row array, resolved from a channel
  index by ``calc.plotting.resolve_style_channels``) maps each point's marker
  DIAMETER linearly over the array's finite range onto ``size_range``
  (``[min, max]`` points, default :data:`DEFAULT_SIZE_RANGE`); matplotlib's
  ``s`` is the squared diameter. The canvas rule is
  ``lib/sizescatter.ts``'s ``sizeDiameter`` (same linear map, a constant column
  reads mid-range, a non-finite value draws no point). A size key (a second
  legend titled ``size_label``) is added so the mapping is legible.
* **Spline connect (N6)** -- ``connect: "spline"`` draws a natural cubic spline
  through the points, :data:`SUBSTEPS` samples per segment (the canvas'
  ``lib/cubicSpline.ts`` samples identically). Only where X is strictly
  ascending: a loop (hysteresis) or a repeated X cannot be a function of X, so
  that series is drawn straight, in row order, and a figure warning says so.
* **Drop lines (N6)** -- ``drop_lines`` (``"x"``/``"y"``/``"both"``) draws a
  segment from each point to the X axis (axis bottom) / Y axis (axis left),
  placed AFTER the final limits are set (:func:`apply_drop_lines`).
* **Rug (item 20)** -- ``rug`` (``"x"``/``"y"``/``"both"``, ``calc.figure_series_rug``)
  rides the same queue, so every path that draws drop lines draws the rug too.

Pure layer: no fastapi/pydantic imports.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.figure_bars import draw_series, mark_isolated
from quantized.calc.figure_bubble_pad import tag_bubbles
from quantized.calc.figure_colorscatter import MARKER_CODES
from quantized.calc.figure_hist import draw_hist
from quantized.calc.figure_line_style import apply_line_style
from quantized.calc.figure_overlay_scale import tag_overlay
from quantized.calc.figure_row_states import draw_row_points, row_states
from quantized.calc.figure_series_rug import draw_series_rug, rug_mode
from quantized.calc.figure_sizes import add_size_legend, size_diameters
from quantized.calc.figure_stack_totals import draw_stack_totals
from quantized.calc.figure_symbols import apply_symbol_details
from quantized.calc.figure_text_symbols import TEXT_SWATCH_ATTR
from quantized.calc.figure_warnings import note_figure_warning
from quantized.heavy_import import heavy_imports

__all__ = [
    "SPLINE_MAX_ROWS",
    "collect_drop",
    "fill_xy",
    "spline_refusal",
    "drop_size_by",
    "warn_marks_not_drawn",
    "PANEL_MARKS_NOT_DRAWN",
    "BREAK_MARKS_NOT_DRAWN",
    "SUBSTEPS",
    "DropLine",
        "apply_drop_lines",
    "draw_marked_series",
    "size_diameters",
    "spline_dense",
]

#: Spline samples per segment -- ``lib/cubicSpline.ts``'s ``SUBSTEPS``.
SUBSTEPS = 16
#: Above this many points a spline is not offered (rows are denser than pixels); the series is
#: drawn straight -- `lib/marksLoader.SPLINE_MAX_ROWS` does the same on the canvas.
SPLINE_MAX_ROWS = 20000


def _runs(ok: NDArray[np.bool_]) -> list[tuple[int, int]]:
    """``(first, last)`` of each maximal run of True, vectorised."""
    edges = np.diff(np.concatenate(([0], ok.astype(np.int8), [0])))
    starts, ends = np.flatnonzero(edges == 1), np.flatnonzero(edges == -1) - 1
    return list(zip(starts.tolist(), ends.tolist(), strict=True))


def _dense_run(
    x: NDArray[np.float64], y: NDArray[np.float64]
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """Natural cubic spline through one run, SUBSTEPS samples per segment (broadcast, no loop).
    A DESCENDING run (a cooling or +H to -H sweep) is fitted reversed and handed back in row order,
    so the path direction, the knots (same positions) and a fill stay aligned with the rows."""
    if x[0] > x[-1]:
        xd, yd = _dense_run(x[::-1], y[::-1])
        return xd[::-1], yd[::-1]
    with heavy_imports("scipy.interpolate"):
        from scipy.interpolate import CubicSpline

    t = np.arange(SUBSTEPS) / SUBSTEPS
    xd = np.concatenate(((x[:-1, None] + (x[1:] - x[:-1])[:, None] * t[None, :]).ravel(), x[-1:]))
    return xd, np.asarray(CubicSpline(x, y, bc_type="natural")(xd), dtype=float)


def spline_refusal(x: NDArray[np.float64], y: NDArray[np.float64]) -> str | None:
    """Why a spline cannot be drawn ("loop", "long", "short") or None (``lib/cubicSpline``)."""
    n = min(len(x), len(y))
    xv, yv = np.asarray(x, dtype=float)[:n], np.asarray(y, dtype=float)[:n]
    ok = np.isfinite(xv) & np.isfinite(yv)
    d = np.diff(xv[ok])
    if not (np.all(d > 0) or np.all(d < 0)):  # strictly monotonic in EITHER direction
        return "loop"
    cnt = int(ok.sum())
    return "long" if cnt > SPLINE_MAX_ROWS else "short" if cnt < 3 else None


def spline_dense(
    x: NDArray[np.float64], y: NDArray[np.float64]
) -> tuple[NDArray[np.float64], NDArray[np.float64], list[int]] | None:
    """``(x, y, knot_indices)`` of the spline-connected curve, or ``None`` when
    it cannot be drawn (:func:`spline_refusal`). A non-finite row ends a run; each
    run is splined on its own and the runs are joined by one NaN row so the line
    breaks there."""
    if spline_refusal(x, y) is not None:
        return None
    n = min(len(x), len(y))
    xv, yv = np.asarray(x, dtype=float)[:n], np.asarray(y, dtype=float)[:n]
    ok = np.isfinite(xv) & np.isfinite(yv)
    xs: list[NDArray[np.float64]] = []
    ys: list[NDArray[np.float64]] = []
    knots: list[int] = []
    offset = 0
    for a, b in _runs(ok):
        rx, ry = xv[a : b + 1], yv[a : b + 1]
        if len(rx) >= 3:
            seg_x, seg_y = _dense_run(rx, ry)
            seg_k = (np.arange(len(rx)) * SUBSTEPS).tolist()
        else:  # too short for a cubic: straight, knots only
            seg_x, seg_y, seg_k = rx, ry, list(range(len(rx)))
        if xs:
            xs.append(np.array([np.nan]))
            ys.append(np.array([np.nan]))
            offset += 1
        knots.extend(offset + k for k in seg_k)
        xs.append(seg_x)
        ys.append(seg_y)
        offset += len(seg_x)
    return np.concatenate(xs), np.concatenate(ys), knots


def draw_marked_series(
    ax: Any,
    xv: NDArray[np.float64],
    yv: NDArray[np.float64],
    label: str,
    kw: dict[str, Any],
    spec: Mapping[str, Any] | None,
    *,
    bars: bool = True,
) -> tuple[Any, Any]:
    """``(artist, colour)`` for one series, honouring ``connect`` and
    ``size_by`` on top of :func:`draw_series` (bars / the plain line). An
    analysis overlay's artist is tagged so it never drives the autoscale
    (``calc.figure_overlay_scale``)."""
    host = getattr(ax, "real", ax)  # a turned plot's real Axes holds the artists
    before = len(host.collections)
    artist, color = _draw_marked(ax, xv, yv, label, kw, spec, bars=bars)
    for drawn in [artist, *host.collections[before:]]:  # the line, and any size-by scatter
        tag_overlay(drawn, spec)
    if spec and spec.get("stack_total"):
        draw_stack_totals(ax, xv, yv, spec)  # plan item 24
    return artist, color


def _draw_marked(
    ax: Any,
    xv: NDArray[np.float64],
    yv: NDArray[np.float64],
    label: str,
    kw: dict[str, Any],
    spec: Mapping[str, Any] | None,
    *,
    bars: bool,
) -> tuple[Any, Any]:
    if spec and spec.get("hist") is not None:  # a histogram bins its own column (figure_hist)
        return draw_hist(ax, label, kw, spec)
    if not spec or (bars and spec.get("bars")):
        return draw_series(ax, xv, yv, label, kw, spec) if bars else _plain(ax, xv, yv, label, kw)
    kw = dict(kw)
    sizes = size_diameters(spec, len(xv))
    rows = row_states(spec, len(xv))  # G24: row colours / markers draw their own points
    size_pt = kw.get("markersize")
    if sizes is not None or rows is not None:
        kw.pop("marker", None)
        kw.pop("markersize", None)
        kw.pop("markerfacecolor", None)
    px, py, mark = xv, yv, None
    if spec.get("connect") == "spline":
        if isinstance(spec.get("fill"), Mapping):  # a fill BETWEEN stays straight, as on screen
            note_figure_warning(
                "Spline connect is not drawn with a fill between series; "
                f"{label!r} is drawn straight."
            )
        else:
            if kw.pop("drawstyle", None):  # the spline wins over a step shape (as on screen)
                note_figure_warning(f"Spline connect replaces the step shape of series {label!r}.")
            why = spline_refusal(xv, yv)
            dense = spline_dense(xv, yv)
            if dense is None and why == "long":
                note_figure_warning(
                    f"Spline connect is not drawn above {SPLINE_MAX_ROWS:,} points; "
                    f"series {label!r} "
                    "is drawn with straight segments."
                )
            elif dense is None:
                note_figure_warning(
                    f"Spline connect needs monotonic (strictly ascending) X; series {label!r} "
                    "is drawn with straight segments in row order (a loop or repeated X "
                    "cannot be a spline)."
                )
            else:
                px, py, mark = dense
    if mark is not None and "marker" in kw:
        kw["markevery"] = mark
    (line,) = ax.plot(px, py, label=label, **kw)
    apply_symbol_details(line, spec)  # gap audit 4 G10: edge / fill / opacity / every N
    apply_line_style(line, spec)  # plan item 17: gap to symbol / line in front / double line
    texted = getattr(line, TEXT_SWATCH_ATTR, None) is not None  # a text symbol marks every point
    own_points = sizes is not None or rows is not None  # rows / bubbles draw their own points
    if mark is None and not own_points and not texted:
        mark_isolated(ax, line, px, py)
    color = line.get_color()
    if sizes is not None:
        if rows is not None:  # size-by AND row states: each bubble in its row's colour and glyph
            draw_row_points(ax, xv, yv, spec, color, rows, size_pt, sizes)
        else:
            _scatter_sized(ax, xv, yv, sizes, spec, color)
        add_size_legend(ax, spec, color, _marker(spec))
    elif rows is not None:
        draw_row_points(ax, xv, yv, spec, color, rows, size_pt)
    return line, color


def fill_xy(
    line: Any, xv: NDArray[np.float64], yv: NDArray[np.float64], spec: Mapping[str, Any] | None
) -> tuple[Any, Any]:
    """The path a fill-under follows: the spline's dense curve when one was drawn, else the rows."""
    if spec and spec.get("connect") == "spline" and hasattr(line, "get_xdata"):
        return line.get_xdata(), line.get_ydata()
    return xv, yv


def collect_drop(
    drops: list[DropLine], xv: NDArray[np.float64], yv: NDArray[np.float64],
    spec: Mapping[str, Any] | None, color: Any,
) -> None:
    """Queue one series' drop lines and rug (drawn by :func:`apply_drop_lines` once the limits
    are final). Colour-by, bar and plain series all get them, as on screen; a TURNED
    (horizontal-bar) plot cannot, so it warns."""
    drop = spec.get("drop_lines") if spec else None
    if not spec or (drop not in ("x", "y", "both") and rug_mode(spec) is None):
        return
    if spec.get("bars") == "horizontal":
        warn_marks_not_drawn([spec], "horizontal bar plots", ("drop_lines",))
        return
    drops.append((xv, yv, str(drop) if drop in ("x", "y", "both") else "", color, spec))


def _plain(ax: Any, xv: Any, yv: Any, label: str, kw: dict[str, Any]) -> tuple[Any, Any]:
    (line,) = ax.plot(xv, yv, label=label, **kw)
    mark_isolated(ax, line, xv, yv)
    return line, line.get_color()


_MARK_NAMES = {
    "connect": "spline connect", "size_by": "size-by", "drop_lines": "drop lines",
    "rug": "rug marks",
    "symbol_gap": "gap to symbol",
    "line_front": "line in front of symbols",
    "double_line": "double line",
}


def _asked(spec: Mapping[str, Any] | None, key: str) -> bool:
    return bool(spec) and (spec.get(key) is not None if key == "size_by" else bool(spec.get(key)))  # type: ignore[union-attr]


#: What a panel figure (facet grid, x-break) still cannot draw (rug marks it now can: item 20).
PANEL_MARKS_NOT_DRAWN = (
    "connect", "size_by", "drop_lines", "symbol_gap", "line_front", "double_line",
)
#: What an x-break figure still cannot draw (its panels draw size-by since plan item 31).
BREAK_MARKS_NOT_DRAWN = ("connect", "drop_lines", "symbol_gap", "line_front", "double_line")


def warn_marks_not_drawn(
    specs: Sequence[Mapping[str, Any] | None] | None,
    where: str,
    keys: Sequence[str] = (
        "connect", "size_by", "drop_lines", "rug", "symbol_gap", "line_front", "double_line",
    ),
) -> bool:
    """Say, once, which of the marks ``specs`` ask for a figure path cannot draw
    (``where``: "facet figures", "the inset", ...) -- never a silent skip. The
    screen's matching view strips the same marks. True when it warned."""
    names = [_MARK_NAMES[k] for k in keys if any(_asked(s, k) for s in specs or [])]
    if not names:
        return False
    what = ", ".join(names[:-1]) + (" and " if len(names) > 1 else "") + names[-1]
    note_figure_warning(
        f"{what[0].upper()}{what[1:]} {'is' if len(names) == 1 else 'are'} not drawn in {where}; "
        "those series are drawn as ordinary lines."
    )
    return True


def drop_size_by(
    specs: Sequence[Mapping[str, Any] | None] | None, where: str
) -> list[Mapping[str, Any] | None] | None:
    """``specs`` without ``size_by`` (warned), for a path that cannot size points."""
    if specs is None:
        return None
    warn_marks_not_drawn(specs, where, ("size_by",))
    return [{k: v for k, v in s.items() if k != "size_by"} if s else s for s in specs]


def _marker(spec: Mapping[str, Any]) -> str:
    shape = spec.get("marker_shape")
    return MARKER_CODES.get(shape, "o") if isinstance(shape, str) else "o"


def _scatter_sized(
    ax: Any,
    xv: NDArray[np.float64],
    yv: NDArray[np.float64],
    sizes: NDArray[np.float64],
    spec: Mapping[str, Any],
    color: Any,
) -> None:
    keep = np.isfinite(xv) & np.isfinite(yv) & np.isfinite(sizes)
    marker = _marker(spec)
    hollow = spec.get("marker_fill") == "hollow" or marker in ("+", "x")
    sc = ax.scatter(
        xv[keep], yv[keep], s=sizes[keep] ** 2, marker=marker, zorder=3,
        **({"facecolors": "none", "edgecolors": color} if hollow else {"color": color}),
    )
    tag_bubbles(sc, sizes[keep])  # the autoscale leaves room for the biggest


DropLine = tuple[NDArray[np.float64], NDArray[np.float64], str, Any, Mapping[str, Any]]


def apply_drop_lines(ax: Any, drops: Sequence[DropLine]) -> None:
    """Drop lines and rugs, drawn once the limits are final: ``(x, y, mode, colour, spec)``
    per series; ``"x"`` runs each point DOWN to the axis bottom, ``"y"`` LEFT to the
    axis left edge, ``"both"`` does both (``""`` = none, a rug-only series). Non-finite
    points draw nothing."""
    if not drops:
        return
    with heavy_imports("matplotlib.collections"):
        from matplotlib.collections import LineCollection
    ylo, xlo = ax.get_ylim()[0], ax.get_xlim()[0]
    for xv, yv, mode, color, spec in drops:
        draw_series_rug(ax, xv, yv, spec, color)
        ok = np.isfinite(xv) & np.isfinite(yv)
        for axis, base in (("x", ylo), ("y", xlo)):
            if mode not in (axis, "both"):
                continue
            segs = [
                [(x, y), (x, base)] if axis == "x" else [(x, y), (base, y)]
                for x, y in zip(xv[ok], yv[ok], strict=True)
            ]
            ax.add_collection(
                LineCollection(segs, colors=[color], linewidths=0.8, linestyles="dotted", zorder=1)
            )
