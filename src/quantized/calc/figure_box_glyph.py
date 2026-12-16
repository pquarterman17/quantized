"""The outline of one box glyph, in data units, for the four box styles.

The Python twin of ``frontend/src/lib/boxGlyph.ts``; ``tests/fixtures/wire/box_glyph.json``
(written by the canvas test) pins the vertices on both sides. ``box`` is the quartile rectangle,
``diamond`` the same box drawn widest at the median, ``ibeam`` a stem from Q1 to Q3 with a bar of
the box's width at each end (no rectangle), ``none`` no body or median (one unbroken whisker
stem with its caps), ``dots`` nothing at all,
``notched`` matplotlib's own notched polygon, folded
where the notch (median +- 1.57 x IQR / sqrt(n)) passes the quartiles.

Pure layer: no fastapi/pydantic imports."""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

__all__ = ["BOX_STYLES", "box_glyph", "notch_half"]

BOX_STYLES = ("box", "ibeam", "diamond", "notched", "none", "dots")
Pt = tuple[float, float]


def notch_half(q1: float, q3: float, n: int) -> float:
    """The half width of the notch around the median."""
    return 1.57 * (q3 - q1) / math.sqrt(max(1, n))


def box_glyph(s: Mapping[str, Any], cx: float, hw: float, style: str, cap: float) -> dict[str, Any]:
    """The glyph of one box centred on ``cx`` with half width ``hw``; ``cap``: percent of ``hw``.
    ``s`` holds ``q1``, ``q3``, ``median`` (or ``med``), ``whislo``, ``whishi`` and ``n``."""
    if style not in BOX_STYLES:
        raise ValueError(f"style must be one of {BOX_STYLES}")
    q1, q3, whislo, whishi = (float(s[k]) for k in ("q1", "q3", "whislo", "whishi"))
    m = float(s["median"])
    n = int(s["n"])
    left, right = cx - hw, cx + hw
    c = cap / 100.0 * hw
    whiskers: list[list[Pt]] = [[(cx, whislo), (cx, q1)], [(cx, q3), (cx, whishi)]]
    caps: list[list[Pt]] = []
    if c > 0:
        caps = [[(cx - c, whislo), (cx + c, whislo)], [(cx - c, whishi), (cx + c, whishi)]]
    if style == "dots":  # nothing but the points and marks
        return {"body": None, "ibeam": [], "median": [], "whiskers": [], "caps": []}
    if style == "none":  # no body or median: one unbroken stem with its caps
        stem = [[(cx, whislo), (cx, whishi)]]
        return {"body": None, "ibeam": [], "median": [], "whiskers": stem, "caps": caps}
    body: list[Pt] | None = [(left, q1), (right, q1), (right, q3), (left, q3)]
    ibeam: list[list[Pt]] = []
    median: list[Pt] = [(left, m), (right, m)]
    if style == "diamond":
        body = [(cx, q1), (right, m), (cx, q3), (left, m)]
    elif style == "ibeam":
        body = None
        ibeam = [[(cx, q1), (cx, q3)], [(left, q1), (right, q1)], [(left, q3), (right, q3)]]
    elif style == "notched":
        h = notch_half(q1, q3, n)
        lo, hi = m - h, m + h
        nl, nr = cx - hw / 2, cx + hw / 2
        body = [
            (left, q1),
            (right, q1),
            (right, lo),
            (nr, m),
            (right, hi),
            (right, q3),
            (left, q3),
            (left, hi),
            (nl, m),
            (left, lo),
        ]
        median = [(nl, m), (nr, m)]
    return {"body": body, "ibeam": ibeam, "median": median, "whiskers": whiskers, "caps": caps}
