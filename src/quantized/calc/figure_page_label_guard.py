"""The last word on an exported page's axis numbers and titles, measured on the drawn figure.

The band rule (``figure_page_bands``) plans with an estimate of each band, so a number or title can
still land on the frame of the panel beside it. :func:`guard_page_labels` measures the finished
page. Numbers that reach a neighbour's frame move closer to their ticks, then only the ones that do
not fit are left off, then they are set at :data:`SMALL`, and only where fewer than two would stand
are all of them left off. A gap this leaves in the middle of a scale is closed where that costs
nothing (``figure_page_even``). An axis title the band rule took away is tried again at the number
size, on one line and on two. What stays left out is named to the user (:func:`title_note`,
:func:`number_notes`).

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.calc.figure_page_even import even_axis, touched
from quantized.calc.figure_page_frames import same_frame
from quantized.calc.figure_page_labels import clear_labels_of_titles
from quantized.calc.figure_page_left_out import title_shown, title_wanted
from quantized.calc.figure_page_note_clear import move_notes_clear
from quantized.calc.figure_reduction import reduction
from quantized.calc.figure_tick_crowd import is_numbers
from quantized.calc.figure_title_gap import min_labelpad_pt

__all__ = ["SMALL", "guard_page_labels"]

SMALL = 0.85  # the least a crowded axis' numbers are taken to, against their size
_CLOSE_PT = 1.0  # the pad of numbers moved up to their ticks
_TOUCH_PX = 0.5

Box = Any  # a matplotlib Bbox


def _meets(a: Box, b: Box, slack: float = _TOUCH_PX) -> bool:
    return bool(
        min(a.x1, b.x1) - max(a.x0, b.x0) > -slack and min(a.y1, b.y1) - max(a.y0, b.y0) > -slack
    )


def _holds(a: Box, b: Box) -> bool:
    """Whether frame ``b`` lies in ``a`` (an inset, or a panel on the same rectangle)."""
    return bool(a.x0 <= b.x0 + 2 and a.y0 <= b.y0 + 2 and a.x1 >= b.x1 - 2 and a.y1 >= b.y1 - 2)


def _beside(own: Box, others: Sequence[Box], which: str) -> list[Box]:
    """The frames an ``which`` axis' text must stay off: for a Y axis those left or right of the
    panel (its end numbers may straddle a panel above or below), for an X axis those above or
    below."""
    if which == "y":
        return [o for o in others if o.x1 <= own.x0 + 1 or o.x0 >= own.x1 - 1]
    return [o for o in others if o.y1 <= own.y0 + 1 or o.y0 >= own.y1 - 1]


def _numbers(axis: Any) -> list[Any]:
    lo, hi = sorted(axis.get_view_interval())
    tol = (hi - lo) * 1e-6
    return [
        label
        for tick in axis.get_major_ticks()
        if lo - tol <= tick.get_loc() <= hi + tol
        for label in (tick.label1, tick.label2)
        if label.get_visible() and label.get_text().strip()
    ]


def _on(labels: Sequence[Any], frames: Sequence[Box], renderer: Any) -> list[Any]:
    out = []
    for label in labels:
        box = label.get_window_extent(renderer)
        if any(_meets(box, f) for f in frames):
            out.append(label)
    return out


def _fit_numbers(
    axis: Any, which: str, frames: Sequence[Box], renderer: Any, keep: bool = False
) -> bool:
    """Get ``axis``' numbers off ``frames``; True when all of them had to be left off. With
    ``keep`` they are never all left off: where fewer than two would stand, nothing changes."""
    labels = _numbers(axis)
    if not _on(labels, frames, renderer):
        return False
    ticks = axis.get_major_ticks()
    pad, size = float(ticks[0].get_pad()), float(labels[0].get_fontsize())
    for smaller in (1.0, SMALL):
        axis.set_tick_params(which="major", pad=min(pad, _CLOSE_PT), labelsize=size * smaller)
        labels = _numbers(axis)
        bad = _on(labels, frames, renderer)
        if len(labels) - len(bad) >= min(2, len(labels)):
            for label in bad:
                label.set_visible(False)
            return False
    axis.set_tick_params(which="major", pad=pad, labelsize=size)
    if keep:
        return False
    axis.set_tick_params(which="major", **{"labelbottom" if which == "x" else "labelleft": False})
    return True


def _two_lines(text: str) -> str | None:
    spaces = [i for i, c in enumerate(text) if c == " "]
    if "\n" in text or not spaces:
        return None
    cut = min(spaces, key=lambda i: abs(i - len(text) / 2))
    return f"{text[:cut]}\n{text[cut + 1 :]}"


def _other_texts(fig: Any, but: Any, renderer: Any) -> list[Box]:
    texts = list(fig.texts)
    for ax in fig.axes:
        if ax.get_visible() and ax.axison:
            for axis in (ax.xaxis, ax.yaxis):
                if axis.get_visible():
                    texts += [*_numbers(axis), axis.label]
        texts += ax.texts
    return [
        t.get_window_extent(renderer)
        for t in texts
        if t is not but and t.get_visible() and t.get_text().strip()
    ]


def _try_title(
    fig: Any, axis: Any, which: str, frames: Sequence[Box], renderer: Any, again: bool = False
) -> None:
    """Put a left-out title back at the number size, on one line or two, where it touches no
    frame and no text; else leave it out (and remember it). ``again``: also one that the page shows
    beside another panel."""
    text = title_wanted(axis)
    if not text or (title_shown(fig, which, text) and not again):
        return
    label = axis.label
    ticks = axis.get_ticklabels()
    if ticks:
        label.set_fontsize(float(ticks[0].get_fontsize()))
    axis.labelpad = min_labelpad_pt(axis)
    for candidate in (text, _two_lines(text)):
        if candidate is None:
            continue
        label.set_text(candidate)
        label.set_visible(True)
        box = label.get_window_extent(renderer)
        if (
            not any(_meets(box, f, 0.0) for f in frames)
            and not any(_meets(box, t, -_TOUCH_PX) for t in _other_texts(fig, label, renderer))
            and box.x0 >= 0
            and box.y0 >= 0
            and box.x1 <= fig.bbox.x1
            and box.y1 <= fig.bbox.y1
        ):
            return
    label.set_text("")
    axis._qz_title = text


def _name_for_number(fig: Any, axis: Any, which: str, frames: Sequence[Box], renderer: Any) -> bool:
    """An axis left with one number says neither its scale nor its name: the title takes the place
    of the number, where it can stand then. True when it does."""
    labels = _numbers(axis)
    if len(labels) > 1 or not title_wanted(axis):
        return False
    for label in labels:
        label.set_visible(False)
    _try_title(fig, axis, which, frames, renderer, again=True)
    if axis.label.get_visible() and axis.label.get_text().strip():
        return True
    for label in labels:
        label.set_visible(True)
    return False


def guard_page_labels(fig: Any) -> None:
    """Keep every panel's numbers and titles off the frames of the panels beside it."""
    held = getattr(fig, "qz_page_axes", None)
    if not held:
        return
    fig.canvas.draw()
    renderer = fig.canvas.get_renderer()
    panels = [ax for ax, inset in zip(*held, strict=True) if not inset and ax.axison]
    boxes = [ax.get_window_extent(renderer) for ax in panels]
    dropped: list[tuple[Any, str]] = []
    for ax, own in zip(panels, boxes, strict=True):
        # a panel over this one (a twin, a panel on the same rectangle) is no neighbour
        others = [b for b in boxes if not _meets(own, b, -2.0)]
        # but where a user has laid it over one, its title is not put back on that one's plot
        by_hand = getattr(fig, "qz_by_hand", False)
        lapped = [b for b in boxes if by_hand and _meets(own, b, -2.0) and not _holds(b, own)]
        twins = [o for o in fig.axes if o is not ax and same_frame(o, ax)]
        for target in (ax, *twins):
            for which, axis in (("x", target.xaxis), ("y", target.yaxis)):
                if not axis.get_visible():
                    continue
                frames = _beside(own, others, which)
                if _fit_numbers(axis, which, frames, renderer):
                    dropped.append((ax, which))
                even_axis(axis)
                label = axis.label
                if label.get_visible() and label.get_text().strip():
                    # a fitted title may stand against a frame: only over 1 px of overlap counts
                    if any(_meets(label.get_window_extent(renderer), f, -1.0) for f in frames):
                        axis._qz_title = label.get_text()
                        label.set_text("")
                _try_title(fig, axis, which, [*others, *lapped], renderer)
                if by_hand and _name_for_number(fig, axis, which, [*others, *lapped], renderer):
                    dropped.append((ax, which))
    _clear_of_text(fig, boxes, panels, dropped, renderer)
    fig.qz_guard_numbers = dropped


def _clear_of_text(
    fig: Any,
    frames: Sequence[Box],
    panels: Sequence[Any],
    dropped: list[tuple[Any, str]],
    renderer: Any,
) -> None:
    """On a page where the band rule saved numbers by shrinking a title (``_qz_saved``), numbers
    stand where none stood before: a page note on a number or title moves where it can, else the
    numbers under it give (all of them only on a saved axis) and a title under it, or under
    another panel's number, is left out. Names are never dropped, and a page where nothing was
    saved keeps its notes as they were. On a page drawn smaller no title
    gives, and no axis all of its numbers."""
    axes = [
        (ax, which, axis)
        for ax in fig.qz_page_axes[0]  # insets too
        if ax.axison
        for target in fig.axes
        if same_frame(target, ax)
        for which, axis in (("x", target.xaxis), ("y", target.yaxis))
        if axis.get_visible()
    ]

    def shown(label: Any) -> bool:
        return bool(label.get_visible() and label.get_text().strip())

    reduced = reduction(fig) < 1.0  # its text stands nearer to its anchor than it was placed for
    any_saved = any(getattr(axis, "_qz_saved", False) for _, _, axis in axes)
    if not reduced and not any_saved:
        return
    fig.canvas.draw()
    clear_labels_of_titles(fig, again=True)  # again: titles and numbers have moved

    def numbers_of(axis: Any) -> list[Any]:
        labels = _numbers(axis)
        return labels if labels and is_numbers(labels) else []

    texts = [
        t.get_window_extent(renderer)
        for _, _, axis in axes
        for t in (*(_numbers(axis) if reduced else numbers_of(axis)), axis.label)
        if shown(t)
    ]
    stuck = move_notes_clear(fig, texts, frames, renderer) if texts else []
    if not reduced and not any_saved:
        return
    for ax, which, axis in axes:
        if stuck and numbers_of(axis):
            # else they were always there: keep some
            saved = not reduced and getattr(axis, "_qz_saved", False)
            before = _numbers(axis)
            if _fit_numbers(axis, which, stuck, renderer, keep=not saved):
                dropped.append((ax, which))
            elif reduced:  # only the boxes met: a number whose letters stand clear stays
                for label in (t for t in before if not t.get_visible()):
                    label.set_visible(True)
                    label.set_visible(not touched(axis, label))
            even_axis(axis)
    if reduced:
        return
    fig.canvas.draw()  # a title follows the numbers that are left
    for ax, which, axis in axes:
        label = axis.label
        if not shown(label):
            continue
        box = label.get_window_extent(renderer).padded(-2.0 * _TOUCH_PX)
        near = [
            t.get_window_extent(renderer)
            for _, _, other in axes
            if other is not axis
            for t in numbers_of(other)
        ]
        lying = [b.padded(-3.0) for b in stuck]  # a title gives to a note that is really on it
        if any(_meets(box, b) for b in (*near, *lying)):
            axis._qz_title = label.get_text()
            label.set_text("")
            others = [b for p, b in zip(panels, frames, strict=True) if p is not ax]
            _try_title(fig, axis, which, others, renderer)
