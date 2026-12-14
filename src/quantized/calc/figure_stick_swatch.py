"""The legend swatch of a stick-only series: its drop lines, drawn small.

A series with no line (width 0) and no marker whose only visible mark is its drop lines (an Origin
"vertical drop line" plot, or a user who unticks line and symbol in Plot Details) lists in
matplotlib's legend as an EMPTY row: the handle draws nothing. The canvas swatch draws a short
stick instead (``frontend/src/components/Stage/LegendSample.tsx``); this is the export half: a proxy
line whose marker is a stick (``|`` for drops to the X axis, ``_`` to the Y axis, ``+`` for both) in
the drop lines' colour and width. Pure layer: matplotlib is imported inside the functions.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from quantized.calc.figure_drop_look import read_drop_look
from quantized.heavy_import import heavy_imports

__all__ = ["STICK_ATTR", "stick_swatch", "tag_stick"]

STICK_ATTR = "_qz_stick_swatch"
_GLYPH = {"x": "|", "y": "_", "both": "+"}
_NO_MARKER = ("", "none", "None", " ", None)
_STICK_PT = 9.0  # a legend row's height: the stick spans it


def _blank(line: Any) -> bool:
    """True when ``line`` draws no stroke and no marker of its own."""
    drawn = line.get_linestyle() not in ("None", "none", "", " ")
    stroke = float(line.get_linewidth()) > 0 and drawn
    return not stroke and line.get_marker() in _NO_MARKER


def tag_stick(art: Any, spec: Mapping[str, Any] | None, color: Any) -> None:
    """Record on ``art`` (a series' line) the stick its legend row draws, when the drop lines are
    its only mark. Anything else is left untouched, so its legend is as before."""
    mode = spec.get("drop_lines") if spec else None
    if mode not in _GLYPH or not hasattr(art, "get_linewidth") or not hasattr(art, "get_marker"):
        return
    if not _blank(art):
        return
    look = read_drop_look(spec)
    width = (look.width if look else None) or (1.0 if look else 0.8)
    setattr(art, STICK_ATTR, (_GLYPH[str(mode)], (look.color if look else None) or color, width))


def stick_swatch(handle: Any) -> Any:
    """The legend handle for ``handle``: a stick-only series gets a proxy line carrying the stick
    marker; any other handle comes back unchanged."""
    stick = getattr(handle, STICK_ATTR, None)
    if not stick:
        return handle
    glyph, color, width = stick
    with heavy_imports("matplotlib.lines"):
        from matplotlib.lines import Line2D
    proxy = Line2D(
        [], [], linestyle="None", marker=glyph, markersize=_STICK_PT, markeredgewidth=width,
        color=color, markeredgecolor=color, label=handle.get_label(),
    )
    for name, value in vars(handle).items():
        if name.startswith("_qz") and name != STICK_ATTR:
            setattr(proxy, name, value)
    return proxy
