"""The last word on an exported page's axis numbers and titles, measured on the drawn figure.

The band rule (``figure_page_bands``) plans with an estimate of each band, so a number or title can
still land on the frame of the panel beside it. :func:`guard_page_labels` measures the finished
page. Numbers that reach a neighbour's frame move closer to their ticks, then only the ones that do
not fit are left off, then they are set at :data:`SMALL`, and only where fewer than two would stand
are all of them left off. The numbers that stay are an even step of the ticks, so they read as a
scale: a gap in the middle (left here or by the crowding rule before) thins the rest to match. An
axis title the band rule took away is tried again at the number size, on one line and on two. What
stays left out is named to the user (:func:`title_note`, :func:`number_notes`).

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.calc.figure_tick_crowd import is_numbers
from quantized.calc.figure_title_gap import min_labelpad_pt

__all__ = [
    "SMALL",
    "even_numbers",
    "even_step",
    "guard_page_labels",
    "number_notes",
    "title_note",
]

SMALL = 0.85  # the least a crowded axis' numbers are taken to, against their size
_CLOSE_PT = 1.0  # the pad of numbers moved up to their ticks
_TOUCH_PX = 0.5
_TITLE_CHARS = 40

Box = Any  # a matplotlib Bbox


def _meets(a: Box, b: Box, slack: float = _TOUCH_PX) -> bool:
    return bool(
        min(a.x1, b.x1) - max(a.x0, b.x0) > -slack and min(a.y1, b.y1) - max(a.y0, b.y0) > -slack
    )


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


def even_step(shown: Sequence[int]) -> list[int]:
    """The most of the tick positions ``shown`` (ascending) that form an even step from one end of
    them to the other (the wider of two equally long ones); all of them when they are one
    already."""
    if len(shown) < 3:
        return list(shown)
    have, low, high = set(shown), shown[0], shown[-1]
    best: range = range(low, high + 1, high - low)
    for step in range(1, high - low):
        for start in range(low, low + step):
            run = range(start, high + 1, step)
            wider = (len(run), run[-1] - run[0]) > (len(best), best[-1] - best[0])
            if wider and have.issuperset(run):
                best = run
    return list(best)


def _even(axis: Any) -> None:
    """Thin ``axis``' numbers (each side) to an even step of its ticks."""
    lo, hi = sorted(axis.get_view_interval())
    tol = (hi - lo) * 1e-6
    ticks = sorted(
        (t for t in axis.get_major_ticks() if lo - tol <= t.get_loc() <= hi + tol),
        key=lambda t: float(t.get_loc()),
    )
    for side in ("label1", "label2"):
        labels = [getattr(t, side) for t in ticks]
        shown = [i for i, t in enumerate(labels) if t.get_visible() and t.get_text().strip()]
        if not is_numbers([labels[i] for i in shown]):
            continue  # names are never dropped for the look of the step
        kept = set(even_step(shown))
        for i in shown:
            if i not in kept:
                labels[i].set_visible(False)


def _on(labels: Sequence[Any], frames: Sequence[Box], renderer: Any) -> list[Any]:
    out = []
    for label in labels:
        box = label.get_window_extent(renderer)
        if any(_meets(box, f) for f in frames):
            out.append(label)
    return out


def _fit_numbers(axis: Any, which: str, frames: Sequence[Box], renderer: Any) -> bool:
    """Get ``axis``' numbers off ``frames``; True when all of them had to be left off."""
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


def _shown(fig: Any, which: str, text: str) -> bool:
    """Whether some panel's ``which`` title reads ``text``: that quantity is on the page."""
    for ax in fig.axes:
        label = getattr(ax, f"{which}axis").label
        said = " ".join(str(label.get_text()).split())
        if ax.get_visible() and label.get_visible() and said == " ".join(text.split()):
            return True
    return False


def _wanted(axis: Any) -> str:
    """The title ``axis`` should show and does not, or ""."""
    label = axis.label
    text = str(label.get_text())
    if not text.strip():
        return str(getattr(axis, "_qz_title", ""))
    return "" if label.get_visible() else text


def _try_title(fig: Any, axis: Any, which: str, frames: Sequence[Box], renderer: Any) -> None:
    """Put a left-out title back at the number size, on one line or two, where it touches no
    frame and no text; else leave it out (and remember it)."""
    text = _wanted(axis)
    if not text or _shown(fig, which, text):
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


def even_numbers(fig: Any) -> None:
    """Even every panel's numbers again on a guarded page: the crowding rule at save time
    (``figure_tick_fit``) runs after the guard and can leave a hole in the middle of a scale."""
    held = getattr(fig, "qz_page_axes", None)
    if not held or not hasattr(fig, "qz_guard_numbers"):
        return
    panels = [ax for ax, inset in zip(*held, strict=True) if not inset and ax.axison]
    for ax in fig.axes:
        if any(ax.bbox.bounds == own.bbox.bounds for own in panels):  # the panel and its twins
            for axis in (ax.xaxis, ax.yaxis):
                if axis.get_visible():
                    _even(axis)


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
        twins = [o for o in fig.axes if o is not ax and o.bbox.bounds == ax.bbox.bounds]
        for target in (ax, *twins):
            for which, axis in (("x", target.xaxis), ("y", target.yaxis)):
                if not axis.get_visible():
                    continue
                frames = _beside(own, others, which)
                if _fit_numbers(axis, which, frames, renderer):
                    dropped.append((ax, which))
                _even(axis)
                label = axis.label
                if label.get_visible() and label.get_text().strip():
                    # a fitted title may stand against a frame: only over 1 px of overlap counts
                    if any(_meets(label.get_window_extent(renderer), f, -1.0) for f in frames):
                        axis._qz_title = label.get_text()
                        label.set_text("")
                _try_title(fig, axis, which, others, renderer)
    fig.qz_guard_numbers = dropped


def number_notes(fig: Any, axes: Sequence[Any], names: Sequence[str]) -> list[str]:
    """The axes whose numbers the guard left off, one sentence each."""
    return [
        f"Panel {names[i]}: the {which.upper()} axis numbers were left off, there was no room "
        "beside the panel. Move the panels apart or make them smaller to show them."
        for ax, which in getattr(fig, "qz_guard_numbers", ())
        for i, own in enumerate(axes[: len(names)])
        if own is ax
    ]


def title_note(fig: Any, axes: Sequence[Any], names: Sequence[str]) -> list[str]:
    """One line naming every axis title the finished page does not show, or nothing."""
    found: dict[tuple[str, str], list[str]] = {}
    for ax, name in zip(axes, names, strict=False):
        for which in ("y", "x"):
            text = " ".join(_wanted(getattr(ax, f"{which}axis")).split())
            if text and not _shown(fig, which, text):
                if len(text) > _TITLE_CHARS:
                    text = text[: _TITLE_CHARS - 1] + "…"
                found.setdefault((which, text), []).append(name)
    if not found:
        return []
    said = ", ".join(
        f'{which} title "{text}" (panel{"s" if len(at) > 1 else ""} {", ".join(at)})'
        for (which, text), at in found.items()
    )
    return [f"Left out at this size: {said}. A wider page shows it."]
