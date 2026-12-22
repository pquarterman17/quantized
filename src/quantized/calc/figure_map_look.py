"""The 2-D map's look in the matplotlib export.

The user's own colour stops, colours under / over the range and for missing cells, a centre
value, and the colour bar's side, size, title, ticks and text.

The canvas (``frontend/src/lib/mapLook.ts``, ``components/Stage/mapColorbarLook.ts``) draws the
same settings; ``tests/fixtures/wire/map_look.json`` pins both ends. Every field is optional: a
map with no ``look`` is drawn exactly as before.

``look`` is ``{"stops": [{"at", "color"}] | None, "under", "over", "bad": "#rrggbb" | None,
"centre": float | None, "bar": {...} | None}``; the bar is ``{"show", "side", "width", "length",
"title", "step", "digits", "format", "size_pt", "bold", "italic"}``. ``width`` is the bar's
thickness and ``length`` its length, both in percent (of the bar's length, and of the plot's
side along it).
"""

from __future__ import annotations

import hashlib
import json
import threading
from collections.abc import Callable, Mapping, Sequence
from typing import Any

import numpy as np
from matplotlib import colormaps
from matplotlib.colors import Colormap, LinearSegmentedColormap, TwoSlopeNorm
from matplotlib.ticker import FuncFormatter

from quantized.calc.cell_labels import format_cell_value
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_map_contour import band_bar_kwargs, style_band_bar
from quantized.calc.figure_map_page import page_ticks

__all__ = [
    "check_z_limits",
    "look_bar",
    "look_centre",
    "look_cmap_name",
    "look_colormap",
    "place_look_bar",
]

_REGISTERED: list[str] = []
_REGISTER_LOCK = threading.Lock()
_MAX_REGISTERED = 32
_GAP = 0.012  # figure fraction between the plot's decorations and the bar
_MIN_BAR_IN = 1.5  # the shortest a bar is drawn when its map's own side is shorter than that


def check_z_limits(z_limits: Sequence[float] | None) -> tuple[float, float] | None:
    """Validate ``z_limits``: two finite numbers, ascending, or ``None``."""
    if z_limits is None:
        return None
    lim = [float(v) for v in z_limits]
    if len(lim) != 2 or not all(np.isfinite(lim)) or not lim[0] < lim[1]:
        raise ValueError("z_limits must be two finite numbers [lo, hi] with lo < hi")
    return lim[0], lim[1]


def look_bar(look: Mapping[str, Any] | None) -> Mapping[str, Any] | None:
    """The look's bar settings, or ``None`` when no bar option is saved (the legacy bar)."""
    bar = (look or {}).get("bar")
    return bar if bar else None


def look_cmap_name(cmap: str, look: Mapping[str, Any] | None) -> str:
    """``cmap``, or the registry name of the look's own stops.

    The 3-D renderers look a colormap up by NAME, so the user's list is registered under a name
    made from its content (at most 32 are kept)."""
    stops = (look or {}).get("stops")
    if not stops:
        return cmap
    key = hashlib.sha1(json.dumps(stops, sort_keys=True).encode()).hexdigest()[:12]  # noqa: S324
    name = f"qz_look_{key}"
    with _REGISTER_LOCK:
        if name not in _REGISTERED:
            cm = look_colormap(cmap, {"stops": stops})
            assert isinstance(cm, Colormap)
            colormaps.register(cm, name=name, force=True)
            _REGISTERED.append(name)
            while len(_REGISTERED) > _MAX_REGISTERED:
                colormaps.unregister(_REGISTERED.pop(0))
    return name


def look_colormap(colors: Colormap | str, look: Mapping[str, Any] | None) -> Colormap | str:
    """``colors`` with the look's stops, under / over / missing colours applied (a copy; the
    registry's colormaps are never mutated). ``colors`` is returned as is when there is no look."""
    if not look:
        return colors
    stops = look.get("stops")
    ends: dict[str, str] = {k: str(look[k]) for k in ("under", "over", "bad") if look.get(k)}
    if not stops and not ends:
        return colors
    if stops:
        pts = sorted(((float(s["at"]), str(s["color"])) for s in stops), key=lambda p: p[0])
        if pts[0][0] > 0.0:  # before the first stop the ramp is its colour, as on the canvas
            pts.insert(0, (0.0, pts[0][1]))
        if pts[-1][0] < 1.0:
            pts.append((1.0, pts[-1][1]))
        cm: Colormap = LinearSegmentedColormap.from_list("map_look", pts, N=256)
    else:
        cm = (colormaps[colors] if isinstance(colors, str) else colors).copy()
    return cm.with_extremes(**ends)


def look_centre(mappable: Any, look: Mapping[str, Any] | None, span: tuple[float, float]) -> None:
    """Centre the ramp on ``look["centre"]`` (two linear halves, ``TwoSlopeNorm``); ignored when it
    is not inside ``span``, as on the canvas."""
    centre = (look or {}).get("centre")
    if getattr(mappable, "qz_band", False) or centre is None:
        return
    if not span[0] < float(centre) < span[1]:
        return
    mappable.set_norm(TwoSlopeNorm(vcenter=float(centre), vmin=span[0], vmax=span[1]))


def _style_bar(
    cb: Any,
    bar: Mapping[str, Any],
    label: str,
    log10: bool,
    log_ticks: Callable[[float, float], list[tuple[float, str]]],
) -> None:
    horizontal = bar["side"] in ("top", "bottom")
    axis = cb.ax.xaxis if horizontal else cb.ax.yaxis
    lo, hi = cb.mappable.get_clim()
    if log10:
        ticks = log_ticks(lo, hi)
        cb.set_ticks([k for k, _ in ticks], labels=[text for _, text in ticks])
    else:
        step = bar.get("step")
        at = page_ticks(lo, hi, step) if step else None
        if at is not None:
            cb.set_ticks(at)
        if bar.get("format") or bar.get("digits") is not None:
            fmt, digits = bar.get("format") or "general", bar.get("digits")
            precision = 3 if digits is None else int(digits)
            axis.set_major_formatter(
                FuncFormatter(lambda v, _pos: format_cell_value(v, fmt, precision))
            )
    side = bar["side"]
    axis.set_ticks_position(side)
    axis.set_label_position(side)
    size = bar.get("size_pt")
    weight = "bold" if bar.get("bold") else "normal"
    style = "italic" if bar.get("italic") else "normal"
    cb.ax.tick_params(**({"labelsize": size} if size else {}))
    for text in axis.get_ticklabels():
        text.set_fontweight(weight)
        text.set_fontstyle(style)
    title = bar.get("title")
    text = safe_mathtext_label(title) if title else label
    if text:
        extra = {"fontsize": size + 2.25} if size else {}
        cb.set_label(text, fontweight=weight, fontstyle=style, **extra)


def place_look_bar(
    fig: Any,
    ax: Any,
    mappable: Any,
    bar: Mapping[str, Any],
    label: str,
    *,
    log10: bool = False,
    log_ticks: Callable[[float, float], list[tuple[float, str]]],
    contour: Mapping[str, Any] | None = None,
) -> None:
    """Draw the colour bar on ``bar["side"]`` of ``ax``, ``length`` percent of the plot's side and
    ``width`` percent of its own length thick, and make room for it by narrowing the plot. Called
    after the figure's layout: the bar's own numbers and title are measured, then the plot is
    pulled in by exactly the room the bar group needs, so it never overlaps the plot's ticks,
    labels or title (matplotlib's ``location=`` puts a left or top bar over them)."""
    if not bar.get("show", True):
        return
    side = bar["side"]
    vertical = side in ("left", "right")
    length = float(bar.get("length", 100.0)) / 100.0
    thick_pct = float(bar.get("width", 5.0)) / 100.0
    cax = fig.add_axes((0.0, 0.0, 0.1, 0.1))
    cb = fig.colorbar(
        mappable, cax=cax, orientation="vertical" if vertical else "horizontal",
        **band_bar_kwargs(mappable),
    )
    _style_bar(cb, bar, label, log10, log_ticks)
    if not bar.get("step"):  # a filled kind's bar is ticked at its major levels
        style_band_bar(cb, contour)
    fig_w, fig_h = fig.get_size_inches()
    renderer = fig.canvas.get_renderer()
    inv = fig.transFigure.inverted()

    def frac(bbox: Any) -> Any:
        return bbox.transformed(inv)

    pos = ax.get_position(original=True)  # the slot, not the box an equal aspect draws
    along = (pos.height * fig_h) if vertical else (pos.width * fig_w)
    thick_in = along * length * thick_pct
    thick_x, thick_y = (thick_in / fig_w, pos.height) if vertical else (pos.width, thick_in / fig_h)
    # the bar's own decorations beyond its edge, measured with the bar at its final thickness
    cax.set_position((0.3, 0.3, thick_x if vertical else 0.3, 0.3 if vertical else thick_y))
    outer = frac(cax.get_tightbbox(renderer))
    cpos = cax.get_position()
    deco = {
        "right": outer.x1 - cpos.x1, "left": cpos.x0 - outer.x0,
        "top": outer.y1 - cpos.y1, "bottom": cpos.y0 - outer.y0,
    }[side]
    room = _GAP + (thick_x if vertical else thick_y) + max(deco, 0.0)
    new = {
        "right": (pos.x0, pos.y0, pos.width - room, pos.height),
        "left": (pos.x0 + room, pos.y0, pos.width - room, pos.height),
        "top": (pos.x0, pos.y0, pos.width, pos.height - room),
        "bottom": (pos.x0, pos.y0 + room, pos.width, pos.height - room),
    }[side]
    ax.set_position(new)
    ax.apply_aspect()
    active = ax.get_position(original=False)
    tight = frac(ax.get_tightbbox(renderer))
    span = (active.height if vertical else active.width) * (fig_h if vertical else fig_w)
    # A map an equal aspect draws as a sliver: the bar along its short side would be too short to
    # read, so it takes a readable length of the slot instead (never more than the slot has).
    slot = (new[3] * fig_h) if vertical else (new[2] * fig_w)
    long_in = max(span * length, min(_MIN_BAR_IN, slot * length))
    thick_in = long_in * thick_pct
    tx, ty = thick_in / fig_w, thick_in / fig_h
    if vertical:
        along = long_in / fig_h
        y0 = active.y0 + (active.height - along) / 2
        x0 = tight.x1 + _GAP if side == "right" else tight.x0 - _GAP - tx
        cax.set_position((x0, y0, tx, along))
    else:
        along = long_in / fig_w
        x0 = active.x0 + (active.width - along) / 2
        y0 = tight.y1 + _GAP if side == "top" else tight.y0 - _GAP - ty
        cax.set_position((x0, y0, along, ty))

