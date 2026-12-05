"""Colour-mapped scatter (MAIN #14) for the publication renderer.

Split out of ``calc.figure`` purely to stay under the 500-line god-module
ceiling (mirrors ``figure_break``/``figure_y2``/``figure_overrides`` — a
self-contained draw branch pulled into its own module rather than trimmed).
Pure layer: no fastapi/pydantic imports.

P1.4's gradient Color-by (``calc.plotting_encoded.encoded_series_styles``)
draws through here too, with the screen's own colour rule:
:data:`GRADIENT_STOPS` are the screen's colormap stops and
:func:`gradient_colors` is the faithful port of ``lib/colorscatter.ts``'s
``colorScatterFill`` (``lib/colormap.ts``'s ``normalize`` + ``sampleColormap``),
so every exported point has exactly the RGB the Stage and the Graph Builder
preview paint.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.figure_bubble_pad import tag_bubbles
from quantized.calc.figure_edge_symbols import note_marked_scatter
from quantized.calc.figure_scale_bars import add_bar, bar_title
from quantized.calc.figure_sizes import add_size_legend, size_diameters
from quantized.calc.figure_styles import FigureStyle
from quantized.calc.figure_text_symbols import apply_point_texts
from quantized.heavy_import import heavy_imports

__all__ = ["GRADIENT_STOPS", "MARKER_CODES", "draw_color_scatter", "gradient_colors"]

#: The gradient Color-by's colormap stops -- a VERBATIM copy of
#: ``lib/colormap.ts``'s ``VIRIDIS`` anchor stops as hex (the same
#: copy-and-pin convention as ``calc.figure_greyscale``'s marker cycle). The
#: shared wire fixture's ``screen.stops`` is written from the frontend table and
#: ``tests/test_export_graph_encoding_gradient.py`` asserts this equals it.
GRADIENT_STOPS = (
    "#440154", "#472c7a", "#3b518b", "#2c718e", "#21908d",
    "#27ad81", "#5cc863", "#aadc32", "#fde725",
)

# 8 `MarkerShape` glyphs -> matplotlib codes; wire key `marker_shape` (sent by
# `lib/exportStyles`; was hardcoded "o", so every shape exported as a circle).
class _MarkerCodes(dict[str, str]):
    """The glyph names -> matplotlib codes. ``star`` is the canvas's asterisk (four open segments),
    NOT matplotlib's filled ``*`` (Origin's kind ``fivestar`` is that one): its lookup returns the
    shared asterisk path, built on first use so that importing this module still loads no
    matplotlib. Membership and iteration keep the plain names."""

    def __getitem__(self, key: str) -> Any:
        if key == "star":
            with heavy_imports("quantized.calc.figure_symbol_kinds"):
                from quantized.calc.figure_symbol_kinds import asterisk_path

            return asterisk_path()
        return super().__getitem__(key)

    def get(self, key: Any, default: Any = None) -> Any:
        return self[key] if key in self else default


MARKER_CODES = _MarkerCodes(
    {"circle": "o", "square": "s", "triangle": "^", "downtriangle": "v",
     "diamond": "D", "plus": "+", "cross": "x", "star": "*"}
)


def _hollow(sc: Any, spec: Mapping[str, Any]) -> Any:
    """Open symbols (gap audit 2 #6, ``marker_fill: "hollow"``): each point's
    mapped colour moves to its edge and the face is emptied -- the canvas'
    ``paintColorPoint(..., hollow)``. matplotlib maps ``c`` onto the FACE and
    ignores ``facecolors="none"`` beside it, so the colours are resolved here
    (after any colourbar has read the norm) and the array dropped."""
    if spec.get("marker_fill") == "hollow":
        arr = sc.get_array()
        sc.set_edgecolors(sc.to_rgba(arr) if arr is not None else sc.get_facecolors())
        sc.set_facecolor("none")
        sc.set_array(None)
    return sc


def _js_round(v: float) -> int:
    """JavaScript's ``Math.round`` for a non-negative value (half rounds up;
    Python's ``round`` would round half to even)."""
    r = math.floor(v)
    return r + 1 if v - r >= 0.5 else r


def _sample(stops: Sequence[tuple[int, int, int]], t: float) -> tuple[int, int, int]:
    """``lib/colormap.ts``'s ``sampleColormap``: clamp, then linear between
    the two stops around ``t``, each channel rounded like ``Math.round``."""
    x = 0.0 if t <= 0 else 1.0 if t >= 1 else t
    span = len(stops) - 1
    pos = x * span
    i = min(span - 1, math.floor(pos))
    f = pos - i
    a, b = stops[i], stops[i + 1]
    r, g, bl = (_js_round(a[c] + (b[c] - a[c]) * f) for c in range(3))
    return r, g, bl


def gradient_colors(
    z: NDArray[np.float64], lo: float, hi: float, stops_hex: Sequence[str]
) -> list[str | None]:
    """Each value's hex fill: normalized linearly over ``[lo, hi]`` (a
    degenerate range reads 0), sampled from ``stops_hex``; ``None`` for a
    non-finite value (the point is not drawn) -- ``colorScatterFill``."""
    stops = [(int(s[1:3], 16), int(s[3:5], 16), int(s[5:7], 16)) for s in stops_hex]
    out: list[str | None] = []
    for v in z:
        fv = float(v)
        if not math.isfinite(fv):
            out.append(None)
            continue
        t = 0.0 if hi <= lo else (fv - lo) / (hi - lo)
        out.append("#{:02x}{:02x}{:02x}".format(*_sample(stops, t)))
    return out


def _draw_gradient(
    fig: Any,
    ax: Any,
    xv: NDArray[np.float64],
    yv: NDArray[np.float64],
    z: NDArray[np.float64],
    label: str,
    spec: Mapping[str, Any],
    size: float | NDArray[np.float64],
) -> Any:
    """The P1.4 gradient branch: explicit per-point fills, the series' glyph,
    and (for the first series only, ``colorbar``) one colourbar over the sent
    range from the sent stops."""
    with heavy_imports("quantized.calc.figure_color_scale"):
        from quantized.calc.figure_color_scale import scale_colors, scale_mappable
    stops = [str(s) for s in spec["color_stops"]]
    lo, hi = (float(v) for v in spec["color_lim"])
    # Equal to gradient_colors unless the series has its own colour scale (wave 53).
    fills = scale_colors(z, lo, hi, stops, spec)
    keep = np.isfinite(xv) & np.isfinite(yv) & np.array([f is not None for f in fills], dtype=bool)
    shape = spec.get("marker_shape") if spec.get("marker") else None
    marker = MARKER_CODES.get(shape, "o") if isinstance(shape, str) else "o"
    colors = [f for f, k in zip(fills, keep, strict=True) if k]
    s_arr = size[keep] if isinstance(size, np.ndarray) else size
    sc = ax.scatter(xv[keep], yv[keep], c=colors, marker=marker, s=s_arr, label=label)
    if spec.get("colorbar", True):
        mappable, extend = scale_mappable(spec, lo, hi, stops)
        add_bar(fig, ax, mappable, label=bar_title(spec), extend=extend)
    return _hollow(sc, spec)


def draw_color_scatter(
    fig: Any,
    ax: Any,
    xv: NDArray[np.float64],
    yv: NDArray[np.float64],
    label: str,
    spec: Mapping[str, Any],
    st: FigureStyle,
) -> Any:
    """Colour-mapped scatter: each point coloured by a THIRD channel's value
    -- ``spec["color_by"]``, already resolved by
    ``calc.plotting.resolve_style_channels`` to a concrete per-row array
    (this module never sees a raw channel index). Replaces the normal line
    draw entirely for this series -- screen-side parity: ``uplotOpts.ts``
    hides the native line/points the same way whenever a series' ``colorBy``
    is set. Adds a colourbar so the mapping is legible. Returns the
    ``PathCollection`` artist (for the figure-hitmap element collector).

    With ``color_stops`` + ``color_lim`` (P1.4's gradient Color-by) the
    screen's colour rule is applied point by point instead of matplotlib's
    colormap -- see the module doc.

    Deliberately left OUT of P3.3's greyscale export mode
    (``calc.figure_greyscale.apply_greyscale`` passes a ``color_by`` spec
    through unchanged): a colour-mapped scatter's colour IS the plotted
    quantity, not a categorical series-to-series distinction, so forcing it
    to grey would delete information rather than make the figure print-safe.
    """
    host = getattr(ax, "real", ax)  # a turned plot's real Axes holds the artists
    before = len(host.collections)
    out = _draw_color_scatter(fig, ax, xv, yv, label, spec, st)
    if not (spec.get("marker_text") is not None or spec.get("marker_texts") is not None):
        for sc in host.collections[before:]:
            note_marked_scatter(sc)  # a symbol on the frame is drawn whole, as on the canvas
    return out


def _draw_color_scatter(
    fig: Any,
    ax: Any,
    xv: NDArray[np.float64],
    yv: NDArray[np.float64],
    label: str,
    spec: Mapping[str, Any],
    st: FigureStyle,
) -> Any:
    z = np.asarray(spec["color_by"], dtype=float)
    # Wave 53: the series' own colour scale, turned into the gradient keys it draws through.
    if isinstance(spec.get("color_scale"), Mapping):
        with heavy_imports("quantized.calc.figure_color_scale"):
            from quantized.calc.figure_color_scale import with_scale
        spec = with_scale(spec, z)
    n = min(len(xv), len(yv), len(z))
    size: float | NDArray[np.float64] = float(spec.get("marker_size") or st.marker_size) ** 2
    diam = size_diameters(spec, n)  # N5: marker size from a column
    if diam is not None:
        size = np.asarray(np.where(np.isfinite(diam), diam, 0.0) ** 2, dtype=float)
    text = spec.get("marker_text") is not None or spec.get("marker_texts") is not None
    # G24 row states on a colour-by series (a text-symbol series draws only its text). The
    # imports are lazy because both modules import this one.
    with heavy_imports(
        "quantized.calc.figure_colorscatter_rows", "quantized.calc.figure_row_states"
    ):
        from quantized.calc.figure_colorscatter_rows import draw_row_state_scatter
        from quantized.calc.figure_row_states import row_states

    states = None if text else row_states(spec, len(xv))
    if states is not None:
        out = draw_row_state_scatter(
            fig, ax, xv[:n], yv[:n], z[:n], label, spec, size, states, diam
        )
    elif spec.get("color_stops") and spec.get("color_lim"):
        out = _draw_gradient(fig, ax, xv[:n], yv[:n], z[:n], label, spec, size)
    else:
        cmap = str(spec.get("colormap") or "viridis")
        shape = spec.get("marker_shape") if spec.get("marker") else None  # the curve's chosen glyph
        marker = MARKER_CODES.get(shape, "o") if isinstance(shape, str) else "o"
        out = ax.scatter(xv[:n], yv[:n], c=z[:n], cmap=cmap, s=size, label=label, marker=marker)
        add_bar(fig, ax, out, label=bar_title(spec))
    if diam is not None:
        if states is None:  # the row-state draw tags each of its own collections
            tag_bubbles(out, diam)
        add_size_legend(ax, spec, "0.35", "o")
    if spec.get("marker_text") is not None or spec.get("marker_texts") is not None:
        # Plan item 24: the text replaces the dots, in the series colour as the canvas draws it.
        apply_point_texts(ax, out, xv, yv, spec, spec.get("color") or "0.35")
        return out
    if not (states is not None or (spec.get("color_stops") and spec.get("color_lim"))):
        out = _hollow(out, spec)
    with heavy_imports("quantized.calc.figure_color_swatch"):
        from quantized.calc.figure_color_swatch import own_swatch
    own_swatch(out, spec)  # wave 53: a chosen size or shape is the legend row's glyph
    return out
