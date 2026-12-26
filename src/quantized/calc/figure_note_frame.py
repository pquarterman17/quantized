"""Keep an imported note inside its plot frame (the export twin of ``lib/noteKeepInFrame.ts``).

A note of an Origin page (a ``corner`` text box) that starts INSIDE its frame but runs over the
frame's edge is moved back inside by the overlap, and made smaller (never below
:data:`MIN_PX`) only when it is larger than the frame itself. A note whose own corner is off the
frame stays where Origin put it. Drawing only: the saved place is not changed. The numbers are
pinned by ``tests/fixtures/wire/note_in_frame.json``, which a vitest and a pytest both read.

Pure layer: mutates the given figure's notes.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

from quantized.calc.figure_reduction import least_pt
from quantized.heavy_import import heavy_imports

__all__ = [
    "MIN_PX",
    "keep_in_frame",
    "keep_notes_in_frame",
    "mark_corner_note",
    "settle_box",
    "shift_into",
]

MIN_PX = 6.0  # the smallest text size (CSS px) a note is shrunk to
_EPS = 0.5
EDGE_SLACK_EM = 0.5  # a corner this far (in its own sizes) outside the frame still counts
PAD_PT = 2.25  # a moved box stands this far inside the frame line, not on it (3 px on the canvas)


def mark_corner_note(note: Any) -> None:
    """Tag a drawn corner note so :func:`keep_notes_in_frame` finds it."""
    note._qz_corner = True


def shift_into(lo: float, size: float, start: float, end: float) -> float:
    """How far the span ``lo .. lo + size`` moves to stand in ``start .. end``; its start wins
    when it is longer than the room."""
    move = min(0.0, end - (lo + size))
    return max(move, start - lo) if lo + move < start else move


def keep_in_frame(
    box: tuple[float, float, float, float],
    frame: tuple[float, float, float, float],
    size_px: float,
    pad: float = 0.0,
    least_px: float = MIN_PX,
) -> tuple[float, float, float] | None:
    """``(dx, dy, k)`` that puts ``box`` inside ``frame`` less ``pad`` on every side (both ``left,
    top, width, height``, y DOWN), or ``None`` when its corner is off the frame or nothing
    crosses."""
    left, top, w, h = box
    f_left, f_top, f_w, f_h = frame[0] + pad, frame[1] + pad, frame[2] - 2 * pad, frame[3] - 2 * pad
    e_left, e_top, e_w, e_h = frame  # its corner is judged against the frame line itself
    slack = _EPS + EDGE_SLACK_EM * size_px  # a corner this close outside the line still counts
    starts = (
        e_left - slack <= left <= e_left + e_w + slack
        and e_top - slack <= top <= e_top + e_h + slack
    )
    if not starts or not (w > 0 and h > 0):
        return None
    k = max(least_px / size_px, min(1.0, f_w / w, f_h / h))
    k = min(k, 1.0)
    dx = shift_into(left, w * k, f_left, f_left + f_w)
    dy = shift_into(top, h * k, f_top, f_top + f_h)
    return (dx, dy, k) if (dx or dy or k < 1.0) else None


Box = tuple[float, float, float, float]  # left, top, width, height (y down)


def _hits(a: Box, b: Box) -> bool:
    return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]


def _starts_in(box: Box, edge: Box, size_px: float) -> bool:
    """Whether ``box``'s corner stands in ``edge``, with the slack :func:`keep_in_frame` gives."""
    slack = _EPS + EDGE_SLACK_EM * size_px
    return (
        edge[0] - slack <= box[0] <= edge[0] + edge[2] + slack
        and edge[1] - slack <= box[1] <= edge[1] + edge[3] + slack
    )


def _crowds(a: Box, b: Box, size_px: float) -> bool:
    """``a`` stands left of ``b`` and only its end runs into it (at most half a letter size): two
    columns Origin set side by side, whose text is wider here than in Origin. ``a`` is the one that
    moves: the columns keep their order, and the right one is often against the frame."""
    over_x = a[0] + a[2] - b[0]
    over_y = min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1])
    return a[0] < b[0] and 0 < over_x <= 0.5 * size_px and over_y > 0.5 * min(a[3], b[3])


def settle_box(
    box: Box,
    edge: Box,
    obstacles: list[Box],
    pad: float = 0.0,
    cost: Callable[[tuple[float, float]], int] | None = None,
) -> tuple[float, float] | None:
    """Where ``box`` (already moved into ``edge``) stands when it must also keep clear of
    ``obstacles`` (a legend, other notes): itself when it meets none; else the nearest place beside
    the obstacle it meets (left, right, above, below) that is inside the frame less ``pad`` and
    clear of all of them, or, when there is none, beside any obstacle (a note that already moved
    to the legend's side); else ``None``. A move never creates a new overlap. With ``cost``, a
    place of a lower cost wins over a nearer one."""
    hit = [o for o in obstacles if _hits(box, o)]
    if not hit:
        return (box[0], box[1])
    w, h = box[2], box[3]
    f = (edge[0] + pad, edge[1] + pad, edge[2] - 2 * pad, edge[3] - 2 * pad)

    def free(t: tuple[float, float]) -> bool:
        return (
            t[0] >= f[0] - 0.01
            and t[1] >= f[1] - 0.01
            and t[0] + w <= f[0] + f[2] + 0.01
            and t[1] + h <= f[1] + f[3] + 0.01
            and not any(_hits((t[0], t[1], w, h), o) for o in obstacles)
        )

    for beside in (hit, obstacles):
        ok = [
            t
            for o in beside
            for t in (
                (o[0] - w - pad, box[1]),
                (o[0] + o[2] + pad, box[1]),
                (box[0], o[1] - h - pad),
                (box[0], o[1] + o[3] + pad),
            )
            if free(t)
        ]
        if ok:
            return min(
                ok,
                key=lambda t: (cost(t) if cost else 0, math.hypot(t[0] - box[0], t[1] - box[1])),
            )
    return None


def _top_down(box: Any, frame: Any) -> Box:
    return (float(box.x0), float(frame.y1 - box.y1), float(box.width), float(box.height))


def _stand_legend(ax: Any, frame: Any, at: tuple[float, float], height: float) -> None:
    """Put the legend of ``ax`` with its top left corner at ``at`` (y down from the frame's top)."""
    gx, gy = at[0] - frame.x0, frame.height - (at[1] + height)
    ax.get_legend().set_bbox_to_anchor((0, 0, 1, 1), transform=ax.transAxes)
    ax.get_legend().set_loc((gx / frame.width, gy / frame.height))


def _others(done: list[Any], still: list[Box], i: int) -> list[Box]:
    return still + [d[3] for k, d in enumerate(done) if k != i]


def _settle_note(
    done: list[Any], i: int, frame: Any, obstacles: list[Box], pad: float, scale: float
) -> bool:
    """Move note ``i`` clear of ``obstacles`` and keep its new box; ``False``: no place is free."""
    note, old_xy, old_size, mine = done[i]
    edge: Box = (float(frame.x0), 0.0, float(frame.width), float(frame.height))
    at = settle_box(mine, edge, obstacles, pad)
    if at is None:
        return False
    ddx, ddy = at[0] - mine[0], at[1] - mine[1]
    if ddx or ddy:
        x0, y0 = note.xyann
        note.xyann = (x0 + ddx * scale, y0 - ddy * scale)
        # the next note keeps clear of where this one stands now
        done[i] = (note, old_xy, old_size, (at[0], at[1], mine[2], mine[3]))
    return True


def _cornered(legend: Any) -> bool:
    return isinstance(legend._loc, int) and legend._bbox_to_anchor is None


def _clear_cornered_legend(
    ax: Any, renderer: Any, frame: Any, done: list[Any], still: list[Box], pad: float
) -> int:
    """A legend in a named corner has no place of its own (Origin's stands off the frame): the
    moved notes settle among the notes alone, then it gives way to all of them. Returns 1 when
    it moved, else 0."""
    # here, not above: the app reads this module when it starts, and must not load matplotlib then
    with heavy_imports(
        "matplotlib.transforms",
        "quantized.calc.figure_curve_hits",
        "quantized.calc.figure_ink_hits",
    ):
        from matplotlib.transforms import Bbox

        from quantized.calc.figure_curve_hits import curve_hits
        from quantized.calc.figure_ink_hits import marker_hits

    legend = ax.get_legend()
    if legend is None or not legend.get_visible() or not _cornered(legend):
        return 0  # no legend, or one with a place: Origin's, or one the user gave it
    scale = 72.0 / ax.figure.dpi
    for i in range(len(done)):
        _settle_note(done, i, frame, _others(done, still, i), pad, scale)
    notes = still + [d[3] for d in done]
    box = _top_down(legend.get_window_extent(renderer), frame)
    edge: Box = (float(frame.x0), 0.0, float(frame.width), float(frame.height))

    def ink(t: tuple[float, float]) -> int:  # the curves and symbols the legend would cover
        y1 = frame.y1 - t[1]
        there = Bbox.from_extents(t[0], y1 - box[3], t[0] + box[2], y1)
        return curve_hits(ax.figure, there) + marker_hits(ax.figure, there)

    at = settle_box(box, edge, notes, pad, ink)
    if at is None or at == (box[0], box[1]):
        return 0
    _stand_legend(ax, frame, at, box[3])
    return 1


def _part_pulled(
    ax: Any,
    renderer: Any,
    frame: Any,
    notes: list[Any],
    still: list[Box],
    done: list[Any],
    pad: float,
) -> int:
    """A note the import had to pull inside its frame (``pulled``) has no place of Origin's to
    keep: where it lies on another note that fits, it stands beside it; when no place is free it
    stays. So does a note whose end only just runs into the next one (:func:`_crowds`). Two
    notes Origin itself put on one another are otherwise left so. Returns how many moved."""
    edge: Box = (float(frame.x0), 0.0, float(frame.width), float(frame.height))
    scale = 72.0 / ax.figure.dpi
    legend = ax.get_legend()
    placed: list[Box] = []  # a legend with a place of its own; a cornered one gives way later
    if legend is not None and legend.get_visible() and not _cornered(legend):
        placed = [_top_down(legend.get_window_extent(renderer), frame)]
    moved = 0
    for i, note in enumerate(notes):
        others = still[:i] + still[i + 1 :]
        size_px = float(note.get_fontsize()) * ax.figure.dpi / 72.0
        if not _starts_in(still[i], edge, size_px):
            continue  # off the frame: Origin's place, or out of view
        pulled = getattr(note, "_qz_pulled", False) and any(_hits(still[i], o) for o in others)
        if not pulled and not any(_crowds(still[i], o, size_px) for o in others):
            continue
        at = settle_box(still[i], edge, others + [d[3] for d in done] + placed, pad)
        if at is None:
            continue
        dx, dy = at[0] - still[i][0], at[1] - still[i][1]
        x0, y0 = note.xyann
        note.xyann = (x0 + dx * scale, y0 - dy * scale)
        still[i] = (at[0], at[1], still[i][2], still[i][3])
        moved += 1
    return moved


def keep_notes_in_frame(fig: Any) -> int:
    """Move every tagged note of ``fig`` that crosses its axes' frame, then keep each clear of the
    legend and of the other notes: a legend in a named corner moves off the notes first, then a
    moved note stands beside what it meets, else the LEGEND moves clear (inside its frame),
    else the note goes back where Origin put it (counted in ``fig._qz_notes_refused``). Returns
    how many notes and legends moved."""
    renderer = fig.canvas.get_renderer()
    pad = PAD_PT * fig.dpi / 72.0
    scale = 72.0 / fig.dpi
    moved = 0
    refused = 0
    for ax in fig.axes:
        frame = ax.get_window_extent(renderer)
        edge: Box = (float(frame.x0), 0.0, float(frame.width), float(frame.height))
        done: list[tuple[Any, tuple[float, float], float, Box]] = []  # note, xyann, size, box
        still: list[Box] = []  # the notes that stand where Origin put them
        resting: list[Any] = []  # the artists of ``still``
        firsts: dict[Any, tuple[Any, tuple[float, float]]] = {}
        copies: list[tuple[Any, Any, tuple[float, float]]] = []  # note, its first, first's start
        for note in ax.texts:
            if not getattr(note, "_qz_corner", False) or not note.get_visible():
                continue
            box = note.get_window_extent(renderer)
            if not all(math.isfinite(v) for v in (box.x0, box.x1, box.y0, box.y1)):
                continue
            size = float(note.get_fontsize())
            spot = (note.get_text(), size, round(float(box.x0), 1), round(float(box.y0), 1))
            if spot in firsts:  # the same note twice on one place stays one to see
                copies.append((note, *firsts[spot]))
                continue
            firsts[spot] = (note, note.xyann)
            fit = keep_in_frame(
                _top_down(box, frame), edge, size * 96.0 / 72.0, pad, least_pt(fig, MIN_PX)
            )
            if fit is None:
                still.append(_top_down(box, frame))
                resting.append(note)
                continue
            dx, dy, k = fit
            before = (tuple(note.xyann), size)
            if k < 1.0:
                note.set_fontsize(size * k)
            x0, y0 = note.xyann
            note.xyann = (x0 + dx * scale, y0 - dy * scale)  # y of the box is DOWN, the offset UP
            done.append((note, before[0], size, _top_down(note.get_window_extent(renderer), frame)))
        moved += _part_pulled(ax, renderer, frame, resting, still, done, pad)
        moved += _clear_cornered_legend(ax, renderer, frame, done, still, pad)
        legend = ax.get_legend()
        for i, (note, old_xy, old_size, mine) in enumerate(done):
            others = _others(done, still, i)
            legend_box: Box | None = None
            if legend is not None and legend.get_visible():
                legend_box = _top_down(legend.get_window_extent(renderer), frame)
            obstacles = others + ([legend_box] if legend_box else [])
            if not _settle_note(done, i, frame, obstacles, pad, scale):
                # rule 2: the legend moves clear of the note
                lg = settle_box(legend_box, edge, others + [mine], pad) if legend_box else None
                if lg is None or legend_box is None:  # rule 3: where Origin put it
                    note.xyann = old_xy
                    note.set_fontsize(old_size)
                    refused += 1
                    continue
                _stand_legend(ax, frame, lg, legend_box[3])
            moved += 1
        for note, first, start in copies:  # it goes where the first one went
            x0, y0 = note.xyann
            note.xyann = (x0 + first.xyann[0] - start[0], y0 + first.xyann[1] - start[1])
            note.set_fontsize(first.get_fontsize())
    fig._qz_notes_refused = refused
    return moved
