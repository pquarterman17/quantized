"""What a page star must stay clear of in an export axes: its lines, boxes and markers, in points.

Reads the artists already drawn into ``ax`` (whiskers, caps, medians and the brackets are
``Line2D``; box bodies are closed 4-corner polygons or rectangles; means and fliers are
marker-only lines) and returns axis-aligned rectangles in points, y UP: the unit
``figure_star_layout`` works in.
"""

from __future__ import annotations

from typing import Any

from quantized.calc.figure_star_layout import Rect

__all__ = ["axes_obstacles"]

_MAX_POINTS = 400


def axes_obstacles(ax: Any, k: float) -> list[Rect]:
    """Rectangles (points, y up) of every visible line segment, marker and box in ``ax``.

    ``k`` is points per display pixel (``72 / dpi``)."""
    tr = ax.transData
    out: list[Rect] = []

    def add(p: tuple[float, float], q: tuple[float, float], half: float) -> None:
        out.append(
            (
                min(p[0], q[0]) * k - half,
                min(p[1], q[1]) * k - half,
                max(p[0], q[0]) * k + half,
                max(p[1], q[1]) * k + half,
            )
        )

    for ln in ax.lines:
        if not ln.get_visible():
            continue
        xs, ys = ln.get_xdata(), ln.get_ydata()
        n = len(xs)
        if n == 0 or n > _MAX_POINTS:
            continue
        pts = [
            tuple(float(v) for v in tr.transform((float(x), float(y))))
            for x, y in zip(xs, ys, strict=True)
        ]
        if ln.get_linestyle() not in ("None", "none", "", " "):
            half = float(ln.get_linewidth()) / 2.0
            for a, b in zip(pts, pts[1:], strict=False):
                add((a[0], a[1]), (b[0], b[1]), half)
        if ln.get_marker() not in (None, "None", "none", "", " "):
            r = float(ln.get_markersize()) / 2.0
            for p in pts:
                add((p[0], p[1]), (p[0], p[1]), r)
    for patch in ax.patches:
        if not patch.get_visible() or patch.get_gid() in ("page-star", "page-bracket"):
            continue
        try:
            verts = patch.get_path().vertices
            m = patch.get_patch_transform() + tr
            v = m.transform(verts)
        except Exception:  # an exotic patch: not an obstacle  # noqa: BLE001
            continue
        if len(v) > 5:
            continue  # a violin or a curve: its bounding box is not where its ink is
        add(
            (float(v[:, 0].min()), float(v[:, 1].min())),
            (float(v[:, 0].max()), float(v[:, 1].max())),
            0.0,
        )
    return out
