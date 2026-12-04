"""The shapes of many points in the export: polyline, polygon, curve, freehand (plan item 56, P75).

``frontend/src/lib/shapePath.ts`` is the screen's twin; ``tests/fixtures/wire/shape_path.json``
pins both to the same segments and end tangents. A curve is one uniform Catmull-Rom spline
through the points written as cubic Beziers (``CURVE4``), so matplotlib draws exactly what the
canvas' ``bezierCurveTo`` draws. ``ShapePath`` rebuilds the path from the points' display
positions at every draw (so a log axis or a turned plot bends the curve in the figure, not in the
data) and ``PathHead`` stands the head of an end on that path's own tangent. Pure layer.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

from matplotlib.patches import Patch
from matplotlib.path import Path
from matplotlib.transforms import IdentityTransform

from quantized.calc.figure_shape_heads import EndMarker
from quantized.calc.figure_shape_look import default_head_pt, head_ends, shape_linestyle
from quantized.calc.figure_shape_paint import shape_paint

__all__ = [
    "MAX_POINTS",
    "POLY_KINDS",
    "PathHead",
    "apply_poly_shape",
    "ShapePath",
    "path_ends",
    "path_segments",
    "validate_points",
]

POLY_KINDS = ("polyline", "polygon", "curve", "freehand")
#: The most points a shape may carry (the screen thins a stroke to this at most).
MAX_POINTS = 1000
Point = tuple[float, float]


def validate_points(sh: Mapping[str, Any]) -> None:
    """Raise ``ValueError`` on a many-point shape without enough finite points."""
    pts = sh.get("pts")
    need = 3 if sh.get("kind") == "polygon" else 2
    ok = (
        isinstance(pts, Sequence)
        and not isinstance(pts, str)
        and need <= len(pts) <= MAX_POINTS
        and all(
            isinstance(p, Sequence)
            and len(p) == 2
            and all(
                isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
                for v in p
            )
            for p in pts
        )
    )
    if not ok:
        raise ValueError(f"shape pts must be {need} to {MAX_POINTS} finite [x, y] pairs")


def path_segments(kind: str, pts: Sequence[Sequence[float]]) -> list[dict[str, Any]]:
    """The path of ``pts``: lines for a polyline, a freehand stroke and a polygon (closed), Beziers
    for a curve of three or more points (the ends repeat their own point)."""
    if not pts:
        return []
    out: list[dict[str, Any]] = [{"t": "M", "p": list(pts[0])}]
    if kind == "curve" and len(pts) > 2:
        n = len(pts)
        for i in range(n - 1):
            p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, n - 1)]
            out.append(
                {
                    "t": "C",
                    "c1": [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6],
                    "c2": [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6],
                    "p": list(p2),
                }
            )
        return out
    out.extend({"t": "L", "p": list(p)} for p in pts[1:])
    if kind == "polygon":
        out.append({"t": "Z"})
    return out


def path_ends(segs: Sequence[Mapping[str, Any]]) -> dict[str, dict[str, list[float]]] | None:
    """Both ends of an open path as ``{"tip", "from"}``: ``from`` is the point the path is
    approached from (the previous point, or the last control point of a Bezier that is not the
    end itself). ``None`` for a closed or empty path."""
    if len(segs) < 2 or segs[0]["t"] != "M":
        return None
    first, nxt, last = segs[0], segs[1], segs[-1]
    if last["t"] in ("Z", "M"):
        return None
    if nxt["t"] == "C":
        away = nxt["c2"] if nxt["c1"] == first["p"] else nxt["c1"]
    else:
        away = nxt["p"] if nxt["t"] == "L" else first["p"]
    before = segs[-2]
    if last["t"] == "C":
        prev = last["c1"] if last["c2"] == last["p"] else last["c2"]
    else:
        prev = before.get("p", last["p"])
    return {
        "start": {"tip": first["p"], "from": away},
        "end": {"tip": last["p"], "from": prev},
    }


def _mpl_path(segs: Sequence[Mapping[str, Any]], tf: Any) -> Path:
    """The matplotlib ``Path`` of ``segs`` with every point sent through ``tf`` (display px)."""
    verts: list[Any] = []
    codes: list[Any] = []
    for s in segs:
        if s["t"] == "M":
            verts.append(tf(s["p"]))
            codes.append(Path.MOVETO)
        elif s["t"] == "L":
            verts.append(tf(s["p"]))
            codes.append(Path.LINETO)
        elif s["t"] == "C":
            verts += [tf(s["c1"]), tf(s["c2"]), tf(s["p"])]
            codes += [Path.CURVE4] * 3
        else:
            verts.append(verts[0] if verts else (0.0, 0.0))
            codes.append(Path.CLOSEPOLY)
    return Path(verts, codes)


class ShapePath(Patch):
    """The line (and, for a polygon, the fill) of a many-point shape, from the points' display
    positions at every draw. ``pts`` are in the coordinates of ``data_transform``."""

    def __init__(
        self,
        kind: str,
        pts: Sequence[Point],
        data_transform: Any,
        **kw: Any,
    ) -> None:
        super().__init__(transform=IdentityTransform(), **kw)
        self._kind, self._pts, self._tf = kind, [tuple(p) for p in pts], data_transform
        self._the_path = Path([(0, 0), (0, 0)], [Path.MOVETO, Path.LINETO])
        self._ends: dict[str, dict[str, list[float]]] | None = None

    def _display(self, p: Sequence[float]) -> list[float]:
        return [float(v) for v in self._tf.transform(p)]

    def _refresh(self) -> None:
        segs = path_segments(self._kind, [self._display(p) for p in self._pts])
        self._the_path = _mpl_path(segs, lambda p: tuple(p))
        self._ends = path_ends(segs)

    def display_ends(self) -> dict[str, dict[str, list[float]]] | None:
        self._refresh()
        return self._ends

    def get_path(self) -> Path:
        return self._the_path

    def draw(self, renderer: Any) -> None:
        self._refresh()
        super().draw(renderer)

    def get_window_extent(self, renderer: Any = None) -> Any:
        self._refresh()
        return super().get_window_extent(renderer)


class PathHead(EndMarker):
    """A head on one end of a ``ShapePath``, standing on the path's own end tangent."""

    def __init__(
        self, path: ShapePath, which: str, kind: str, length_pt: float, width_pt: float, **kw: Any
    ) -> None:
        super().__init__((0, 0), (0, 0), IdentityTransform(), kind, length_pt, width_pt, **kw)
        self._path_owner, self._which = path, which

    def _display_pair(self) -> tuple[Point, Point]:
        ends = self._path_owner.display_ends()
        if not ends:
            return (0.0, 0.0), (0.0, 0.0)
        e = ends[self._which]
        return (e["tip"][0], e["tip"][1]), (e["from"][0], e["from"][1])


def apply_poly_shape(
    fig: Any, ax: Any, sh: Mapping[str, Any], gid: str, *, default_width: float, stroke: str
) -> None:
    """Draw one many-point shape: its path (filled for a polygon) and the heads of an open one."""
    kind = str(sh["kind"])
    page = sh.get("anchor") == "page"
    pts = [(float(x), 1.0 - float(y) if page else float(y)) for x, y in sh["pts"]]
    tf = fig.transFigure if page else ax.transData
    width = float(sh["width"]) if sh.get("width") is not None else default_width
    closed = kind == "polygon"
    opacity = float(sh["opacity"]) if sh.get("opacity") is not None else (0.35 if closed else 1.0)
    dash = shape_linestyle(sh, width)
    if closed:
        edge, face = shape_paint(stroke, sh.get("fill"), opacity)
        style: dict[str, Any] = {
            "edgecolor": edge,
            "facecolor": face if face is not None else "none",
        }
    else:
        style = {"edgecolor": stroke, "facecolor": "none", "alpha": opacity}
    path = ShapePath(kind, pts, tf, linewidth=width, linestyle=dash, **style)
    path.set_gid(gid)
    ax.add_artist(path)
    if closed:
        return
    start, end = head_ends(sh)
    d_len, d_wid = default_head_pt(width)
    length = float(sh["head_len"]) if sh.get("head_len") is not None else d_len
    wid = float(sh["head_wid"]) if sh.get("head_wid") is not None else d_wid
    open_ = bool(sh.get("head_open"))
    head = sh.get("head_kind") or ("ao" if open_ else "ar")
    for which, on in (("start", start), ("end", end)):
        if on:
            ax.add_artist(
                PathHead(
                    path,
                    which,
                    head,
                    length,
                    wid,
                    color=stroke,
                    line_width=width,
                    alpha=opacity,
                    filled=not open_,
                )
            )
