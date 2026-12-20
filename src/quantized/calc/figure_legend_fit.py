"""An automatic legend that cannot avoid the curves, or that is wider than its frame.

Run on the probe copy of a figure (``figure_probe``) after the titles are fitted; the steps are
kept as operations (``fig._qz_ops``) the real figure replays. Only a legend placed by the app
(``loc="best"``) is touched, and only when

* it is wider or taller than its frame, or crosses the page: its text is made smaller (to 70 %),
  then, when it still lies over a curve or no size fits, it is put below the plot in columns
  (the plot gives up room at its bottom, never more than :data:`FLOOR` of its height), the text
  still smaller down to 5 pt when that is what it takes,
  else the smaller text stays inside the frame; or
* it still lies over a curve (a curve passes through its box): it gets a paper-coloured
  READING face at :data:`READING_FACE_ALPHA`, so its text can be read. This is the one exception
  to the see-through face every other legend gets (``figure_legend_face``, owner 2026-12-14):
  text drawn over a curve is a blocking defect, so a legend that cannot avoid the curves keeps a
  face its text can be read on. It is marked ``_qz_own_face`` so the see-through pass leaves it.

An Origin bar label (``figure_bar_label_hits``) is an obstacle like a curve: a legend over one
moves to the first corner that touches nothing, else below the plot, before any label is hidden.
A legend with free room is not touched, so its bytes do not change. A legend placed at a corner
(an imported Origin legend, one the user placed) keeps its text and place; with no face of its own
(``legend look`` background, or a frame the preset draws) it gets the paper face too when a curve
passes through its box.
Pure layer.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
from matplotlib.colors import to_rgba
from matplotlib.figure import Figure
from matplotlib.legend import Legend
from matplotlib.path import Path
from matplotlib.transforms import Bbox

from quantized.calc.figure_footer import footer_band
from quantized.calc.figure_ink_hits import marker_hits, tick_hits
from quantized.calc.figure_legend_face import set_face
from quantized.calc.figure_legend_row import ANCHORS, at_op, name_hits, row_frame
from quantized.calc.figure_note_hits import layer_hits, obstacle_hits
from quantized.calc.figure_title_fit import FLOOR, MIN_PT, single_frame
from quantized.calc.figure_warnings import note_figure_warning

__all__ = ["READING_FACE_ALPHA", "curve_hits", "fit_legends"]

READING_FACE_ALPHA = 0.82  # a legend that cannot avoid the curves: its text must stay readable

_SCALES = (0.9, 0.8, 0.7)
_BELOW = (0.7, 0.6, 0.5, 0.4)
_PAD_PX = 3.0
_DENSE = 2000  # vertices: above this a curve is tested by its points alone
_MAX_ENTRIES = 24  # a legend of hundreds of entries is only given its face, never laid out again


def curve_hits(fig: Figure, bb: Any) -> int:
    """How many curves (lines of seven points or more, of any axes) pass through the box ``bb``."""
    n = 0
    box = Bbox.from_extents(bb.x0, bb.y0, bb.x1, bb.y1)
    for ax in fig.axes:
        for ln in ax.lines:
            if not getattr(ln, "_qz_shown", ln.get_visible()):
                continue
            xy = np.ma.filled(ln.get_xydata(), np.nan)
            if len(xy) > 4 * _DENSE:  # a dense curve: every k-th point tells where it passes
                xy = xy[:: len(xy) // (4 * _DENSE) + 1]
            if len(xy) <= 6 or ln.get_linestyle() in ("None", "", " "):
                continue
            pts = np.asarray(ln.get_transform().transform(xy))
            ok = np.isfinite(pts).all(axis=1)
            if ok.sum() < 2:
                continue
            if len(pts) > _DENSE:  # segments are tiny: a point in the box is a curve in the box
                hit = bool(
                    (
                        ok
                        & (pts[:, 0] > bb.x0)
                        & (pts[:, 0] < bb.x1)
                        & (pts[:, 1] > bb.y0)
                        & (pts[:, 1] < bb.y1)
                    ).any()
                )
            else:
                hit = bool(Path(pts[ok]).intersects_bbox(box, filled=False))
            n += hit
    return n


_LEGEND_ON_LAYER = (
    "The legend has no free place on the plot and covers an inset graph or image; "
    "enlarge the figure or move the layer."
)


def _auto(leg: Legend) -> bool:
    return getattr(leg, "_loc", None) == 0 and getattr(leg, "_bbox_to_anchor", None) is None


def _outside(bb: Any, frame: Any, page: Any) -> bool:
    inside = (
        bb.x0 >= frame.x0 - 1 and bb.x1 <= frame.x1 + 1 and bb.y0 >= frame.y0 - 1
    ) and bb.y1 <= frame.y1 + 1
    on_page = bb.x0 >= -0.5 and bb.y0 >= -0.5 and bb.x1 <= page.x1 + 0.5 and bb.y1 <= page.y1 + 0.5
    return not (inside and on_page)


def _leg(ax: Any) -> Any:
    found = ax.get_legend()
    if found is None:
        found = next((c for c in ax.get_children() if isinstance(c, Legend)), None)
    return found


def _reflow(leg: Legend, size: float, ncol: int) -> None:
    """The legend's boxes laid out again at ``size`` points in ``ncol`` columns, in place (the
    legend keeps its owner, its frame and whatever draws it)."""
    labels = [t.get_text() for t in leg.get_texts()]
    handles = list(leg.legend_handles)
    old = float(leg._fontsize)  # type: ignore[attr-defined]
    title = leg.get_title()
    tsize = float(title.get_fontsize()) * size / old
    leg.prop.set_size(size)
    leg._fontsize = size  # type: ignore[attr-defined]
    leg._ncols = ncol  # type: ignore[attr-defined]
    leg._init_legend_box(handles, labels, True)  # type: ignore[attr-defined]
    leg.get_title().set_fontsize(tsize)


def _below_op(ai: int, size: float, ncol: int, y: float) -> Callable[[Figure], None]:
    def op(fig: Figure) -> None:
        ax = fig.axes[ai]
        leg = _leg(ax)
        assert leg is not None
        _reflow(leg, size, ncol)
        leg.set_loc("upper center")
        leg.set_bbox_to_anchor((0.5, y), transform=ax.transAxes)
        leg.borderaxespad = 0.0

    return op


def _best_op(ai: int, size: float) -> Callable[[Figure], None]:
    def op(fig: Figure) -> None:
        leg = _leg(fig.axes[ai])
        assert leg is not None
        _reflow(leg, size, 1)
        leg.set_loc("best")
        leg.set_bbox_to_anchor(None)

    return op


def _loc_op(ai: int, loc: str) -> Callable[[Figure], None]:
    def op(fig: Figure) -> None:
        leg = _leg(fig.axes[ai])
        assert leg is not None
        leg.set_loc(loc)
        leg.set_bbox_to_anchor(None)

    return op


_CORNERS = ("upper left", "lower right", "lower left", "upper center", "lower center")


def _clear_corner(run: _Run, ai: int) -> bool:
    """Symbols (no curve) or a layer touch an automatic legend: the first other place that touches
    nothing, or, when a layer is what is in the way, that touches no layer and no more of the
    data than where the legend stood."""
    start = run.box(ai)[0]
    base = curve_hits(run.fig, start) + marker_hits(run.fig, start)
    layered = obstacle_hits(run.fig, start) >= 1  # a layer is what is in the way
    for loc in _CORNERS:
        run.do(_loc_op(ai, loc))
        bb, frame, page = run.box(ai)
        data = curve_hits(run.fig, bb) + marker_hits(run.fig, bb)
        hits = data + obstacle_hits(run.fig, bb)
        if _outside(bb, frame, page):
            continue
        if hits < 1 or (layered and obstacle_hits(run.fig, bb) < 1 and data <= base):
            return True
    run.do(_loc_op(ai, "best"))
    return False


def _room_op(bounds: list[tuple[float, float, float, float]]) -> Callable[[Figure], None]:
    def op(fig: Figure) -> None:
        for ax, b in zip(fig.axes, bounds, strict=True):
            ax.set_position(b)

    return op


def _face_op(ai: int, paper: Any, had_frame: bool) -> Callable[[Figure], None]:
    def op(fig: Figure) -> None:
        leg = _leg(fig.axes[ai])
        assert leg is not None
        leg.set_frame_on(True)
        frame = leg.get_frame()
        set_face(frame, paper, READING_FACE_ALPHA)
        leg._qz_own_face = True  # the see-through pass leaves it
        if not had_frame:
            frame.set_edgecolor("none")

    return op


def _paper(fig: Figure, ax: Any) -> Any:
    for src in (ax.get_facecolor(), fig.get_facecolor()):
        c = np.asarray(to_rgba(src), dtype=float)
        if c[3] > 0:
            return (float(c[0]), float(c[1]), float(c[2]))
    return (1.0, 1.0, 1.0)


class _Run:
    def __init__(self, fig: Figure) -> None:
        self.fig = fig
        self.ops: list[Callable[[Figure], None]] = fig.__dict__.setdefault("_qz_ops", [])

    def do(self, op: Callable[[Figure], None], *, draw: bool = True) -> None:
        op(self.fig)
        self.ops.append(op)
        if draw:
            self.fig.canvas.draw()

    def box(self, ai: int) -> tuple[Any, Any, Any]:
        rend = self.fig.canvas.get_renderer()  # type: ignore[attr-defined]
        ax = self.fig.axes[ai]
        return _leg(ax).get_window_extent(rend), ax.get_window_extent(rend), self.fig.bbox


def _smaller(run: _Run, ai: int, size: float) -> bool:
    """The legend's text at 90 / 80 / 70 % until it is inside its frame and the page."""
    for s in _SCALES:
        run.do(_best_op(ai, size * s))
        if not _outside(*run.box(ai)):
            return True
    return False


def _below(run: _Run, ai: int, size: float, rend: Any) -> bool:
    """Below the plot in as few rows as the page's width allows; the plot gives up its bottom."""
    fig, ax = run.fig, run.fig.axes[ai]
    if not single_frame(fig, rend):
        return False
    base = ax.get_window_extent(rend).frozen()  # a copy: the room taken below moves the live box
    start: list[tuple[float, float, float, float]] = [
        tuple(a.get_position().bounds)  # type: ignore[misc,unused-ignore]
        for a in fig.axes
    ]
    n = len(_leg(ax).get_texts())
    if n > _MAX_ENTRIES:
        return False
    off0 = _texts_off_page(run)
    foot = footer_band(fig) * fig.bbox.height if getattr(fig, "_qz_footer_lines", 0) else 0.0
    for s in _BELOW:
        pt = max(size * s, MIN_PT)
        for ncol in sorted({n, -(-n // 2), -(-n // 3), -(-n // 4), 1}, reverse=True):
            run.do(_room_op(start))  # the plot as it was
            below = float(ax.xaxis.get_tightbbox(rend).y0)  # type: ignore[union-attr]  # under its numbers and title
            run.do(_below_op(ai, pt, ncol, (below - _PAD_PX - base.y0) / base.height))
            leg = _leg(ax).get_window_extent(rend)
            if leg.width > fig.bbox.width - 2 * _PAD_PX:
                continue
            need = max(0.0, 2 * _PAD_PX + leg.height - (below - foot))  # never down onto a footnote
            if need > (1.0 - FLOOR) * base.height:
                continue
            h = fig.bbox.height
            run.do(
                _room_op(
                    [
                        (b[0], b[1] + need / h, b[2], b[3] - need / h)
                        for b in (a.get_position().bounds for a in fig.axes)
                    ]
                )
            )
            run.do(_below_op(ai, pt, ncol, (below - _PAD_PX - base.y0) / (base.height - need)))
            if not _outside_page(run, ai) and _texts_off_page(run) <= off0:  # no title pushed off
                return True
    run.do(_room_op(start))
    run.do(_best_op(ai, size * _SCALES[-1]))
    return False


def _texts_off_page(run: _Run) -> int:
    """How many axis titles and plot titles of the figure lie (partly) off the page."""
    rend = run.fig.canvas.get_renderer()  # type: ignore[attr-defined]
    page = run.fig.bbox
    n = 0
    for ax in run.fig.axes:
        if not ax.get_visible():
            continue
        for t in (ax.xaxis.label, ax.yaxis.label, ax.title):
            if not t.get_visible() or not t.get_text().strip():
                continue
            bb = t.get_window_extent(rend)
            n += bb.x0 < -0.5 or bb.y0 < -0.5 or bb.x1 > page.x1 + 0.5 or bb.y1 > page.y1 + 0.5
    return n


def _outside_page(run: _Run, ai: int) -> bool:
    bb = run.box(ai)[0]
    page = run.fig.bbox
    return not (
        bb.x0 >= -0.5 and bb.y0 >= -0.5 and bb.x1 <= page.x1 + 0.5 and bb.y1 <= page.y1 + 0.5
    )


def _fit_one(run: _Run, ai: int) -> int:
    fig = run.fig
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    leg = _leg(fig.axes[ai])
    bb, frame, page = run.box(ai)
    wide = _outside(bb, frame, page) and len(leg.get_texts()) <= _MAX_ENTRIES
    covered = curve_hits(fig, bb) + marker_hits(fig, bb) >= 1  # a symbol is text-on-data too
    labelled = obstacle_hits(fig, bb) >= 1  # an Origin bar label is an obstacle like a curve
    if not (wide or covered or labelled):
        return 0
    size = (
        float(leg.get_texts()[0].get_fontsize())
        if leg.get_texts()
        else float(leg.prop.get_size_in_points())
    )
    if (covered or labelled) and not wide and (curve_hits(fig, bb) == 0 or labelled):
        if _clear_corner(run, ai):
            return 1
        if labelled and not covered and _below(run, ai, size, rend):
            return 1  # no free corner: below the plot, before a label is hidden
    fitted = wide and _smaller(run, ai, size)
    if fitted and curve_hits(fig, run.box(ai)[0]) >= 1:
        # The smaller text fits its frame but lies over a curve: below the plot is clear. With no
        # room there, back to the smaller text (on its paper face).
        fitted = _below(run, ai, size, rend) or _smaller(run, ai, size)
    if wide and not fitted and not _below(run, ai, size, rend):
        for s in (0.6, 0.5, 0.4):  # stays inside its frame, at the smallest legible size
            run.do(_best_op(ai, max(size * s, MIN_PT)))
            if not _outside(*run.box(ai)) or size * s <= MIN_PT:
                break
    leg = _leg(fig.axes[ai])
    bb = run.box(ai)[0]
    if layer_hits(fig, bb) >= 1 and _below(run, ai, size, rend):
        bb = run.box(ai)[0]  # no free corner: below the plot, as for an Origin bar label
    if layer_hits(fig, bb) >= 1:
        note_figure_warning(_LEGEND_ON_LAYER)  # no free place at all: said, never silent
    if curve_hits(fig, bb) + marker_hits(fig, bb) >= 1:
        run.do(_face_op(ai, _paper(fig, fig.axes[ai]), bool(leg.get_frame_on())), draw=False)
    return 1


def _restore_op(
    ai: int, size: float, ncol: int, loc: Any, anchor: Any
) -> Callable[[Figure], None]:
    def op(fig: Figure) -> None:
        leg = _leg(fig.axes[ai])
        assert leg is not None
        _reflow(leg, size, ncol)
        leg.set_loc(loc)
        leg._bbox_to_anchor = anchor

    return op


def _outside_for_labels(run: _Run, ai: int, leg: Legend) -> bool:
    """A legend put at a place of its own lies over an Origin bar label that would be written:
    below the plot (``_below``) when it fits there; else it stays where it was (the label is then
    hidden by the legend, the last resort)."""
    rend = run.fig.canvas.get_renderer()  # type: ignore[attr-defined]
    size = (
        float(leg.get_texts()[0].get_fontsize())
        if leg.get_texts()
        else float(leg.prop.get_size_in_points())
    )
    saved = (size, int(getattr(leg, "_ncols", 1)), leg._loc, leg._bbox_to_anchor)  # type: ignore[attr-defined]
    if _below(run, ai, size, rend) and obstacle_hits(run.fig, run.box(ai)[0]) < 1:
        return True
    run.do(_restore_op(ai, *saved))
    return False


def _face_placed(run: _Run, ai: int, leg: Legend, *, always: bool = False) -> int:
    """A legend put at a corner (an imported Origin legend, a page panel's, or one the user placed)
    that has no face of its own and that a curve, a symbol or a tick crosses gets the paper face:
    only drawn, the text and the place stay. A frame it draws (a preset's) keeps
    its see-through face, except the app's own panel face (``bg_auto`` of the legend look, marked
    ``_qz_app_face``), which is fitted the same way. The screen draws every legend on such a
    face."""
    if getattr(leg, "_qz_own_face", False):
        return 0
    covered = curve_hits(run.fig, run.box(ai)[0]) + marker_hits(run.fig, run.box(ai)[0]) >= 1
    if obstacle_hits(run.fig, run.box(ai)[0]) >= 1 and not covered and _outside_for_labels(
        run, ai, leg
    ):
        return 1  # an Origin bar label is an obstacle: the legend goes below the plot
    if leg.get_frame_on() and not getattr(leg, "_qz_app_face", False) and not always:
        return 0  # a preset's frame: see-through (the app's own legend still gets its reading face)
    bb = run.box(ai)[0]
    names = name_hits(run.fig, leg) if always else (
        curve_hits(run.fig, bb) + marker_hits(run.fig, bb)
    )
    if names + tick_hits(run.fig, bb) < 1:
        return 0
    rend = run.fig.canvas.get_renderer()  # type: ignore[attr-defined]
    notes = [t for t in run.fig.axes[ai].texts if t.get_visible() and t.get_text().strip()]
    if any(bb.overlaps(t.get_window_extent(rend)) for t in notes):
        return 0  # the face would hide a note that lies under the legend
    run.do(_face_op(ai, _paper(run.fig, run.fig.axes[ai]), bool(leg.get_frame_on())), draw=False)
    return 1


def _fit_app_placed(run: _Run, ai: int, leg: Legend) -> int:
    """A legend the app placed (``_qz_app_placed``: an x-break row's, drawn at the best corner of
    its last segment) stays where it is while nothing is under it. When a curve, a symbol or a
    layer is: the first corner of any segment of its row that touches nothing (the last segment
    first), else the reading face behind its text (``_face_placed``). Never bare names on curves."""
    bb = run.box(ai)[0]
    if name_hits(run.fig, leg) + obstacle_hits(run.fig, bb) < 1:
        return 0
    fig = run.fig
    row = fig.__dict__.get("_qz_break_row")  # the segments of an x-break row (figure_table_beside)
    hosts = [fig.axes.index(a) for a in reversed(row)] if row and fig.axes[ai] in row else [ai]
    size = float(leg.get_texts()[0].get_fontsize()) if leg.get_texts() else 10.0
    saved = (size, int(getattr(leg, "_ncols", 1)), leg._loc, leg._bbox_to_anchor)  # type: ignore[attr-defined]
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    best: tuple[int, int, int, str] | None = None  # (layers, data, host, loc): the least bad
    for hi in hosts:
        for loc in ANCHORS:
            run.do(at_op(ai, hi, loc))
            box = _leg(fig.axes[ai]).get_window_extent(rend)
            frame = row_frame(fig, hi, row, rend)
            if _outside(box, frame, fig.bbox):
                continue
            layers = obstacle_hits(fig, box)
            data = name_hits(fig, _leg(fig.axes[ai]))
            if layers + data < 1:
                leg._qz_place = (hi, loc)  # type: ignore[attr-defined]
                return 1  # a clear place
            if layers < 1 and (best is None or data < best[1]):
                best = (layers, data, hi, loc)
    if best is not None:  # no clear place: off every layer, over the fewest curves (face)
        run.do(at_op(ai, best[2], best[3]))
        leg._qz_place = (best[2], best[3])  # type: ignore[attr-defined]
        _face_placed(run, ai, leg, always=True)
        return 1
    placed = getattr(leg, "_qz_place", None)  # the place an earlier fit chose, else the original
    run.do(at_op(ai, *placed) if placed else _restore_op(ai, *saved))
    return _face_placed(run, ai, leg, always=True)


def fit_legends(fig: Figure) -> int:
    """Fit every automatic legend of ``fig`` (the probe, already drawn); returns how many."""
    run = _Run(fig)
    changed = 0
    for ai, ax in enumerate(list(fig.axes)):
        leg = _leg(ax)
        if leg is None or leg.axes is not ax or not leg.get_visible():
            continue
        row = fig.__dict__.get("_qz_break_row")  # an x-break row's legend stands in any segment
        was_auto = _auto(leg)
        if was_auto:
            changed += _fit_one(run, ai)
        if getattr(leg, "_qz_app_placed", False) and row and ax in row:
            # an x-break row's legend, once the plain fit has had its say: off any curve, never bare
            changed += _fit_app_placed(run, ai, leg)
        elif not was_auto:
            changed += _face_placed(run, ai, leg)
    return changed
