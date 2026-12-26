"""What a closed symbol shows inside, and the jitter of the symbols, for the publication renderer.

Plan item 55, C16 and C26. The Python twin of ``frontend/src/lib/symbolPainter.ts``: the wire
keys are ``marker_interior``, ``jitter_x`` and ``jitter_y``, and the shared numbers are in
``tests/fixtures/wire/symbol_looks.json``. A line that asks for an inside or a jitter keeps its
own markers invisible (the gap to the line still reads them) and gets layers of markers on the
same data, each with a custom ``Path`` marker made from the symbol's own outline:

* the BODY in the fill colour (none for an open symbol);
* the INSIDE over it: the other half in the edge colour, or a plus, an X, a line (the chords of the
  outline through its centre, so they stop at the edge as the canvas' clip does) or a dot in the
  edge colour;
* the OUTLINE in the edge colour and the edge width.

A legend handle of such a line is a proxy whose handler draws the same layers in the legend box
(``look_swatch``). Jitter moves each layer's points by a seeded random share of the axes' width
and height, recomputed at draw time from the final axes (``_enable_jitter``), so the layout, the
scales and a log axis do not matter; the random number of a row is ``jitter_unit`` (the same
integer hash as the canvas), so the same row moves the same way on screen and in the figure.

Pure layer: no fastapi/pydantic imports."""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

from quantized.calc.figure_symbol_kinds import valid_kind
from quantized.heavy_import import heavy_imports

__all__ = [
    "LOOK_ATTR",
    "apply_symbol_look",
    "jitter_unit",
    "look_swatch",
    "valid_interior",
    "valid_jitter",
]

LOOK_ATTR = "_qz_symbol_look"
_OPEN_SHAPES = ("plus", "cross", "star")
_INTERIOR = re.compile(r"(dot|smalldot|plus|cross|hline|vline|half(left|right|top|bottom))")


def valid_interior(v: Any) -> bool:
    return isinstance(v, str) and _INTERIOR.fullmatch(v) is not None


def valid_jitter(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and 0.0 <= float(v) <= 0.25


def jitter_unit(i: int, salt: int) -> float:
    """A reproducible number in [0, 1) for row ``i`` and a salt (1 = X, 2 = Y).

    The same integer hash as ``symbolPainter.jitterUnit``."""
    m = 0xFFFFFFFF
    h = ((i + 1) * 0x9E3779B1 & m) ^ (salt * 0x85EBCA6B & m)
    h = ((h ^ (h >> 16)) * 0x7FEB352D) & m
    h = ((h ^ (h >> 15)) * 0x846CA68B) & m
    h ^= h >> 16
    return h / 4294967296


def _closed(spec: Mapping[str, Any]) -> bool:
    kind = spec.get("marker_kind")
    if valid_kind(kind):
        return kind not in ("hbar", "vbar")
    return spec.get("marker_shape") not in _OPEN_SHAPES


def _shape_path(marker: Any) -> Any:
    """The outline of a line's marker in units of its size (size 1 = the circle's diameter)."""
    with heavy_imports("matplotlib.markers"):
        from matplotlib.markers import MarkerStyle
    ms = MarkerStyle(marker)
    return ms.get_path().transformed(ms.get_transform())


def _chord(verts: np.ndarray, angle: float) -> list[tuple[float, float]]:
    """The two points where the line through the origin at ``angle`` leaves ``verts``."""
    d = np.array([np.cos(angle), np.sin(angle)])
    out = []
    for sign in (1.0, -1.0):
        best = np.inf
        for a, b in zip(verts, np.roll(verts, -1, axis=0), strict=True):
            e = b - a
            m = np.array([[sign * d[0], -e[0]], [sign * d[1], -e[1]]])
            if abs(np.linalg.det(m)) < 1e-12:
                continue
            t, s = np.linalg.solve(m, a)
            if t > 1e-9 and -1e-9 <= s <= 1 + 1e-9:
                best = min(best, float(t))
        reach = 0.0 if not np.isfinite(best) else best
        out.append((sign * d[0] * reach, sign * d[1] * reach))
    return out


def _layers(shape: Any, interior: str | None) -> list[tuple[str, Any]]:
    """``[(role, Path)]`` of one symbol in units of its size.

    The roles: ``body``, ``fill`` (a filled inside in the EDGE colour), ``stroke`` (lines in the
    edge colour) and ``outline``. Every path carries an invisible anchor vertex at the outline's
    reach, so matplotlib's normalisation of a marker path (largest coordinate = half the size)
    leaves them all in one scale."""
    with heavy_imports("matplotlib.path", "matplotlib.transforms"):
        from matplotlib.path import Path
        from matplotlib.transforms import Bbox
    verts = np.asarray(shape.vertices, dtype=float)
    reach = float(np.abs(verts).max())

    def anchored(path: Any) -> Any:
        n = len(path.vertices)
        codes = path.codes if path.codes is not None else [1] + [2] * (n - 1)
        return Path(
            np.vstack([path.vertices, [reach, 0.0]]), np.concatenate([codes, [Path.MOVETO]])
        )

    out: list[tuple[str, Any]] = [("body", anchored(shape))]
    polys = shape.to_polygons(closed_only=True)
    poly = polys[0][:-1] if len(polys) else verts
    if interior and interior.startswith("half"):
        # the FILL colour is the named half (the body); the edge colour covers the other one.
        # A marker's y runs up, as the canvas' shape does.
        other = {
            "halfleft": [[0, -reach], [reach, reach]],
            "halfright": [[-reach, -reach], [0, reach]],
            "halftop": [[-reach, -reach], [reach, 0]],
            "halfbottom": [[-reach, 0], [reach, reach]],
        }[interior]
        out.append(("fill", anchored(shape.clip_to_bbox(Bbox(other)))))
    elif interior in ("dot", "smalldot"):
        # ``smalldot`` is Origin's dot centre: 8 % of the size, its automatic edge (F-1800)
        out.append(("fill", anchored(Path.circle((0.0, 0.0), 0.15 if interior == "dot" else 0.04))))
    elif interior in ("plus", "cross", "hline", "vline"):
        angles = {
            "plus": (0, np.pi / 2),
            "cross": (np.pi / 4, 3 * np.pi / 4),
            "hline": (0,),
            "vline": (np.pi / 2,),
        }[interior]
        pts: list[tuple[float, float]] = []
        codes_: list[Any] = []
        for ang in angles:
            pa, pb = _chord(poly, ang)
            pts += [pa, pb]
            codes_ += [Path.MOVETO, Path.LINETO]
        out.append(("stroke", anchored(Path(pts, codes_))))
    out.append(("outline", anchored(shape)))
    return out


def _rgba(colour: Any, fallback: Any, alpha: float | None = None) -> Any:
    with heavy_imports("matplotlib.colors"):
        from matplotlib.colors import to_rgba
    c = fallback if colour in (None, "auto") else colour
    try:
        return to_rgba(c, alpha) if alpha is not None else to_rgba(c)
    except ValueError:
        return to_rgba(fallback)


def _marker_line(
    role: str, path: Any, reach: float, size: float, edge: Any, fill: Any, ew: float, z: float
) -> Any:
    """A ``Line2D`` of markers for one layer (no line)."""
    with heavy_imports("matplotlib.lines"):
        from matplotlib.lines import Line2D
    none = (0.0, 0.0, 0.0, 0.0)
    kw: dict[str, Any] = {"mfc": none, "mec": none, "mew": 0.0}
    if role == "body":
        kw["mfc"] = fill
    elif role == "fill":
        kw["mfc"] = edge
    elif role == "stroke":
        kw.update(mec=edge, mew=max(ew, 0.5))
    else:
        kw.update(mec=edge, mew=ew)
    return Line2D(
        [],
        [],
        linestyle="none",
        marker=path,
        markersize=2.0 * reach * size,
        zorder=z,
        label="_nolegend_",
        **kw,
    )


def _symbol_layers(
    spec: Mapping[str, Any], marker: Any, size: float, colours: tuple[Any, Any, float], z: float
) -> list[Any]:
    """The marker layers of one symbol (module doc); an open glyph is just its strokes."""
    closed = _closed(spec)
    interior = (
        spec.get("marker_interior")
        if valid_interior(spec.get("marker_interior")) and closed
        else None
    )
    shape = _shape_path(marker)
    reach = float(np.abs(np.asarray(shape.vertices)).max())
    edge, fill, ew = colours
    layers = []
    for role, path in _layers(shape, interior):
        if role == "body" and (fill is None or not closed):
            continue
        layers.append(
            _marker_line(role if closed else "outline", path, reach, size, edge, fill, ew, z)
        )
        if not closed:
            break  # the outline of an open glyph is the glyph
    return layers


def apply_symbol_look(line: Any, spec: Mapping[str, Any] | None) -> None:
    """Give an already-drawn marked ``Line2D`` an inside and a jitter (module doc).

    A line without markers, a text symbol, an open shape without a jitter, an invalid value or no
    key at all is left as it is."""
    if not isinstance(spec, Mapping) or not hasattr(line, "get_marker"):
        return
    if line.get_marker() in (None, "", " ", "None", "none") or spec.get("marker_text") is not None:
        return
    ax = getattr(line, "axes", None)
    interior = (
        spec.get("marker_interior")
        if valid_interior(spec.get("marker_interior")) and _closed(spec)
        else None
    )
    jx = float(spec["jitter_x"]) if valid_jitter(spec.get("jitter_x")) else 0.0
    jy = float(spec["jitter_y"]) if valid_jitter(spec.get("jitter_y")) else 0.0
    if ax is None or not (interior or jx or jy):
        return
    xs = np.asarray(line.get_xdata(), dtype=float)
    ys = np.asarray(line.get_ydata(), dtype=float)
    base = line.get_markevery()
    idx = (
        [int(i) for i in base]
        if isinstance(base, (list, tuple, np.ndarray))
        else list(range(len(ys)))
    )
    rows = np.array(
        [i for i in idx if i < len(ys) and np.isfinite(xs[i]) and np.isfinite(ys[i])], dtype=int
    )
    if not len(rows):
        return
    colour = line.get_color()
    edge = _rgba(line.get_markeredgecolor(), colour)
    face_raw = line.get_markerfacecolor()
    alpha = spec.get("marker_alpha")
    fill = (
        None
        if face_raw in ("none", "None")
        else _rgba(
            face_raw,
            colour,
            float(alpha)
            if isinstance(alpha, (int, float)) and not isinstance(alpha, bool)
            else None,
        )
    )
    if isinstance(face_raw, tuple) and len(face_raw) == 4 and face_raw[3] == 0.0:
        fill = None
    ew = float(line.get_markeredgewidth())
    size = float(line.get_markersize())
    marker = line.get_marker()
    layers = _symbol_layers(spec, marker, size, (edge, fill, ew), line.get_zorder() + 0.1)
    unit = np.column_stack(
        [[jitter_unit(int(i), 1) for i in rows], [jitter_unit(int(i), 2) for i in rows]]
    )
    for layer in layers:
        layer.set_data(xs[rows], ys[rows])
        layer._qz_jit = (jx, jy, unit, xs[rows], ys[rows])
        _enable_jitter(layer)
        ax.add_line(layer)
    none = (0.0, 0.0, 0.0, 0.0)
    line.set_markerfacecolor(
        none
    )  # the original line keeps its markers (the gap to the line reads them) but draws none
    line.set_markeredgecolor(none)
    setattr(
        line,
        LOOK_ATTR,
        {"spec": dict(spec), "marker": marker, "colours": (edge, fill, ew), "size": size},
    )


def _enable_jitter(layer: Any) -> None:
    """Replace ``layer.draw`` by one that first shifts the points (display pixels, final axes)."""
    original = layer.draw

    def draw(renderer: Any) -> None:
        jx, jy, unit, xs, ys = layer._qz_jit
        if jx or jy:
            ax = layer.axes
            pts = ax.transData.transform(np.column_stack([xs, ys]))
            box = ax.bbox
            pts[:, 0] += (2 * unit[:, 0] - 1) * jx * box.width
            pts[:, 1] -= (2 * unit[:, 1] - 1) * jy * box.height  # the canvas' y runs down
            moved = ax.transData.inverted().transform(pts)
            layer.set_data(moved[:, 0], moved[:, 1])
        original(renderer)

    layer.draw = draw


def look_swatch(handle: Any) -> Any:
    """The legend handle for a line with an inside, or ``handle`` itself.

    A proxy line (same colour, dash and width) whose handler draws the symbol's layers at the
    middle of the legend box."""
    look = getattr(handle, LOOK_ATTR, None)
    if not look:
        return handle
    with heavy_imports("matplotlib.legend", "matplotlib.lines", "matplotlib.legend_handler"):
        from matplotlib.legend import Legend
        from matplotlib.legend_handler import HandlerBase
        from matplotlib.lines import Line2D

    class SymbolLookHandle(Line2D):
        pass

    class _Handler(HandlerBase):
        def create_artists(
            self,
            legend: Any,
            orig: Any,
            xdescent: float,
            ydescent: float,
            width: float,
            height: float,
            fontsize: float,
            trans: Any,
        ) -> Sequence[Any]:
            cy = ydescent + height / 2
            line = Line2D(
                [xdescent, xdescent + width],
                [cy, cy],
                color=orig.get_color(),
                linestyle=orig.get_linestyle(),
                linewidth=orig.get_linewidth(),
                transform=trans,
            )
            data = getattr(orig, LOOK_ATTR)
            arts = [line]
            for m in _symbol_layers(data["spec"], data["marker"], data["size"], data["colours"], 3):
                m.set_data([xdescent + width / 2], [cy])
                m.set_transform(trans)
                arts.append(m)
            return arts

    proxy = SymbolLookHandle(
        [],
        [],
        color=handle.get_color(),
        linestyle=handle.get_linestyle(),
        linewidth=handle.get_linewidth(),
        label=handle.get_label(),
    )
    setattr(proxy, LOOK_ATTR, look)
    for name, value in vars(handle).items():
        if name.startswith("_qz") and name != LOOK_ATTR:
            setattr(proxy, name, value)
    Legend.update_default_handler_map({SymbolLookHandle: _Handler()})
    return proxy
