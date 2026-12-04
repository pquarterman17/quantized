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
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Any

from matplotlib.colors import to_rgba

from quantized.calc.figure_patterns import (
    DEFAULT_WIDTH_PT,
    HEX,
    MAX_WIDTH_PT,
    hatch_string,
)

__all__ = [
    "BAR_FRACTION_MAX",
    "BAR_FRACTION_MIN",
    "Look",
    "apply_look",
    "bar_fraction",
    "read_look",
]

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
    )
    return (
        look
        if (look.fill, look.alpha, look.hatch, look.edge, look.edge_width) != (None,) * 5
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
    face = (
        "none"
        if look.fill == "none"
        else to_rgba(look.fill or base, look.alpha if look.alpha is not None else alpha)
    )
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
    base: Any,
    look: Look,
    *,
    alpha: float,
    line_pt: float,
    area: bool = False,
) -> None:
    """Paint ``artists`` (bar patches, an area's collection) with ``look``. ``base`` is the series
    colour, ``alpha`` the translucency the plain fill has, ``line_pt`` the series' line width."""
    paint = _paint(look, base, alpha, line_pt, area)
    for a in artists:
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
