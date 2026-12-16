"""The connect line and the curve beside the box of a box plot (plan item 53, S19 and S20).

The export twin of ``frontend/src/lib/boxConnect.ts`` and ``Stage/statBoxConnectPaint.ts``: both
read ONE wire object (``ConnectWire`` / ``CurveWire``) and the same geometry rules, pinned by
``tests/fixtures/wire/box_connect.json``. Pure layer: no fastapi/pydantic imports.

* **Connect**: a line through the means, the medians, one percentile, or the points of one row,
  over the plotted groups. ``breaks[i]`` starts a new line at plotted group ``i`` (an empty slot,
  or a change of sub-group: the line joins boxes inside a group only).
* **Curve**: a normal or kernel curve to the right of the box, its peak ``CURVE_REACH`` half
  widths wide, the baseline at the box's right edge. The kernel is the violin's (``violin_kde``:
  Scott's rule, 2 bandwidths either side of the data)."""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from matplotlib.colors import to_rgba

from quantized.calc.figure_box_look import percentile_value, point_x
from quantized.calc.statplots import deterministic_jitter, violin_kde

__all__ = [
    "CURVE_POINTS",
    "CURVE_REACH",
    "curve_profile",
    "draw_box_connect",
    "draw_box_curves",
    "line_paths",
    "row_paths",
    "row_x",
]

CURVE_POINTS = 128
CURVE_REACH = 1.2
_Z_CONNECT = 5.0  # over the boxes and points, as the connect-means line is
_Z_CURVE = 1.5  # under the box (boxplot's lines are at 2)


def curve_profile(values: np.ndarray, kind: str) -> tuple[list[float], list[float]] | None:
    """The curve of ``values``: the value grid and the height of each point, the peak 1. ``None``
    where there is no curve (under two finite values, or no spread)."""
    v = np.asarray(values, dtype=float)
    v = v[np.isfinite(v)]
    if v.size < 2 or float(np.ptp(v)) == 0.0:
        return None
    if kind == "kernel":
        k = violin_kde(v, n_points=CURVE_POINTS)
        x = np.asarray(k["x"], dtype=float)
        d = np.asarray(k["density"], dtype=float)
    else:
        mean, sd = float(v.mean()), float(v.std(ddof=1))
        x = np.linspace(mean - 3.0 * sd, mean + 3.0 * sd, CURVE_POINTS)
        d = np.exp(-0.5 * ((x - mean) / sd) ** 2)
    peak = float(d.max())
    if not peak > 0.0:
        return None
    return [float(a) for a in x], [float(a) / peak for a in d]


def line_paths(breaks: Sequence[bool], ys: Sequence[float]) -> list[list[tuple[int, float]]]:
    """The polylines through one value per plotted group (``(group index, value)``): a line ends
    at a break and at a value that is not finite; a lone point is no line."""
    out: list[list[tuple[int, float]]] = []
    cur: list[tuple[int, float]] = []
    for i, y in enumerate(ys):
        if breaks[i] or not math.isfinite(y):
            if len(cur) > 1:
                out.append(cur)
            cur = []
        if math.isfinite(y):
            cur.append((i, float(y)))
    if len(cur) > 1:
        out.append(cur)
    return out


def row_paths(
    breaks: Sequence[bool], rows: Sequence[Sequence[tuple[int, float]]]
) -> list[list[tuple[int, float, int]]]:
    """One polyline per dataset row over the groups of a segment: ``rows[i]`` is plotted group
    ``i``'s ``(row, value)`` points; a path point is ``(group, value, row)``. A row missing from a
    group ends its line there."""
    out: list[list[tuple[int, float, int]]] = []
    seg: list[int] = []
    segments: list[list[int]] = []
    for i in range(len(rows)):
        if breaks[i] and seg:
            segments.append(seg)
            seg = []
        seg.append(i)
    if seg:
        segments.append(seg)
    for seg in segments:
        # a repeated row keeps its first value
        lookup = [dict(reversed(list(rows[i]))) for i in seg]
        for row in sorted({r for m in lookup for r in m}):
            cur: list[tuple[int, float, int]] = []
            for i, m in zip(seg, lookup, strict=True):
                v = m.get(row)
                if v is not None and math.isfinite(v):
                    cur.append((i, float(v), row))
                    continue
                if len(cur) > 1:
                    out.append(cur)
                cur = []
            if len(cur) > 1:
                out.append(cur)
    return out


def row_x(at: Mapping[str, Any], tick: float, i: int, row: int) -> float:
    """The x a row's line has in group ``i``: on the drawn point (its jitter or column), as
    ``figure_box_look.point_x`` places it. The twin of ``statBoxConnectPaint``'s ``xOf``."""
    unit = deterministic_jitter(row, str(at["labels"][i]))
    return point_x(str(at["where"][i]), unit, tick, float(at["half"][i]), float(at["jitter"][i]))


def draw_box_connect(
    ax: Any,
    wire: Mapping[str, Any],
    groups: Sequence[np.ndarray],
    ticks: Sequence[float],
    rows: Sequence[Sequence[int]],
    stats: Sequence[Mapping[str, Any]],
    quantile: str = "linear",
) -> None:
    """Draw the connect line of ``wire`` over the plotted ``groups`` (``ticks``, ``rows`` and
    ``stats`` are parallel to them)."""
    breaks = [bool(b) for b in wire["breaks"]]
    what = str(wire["what"])
    if what == "points":
        pts = [
            [(int(r), float(v)) for r, v in zip(idx, g, strict=True)]
            for g, idx in zip(groups, rows, strict=True)
        ]
        paths: Sequence[Sequence[tuple[Any, ...]]] = row_paths(breaks, pts)
    else:
        if what == "percentile":
            ys = [
                percentile_value(np.asarray(g, dtype=float), float(wire["p"]), quantile)
                for g in groups
            ]
        else:
            ys = [float(s[what]) for s in stats]
        paths = line_paths(breaks, ys)
    dash = wire.get("dash")
    width = float(wire["width"])
    # absolute points: matplotlib scales a dash tuple by the line width
    style: Any = (0, tuple(d / width for d in dash)) if dash else "-"
    at = wire.get("at") if what == "points" else None
    colors = wire.get("colors")
    for path in paths:
        ax.plot(
            [row_x(at, ticks[p[0]], p[0], p[2]) if at else ticks[p[0]] for p in path],
            [p[1] for p in path],
            color=(colors[path[0][0]] if colors else None) or wire.get("color") or "black",
            linewidth=width,
            linestyle=style,
            zorder=_Z_CONNECT,
            solid_capstyle="butt",
            dash_capstyle="butt",
            scalex=False,
            scaley=False,
        )


def draw_box_curves(
    ax: Any,
    curves: Sequence[Mapping[str, Any] | None],
    groups: Sequence[np.ndarray],
    ticks: Sequence[float],
) -> None:
    """The curve beside every plotted box that has one (``curves`` is parallel to ``groups``)."""
    if len(curves) != len(groups):
        raise ValueError("box_layout curves must have one entry per plotted group")
    for c, g, tick in zip(curves, groups, ticks, strict=True):
        prof = curve_profile(np.asarray(g, dtype=float), str(c["kind"])) if c else None
        if c is None or prof is None:
            continue
        x0 = float(tick) + float(c["half"])
        reach = CURVE_REACH * float(c["half"])
        ys, hs = prof
        xs = [x0 + h * reach for h in hs]
        ax.fill(
            [x0, *xs, x0],
            [ys[0], *ys, ys[-1]],
            facecolor=to_rgba(c["fill"], float(c["fill_alpha"])),
            edgecolor="none",
            zorder=_Z_CURVE,
        )
        ax.plot(
            xs,
            ys,
            color=c["color"],
            linewidth=float(c["width"]),
            zorder=_Z_CURVE,
            scalex=False,
            scaley=False,
        )
