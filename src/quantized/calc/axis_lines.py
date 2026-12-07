"""The Axis dialog's "Line & ticks" fields for matplotlib export (plan item 54, P12-P15, P91).

The export half of ``frontend/src/lib/axisLines.ts`` (the rule) and
``axisLinesDraw.ts`` (the canvas). The fields ride the same ``AxisFormat``
mapping as ``calc.axis_style`` under one key, ``lines``::

    {"line":     {"show": bool, "width": pt, "color": "#rrggbb"},   # the axis line
     "major":    {"dir": in|out|both|none, "length": pt, "width": pt},
     "minor":    {...the same...},                                   # minor ticks
     "opposite": {"line": bool, "ticks": bool, "labels": bool}}      # top / right side

Every field is optional and an absent field leaves matplotlib (and the preset)
as it was, so a plot nobody touched draws the same pixels. Rules both halves share
(``tests/fixtures/wire/axis_lines.json`` pins them):

* ``line.width`` or ``line.color`` set with no ``show`` shows the line, so a styled
  line is never invisible on the canvas (where an axis line is off by default).
* ``dir`` none is a tick of length 0. ``both`` is symmetric: half of ``length``
  inward, half outward (matplotlib's ``inout``).
* minor ticks exist only where the axis has a minor tick count on a linear axis (the
  canvas draws no others), so a minor field on any other axis does nothing.
* the opposite side takes the axis' own line colour and width and its tick look.
  It is ignored where that side is taken: the top of an X axis with a top axis, the
  right of a Y axis with a Y2 axis, and the right side of a Y2 axis itself.
* an axis that crosses the other (``cross``) keeps its own look: nothing here applies.

Pure: matplotlib objects in, nothing returned. ``clean_lines`` is the validator
the route and the tests share: it drops what is invalid, never repairs it.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping
from typing import Any

from quantized.calc.axis_labels import apply_special_ticks, apply_tick_labels

__all__ = ["TICK_DIRS", "apply_axis_lines", "clean_lines", "line_shown", "without_opposite"]

TICK_DIRS = ("in", "out", "both", "none")
_MPL_DIR = {"in": "in", "out": "out", "both": "inout", "none": "out"}
_OPPOSITE = {"bottom": "top", "left": "right"}
_COLOUR = re.compile(r"^#[0-9a-fA-F]{6}$")
_FAMILY = re.compile(r"^[\w .,()+-]{1,64}$", re.ASCII)  # the canvas' check (JS \w is ASCII too)
GRID_DASHES = (
    "solid", "dash", "dot", "dashdot", "dashdotdot", "shortdash", "shortdot", "shortdashdot",
)
MAX_SPECIAL = 50


def _num(v: Any, lo: float, hi: float, *, open_lo: bool = False) -> float | None:
    ok = isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    if not ok or v > hi or (v <= lo if open_lo else v < lo):
        return None
    return float(v)


def _tick(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, Mapping):
        return {}
    out: dict[str, Any] = {}
    if raw.get("dir") in TICK_DIRS:
        out["dir"] = raw["dir"]
    length = _num(raw.get("length"), 0, 24)
    if length is not None:
        out["length"] = length
    width = _num(raw.get("width"), 0, 6, open_lo=True)
    if width is not None:
        out["width"] = width
    return out


def clean_lines(raw: Any) -> dict[str, Any] | None:
    """``raw`` as a valid ``lines`` mapping (module doc), or None when nothing valid is left."""
    if not isinstance(raw, Mapping):
        return None
    out: dict[str, Any] = {}
    line_raw = raw.get("line")
    if isinstance(line_raw, Mapping):
        line: dict[str, Any] = {}
        if isinstance(line_raw.get("show"), bool):
            line["show"] = line_raw["show"]
        width = _num(line_raw.get("width"), 0, 8, open_lo=True)
        if width is not None:
            line["width"] = width
        color = line_raw.get("color")
        if isinstance(color, str) and _COLOUR.match(color):
            line["color"] = color.lower()
        if line:
            out["line"] = line
    for key in ("major", "minor"):
        tick = _tick(raw.get(key))
        if tick:
            out[key] = tick
    opp_raw = raw.get("opposite")
    if isinstance(opp_raw, Mapping):
        keys = ("line", "ticks", "labels")
        opp = {k: opp_raw[k] for k in keys if isinstance(opp_raw.get(k), bool)}
        if opp:
            out["opposite"] = opp
    labels = _labels(raw.get("labels"))
    if labels:
        out["labels"] = labels
    special = _special(raw.get("special"))
    if special:
        out["special"] = special
    return out or None


def _colour(v: Any) -> str | None:
    return v.lower() if isinstance(v, str) and _COLOUR.match(v) else None


def _labels(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, Mapping):
        return {}
    out: dict[str, Any] = {}
    if isinstance(raw.get("show"), bool):
        out["show"] = raw["show"]
    colour = _colour(raw.get("color"))
    if colour:
        out["color"] = colour
    family = raw.get("family")
    if isinstance(family, str) and _FAMILY.match(family):
        out["family"] = family
    if isinstance(raw.get("bold"), bool):
        out["bold"] = raw["bold"]
    return out


def _special(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, (list, tuple)):
        return []
    seen: set[float] = set()
    out: list[dict[str, Any]] = []
    for r in raw[:MAX_SPECIAL]:
        raw_at = r.get("at") if isinstance(r, Mapping) else None
        if isinstance(raw_at, bool) or not isinstance(raw_at, (int, float)):
            continue
        if not math.isfinite(raw_at) or raw_at in seen:
            continue
        at = float(raw_at)
        t: dict[str, Any] = {"at": at}
        colour = _colour(r.get("color"))
        if colour:
            t["color"] = colour
        length = _num(r.get("length"), 0, 24)
        if length is not None:
            t["length"] = length
        g = r.get("grid")
        if isinstance(g, Mapping):
            grid: dict[str, Any] = {}
            gcolour = _colour(g.get("color"))
            if gcolour:
                grid["color"] = gcolour
            width = _num(g.get("width"), 0, 8, open_lo=True)
            if width is not None:
                grid["width"] = width
            if g.get("dash") in GRID_DASHES:
                grid["dash"] = g["dash"]
            t["grid"] = grid
        if len(t) > 1:
            seen.add(at)
            out.append(t)
    return out


def without_opposite(fmt: Mapping[str, Any] | None) -> Mapping[str, Any] | None:
    """``fmt`` for a Y axis whose right side is the Y2 axis: no opposite-side fields, and the
    axis box does not restyle that side (``_side_taken``)."""
    if not fmt:
        return fmt
    out = {**fmt, "_side_taken": True}
    lines = fmt.get("lines")
    if isinstance(lines, Mapping):
        out["lines"] = {k: v for k, v in lines.items() if k != "opposite"}
    return out


def line_shown(line: Mapping[str, Any] | None) -> bool | None:
    """Whether the axis line is drawn: its own ``show``, else True when a width or colour is
    set, else None (leave the default)."""
    if not line:
        return None
    if isinstance(line.get("show"), bool):
        return bool(line["show"])
    return True if line.get("width") is not None or line.get("color") is not None else None


def _tick_kwargs(tick: Mapping[str, Any], color: str | None) -> dict[str, Any]:
    kw: dict[str, Any] = {}
    direction = tick.get("dir")
    if direction is not None:
        kw["direction"] = _MPL_DIR[direction]
        if direction == "none":
            kw["length"] = 0.0
    if direction != "none" and tick.get("length") is not None:
        kw["length"] = tick["length"]
    if tick.get("width") is not None:
        kw["width"] = tick["width"]
    if color is not None and kw:
        kw["color"] = color
    return kw


def apply_axis_lines(
    ax: Any,
    which: str,
    fmt: Mapping[str, Any],
    *,
    side: str,
    scale: str,
) -> None:
    """Apply ``fmt["lines"]`` (module doc) to ``ax``'s ``which`` ("x" / "y") axis drawn on
    ``side`` ("bottom" / "left" / "right"). ``scale`` is that axis' matplotlib scale."""
    lines = clean_lines(fmt.get("lines"))
    if lines is None or isinstance(fmt.get("cross"), (int, float)):
        return
    line = lines.get("line") or {}
    color = line.get("color")
    spine = ax.spines[side]
    shown = line_shown(line)
    if shown is not None:
        spine.set_visible(shown)
    if line.get("width") is not None:
        spine.set_linewidth(line["width"])
    if color is not None:
        spine.set_edgecolor(color)
    major = _tick_kwargs(lines.get("major") or {}, color)
    if line and not major and color is not None:
        major = {"color": color}
    if major:
        ax.tick_params(axis=which, which="major", **major)
    minor_count = fmt.get("minor")
    has_minor = isinstance(minor_count, int) and minor_count > 0 and scale == "linear"
    minor = _tick_kwargs(lines.get("minor") or {}, color)
    if has_minor:
        if "direction" not in minor and major.get("direction") is not None:
            minor["direction"] = major["direction"]
            if (lines.get("major") or {}).get("dir") == "none":
                minor["length"] = 0.0
        if minor:
            ax.tick_params(axis=which, which="minor", **minor)
    axis = ax.xaxis if which == "x" else ax.yaxis
    if lines.get("labels"):
        apply_tick_labels(ax, which, axis, lines["labels"], side=side)
    _apply_opposite(ax, which, fmt, lines, side, color, major)
    # Last: any later tick_params(length=, direction=) resets every tick's own marker size.
    if lines.get("special"):
        apply_special_ticks(axis, lines["special"])


def _apply_opposite(
    ax: Any,
    which: str,
    fmt: Mapping[str, Any],
    lines: Mapping[str, Any],
    side: str,
    color: str | None,
    major: Mapping[str, Any],
) -> None:
    opp = lines.get("opposite") or {}
    other = _OPPOSITE.get(side)
    if other is None or (which == "x" and isinstance(fmt.get("top"), Mapping)):
        return
    # The axis box's line of this axis takes a styled axis line (a width or a colour): P91.
    line = lines.get("line") or {}
    styled = line.get("width") is not None or line.get("color") is not None
    boxed = styled and ax.spines[other].get_visible() and not fmt.get("_side_taken")
    if not opp and not boxed:
        return
    line_on = bool(opp["line"]) if "line" in opp else boxed
    if "line" in opp:
        ax.spines[other].set_visible(line_on)
    if line_on:
        src = ax.spines[side]
        ax.spines[other].set_linewidth(src.get_linewidth())
        ax.spines[other].set_edgecolor(color if color is not None else src.get_edgecolor())
    flags: dict[str, bool] = {}
    if "ticks" in opp:
        flags[other] = bool(opp["ticks"])
    if "labels" in opp:
        flags["label" + other] = bool(opp["labels"])
    if flags:
        ax.tick_params(axis=which, which="both", **flags)
    if opp.get("ticks") and major:
        look = {k: v for k, v in major.items() if k != "color"}
        ax.tick_params(axis=which, which="major", **look)
