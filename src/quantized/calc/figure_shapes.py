"""Drawn-shape overrides (MAIN #27) -- export parity for the screen's
``lib/uplotShapes.ts``. Split out of ``figure_overrides.py`` purely to stay
under each module's line-count discipline (same reasoning as
``figure_labels.py`` / ``figure_break.py``) -- the behavioural contract is
still ``figure_overrides``'s; ``_apply_overrides`` calls ``_apply_shapes``
as its last step, AFTER the annotation sweep, so shapes paint on TOP of
everything else the override sweep drew (annotations included) -- matching
export intent: shapes mark up the finished figure. Pure layer: mapping in ->
mutates the passed matplotlib Figure/Axes, no return value.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from matplotlib.lines import Line2D
from matplotlib.patches import Ellipse, FancyArrowPatch, Rectangle

from quantized.calc.figure_logguard import shape_off_log
from quantized.calc.figure_measure_shapes import (
    MEASURE_KINDS,
    apply_measure_shape,
    default_measure_width,
    validate_measure,
)
from quantized.calc.figure_shape_heads import EndMarker
from quantized.calc.figure_shape_look import (
    has_head_look,
    head_style,
    headed_artists,
    marker_heads,
    shape_linestyle,
    validate_shape_look,
)
from quantized.calc.figure_shape_paint import parse_css_color, shape_paint
from quantized.calc.figure_shape_path import (
    POLY_KINDS,
    apply_poly_shape,
    validate_points,
)

__all__ = ["ARROW_HEAD_PT", "_apply_shapes", "_validate_shapes"]

#: An arrow head's size in points besides 4 times its line width (``head_pt``: an Origin page's own,
#: ``figure_page_scale``).
ARROW_HEAD_PT = 12.0

_SHAPE_KINDS = frozenset({"arrow", "line", "rect", "ellipse", *POLY_KINDS}) | MEASURE_KINDS

# Default whole-shape opacity (fill AND stroke, ONE knob) mirroring the
# screen's `defaultShapeOpacity` (lib/uplotShapes.ts): 1 for line/arrow, 0.35
# for rect/ellipse (a freshly drawn box reads as visibly translucent OVER
# the data it marks).
_DEFAULT_OPACITY = {"arrow": 1.0, "line": 1.0, "rect": 0.35, "ellipse": 0.35}
_DEFAULT_WIDTH = 1.5
_DEFAULT_STROKE = "black"


def _validate_shapes(shapes: Sequence[Mapping[str, Any]] | None) -> None:
    """Raise ``ValueError`` on a malformed shape (bad kind, non-finite
    coords); a shape with an unknown/missing key inside is otherwise
    tolerant (unknown keys ignored), mirroring ``_validate_overrides``."""
    if not shapes:
        return
    for sh in shapes:
        kind = sh.get("kind")
        if kind not in _SHAPE_KINDS:
            raise ValueError(f"shape kind must be one of {sorted(_SHAPE_KINDS)}")
        for key in ("x1", "y1", "x2", "y2"):
            v = sh.get(key)
            if not isinstance(v, (int, float)) or isinstance(v, bool):
                raise ValueError(f"shape {key} must be a number")
        validate_measure(sh)
        if kind in POLY_KINDS:
            validate_points(sh)
        validate_shape_look(sh)
        for ckey in ("stroke", "fill"):
            cv = sh.get(ckey)
            if cv is not None:
                try:
                    parse_css_color(str(cv))
                except ValueError as exc:
                    raise ValueError(f"shape {ckey} must be a colour") from exc


def _shape_endpoints(
    sh: Mapping[str, Any], ax: Any, fig: Any
) -> tuple[tuple[float, float], tuple[float, float], Any]:
    """(p1, p2, transform) for one shape, resolving its anchor -- DATA (the
    default: ``ax.transData``, applied implicitly by omitting ``transform``
    and adding via ``ax.add_patch``/``ax.add_line``) or PAGE (explicit
    ``fig.transFigure``, Y FLIPPED -- canvas y grows downward, matplotlib
    figure fraction grows upward -- the SAME convention
    ``_apply_overrides``'s page-anchored annotation uses)."""
    x1, y1 = float(sh["x1"]), float(sh["y1"])
    x2, y2 = float(sh["x2"]), float(sh["y2"])
    if sh.get("anchor") == "page":
        return (x1, 1.0 - y1), (x2, 1.0 - y2), fig.transFigure
    return (x1, y1), (x2, y2), ax.transData


def _marked_shaft(
    sh: Mapping[str, Any], p1: Any, p2: Any, transform: Any, stroke: str, width: float,
    dash: Any, opacity: float, gid: str,
) -> Line2D:
    """The line of a shape whose heads are a bar, square, circle or diamond (the hit target)."""
    line = Line2D(
        [p1[0], p2[0]], [p1[1], p2[1]], transform=transform, color=stroke,
        linewidth=width, linestyle=dash, alpha=opacity,
    )
    line.set_gid(gid)
    return line


def _marker_artists(
    marked: tuple[str, bool, bool, float, float], sh: Mapping[str, Any], p1: Any, p2: Any,
    transform: Any, stroke: str, width: float, opacity: float,
) -> list[EndMarker]:
    kind, start, end, length, wid = marked
    ends = ((p2, p1) if end else None, (p1, p2) if start else None)
    return [
        EndMarker(
            tip, frm, transform, kind, length, wid, color=stroke, line_width=width,
            alpha=opacity, filled=not sh.get("head_open"),
        )
        for tip, frm in (e for e in ends if e)
    ]


def _apply_shapes(
    fig: Any, ax: Any, shapes: Sequence[Mapping[str, Any]] | None, font_size: float = 10.0
) -> None:
    """Draw MAIN #27 shapes (arrow/line/rect/ellipse). Arrows use
    ``FancyArrowPatch``; plain lines ``Line2D``; rect/ellipse the matching
    matplotlib patch with ``alpha`` -- all added via ``ax.add_patch``/
    ``ax.add_line`` (data-anchored, the default -- no explicit ``transform``
    needed there; matplotlib resolves an artist added this way against
    ``ax.transData``) or with an EXPLICIT ``transform=fig.transFigure`` for
    a page-anchored shape (``ax.add_patch``/``add_line`` never override an
    already-set transform -- verified empirically, see the porting notes).
    """
    if not shapes:
        return
    for index, sh in enumerate(shapes):
        kind = sh.get("kind")
        if kind not in _SHAPE_KINDS:
            continue
        # Artist identity for figure_hitmap.collect_map -- see the matching
        # `gid` note in figure_decor._apply_ref_lines. Tagged with the
        # SEQUENCE index, which skips unrecognized kinds above exactly as the
        # client's own render does.
        gid = f"shape:{index}"
        if kind in POLY_KINDS:
            if any(
                shape_off_log(ax, {"anchor": sh.get("anchor"), "x1": px, "y1": py})
                for px, py in sh["pts"]
            ):
                continue  # a point with no place on a log axis: the shape is not drawn (F-505)
            apply_poly_shape(
                fig, ax, sh, gid, default_width=_DEFAULT_WIDTH,
                stroke=sh.get("stroke") or _DEFAULT_STROKE,
            )
            continue
        if shape_off_log(ax, sh):
            continue  # a zero or negative value on a log axis has no place (F-505)
        if kind in MEASURE_KINDS:
            # Measurements read data units, so they are always data-anchored.
            mw = sh.get("width")
            apply_measure_shape(
                ax,
                sh,
                gid,
                stroke=sh.get("stroke") or _DEFAULT_STROKE,
                width=float(mw) if mw is not None else default_measure_width(kind),
                dash="--" if sh.get("dash") else "-",
                opacity=float(sh["opacity"]) if sh.get("opacity") is not None else 1.0,
                font_size=font_size,
            )
            continue
        p1, p2, transform = _shape_endpoints(sh, ax, fig)
        stroke = sh.get("stroke") or _DEFAULT_STROKE
        # `is not None` (not `or`): an explicit `width: 0` is falsy in Python
        # and `... or _DEFAULT_WIDTH` was silently replacing it with the
        # default (1.5) -- unlike the correct `opacity` idiom two lines below.
        width = float(sh["width"]) if sh.get("width") is not None else _DEFAULT_WIDTH
        dash = shape_linestyle(sh, width)
        opacity = sh.get("opacity")
        opacity = float(opacity) if opacity is not None else _DEFAULT_OPACITY[kind]
        edge_rgba, face_rgba = shape_paint(stroke, sh.get("fill"), opacity)
        patch: Any

        looked = has_head_look(sh) and kind in ("arrow", "line")
        marked = marker_heads(sh, width) if looked else None
        heads = head_style(sh, width) if looked and marked is None else None
        if marked is not None:
            ax.add_line(_marked_shaft(sh, p1, p2, transform, stroke, width, dash, opacity, gid))
            for art in _marker_artists(marked, sh, p1, p2, transform, stroke, width, opacity):
                ax.add_artist(art)
        elif kind in ("arrow", "line") and heads is not None:
            for art in headed_artists(
                p1, p2, transform=transform, style=heads, stroke=stroke, width=width,
                linestyle=dash, opacity=opacity, gid=gid, open_heads=bool(sh.get("head_open")),
            ):
                ax.add_artist(art)
        elif kind == "arrow" and not has_head_look(sh):
            patch = FancyArrowPatch(
                p1,
                p2,
                transform=transform,
                arrowstyle="-|>",
                mutation_scale=float(sh.get("head_pt", ARROW_HEAD_PT)) + width * 4,
                # matplotlib's FancyArrowPatch default shrinkA/shrinkB=2pt
                # insets BOTH ends from the given points (meant for
                # "annotate near, not touching, an object") -- WYSIWYG with
                # the screen's canvas draw (no shrink at all) needs the
                # endpoints to land EXACTLY where dragged.
                shrinkA=0,
                shrinkB=0,
                color=stroke,
                linewidth=width,
                linestyle=dash,
                alpha=opacity,
            )
            patch.set_gid(gid)
            ax.add_patch(patch)
        elif kind in ("line", "arrow"):  # a plain line, or an arrow whose heads were all taken off
            line = Line2D(
                [p1[0], p2[0]],
                [p1[1], p2[1]],
                transform=transform,
                color=stroke,
                linewidth=width,
                linestyle=dash,
                alpha=opacity,
            )
            line.set_gid(gid)
            ax.add_line(line)
        elif kind == "rect":
            x0, x1v = min(p1[0], p2[0]), max(p1[0], p2[0])
            y0, y1v = min(p1[1], p2[1]), max(p1[1], p2[1])
            patch = Rectangle(
                (x0, y0),
                x1v - x0,
                y1v - y0,
                transform=transform,
                edgecolor=edge_rgba,
                facecolor=face_rgba if face_rgba is not None else "none",
                linewidth=width,
                linestyle=dash,
            )
            patch.set_gid(gid)
            ax.add_patch(patch)
        else:  # ellipse
            cx, cy = (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2
            w, h = abs(p2[0] - p1[0]), abs(p2[1] - p1[1])
            patch = Ellipse(
                (cx, cy),
                w,
                h,
                transform=transform,
                edgecolor=edge_rgba,
                facecolor=face_rgba if face_rgba is not None else "none",
                linewidth=width,
                linestyle=dash,
            )
            patch.set_gid(gid)
            ax.add_patch(patch)
