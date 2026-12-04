"""The heads of another shape than the arrow on an exported line (plan item 56, P69).

A cross bar, a square, a circle or a diamond, centred on the END point of a line; ``len`` runs
along the line and ``wid`` across it (a bar is ``wid`` long). ``head_outline`` is the pure
geometry, the twin of ``frontend/src/lib/shapeHeads.ts``; ``tests/fixtures/wire/shape_heads.json``
pins both to the same vertices. ``EndMarker`` draws it in DISPLAY space, so the head keeps its size
in points and its angle on a turned line or a log axis, as the canvas does. Pure layer.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from matplotlib.patches import Patch
from matplotlib.path import Path
from matplotlib.transforms import IdentityTransform

__all__ = ["HEAD_KINDS", "EndMarker", "head_outline", "outline_path"]

#: The wire's ``head_kind`` values (the screen's ``look.hk``).
HEAD_KINDS = ("bar", "sq", "ci", "di")
#: The arrow head as an outline too (``ar`` filled, ``ao`` open): the heads of a polyline or a curve
#: are drawn by ``EndMarker`` from the path's own end tangent (``calc.figure_shape_path``).

Point = tuple[float, float]


def head_outline(
    kind: str, tip: Point, frm: Point, length: float, width: float
) -> dict[str, Any] | None:
    """The outline of head ``kind`` at ``tip`` of the line coming from ``frm`` (any one unit for
    all lengths); ``None`` when the two points coincide."""
    d = math.hypot(tip[0] - frm[0], tip[1] - frm[1])
    if d == 0:
        return None
    ux, uy = (tip[0] - frm[0]) / d, (tip[1] - frm[1]) / d
    nx, ny = -uy, ux

    def at(a: float, b: float) -> list[float]:
        return [tip[0] + ux * a + nx * b, tip[1] + uy * a + ny * b]

    hl, hw = length / 2, width / 2
    if kind in ("ar", "ao"):  # the tip stands on `tip`, the base `length` behind it
        base = (-length, width / 2)
        pts = [at(0, 0), at(base[0], base[1]), at(base[0], -base[1])]
        if kind == "ar":
            return {"type": "polygon", "points": pts}
        return {"type": "polyline", "points": [pts[1], pts[0], pts[2]]}
    if kind == "bar":
        return {"type": "segment", "points": [at(0, hw), at(0, -hw)]}
    if kind == "sq":
        return {"type": "polygon", "points": [at(hl, hw), at(hl, -hw), at(-hl, -hw), at(-hl, hw)]}
    if kind == "di":
        return {"type": "polygon", "points": [at(hl, 0), at(0, hw), at(-hl, 0), at(0, -hw)]}
    return {
        "type": "ellipse",
        "cx": tip[0],
        "cy": tip[1],
        "rx": hl,
        "ry": hw,
        "angle": math.atan2(uy, ux),
    }


def outline_path(o: dict[str, Any]) -> Path:
    """The matplotlib path of a head outline (display space)."""
    return _path(o)


def _path(o: dict[str, Any]) -> Path:
    if o["type"] in ("segment", "polyline"):
        n = len(o["points"])
        return Path(o["points"], [Path.MOVETO, *[Path.LINETO] * (n - 1)])
    if o["type"] == "polygon":
        pts = [*o["points"], o["points"][0]]
        return Path(pts, [Path.MOVETO, *[Path.LINETO] * (len(pts) - 2), Path.CLOSEPOLY])
    c, s = math.cos(o["angle"]), math.sin(o["angle"])
    unit = Path.unit_circle()
    v = np.asarray(unit.vertices, dtype=float) * np.array([o["rx"], o["ry"]])
    rot = np.column_stack([v[:, 0] * c - v[:, 1] * s, v[:, 0] * s + v[:, 1] * c])
    return Path(rot + np.array([o["cx"], o["cy"]]), unit.codes)


class EndMarker(Patch):
    """One head, rebuilt from the end points' display positions at every draw (so it follows the
    layout and any dpi). ``filled``: a solid shape; else an outline. A bar is always a stroke."""

    def __init__(
        self,
        tip: Point,
        frm: Point,
        data_transform: Any,
        kind: str,
        length_pt: float,
        width_pt: float,
        *,
        color: str,
        line_width: float,
        alpha: float,
        filled: bool,
    ) -> None:
        stroke = kind in ("bar", "ao") or not filled
        super().__init__(
            transform=IdentityTransform(),
            facecolor="none" if stroke else color,
            edgecolor=color if stroke else "none",
            linewidth=line_width if stroke else 0,
            alpha=alpha,
        )
        self._tip, self._frm, self._tf = tip, frm, data_transform
        self._kind, self._len, self._wid = kind, length_pt, width_pt
        self._the_path = Path([(0, 0), (0, 0)], [Path.MOVETO, Path.LINETO])

    def _refresh(self, renderer: Any = None) -> None:
        fig = self.figure
        scale = (
            renderer.points_to_pixels(1.0)
            if renderer is not None
            else (fig.dpi / 72.0 if fig is not None else 1.0)
        )
        tip, frm = self._display_pair()
        o = head_outline(self._kind, tip, frm, self._len * scale, self._wid * scale)
        if o is not None:
            self._the_path = _path(o)

    def _display_pair(self) -> tuple[Point, Point]:
        """The end point and the point the line comes from, in display px."""
        return tuple(self._tf.transform(self._tip)), tuple(self._tf.transform(self._frm))

    def get_path(self) -> Path:
        return self._the_path

    def draw(self, renderer: Any) -> None:
        self._refresh(renderer)
        super().draw(renderer)

    def get_window_extent(self, renderer: Any = None) -> Any:
        self._refresh(renderer)
        return super().get_window_extent(renderer)
