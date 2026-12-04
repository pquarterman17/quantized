"""Colour-by and size-by on the panels of an x-break figure.

A colour-mapped series (``color_by``) and a size-by series (``size_by``) draw on a break
panel as on the flat plot: each point takes the scale's colour and/or its own diameter. The
scale and the size key belong to the WHOLE request -- every panel shares one colour range
(one colourbar over the row of panels) and one size range (one size legend) -- and each
panel draws the rows whose x lies in it, as the screen's panels do
(``frontend/src/lib/breakMarks.ts``; wire fixture ``tests/fixtures/wire/break_marks.json``).
A row's own colour and glyph (G24 row states) still win over the scale. A colour-by series
draws no line, like the canvas; a size-by series keeps its line.

Pure layer: no fastapi/pydantic imports.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.figure_bubble_pad import tag_bubbles
from quantized.calc.figure_color_scale import with_scale
from quantized.calc.figure_colorscatter import MARKER_CODES, _hollow
from quantized.calc.figure_colorscatter_rows import _scale_fills
from quantized.calc.figure_sizes import add_size_legend, size_diameters
from quantized.heavy_import import heavy_imports

__all__ = ["SeriesMarks", "draw_panel_marks", "finish_marks", "legend_proxy", "series_marks"]

RowStates = tuple[list[str | None] | None, list[str | None] | None]


@dataclass
class SeriesMarks:
    """One series' request-wide colour scale and size key."""

    base: list[str | None] | None  # the scale's fill per request row (None: size-only)
    mappable: Any
    diam: NDArray[np.float64] | None  # marker diameters (points) per request row


def series_marks(spec: Mapping[str, Any] | None, n: int) -> SeriesMarks | None:
    """The marks of a series that asks for colour-by and/or size-by, or ``None``."""
    if not spec:
        return None
    z = spec.get("color_by")
    has_color = isinstance(z, (list, tuple, np.ndarray))
    diam = size_diameters(spec, n)
    if not has_color and diam is None:
        return None
    if not has_color:
        return SeriesMarks(None, None, diam)
    zz = np.full(n, np.nan)
    raw = np.asarray(z, dtype=float)[:n]
    zz[: len(raw)] = raw
    if isinstance(spec.get("color_scale"), Mapping):  # wave 53: the series' own colour scale
        spec = with_scale(spec, zz)
    gradient = bool(spec.get("color_stops") and spec.get("color_lim"))
    base, mappable = _scale_fills(zz, spec, gradient)
    return SeriesMarks(base, mappable, diam)


def legend_proxy(
    ax: Any,
    marks: SeriesMarks,
    label: str,
    x: NDArray[np.float64],
    y: Any,
    spec: Mapping[str, Any] | None = None,
) -> None:
    """The legend entry of a colour-by series on the first panel: a scatter handle drawn as the
    flat plot's own (the glyph in the top colour of the scale, ``figure_color_swatch``).
    The series' (invisible) line is kept out of the legend. The proxy has six points coloured
    evenly over the scale's range; they are created on a real data point of the series (so the
    axes' limits do not move) and then blanked, since scatter drops NaN points together with
    their colours."""
    yv = np.asarray(y, dtype=float)
    ok = np.flatnonzero(np.isfinite(x) & np.isfinite(yv))
    if marks.mappable is None or not ok.size:
        return
    at = (float(x[ok[0]]), float(yv[ok[0]]))
    lo, hi = marks.mappable.norm.vmin, marks.mappable.norm.vmax
    sc = ax.scatter(
        [at[0]] * 6, [at[1]] * 6, c=np.linspace(lo, hi, 6), cmap=marks.mappable.cmap,
        norm=marks.mappable.norm, label=label,
    )
    sc.set_offsets(np.full((6, 2), np.nan))
    with heavy_imports("matplotlib.colors", "quantized.calc.figure_color_swatch"):
        from matplotlib.colors import to_hex

        from quantized.calc.figure_color_swatch import own_swatch
    own_swatch(sc, spec or {}, top=to_hex(marks.mappable.cmap(1.0)))


def draw_panel_marks(
    ax: Any,
    xv: NDArray[np.float64],
    yv: NDArray[np.float64],
    marks: SeriesMarks,
    spec: Mapping[str, Any],
    color: Any,
    states: RowStates | None,
    shown: NDArray[np.bool_],
    size_pt: float | None,
) -> None:
    """Draw one panel's points (``xv``/``yv`` already cut by ``shown``) with the request's
    scale, size key and row states, one scatter per glyph."""

    def cut(cells: Sequence[Any] | None) -> list[Any] | None:
        return None if cells is None else [c for c, keep in zip(cells, shown, strict=True) if keep]

    colors, glyphs = (cut(states[0]), cut(states[1])) if states else (None, None)
    base = cut(marks.base)
    diam = None if marks.diam is None else marks.diam[shown]
    default = spec.get("marker_shape")
    default_code = MARKER_CODES.get(default, "o") if isinstance(default, str) else "o"
    pt = float(size_pt or spec.get("marker_size") or 6.0)
    fills = [
        (colors[i] if colors else None) or (base[i] if base else color)
        for i in range(len(xv))
    ]
    keep = np.isfinite(xv) & np.isfinite(yv) & np.array([f is not None for f in fills], dtype=bool)
    if diam is not None:
        keep &= np.isfinite(diam)
    groups: dict[str, list[int]] = {}
    for i in np.flatnonzero(keep):
        g = glyphs[i] if glyphs else None
        groups.setdefault(MARKER_CODES[g] if g else default_code, []).append(int(i))
    for code, idx in groups.items():
        s_pt = diam[idx] ** 2 if diam is not None else pt**2
        sc = ax.scatter(
            xv[idx], yv[idx], c=[fills[i] for i in idx], marker=code, s=s_pt, zorder=3
        )
        if diam is not None:
            tag_bubbles(sc, diam[idx])
        _hollow(sc, spec)


def finish_marks(
    fig: Any,
    axes: Sequence[Any],
    series: Sequence[tuple[SeriesMarks | None, Mapping[str, Any] | None, Any]],
) -> None:
    """One colourbar over the whole row of panels and one size legend per scale, as the flat
    plot draws them: ``series`` is ``(marks, spec, line colour)`` per series."""
    for mk, spec, color in series:
        if mk is None or not spec:
            continue
        if mk.mappable is not None:
            gradient = bool(spec.get("color_stops") and spec.get("color_lim"))
            if not gradient or spec.get("colorbar", True):
                text = str(spec.get("colorbar_label") or "") if gradient else ""
                fig.colorbar(mk.mappable, ax=list(axes), label=text)
        if mk.diam is not None:
            add_size_legend(axes[-1], spec, color if mk.base is None else "0.35", "o")
