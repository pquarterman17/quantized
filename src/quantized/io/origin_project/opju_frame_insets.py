"""Which decoded layer frames are INSETS of which layer: the importer's half of one containment
rule (F-265..F-267).

The frontend's ``lib/originInsets.ts`` applies the same rule to the same frames when a multi-layer
page is laid out (an inset is placed inside its parent's frame, above it); this module applies it
when the importer decides whether a layer that needs that placement may be drawn at all (a
histogram inset, ``opju_layer_hist_bins``). Both are pinned to ``tests/fixtures/wire/
inset_containment.json``: change one, change the other.

A frame ``f`` is an INSET of ``g`` when

* ``f`` lies inside ``g`` (every edge, no tolerance: frames are decoded page-unit integers) and is
  not the same rectangle, and
* ``f`` covers at most half of ``g`` (a frame that fills its host is an overlay of it, never an
  inset), and
* ``g`` is its ONLY container, and ``g`` is itself inside nothing.

A frame inside two others, an inset nested past one level, or any other overlap larger than 2 % of
the smaller frame is NOT placeable: :func:`insets_of` returns ``None`` and the page keeps the
ordinal fallback it always had. Pure geometry: frames in, parents out.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

__all__ = ["INSET_MAX_AREA_FRACTION", "OVERLAP_TOL_FRACTION", "insets_of", "layer_placement"]

OVERLAP_TOL_FRACTION = 0.02
INSET_MAX_AREA_FRACTION = 0.5
_KEYS = ("left", "top", "right", "bottom")

Frame = Mapping[str, Any]


def _quad(f: Frame | None) -> tuple[float, float, float, float] | None:
    """The frame as ``(left, top, right, bottom)``, or ``None`` when it is missing or degenerate."""
    if not isinstance(f, Mapping) or not all(
        isinstance(f.get(k), int | float) and not isinstance(f.get(k), bool) for k in _KEYS
    ):
        return None
    q = (float(f["left"]), float(f["top"]), float(f["right"]), float(f["bottom"]))
    return q if q[2] > q[0] and q[3] > q[1] else None


def _overlap(a: tuple[float, ...], b: tuple[float, ...]) -> float:
    w = min(a[2], b[2]) - max(a[0], b[0])
    h = min(a[3], b[3]) - max(a[1], b[1])
    return w * h if w > 0 and h > 0 else 0.0


def _inside(f: tuple[float, ...], g: tuple[float, ...]) -> bool:
    within = f[0] >= g[0] and f[1] >= g[1] and f[2] <= g[2] and f[3] <= g[3]
    area_f = (f[2] - f[0]) * (f[3] - f[1])
    area_g = (g[2] - g[0]) * (g[3] - g[1])
    return within and f != g and area_f <= INSET_MAX_AREA_FRACTION * area_g


def _overlapping(a: tuple[float, ...], b: tuple[float, ...]) -> bool:
    smaller = min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]))
    ov = _overlap(a, b)
    return ov > 0 and smaller > 0 and ov / smaller > OVERLAP_TOL_FRACTION


def insets_of(frames: Sequence[Frame | None]) -> list[int | None] | None:
    """Each frame's inset parent (an index into ``frames``), ``None`` for a frame that is not an
    inset; ``None`` for the whole result when the page cannot be placed (a missing or degenerate
    frame, a nested or doubly-contained inset, any other overlap). The frontend's
    ``insetParents``."""
    quads = [_quad(f) for f in frames]
    if any(q is None for q in quads):
        return None
    qs = [q for q in quads if q is not None]
    n = len(qs)
    containers = [[j for j in range(n) if j != i and _inside(qs[i], qs[j])] for i in range(n)]
    parents: list[int | None] = [None] * n
    for i in range(n):
        if not containers[i]:
            continue
        if len(containers[i]) > 1 or containers[containers[i][0]]:
            return None
        parents[i] = containers[i][0]
    for i in range(n):
        for j in range(i + 1, n):
            if parents[i] == j or parents[j] == i:
                continue
            if _overlapping(qs[i], qs[j]):
                return None
    return parents


def layer_placement(frames: Sequence[Frame | None], index: int) -> str:
    """How layer ``index`` sits on its page: ``"tiled"`` (it overlaps no other frame), ``"inset"``
    (inside exactly one parent that is itself inside nothing) or ``"refused"`` (no decoded frame,
    nested, inside several frames, overlapping one partly, or holding another frame).

    The question is about THIS layer only: another layer without a frame, or two other layers that
    overlap, do not refuse it (the frontend merges a coincident double-Y pair before it lays the
    page out, and a page with an undecoded frame is stacked in layer order as it always was)."""
    mine = _quad(frames[index])
    if mine is None:
        return "refused"
    others = [q for j, f in enumerate(frames) if j != index and (q := _quad(f)) is not None]
    inside_of = [o for o in others if _inside(mine, o)]
    holds = [o for o in others if _inside(o, mine)]
    if holds or len(inside_of) > 1:
        return "refused"
    if inside_of:
        parent = inside_of[0]
        if any(_inside(parent, o) for o in others):
            return "refused"  # the parent is itself inside something: nested past one level
        rest = [o for o in others if o != parent]
        return "refused" if any(_overlapping(mine, o) for o in rest) else "inset"
    return "refused" if any(_overlapping(mine, o) for o in others) else "tiled"
