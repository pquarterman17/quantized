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
the rows' values (called by ``calc.plotting.resolve_style_channels``). Pure layer.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from matplotlib.collections import Collection, LineCollection
from matplotlib.transforms import IdentityTransform
from numpy.typing import NDArray

from quantized.calc.figure_shape_heads import head_outline, outline_path
from quantized.heavy_import import heavy_imports

__all__ = [
    "AUTO_LONGEST_PT",
    "ANCHOR_SHIFT",
    "VectorArrows",
    "data_arrow",
    "draw_vectors",
    "read_vectors",
    "resolve_vectors",
    "screen_arrow",
    "vector_factor",
]

#: The longest arrow of an automatic factor, in points (``lib/vectorGeometry.AUTO_LONGEST_PT``).
AUTO_LONGEST_PT = 40.0
ANCHOR_SHIFT = {"start": 0.0, "centre": -0.5, "end": -1.0}
_HEADS = ("tri", "bar", "sq", "ci", "di")
_CMAPS = ("viridis", "magma", "gray", "rdbu")

Pt = tuple[float, float]


def _col(v: Any) -> bool:
    return isinstance(v, int) and not isinstance(v, bool) and 0 <= v < 100000


def _within(v: Any, lo: float, hi: float, dflt: float) -> float:
    ok = isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    return float(v) if ok and lo <= v <= hi else dflt


def read_vectors(spec: Mapping[str, Any] | None) -> dict[str, Any] | None:
    """The validated ``vectors`` of a style with every default filled in, or ``None``
    (``lib/vectorGeometry.readVectors`` accepts exactly the same)."""
    v = spec.get("vectors") if spec else None
    if not isinstance(v, Mapping):
        return None
    xy = v.get("form") == "xyxy" and _col(v.get("x2")) and _col(v.get("y2"))
    am = v.get("form") == "xyam" and _col(v.get("angle")) and _col(v.get("mag"))
    if not (xy or am):
        return None
    space = "data" if v.get("space") == "data" else "screen"
    f = v.get("factor")
    factor: Any = "auto" if f == "auto" and space == "screen" else _within(f, 1e-12, 1e12, 1.0)
    if f is None and space == "screen":
        factor = "auto"
    out: dict[str, Any] = {
        "form": v["form"],
        "unit": "rad" if v.get("unit") == "rad" else "deg",
        "space": space,
        "factor": factor,
        "anchor": v.get("anchor") if v.get("anchor") in ANCHOR_SHIFT else "start",
        "width": _within(v.get("width"), 0.25, 20, 1.5),
        "head": v.get("head") if v.get("head") in _HEADS else "tri",
        "head_len": _within(v.get("headLen", v.get("head_len")), 1, 60, 9.0),
        "head_wid": _within(v.get("headWid", v.get("head_wid")), 1, 60, 6.0),
        "open": v.get("open") is True,
        "cmap": v.get("cmap") if v.get("cmap") in _CMAPS else "viridis",
    }
    for k in ("x2", "y2", "angle", "mag"):
        if k in v and _col(v[k]) and (k in ("x2", "y2")) == xy:
            out[k] = v[k]
    if _col(v.get("colorBy")):
        out["colorBy"] = v["colorBy"]
    return out


def vector_factor(look: Mapping[str, Any], longest: float) -> float:
    """The factor a magnitude is multiplied by (``vectorFactor``)."""
    if look["factor"] == "auto":
        return AUTO_LONGEST_PT / longest if longest > 0 else 1.0
    return float(look["factor"])


def screen_arrow(
    p: Pt,
    angle: float,
    length: float,
    unit: str,
    anchor: str,
    k: float,
    y_up: bool = False,
) -> tuple[Pt, Pt] | None:
    """One XYAM arrow in display space (``screenArrow``): from ``p`` at ``angle``, counter-clockwise
    from +X, ``length`` points long, ``k`` display units per point; ``y_up`` is matplotlib's
    display (the canvas has y down)."""
    th = math.radians(angle) if unit == "deg" else angle
    dx = length * k * math.cos(th)
    dy = length * k * math.sin(th) * (1 if y_up else -1)
    s = ANCHOR_SHIFT[anchor]
    out = ((p[0] + s * dx, p[1] + s * dy), (p[0] + (1 + s) * dx, p[1] + (1 + s) * dy))
    return out if all(math.isfinite(c) for pt in out for c in pt) else None


def data_arrow(p: Pt, angle: float, length: float, unit: str, anchor: str) -> tuple[Pt, Pt] | None:
    """One XYAM arrow in data space (``dataArrow``): the displacement ``length`` at ``angle``."""
    th = math.radians(angle) if unit == "deg" else angle
    dx, dy = length * math.cos(th), length * math.sin(th)
    s = ANCHOR_SHIFT[anchor]
    out = ((p[0] + s * dx, p[1] + s * dy), (p[0] + (1 + s) * dx, p[1] + (1 + s) * dy))
    return out if all(math.isfinite(c) for pt in out for c in pt) else None


def resolve_vectors(ds: Any, spec: dict[str, Any]) -> None:
    """Replace ``spec["vectors"]`` (channel indices) by the validated look plus the rows' values
    ``a`` (end X or angle), ``b`` (end Y or magnitude), ``z`` (colour column) and the colour range
    ``lo`` / ``hi`` over every row, as colour-by has it. A look whose column is gone is dropped."""
    look = read_vectors(spec)
    n = ds.n_channels
    names = ("x2", "y2") if look and look["form"] == "xyxy" else ("angle", "mag")
    if look is None or any(look[k] >= n for k in names) or look.get("colorBy", 0) >= n:
        spec.pop("vectors", None)
        return
    look["a"] = ds.values[:, look[names[0]]].tolist()
    look["b"] = ds.values[:, look[names[1]]].tolist()
    if "colorBy" in look:
        z = np.asarray(ds.values[:, look["colorBy"]], dtype=float)
        look["z"] = z.tolist()
        fin = z[np.isfinite(z)]
        if fin.size:
            look["lo"], look["hi"] = float(fin.min()), float(fin.max())
    spec["vectors"] = look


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
            o = head_outline(
                look["head"],
                seg[1],
                seg[0],
                look["head_len"] * k,
                look["head_wid"] * k,
                look["open"],
            )
            filled = o is not None and not look["open"] and o["type"] in ("polygon", "ellipse")
            if self._part == "fill":
                if filled and o is not None:
                    paths.append(outline_path(o))
                    colors.append(color)
                continue
            from matplotlib.path import Path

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
