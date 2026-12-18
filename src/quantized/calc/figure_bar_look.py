"""The look of a bar or an area: fill, pattern, border and bar width (wave 50, ``bar-looks``).

The wire keys of a series style (the canvas side is ``frontend/src/lib/barLook.ts``; one shared
fixture, ``tests/fixtures/wire/bar_look.json``, pins both):

* ``fill_color`` -- ``#rrggbb`` or ``"none"`` (absent: the series' own colour, as before);
* ``fill_alpha`` -- 0..1 (absent: the translucency a bar or an area always had);
* ``fill_pattern``, ``pattern_color``, ``pattern_width`` (pt), ``pattern_gap`` (pt) --
  :mod:`quantized.calc.figure_patterns`;
* ``edge_color`` -- ``#rrggbb`` or ``"none"``, ``edge_width`` (pt);
* ``bar_width`` -- the share of the slot a bar fills, 0.05..1 (absent: 0.6).

A series that sets none of them is drawn exactly as before. A series that sets any of them draws the
border the canvas draws: the series colour at the series' line width unless ``edge_*`` say another.
A bad value is dropped (never a 422): the key is read as absent.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

import math
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from quantized.calc.figure_bar_gradient import Gradient, draw_gradient, read_gradient
from quantized.calc.figure_patterns import (
    DEFAULT_WIDTH_PT,
    HEX,
    MAX_WIDTH_PT,
    hatch_string,
)
from quantized.heavy_import import heavy_imports

__all__ = [
    "AREA_SWATCH_ATTR",
    "BAR_FRACTION_MAX",
    "BAR_FRACTION_MIN",
    "Look",
    "apply_look",
    "area_swatch",
    "bar_fraction",
    "read_look",
    "series_palette",
]

#: The line of an area with a look carries the area, for its legend box (:func:`area_swatch`).
AREA_SWATCH_ATTR = "_qz_area_swatch"
BAR_FRACTION_MIN = 0.05
BAR_FRACTION_MAX = 1.0
_KEYS = (
    "fill_color",
    "fill_alpha",
    "fill_pattern",
    "pattern_color",
    "pattern_width",
    "pattern_gap",
    "edge_color",
    "edge_width",
    "fill_gradient",
)


@dataclass(frozen=True)
class Look:
    fill: str | None  # "#rrggbb", "none" or None (the series colour)
    alpha: float | None
    hatch: str | None
    pattern_color: str | None
    pattern_width: float
    edge: str | None  # "#rrggbb", "none" or None (the series colour)
    edge_width: float | None
    gradient: Gradient | None = None  # a colour-map fill, drawn per bar (``figure_bar_gradient``)


def _colour(value: Any, *, none: bool) -> str | None:
    if none and value == "none":
        return "none"
    return value if isinstance(value, str) and HEX.match(value) else None


def _num(value: Any, lo: float, hi: float) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return float(value) if lo <= value <= hi else None


def read_look(spec: Mapping[str, Any] | None) -> Look | None:
    """The validated look of a series style, or ``None`` when it sets none (drawn as before)."""
    if not spec or not any(k in spec for k in _KEYS):
        return None
    look = Look(
        fill=_colour(spec.get("fill_color"), none=True),
        alpha=_num(spec.get("fill_alpha"), 0.0, 1.0),
        hatch=hatch_string(spec),
        pattern_color=_colour(spec.get("pattern_color"), none=False),
        pattern_width=_num(spec.get("pattern_width"), 0.01, MAX_WIDTH_PT) or DEFAULT_WIDTH_PT,
        edge=_colour(spec.get("edge_color"), none=True),
        edge_width=_num(spec.get("edge_width"), 0.0, MAX_WIDTH_PT),
        gradient=read_gradient(spec),
    )
    return (
        look
        if (look.fill, look.alpha, look.hatch, look.edge, look.edge_width, look.gradient)
        != (None,) * 6
        else None
    )


def bar_fraction(spec: Mapping[str, Any] | None, default: float) -> float:
    """The share of the slot a bar fills: ``bar_width`` when valid, else ``default``."""
    v = _num((spec or {}).get("bar_width"), BAR_FRACTION_MIN, BAR_FRACTION_MAX)
    return default if v is None else v


def _paint(look: Look, base: Any, alpha: float, line_pt: float, area: bool) -> dict[str, Any]:
    """The matplotlib artist properties of ``look`` over a series drawn in ``base``. An AREA has no
    border (its line is the series' stroke and the canvas cannot outline an area): ``edge_*`` are
    read for bars only.
    """
    face: Any = "none"
    if look.fill != "none":
        with heavy_imports("matplotlib.colors"):  # not at startup
            from matplotlib.colors import to_rgba
        face = to_rgba(look.fill or base, look.alpha if look.alpha is not None else alpha)
    width = 0.0 if area else (look.edge_width if look.edge_width is not None else line_pt)
    edge: Any = "none" if look.edge == "none" or width <= 0 else (look.edge or base)
    out: dict[str, Any] = {
        "facecolor": face,
        "edgecolor": edge,
        "linewidth": 0.0 if edge == "none" else width,
    }
    if look.hatch:
        out["hatch"] = look.hatch
        out["hatch_linewidth"] = look.pattern_width
        out["hatchcolor"] = look.pattern_color or (base if edge == "none" else edge)
    return out


def apply_look(
    artists: Iterable[Any],
    base: Any | None,
    look: Look,
    *,
    alpha: float,
    line_pt: float,
    area: bool = False,
) -> None:
    """Paint ``artists`` (bar patches, an area's collection) with ``look``. ``base`` is the series
    colour (``None``: each artist's own, a bar chart coloured per category), ``alpha`` the
    translucency the plain fill has, ``line_pt`` the series' line width."""
    for a in artists:
        own = base if base is not None else tuple(a.get_facecolor()[:3])
        paint = _paint(look, own, alpha, line_pt, area)
        a.set_facecolor(paint["facecolor"])
        a.set_edgecolor(paint["edgecolor"])
        a.set_linewidth(paint["linewidth"])
        if "hatch" in paint:
            a.set_hatch(paint["hatch"])
            a.set_hatch_linewidth(paint["hatch_linewidth"])
            a.set_hatchcolor(paint["hatchcolor"])
        a.set_alpha(
            None
        )  # the translucency is in the face colour: the edge and the hatch stay opaque
        if look.gradient is not None and not area and getattr(a, "axes", None) is not None:
            a.set_facecolor("none")  # the colour map is the face, drawn under the border
            draw_gradient(a.axes, a, look.gradient)


def area_swatch(handle: Any) -> Any:
    """The legend handle for ``handle``: the line of an area with a look becomes a box with the
    area's fill and pattern and the line's colour as its border, the canvas swatch
    (``lib/barSwatch.ts``); any other handle comes back unchanged."""
    area = getattr(handle, AREA_SWATCH_ATTR, None)
    if area is None:
        return handle
    with heavy_imports("matplotlib.patches"):  # not at startup
        from matplotlib.patches import Patch
    drawn = handle.get_linestyle() not in ("None", "none", "", " ") and handle.get_linewidth() > 0
    faces = area.get_facecolor()
    box = Patch(
        facecolor=faces[0] if len(faces) else "none",
        edgecolor=handle.get_color() if drawn else "none",
        linewidth=min(2.0, handle.get_linewidth()) if drawn else 0.0,
        linestyle=handle.get_linestyle() if drawn and handle.get_linestyle() == ":" else "-",
        label=handle.get_label(),
    )
    if area.get_hatch():
        box.set_hatch(area.get_hatch())
        box.set_hatch_linewidth(area.get_hatch_linewidth())
        box.set_hatchcolor(area.get_hatchcolor()[0])
    for name, value in vars(handle).items():
        if name.startswith("_qz"):
            setattr(box, name, value)
    return box


def series_palette(
    palette: Sequence[str] | None, looks: Sequence[Mapping[str, Any] | None] | None, n: int
) -> Sequence[str] | None:
    """``palette`` with each series' own ``color`` (a stat bar chart's look) laid over it, or
    ``palette`` itself when no series sets one."""
    own = [_colour(s.get("color"), none=False) if s else None for s in (looks or [])][:n]
    if not any(own):
        return palette
    base = list(palette) if palette else [f"C{i % 10}" for i in range(n)]
    size = max(n, len(base))
    out: list[str] = []
    for i in range(size):
        mine = own[i] if i < len(own) else None
        out.append(mine or base[i % len(base)])
    return out
