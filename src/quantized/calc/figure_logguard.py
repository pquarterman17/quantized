"""A note or shape whose data position has no place on a LOG axis is not drawn (F-505).

A value that is zero or negative has no position on a log axis. matplotlib and the canvas both
clamp it to the axis edge, which stacked every note and line of an imported Origin page on the
frame (XPS_in_situ `Br_3d` with a log Y). The screen leg is ``offLogScale`` /
``shapeOffLog`` in ``frontend/src/lib/annotationGeometry.ts``; both read the cases in
``tests/fixtures/wire/log_off_scale.json``. An object merely outside the view keeps its place.

Pure library.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

__all__ = ["off_log", "shape_off_log"]


def off_log(ax: Any, x: float | None, y: float | None) -> bool:
    """Whether the data point ``(x, y)`` is zero or negative on a log axis of ``ax``."""
    if x is not None and ax.get_xscale() == "log" and not x > 0:
        return True
    return y is not None and ax.get_yscale() == "log" and not y > 0


def shape_off_log(ax: Any, shape: Mapping[str, Any]) -> bool:
    """Whether any data-anchored point of ``shape`` is off a log axis (page-anchored: never)."""
    if shape.get("anchor") == "page":
        return False
    pairs = [("x1", "y1"), ("x2", "y2"), ("x3", "y3")]
    return any(
        off_log(
            ax,
            float(shape[kx]) if shape.get(kx) is not None else None,
            float(shape[ky]) if shape.get(ky) is not None else None,
        )
        for kx, ky in pairs
    )
