"""Bubble and marker axis padding for the publication export (mirror of ``lib/bubblePad.ts``).

An autoscaled linear axis runs exactly to the data, so a bubble (a ``size_by``
marker) on the edge would be cut in half by the frame. The screen widens the
axis until the largest bubble fits (:func:`pad_for_radius`, the port of
``padForRadius``); the export does the same so the two read alike.

A plain marker is the same case with a fixed size: a line that draws markers gets the room for
its marker radius at each data extreme (``pad_for_bubbles`` reads the lines as well), on a log axis
in decades. A typed limit is applied after and stays what was typed.

A bubble's diameter is a size in POINTS here, so the margin is solved against
the axes' size in points: ``m = r * (span + 2m) / size``, by fixed-point
iteration. Only an AUTOSCALED, linear axis is padded -- ``shared_autoscale``
calls this on the range it just chose, and typed limits are applied after it,
so they stay what the user typed. A view that does not cover every bubble centre is left
alone (as the screen's zoom).

Pure layer (matplotlib artists, duck-typed).
"""

from __future__ import annotations

from typing import Any

import numpy as np
from matplotlib.transforms import Bbox, TransformedBbox

from quantized.calc.figure_overlay_scale import is_overlay

__all__ = [
    "max_bubble_radius",
    "pad_for_bubbles",
    "pad_for_radius",
    "pad_for_reciprocal",
    "tag_bubbles",
    "unclip_far_markers",
]

_ATTR = "_qz_bubble_diam"
_FAR = "_qz_far_end"
_SPILL = 0.1  # axes fraction: more than any marker's radius


def tag_bubbles(artist: Any, diam: Any) -> None:
    """Record the largest finite diameter (points) a size-by scatter draws."""
    d = np.asarray(diam, dtype=float)
    d = d[np.isfinite(d)]
    if d.size and float(d.max()) > 0:
        setattr(artist, _ATTR, float(d.max()))


#: Points kept clear between a marker's edge and the frame line (the spine's half width and more).
CLEAR_PT = 2.0


def _marker_radius(line: Any) -> float:
    """The room (points) the markers a line draws need from their centre to the frame: the
    radius with its edge, and ``CLEAR_PT``; 0 when it draws none."""
    if line.get_marker() in ("None", "", " ", None):
        return 0.0
    half = (float(line.get_markersize()) + float(line.get_markeredgewidth())) / 2.0
    return max(0.0, half + CLEAR_PT)


def _cap_ids(ax: Any) -> set[int]:
    """The error bars' end caps on ``ax``: lines with a marker that is no marker of the data."""
    out: set[int] = set()
    for c in ax.containers:
        lines = getattr(c, "lines", None)
        if lines and len(lines) > 1 and lines[1]:
            out.update(id(cap) for cap in lines[1])
    return out


def _marked(axes: list[Any], i: int) -> tuple[float, list[Any]]:
    """The largest radius (points) among the bubbles and markers on ``axes``, and
    their values along physical axis ``i`` (0 = x, 1 = y)."""
    radius = 0.0
    vals: list[Any] = []
    for a in axes:
        for c in a.collections:
            d = float(getattr(c, _ATTR, 0.0)) / 2.0
            if d > 0:
                radius = max(radius, d)
                vals.append(np.asarray(c.get_offsets(), dtype=float).reshape(-1, 2)[:, i])
        caps = _cap_ids(a)
        for ln in a.lines:
            r = 0.0 if id(ln) in caps else _marker_radius(ln)
            if r > 0 and not is_overlay(ln):
                radius = max(radius, r)
                vals.append(np.asarray(ln.get_xydata(), dtype=float).reshape(-1, 2)[:, i])
    return radius, vals


def unclip_far_markers(ax: Any) -> None:
    """Draw whole the markers a reciprocal axis could not pad for (the canvas does not cut them),
    while its far limit is still the autoscaled one: a typed limit keeps clipping."""
    axis, far = getattr(ax, _FAR, ("", 0.0))
    if not axis or far not in (ax.get_xlim() if axis == "x" else ax.get_ylim()):
        return
    # The clip box is widened past the far end alone: no data lies there, and every other side
    # keeps cutting what a typed limit leaves outside.
    inverted = ax.xaxis_inverted() if axis == "x" else ax.yaxis_inverted()
    at_low = inverted != (far != (ax.get_xlim() if axis == "x" else ax.get_ylim())[1]) 
    span = [-_SPILL, 1.0] if at_low else [0.0, 1.0 + _SPILL]
    x, y = (span, [0.0, 1.0]) if axis == "x" else ([0.0, 1.0], span)
    box = TransformedBbox(Bbox([[x[0], y[0]], [x[1], y[1]]]), ax.transAxes)
    for artist in [*ax.lines, *ax.collections]:
        marked = getattr(artist, _ATTR, 0.0) or (
            hasattr(artist, "get_marker") and _marker_radius(artist) > 0
        )
        if marked and not is_overlay(artist):
            artist.set_clip_path(None)
            artist.set_clip_box(box)


def max_bubble_radius(axes: list[Any]) -> float:
    """The largest bubble or marker radius (points) drawn on ``axes``; 0 when none."""
    return _marked(axes, 0)[0]


def pad_for_radius(
    lo: float, hi: float, dmin: float, dmax: float, radius: float, size: float
) -> tuple[float, float]:
    """``[lo, hi]`` widened until every centre in ``[dmin, dmax]`` has ``radius``
    of room on a plot ``size`` long; unchanged when it cannot fit (as the screen)."""
    if not (size > 4 * radius) or not (radius > 0):
        return lo, hi
    for _ in range(8):
        m = radius * (hi - lo) / size
        lo = min(lo, dmin - m)
        hi = max(hi, dmax + m)
    return lo, hi


def pad_for_reciprocal(
    lo: float, hi: float, dmin: float, dmax: float, radius: float, size: float
) -> tuple[float, float]:
    """:func:`pad_for_radius` for a reciprocal axis, with the room measured in
    1/x (where the axis is linear on the page). Padding cannot pass 1/x = 0
    (x = infinity), so the high end stops at ten times the unpadded one.
    ``lib/bubblePad.ts`` (``padForRadiusReciprocal``) is the same rule."""
    low, high = 1.0 / hi, 1.0 / lo
    a, b = pad_for_radius(low, high, 1.0 / dmax, 1.0 / dmin, radius, size)
    if a == low and b == high:
        return lo, hi
    return 1.0 / b, 1.0 / max(a, low / 10.0)


def pad_for_bubbles(
    axes: list[Any],
    ax: Any,
    axis: str,
    lo: float,
    hi: float,
    log: bool = False,
    reciprocal: bool = False,
) -> tuple[float, float]:
    """The autoscaled ``[lo, hi]`` of ``ax``'s physical ``axis`` ("x"/"y"), widened
    for the biggest bubble or marker drawn on ``axes`` (the sharing group); on a log
    axis the room is measured in decades, on a reciprocal one in 1/x."""
    radius, parts = _marked(axes, 0 if axis == "x" else 1)
    if radius <= 0:
        return lo, hi
    v = np.concatenate(parts) if parts else np.empty(0)
    v = v[np.isfinite(v)]
    positive = log or reciprocal
    if positive:
        v = v[v > 0]
    if not v.size or (positive and not (lo > 0 and hi > 0)):
        return lo, hi
    dmin, dmax = float(v.min()), float(v.max())
    slack = 1e-9 * max(abs(lo), abs(hi))
    if lo > dmin + slack or hi < dmax - slack:
        return lo, hi  # a view that does not cover every bubble centre
    fig = ax.figure
    box = ax.bbox
    size = (box.width if axis == "x" else box.height) * 72.0 / fig.dpi
    if reciprocal:
        a, b = pad_for_reciprocal(lo, hi, dmin, dmax, radius, size)
        # Past 1/x = 0 there is no axis: on a small page the far-end marker may still not fit.
        if (1.0 / dmax - 1.0 / b) * size < radius * (1.0 / a - 1.0 / b) * (1.0 - 1e-6):
            setattr(ax, _FAR, (axis, b))
        return a, b
    if not log:
        return pad_for_radius(lo, hi, dmin, dmax, radius, size)
    a, b = pad_for_radius(np.log10(lo), np.log10(hi), np.log10(dmin), np.log10(dmax), radius, size)
    return float(10.0**a), float(10.0**b)
