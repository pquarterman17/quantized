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
from quantized.calc.figure_connect import (
    CONNECT_KINDS,
    FITTED_KINDS,
    ROWS_ATTR,
    SPLINE_MAX_ROWS,
    SUBSTEPS,
    connect_dense,
    connect_refusal,
    function_refusal,
    spline_dense,
)
from quantized.calc.figure_connect_stroke import stroke_with_curve
from quantized.calc.figure_drop_look import keeps, linestyle, read_drop_look
from quantized.calc.figure_edge_symbols import note_marked_line, note_marked_scatter
from quantized.calc.figure_hist import draw_hist
from quantized.calc.figure_line_alpha import apply_line_alpha
from quantized.calc.figure_line_style import apply_line_style
from quantized.calc.figure_overlay_scale import tag_overlay
from quantized.calc.figure_row_states import draw_row_points, row_states
from quantized.calc.figure_series_rug import draw_series_rug, rug_mode
from quantized.calc.figure_sizes import add_size_legend, size_diameters
from quantized.calc.figure_skip_rows import drop_skipped_rows
from quantized.calc.figure_stack_totals import draw_stack_totals
from quantized.calc.figure_symbols import apply_symbol_details
from quantized.calc.figure_stick_swatch import tag_stick
from quantized.calc.figure_text_symbols import TEXT_SWATCH_ATTR
from quantized.calc.figure_warnings import note_figure_warning
from quantized.calc.figure_waterfall_fill import apply_waterfall_fill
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
    "apply_late_marks",
    "draw_marked_series",
    "size_diameters",
    "spline_dense",
    "connect_dense",
    "connect_refusal",
]

spline_refusal = function_refusal  # a spline needs X strictly monotonic, few enough rows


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
    if hasattr(artist, "get_markevery"):
        note_marked_line(artist)  # a symbol on the frame is drawn whole, as on the canvas
    for drawn in [artist, *host.collections[before:]]:  # the line, and any size-by scatter
        tag_overlay(drawn, spec)
    for bubbles in host.collections[before:]:  # bubbles and row points on the frame are whole too
        note_marked_scatter(bubbles)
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
    xv, yv = drop_skipped_rows(xv, yv, spec)  # "every n-th row": the line joins the kept points
    kw = dict(kw)
    sizes = size_diameters(spec, len(xv))
    rows = row_states(spec, len(xv))  # G24: row colours / markers draw their own points
    size_pt = kw.get("markersize")
    if sizes is not None or rows is not None:
        kw.pop("marker", None)
        kw.pop("markersize", None)
        kw.pop("markerfacecolor", None)
    px, py, mark = xv, yv, None
    kind = spec.get("connect")
    curve: tuple[Any, Any] | None = None  # a B-spline stroke, drawn over the rows' own markers
    if kind in CONNECT_KINDS:
        if isinstance(spec.get("fill"), Mapping):  # a fill BETWEEN stays straight, as on screen
            note_figure_warning(
                f"{_KIND_NAMES[kind]} connect is not drawn with a fill between series; "
                f"{label!r} is drawn straight."
            )
        else:
            if kw.pop("drawstyle", None):  # the connect wins over a step shape (as on screen)
                note_figure_warning(
                    f"{_KIND_NAMES[kind]} connect replaces the step shape of series {label!r}."
                )
            why = connect_refusal(kind, xv, yv)
            dense = connect_dense(kind, xv, yv)
            if dense is None and why == "long":
                note_figure_warning(
                    f"{_KIND_NAMES[kind]} connect is not drawn above {SPLINE_MAX_ROWS:,} points; "
                    f"series {label!r} "
                    "is drawn with straight segments."
                )
            elif dense is None:
                note_figure_warning(
                    f"{_KIND_NAMES[kind]} connect needs monotonic (strictly ascending or "
                    f"descending) X; series {label!r} is drawn with straight segments in row "
                    "order (a loop or repeated X cannot be a function of X)."
                )
            elif kind == "bspline":
                curve = (dense[0], dense[1])
            else:
                px, py, mark = dense
    if mark is not None and "marker" in kw:
        kw["markevery"] = mark
    (line,) = ax.plot(px, py, label=label, **kw)
    if px is not xv or curve is not None:  # a dense curve: the autoscale reads the rows
        setattr(line, ROWS_ATTR, (xv, yv))
    if curve is not None:
        stroke_with_curve(line, *curve)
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
    apply_line_alpha(line, spec)  # item 55: last, so `color` above is the opaque one
    return line, color


def fill_xy(
    line: Any, xv: NDArray[np.float64], yv: NDArray[np.float64], spec: Mapping[str, Any] | None
) -> tuple[Any, Any]:
    """The path a fill-under follows: the spline's dense curve when one was drawn, else the rows."""
    if spec and spec.get("connect") in FITTED_KINDS and hasattr(line, "get_xdata"):
        return line.get_xdata(), line.get_ydata()
    return xv, yv


def collect_drop(
    drops: list[DropLine], xv: NDArray[np.float64], yv: NDArray[np.float64],
    spec: Mapping[str, Any] | None, color: Any, art: Any = None,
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
    if art is not None:
        tag_stick(art, spec, color)  # a stick-only series' legend row draws its stick
    drops.append((xv, yv, str(drop) if drop in ("x", "y", "both") else "", color, spec))


def _plain(ax: Any, xv: Any, yv: Any, label: str, kw: dict[str, Any]) -> tuple[Any, Any]:
    (line,) = ax.plot(xv, yv, label=label, **kw)
    mark_isolated(ax, line, xv, yv)
    return line, line.get_color()


_MARK_NAMES = {
    "connect": "spline connect", "size_by": "size-by", "drop_lines": "drop lines",
    "rug": "rug marks", "vectors": "vector arrows",
    "symbol_gap": "gap to symbol",
    "line_front": "line in front of symbols",
    "double_line": "double line",
}


_KIND_NAMES = {
    "spline": "Spline", "monotone": "Monotone", "bspline": "B-spline",
    "segments2": "2-point segments", "segments3": "3-point segments",
}


def _asked(spec: Mapping[str, Any] | None, key: str) -> bool:
    return bool(spec) and (spec.get(key) is not None if key == "size_by" else bool(spec.get(key)))  # type: ignore[union-attr]


#: What a panel figure (facet grid, x-break) still cannot draw (rug marks it now can: item 20).
PANEL_MARKS_NOT_DRAWN = (
    "connect", "size_by", "drop_lines", "symbol_gap", "line_front", "double_line",
    "vectors",
)
#: What an x-break figure still cannot draw (its panels draw size-by since plan item 31).
BREAK_MARKS_NOT_DRAWN = (
    "connect", "drop_lines", "symbol_gap", "line_front", "double_line", "vectors",
)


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


def apply_late_marks(
    ax: Any, drops: Sequence[DropLine], overrides: Mapping[str, Any] | None
) -> None:
    """What needs the final limits: the drop lines and rug, then the waterfall fill."""
    apply_drop_lines(ax, drops)
    apply_waterfall_fill(ax, overrides)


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
        look = read_drop_look(spec)
        idx = np.nonzero(ok)[0]
        if look is not None:  # wave 53: the canvas' own look, over the curves
            idx = np.array([i for i in idx if keeps(int(i), look.every)], dtype=int)
        for axis, base in (("x", ylo), ("y", xlo)):
            if mode not in (axis, "both"):
                continue
            segs = [
                [(xv[i], yv[i]), (xv[i], base)] if axis == "x" else [(xv[i], yv[i]), (base, yv[i])]
                for i in idx
            ]
            if look is None:
                ax.add_collection(
                    LineCollection(
                        segs, colors=[color], linewidths=0.8, linestyles="dotted", zorder=1
                    )
                )
                continue
            lw = look.width or 1.0
            ax.add_collection(
                LineCollection(
                    segs, colors=[look.color or color], linewidths=lw,
                    linestyles=[linestyle(look, lw)], zorder=4,
                )
            )
