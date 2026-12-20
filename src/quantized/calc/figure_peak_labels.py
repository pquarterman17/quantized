"""Peak labels in the exported figure: a note whose text stands off its dot, with its leader
line, and the laying-out of the labels the app placed (``Annotation.look.auto``) again at THIS
figure's size.

The screen decides where each label goes for a plot of its own size. An exported figure has its own
size and its own font, so the same text takes another share of the frame: here, once the layout is
final, the labels are placed again by the screen's rule (``calc.peak_label_place``) from the real
text extents, the real curves and the real legend. A note with an offset but no ``auto`` mark (the
user moved its text) keeps its offset, in em of its own font size. The leader line is drawn at draw
time from the note's final extent (``lib/noteLeader.ts`` is its screen twin). Pure layer.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import matplotlib as mpl
from matplotlib.lines import Line2D
from matplotlib.text import Text
from matplotlib.transforms import IdentityTransform

from quantized.calc.figure_note_hits import PEAK_LABEL_MARK, note_boxes
from quantized.calc.figure_point_hits import ink_samples
from quantized.calc.figure_warnings import note_figure_warning
from quantized.calc.peak_label_place import InkIndex, Peak, Placed, Scene, leader_path, place_set

__all__ = ["add_leader", "offset_kwargs", "place_marked_peak_labels", "mark_peak_label"]

_MARK = PEAK_LABEL_MARK
_LEADER_PT = 0.5
_LAYOUT_DPI = 100.0  # every figure is laid out at this resolution, so the preview shows the export


def offset_kwargs(ann: Mapping[str, Any], fontsize: float) -> dict[str, Any] | None:
    """The ``annotate`` keywords for a note's text off its dot (``dx``, ``dy``, em of its font,
    ``dy`` up), or None for a note without an offset."""
    dx, dy = ann.get("dx"), ann.get("dy")
    if not any(isinstance(v, (int, float)) and not isinstance(v, bool) for v in (dx, dy)):
        return None
    ex = float(dx) if isinstance(dx, (int, float)) and not isinstance(dx, bool) else 0.0
    ey = float(dy) if isinstance(dy, (int, float)) and not isinstance(dy, bool) else 0.0
    return {
        "xytext": (ex * fontsize, ey * fontsize),
        "textcoords": "offset points",
        "va": "bottom",
        "ha": "left",
    }


def mark_peak_label(note: Any, signed_height: float, dot: Any = None) -> None:
    """``note`` is a label the app placed; ``signed_height`` (``look.auto``) is its height over
    background, negative for a dip."""
    setattr(note, _MARK, abs(float(signed_height)))
    note._qz_dip = float(signed_height) < 0
    note._qz_dot = (
        dot  # drawn with its text: a label left out leaves no dot to mistake for another's
    )
    note.set_in_layout(
        False
    )  # its place is set below, once the layout is final: it never moves the axes


class _Leader(Line2D):
    """The thin line from a note's dot to its text, computed at draw time from its final extent."""

    def __init__(self, ax: Any, note: Any) -> None:
        super().__init__(
            [],
            [],
            linewidth=_LEADER_PT,
            color=mpl.rcParams["text.color"],
            alpha=0.7,
            solid_capstyle="butt",
            transform=IdentityTransform(),
            zorder=note.get_zorder() - 0.1,
        )
        self._ax = ax
        self._note = note
        # a label the app laid out: its line as the layout chose it, points from the dot (y down).
        # Never decided again at draw time: text is a little wider or narrower at another
        # resolution (a 72 dpi PDF, a 300 dpi image), enough to turn the line into another label.
        self.path_pt: list[tuple[float, float]] | None = None

    def draw(self, renderer: Any) -> None:
        note = self._note
        if not note.get_visible() or not note.get_text().strip():
            self.set_data([], [])
            return
        fig = self._ax.figure
        height = float(fig.bbox.height)
        dot = self._ax.transData.transform(note.xy)
        box = Text.get_window_extent(note, renderer)
        at = (float(dot[0]), height - float(dot[1]))
        if self.path_pt is not None:
            k = float(fig.dpi) / 72.0
            path = [(at[0] + x * k, at[1] + y * k) for x, y in self.path_pt]
        else:
            edges = (float(box.x0), height - box.y1, float(box.x1), height - box.y0)
            path = leader_path(at, edges) or []
        if not path:
            self.set_data([], [])
            return
        self.set_data([p[0] for p in path], [height - p[1] for p in path])
        super().draw(renderer)


def add_leader(ax: Any, note: Any) -> None:
    """Draw the leader line of ``note`` (nothing is drawn while its text is beside its dot)."""
    note._qz_leader = ax.add_artist(_Leader(ax, note))


def curve_ink(fig: Any, ax: Any) -> Any:
    """``ink_samples`` of the drawn curves alone: not the notes' own dots and leader lines."""
    own = [
        ln
        for ln in ax.lines
        if isinstance(ln, _Leader) or str(ln.get_gid() or "").startswith("annotation_dot_")
    ]
    saved = [(ln, getattr(ln, "_qz_shown", None)) for ln in own]
    for ln in own:
        ln._qz_shown = False
    try:
        return ink_samples(fig, ax)
    finally:
        for ln, was in saved:
            if was is None:
                del ln._qz_shown
            else:
                ln._qz_shown = was


def _extent(note: Any, rend: Any) -> tuple[float, float]:
    box = Text.get_window_extent(note, rend)
    return float(box.width), float(box.height)


def place_marked_peak_labels(ax: Any) -> None:
    """Lay out every note the app marked ``auto`` again, for this figure (see the module doc)."""
    notes = [n for n in ax.texts if getattr(n, _MARK, None) is not None]
    if not notes:
        return
    fig = ax.figure
    dpi = float(fig.dpi)
    fig.set_dpi(_LAYOUT_DPI)
    try:
        _lay_out(ax, notes)
    finally:
        fig.set_dpi(dpi)


def _lay_out(ax: Any, notes: list[Any]) -> None:
    fig = ax.figure
    ax.get_xlim()
    ax.get_ylim()
    for n in notes:  # measured as plain upright text at its dot
        n.set_rotation(0)
        n.set_rotation_mode("anchor")
        n.set_ha("left")
        n.set_va("bottom")
        n.xyann = (0.0, 0.0)
    fig.canvas.draw()
    rend = fig.canvas.get_renderer()
    axbb = ax.get_window_extent(rend)
    if axbb.width <= 0 or axbb.height <= 0:
        return
    height = float(fig.bbox.height)
    dpi = float(fig.dpi)
    ink = curve_ink(fig, ax)
    index = (
        InkIndex([float(v) for v in ink[:, 0]], [height - float(v) for v in ink[:, 1]])
        if len(ink)
        else InkIndex([], [])
    )
    legend = ax.get_legend()
    leg = None
    if legend is not None and legend.get_visible():
        lb = legend.get_window_extent(rend)
        leg = (float(lb.x0), height - float(lb.y1), float(lb.x1), height - float(lb.y0))
    # everything else over the plot that text must not cover: the results table, an inset or image,
    # a fit-result box, a note the user wrote (the labels still to be laid out are not counted)
    obstacles = tuple(
        (float(b.x0), height - float(b.y1), float(b.x1), height - float(b.y0))
        for b in note_boxes(fig)
    )
    peaks: list[Peak] = []
    for n in notes:
        dot = ax.transData.transform(n.xy)
        w, h = _extent(n, rend)
        peaks.append(
            Peak(
                float(dot[0]),
                height - float(dot[1]),
                bool(getattr(n, "_qz_dip", False)),
                float(getattr(n, _MARK)),
                w,
                h,
                float(n.get_fontsize()) * dpi / 72.0,
            )
        )
    scene = Scene(
        frame=(float(axbb.x0), height - float(axbb.y1), float(axbb.x1), height - float(axbb.y0)),
        ink=index,
        legend=leg,
        obstacles=obstacles,
    )
    _how, placed = place_set(peaks, scene)
    pt = 72.0 / dpi
    for n, p, got in zip(notes, peaks, placed, strict=True):
        _apply(n, got, pt)
        line = getattr(n, "_qz_leader", None)
        if line is not None and got is not None:
            path = leader_path((p.x, p.y), got.box) or []
            line.path_pt = [((x - p.x) * pt, (y - p.y) * pt) for x, y in path]
        delattr(n, _MARK)  # laid out: from now on it is a note like any other (figure_note_hits)
    left_out = sum(1 for got in placed if got is None)
    if left_out:
        note_figure_warning(
            f"{left_out} of {len(placed)} peak labels left out: no clear place at this size"
        )


def _apply(note: Any, got: Placed | None, pt: float) -> None:
    if got is None:
        note.set_visible(
            False
        )  # no room clear of the curve, the other labels, the legend, the frame
        dot = getattr(note, "_qz_dot", None)
        if dot is not None:
            dot.set_visible(
                False
            )  # neither text nor dot: a dot alone reads as a peak without a label
        return
    note.set_visible(True)
    note.set_rotation(got.rot)
    note.xyann = (got.dx * pt, got.dy * pt)
