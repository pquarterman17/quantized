"""Vector curves in the publication export (plan item 55, Origin's XYXY and XYAM plots).

A series whose style carries ``vectors`` is drawn as arrows from its (X, Y) points: XYXY to the end
columns, XYAM from an angle and a magnitude column. The canvas twin is
``frontend/src/lib/uplotVectors.ts`` (rules in ``lib/vectorGeometry.ts``);
``tests/fixtures/wire/vectors.json`` pins both to the same ends. XYAM is read as Origin draws it
(F-232): counter-clockwise from +X, ``magnitude x factor`` POINTS long in "screen" space, so the
arrow keeps its length and angle on a log axis; "data" space is a displacement in data units.
Heads are in points and keep their form on any axis (display space, like
:class:`~quantized.calc.figure_shape_heads.EndMarker`; the shapes are
``figure_shape_heads.head_outline``). ``resolve_vectors`` turns the channel indices of the wire into
the rows' values (in ``figure_vectors_rules``, called by ``calc.plotting.resolve_style_channels``).
Pure layer.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from matplotlib.collections import Collection, LineCollection
from matplotlib.path import Path
from matplotlib.transforms import IdentityTransform
from numpy.typing import NDArray

from quantized.calc.figure_marks import warn_marks_not_drawn
from quantized.calc.figure_orient import TransposedAxes
from quantized.calc.figure_shape_heads import head_outline, outline_path
from quantized.calc.figure_vectors_rules import (
    Pt,
    data_arrow,
    read_vectors,
    resolve_vectors,
    screen_arrow,
    vector_factor,
)
from quantized.heavy_import import heavy_imports

__all__ = [
    "VectorArrows",
    "data_arrow",
    "draw_vectors",
    "read_vectors",
    "resolve_vectors",
    "screen_arrow",
    "vector_artist",
    "vector_factor",
]


def _row_colors(look: Mapping[str, Any], n: int, own: Any) -> list[Any]:
    """One colour per row: the curve's, or the colour column's through the map (``None``: none)."""
    if "z" not in look:
        return [own] * n
    if "lo" not in look:
        return [None] * n
    with heavy_imports("matplotlib", "matplotlib.colors"):
        import matplotlib
        from matplotlib.colors import Normalize, to_hex
    lo, hi = look["lo"], look["hi"]
    norm = Normalize(vmin=lo, vmax=hi if hi > lo else lo + 1.0)
    cmap = matplotlib.colormaps[look["cmap"]]
    z = np.asarray(look["z"], dtype=float)
    return [to_hex(cmap(norm(v))) if np.isfinite(v) else None for v in z]


def _pt(v: Any) -> Pt:
    return (float(v[0]), float(v[1]))


class VectorArrows(Collection):
    """Shafts (``part="stroke"``: shafts, bars, open heads) or filled heads (``"fill"``) of every
    arrow, rebuilt from the points' display positions at every draw so the heads keep their size in
    points at any dpi and on any axis scale."""

    def __init__(
        self,
        rows: Sequence[tuple[Pt, Pt, Pt, Pt, Any]],
        transform: Any,
        look: Mapping[str, Any],
        part: str,
    ) -> None:
        super().__init__(transform=IdentityTransform(), zorder=3)
        self._rows, self._tf, self._look, self._part = rows, transform, look, part
        self.set_facecolor("none")
        self.set_capstyle("butt")

    def _scale(self, renderer: Any) -> float:
        fig = self.figure
        if renderer is not None:
            return float(renderer.points_to_pixels(1.0))
        return fig.dpi / 72.0 if fig is not None else 1.0

    def _rebuild(self, renderer: Any) -> None:
        look, k = self._look, self._scale(renderer)
        paths, colors = [], []
        for p, q, a, b, color in self._rows:
            seg: tuple[Pt, Pt] | None
            p0 = _pt(self._tf.transform(p))
            if look["form"] == "xyxy":
                seg = (p0, _pt(self._tf.transform(a)))
            elif look["space"] == "screen":
                seg = screen_arrow(p0, a[0], b[1], look["unit"], look["anchor"], k, True)
            else:
                seg = (p0, _pt(self._tf.transform(q)))
            if seg is None or not np.isfinite(np.asarray(seg)).all():
                continue
            kind = ("ao" if look["open"] else "ar") if look["head"] == "tri" else look["head"]
            o = head_outline(kind, seg[1], seg[0], look["head_len"] * k, look["head_wid"] * k)
            filled = o is not None and not look["open"] and o["type"] in ("polygon", "ellipse")
            if self._part == "fill":
                if filled and o is not None:
                    paths.append(outline_path(o))
                    colors.append(color)
                continue
            paths.append(Path([seg[0], seg[1]], [Path.MOVETO, Path.LINETO]))
            colors.append(color)
            if o is not None and not filled:
                paths.append(outline_path(o))
                colors.append(color)
        self.set_paths(paths)
        if self._part == "fill":
            self.set_facecolor(colors or "none")
            self.set_edgecolor("none")
            self.set_linewidth(0)
        else:
            self.set_edgecolor(colors or "none")
            self.set_facecolor("none")
            self.set_linewidth(look["width"])

    def draw(self, renderer: Any) -> None:
        self._rebuild(renderer)
        super().draw(renderer)

    def get_window_extent(self, renderer: Any = None) -> Any:
        self._rebuild(renderer)
        return super().get_window_extent(renderer)


def draw_vectors(
    ax: Any,
    xv: NDArray[np.float64],
    yv: NDArray[np.float64],
    label: str,
    spec: Mapping[str, Any],
    color: Any,
) -> Any:
    """Draw the series as arrows (``spec["vectors"]``, see :func:`resolve_vectors`); returns an
    empty line that stands for the curve in the legend. The ends in data units widen the automatic
    range through an invisible segment collection; an XYAM arrow in points brings only its start."""
    look = dict(spec["vectors"])
    a = np.asarray(look["a"], dtype=float)[: len(xv)]
    b = np.asarray(look["b"], dtype=float)[: len(xv)]
    n = min(len(xv), len(a), len(b))
    ok = np.isfinite(xv[:n]) & np.isfinite(yv[:n]) & np.isfinite(a[:n]) & np.isfinite(b[:n])
    longest = float(np.abs(b[:n][ok]).max()) if ok.any() else 0.0
    factor = vector_factor(look, longest)
    colors = _row_colors({**look, "z": look.get("z", [])[:n]} if "z" in look else look, n, color)
    rows: list[tuple[Pt, Pt, Pt, Pt, Any]] = []
    reach: list[list[Pt]] = []
    for i in np.flatnonzero(ok):
        c = colors[i]
        if c is None:
            continue
        p: Pt = (float(xv[i]), float(yv[i]))
        end: Pt = p
        if look["form"] == "xyxy":
            end = (float(a[i]), float(b[i]))
        elif look["space"] == "data":
            d = data_arrow(p, float(a[i]), float(b[i]) * factor, look["unit"], look["anchor"])
            if d is None:
                continue
            p, end = d
        rows.append((p, end, (float(a[i]), float(b[i])), (float(a[i]), float(b[i]) * factor), c))
        reach.append([p, end])
    look["factor"] = factor
    for part in ("stroke", "fill"):
        ax.add_collection(VectorArrows(rows, ax.transData, look, part), autolim=False)
    if reach:
        ax.update_datalim([pt for seg in reach for pt in seg])  # a log axis needs data to range
        lc = LineCollection(reach, transform=ax.transData)
        lc.set_visible(False)  # only for the automatic range (figure_autoscale counts these)
        ax.add_collection(lc, autolim=False)
    (line,) = ax.plot([], [], label=label, color=color, linewidth=min(look["width"], 4.0))
    return line


def vector_artist(
    ax: Any, xv: Any, yv: Any, label: str, spec: Mapping[str, Any] | None, i: int
) -> Any | None:
    """The arrows of curve ``i``, or ``None`` when it asks for none or the plot is turned."""
    if not spec or not spec.get("vectors"):
        return None
    if isinstance(ax, TransposedAxes):
        warn_marks_not_drawn([{"vectors": 1}], "exchanged X-Y plots", ("vectors",))
        return None
    return draw_vectors(ax, xv, yv, label, spec, spec.get("color") or f"C{i}")
