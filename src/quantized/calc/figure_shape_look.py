"""A drawn shape's own arrow heads and dash in the export (plan item 56, P69 and P72).

The shape popup writes ``Shape.look`` on the screen (``frontend/src/lib/shapeStyle.ts``); the
request
carries it as flat keys on the shape: ``heads`` (``"s"``, ``"e"`` or ``"se"``), ``head_len`` and
``head_wid`` (points), ``head_open`` and ``dash_style``. Every key absent draws the shape as it
always
was: an arrow has the one head at its end, ``dash: true`` is matplotlib's ``--``.
``tests/fixtures/wire/shape_look.json`` pins this module and the canvas to the same numbers: the
dash
table (canvas px, drawn here in points, 1 px = 0.75 pt, divided by the line width because matplotlib
multiplies a dash by it), the default head, and which ends carry a head. Pure layer.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

from matplotlib.lines import Line2D
from matplotlib.patches import FancyArrowPatch

__all__ = [
    "DASHES_PT",
    "default_head_pt",
    "has_head_look",
    "headed_artists",
    "head_ends",
    "head_style",
    "marker_heads",
    "shape_linestyle",
    "validate_shape_look",
]

#: The dash kinds, in points: the names and lengths of the ``curve-line`` lane's ``dashList.ts``
#: (``frontend/src/lib/shapeStyle.ts`` ``SHAPE_DASHES`` is the canvas twin; both are replaced by
#: that module when it lands). The same numbers on screen and here, absolute: matplotlib multiplies
#: a dash by the line width, so each length is divided by it. The one older shape dash
#: (``dash: true``) and the reference line's (5 on, 4 off) are not kinds and stay as they were.
DASHES_PT: dict[str, tuple[float, ...]] = {
    "dashed": (8, 4),
    "dotted": (2, 4),
    "dashdot": (8, 4, 2, 4),
    "dashdotdot": (8, 4, 2, 4, 2, 4),
    "shortdash": (4, 2),
    "shortdot": (1, 2),
    "shortdashdot": (4, 2, 1, 2),
}
_PX_TO_PT = 0.75
_HEAD_KEYS = ("heads", "head_len", "head_wid", "head_open", "head_kind")


def _num(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def validate_shape_look(sh: Mapping[str, Any]) -> None:
    """Raise ``ValueError`` on a malformed look key; keys this module does not read are ignored."""
    heads = sh.get("heads")
    if heads is not None and not (isinstance(heads, str) and heads in ("s", "e", "se")):
        raise ValueError("shape heads must be 's', 'e' or 'se'")
    for key in ("head_len", "head_wid"):
        v = sh.get(key)
        if v is not None and (not _num(v) or not 0 < v <= 200):
            raise ValueError(f"shape {key} must be a number of points in (0, 200]")
    if sh.get("head_open") is not None and not isinstance(sh["head_open"], bool):
        raise ValueError("shape head_open must be true or false")
    hk = sh.get("head_kind")
    if hk is not None and hk not in ("bar", "sq", "ci", "di"):
        raise ValueError("shape head_kind must be 'bar', 'sq', 'ci' or 'di'")
    ds = sh.get("dash_style")
    if ds is not None and not (isinstance(ds, str) and ds in DASHES_PT):
        raise ValueError(f"shape dash_style must be one of {sorted(DASHES_PT)}")


def has_head_look(sh: Mapping[str, Any]) -> bool:
    """Whether the shape sets anything about its heads (else the legacy head is drawn)."""
    return any(sh.get(k) is not None for k in _HEAD_KEYS)


def head_ends(sh: Mapping[str, Any]) -> tuple[bool, bool]:
    """``(start, end)``: which ends carry a head. An arrow without a choice has its end head, a
    line none."""
    heads = sh.get("heads")
    if heads is None:
        heads = "e" if sh.get("kind") == "arrow" else ""
    return "s" in heads, "e" in heads


def default_head_pt(width: float) -> tuple[float, float]:
    """The usual head's ``(length, full width)`` in points for a line of ``width``: ``8 + 2 x
    width`` px
    along the barb at a half angle of pi/7, as length and width (``drawArrowhead``)."""
    size = 8 + width * 2
    return (
        round(size * math.cos(math.pi / 7) * _PX_TO_PT, 2),
        round(2 * size * math.sin(math.pi / 7) * _PX_TO_PT, 2),
    )


def marker_heads(
    sh: Mapping[str, Any], width: float
) -> tuple[str, bool, bool, float, float] | None:
    """``(kind, start, end, length_pt, width_pt)`` of a head of another shape than the arrow
    (``head_kind``), or ``None`` for the arrow's own heads."""
    kind = sh.get("head_kind")
    start, end = head_ends(sh)
    if kind is None or not (start or end):
        return None
    d_len, d_wid = default_head_pt(width)
    length = float(sh["head_len"]) if sh.get("head_len") is not None else d_len
    wid = float(sh["head_wid"]) if sh.get("head_wid") is not None else d_wid
    return str(kind), start, end, length, wid


def head_style(sh: Mapping[str, Any], width: float) -> str | None:
    """The matplotlib ``arrowstyle`` for the shape's heads at ``mutation_scale=1`` (so its sizes are
    points), or ``None`` when no end carries one."""
    start, end = head_ends(sh)
    if not (start or end):
        return None
    d_len, d_wid = default_head_pt(width)
    length = float(sh["head_len"]) if sh.get("head_len") is not None else d_len
    wid = float(sh["head_wid"]) if sh.get("head_wid") is not None else d_wid
    left, right = ("<", ">") if sh.get("head_open") else ("<|", "|>")
    name = (left if start else "") + "-" + (right if end else "")
    return f"{name},head_length={length},head_width={wid / 2}"


def shape_linestyle(sh: Mapping[str, Any], width: float) -> Any:
    """The matplotlib linestyle of the shape: its own dash kind as an absolute on-off pattern in
    points (divided by the width), else the one dash a ``dash: true`` shape always had, else
    solid."""
    style = sh.get("dash_style")
    if style in DASHES_PT and width > 0:
        return (0, tuple(p / width for p in DASHES_PT[style]))
    return "--" if sh.get("dash") else "-"


def headed_artists(
    p1: tuple[float, float],
    p2: tuple[float, float],
    *,
    transform: Any,
    style: str,
    stroke: str,
    width: float,
    linestyle: Any,
    opacity: float,
    gid: str,
    open_heads: bool,
) -> list[Any]:
    """The artists of a line with heads set in the popup. One arrow patch when the line is solid
    or the heads are open. A dashed line with filled heads is a dashed ``Line2D`` (the gid, so it
    is the hit target) plus a heads-only patch: matplotlib would dash the head's outline too,
    which the canvas, with its solid filled triangles, does not."""
    common: dict[str, Any] = {"transform": transform, "alpha": opacity}
    if linestyle == "-" or open_heads:
        patch = FancyArrowPatch(
            p1, p2, arrowstyle=style, mutation_scale=1.0, shrinkA=0, shrinkB=0,
            color=stroke, linewidth=width, linestyle=linestyle, **common,
        )
        patch.set_gid(gid)
        return [patch]
    shaft = Line2D(
        [p1[0], p2[0]], [p1[1], p2[1]], color=stroke, linewidth=width, linestyle=linestyle,
        **common,
    )
    shaft.set_gid(gid)
    heads = FancyArrowPatch(
        p1, p2, arrowstyle=style, mutation_scale=1.0, shrinkA=0, shrinkB=0,
        facecolor=stroke, edgecolor="none", linewidth=0, **common,
    )
    return [shaft, heads]
