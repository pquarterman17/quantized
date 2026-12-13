"""The curved arrows of a .opju layer: one cubic Bezier through four stored points (F-1006).

A line object whose body (the 120-byte block of ``opju_shape_records``) has a point count of 4 in
the low nibble of byte 0 is Origin's curved arrow: the same fields as a straight line (u8 at 18
style, u16 at 19 width in 1/500 pt, u8 at 96 head at the START, u8 at 108 head at the END) with
f64 x[4] at 32 and y[4] at 64. F-761 left it refused because the four points fit two readings, the
control points of ONE cubic Bezier or points a smooth line passes through. Origin's own picture
decides: ``Figure_19`` ``Graph1`` loaded in an owned Origin session and exported at 3216 px
(``tools/plot_corpus/note_arrow_judge.py``) shows all three arrows lying on the Bezier whose ends
are points 1 and 4 and whose control points are points 2 and 3; a natural cubic spline through the
four points misses the drawn stroke by up to 0.3 of the arrow's width in every one.

Pure library: bytes in, numbers out. ``opju_drawn_shapes`` puts the sampled curve in the layer.
"""

from __future__ import annotations

import math
import struct
from typing import NamedTuple

__all__ = ["CurvedArrow", "curved_arrow", "sample_bezier"]

_BOUND = 1.0e12
# the app draws a smooth line through these; a Catmull-Rom curve through 24 points of a Bezier
# is exact to a hair
SAMPLES = 24


class CurvedArrow(NamedTuple):
    xs: tuple[float, float, float, float]
    ys: tuple[float, float, float, float]
    style: int
    width: float  # points
    head_start: int
    head_end: int


def curved_arrow(body: bytes) -> CurvedArrow | None:
    """The four points, style, width and heads of a 120-byte curved-arrow body, or ``None``."""
    if len(body) != 120 or body[0] & 0x0F != 4:
        return None
    xs = struct.unpack_from("<4d", body, 32)
    ys = struct.unpack_from("<4d", body, 64)
    if not all(math.isfinite(v) and abs(v) <= _BOUND for v in (*xs, *ys)):
        return None
    return CurvedArrow(
        xs, ys, body[18], struct.unpack_from("<H", body, 19)[0] / 500.0, body[96], body[108]
    )


def sample_bezier(pts: list[tuple[float, float]], n: int = SAMPLES) -> list[tuple[float, float]]:
    """``n`` points of the cubic Bezier with control polygon ``pts`` (4 points), ends included."""
    p0, p1, p2, p3 = pts
    out = []
    for i in range(n):
        t = i / (n - 1)
        u = 1.0 - t
        w = (u**3, 3 * u * u * t, 3 * u * t * t, t**3)
        out.append(
            (
                w[0] * p0[0] + w[1] * p1[0] + w[2] * p2[0] + w[3] * p3[0],
                w[0] * p0[1] + w[1] * p1[1] + w[2] * p2[1] + w[3] * p3[1],
            )
        )
    return out
