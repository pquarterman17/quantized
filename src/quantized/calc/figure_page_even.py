"""An axis of an exported page still reads as a scale after a crowded number was left off
(:func:`even_axis`): 0, 1, 1.5, 2 has a hole that looks like a mistake.

A number is often missing for a pixel of rounding, or because its tick stood for another value when
the crowding rule (``figure_tick_crowd``) hid it. So the missing ones are brought back where they
stand clear of every other text and no nearer to the next number than the others stand. Only where
that fails are the numbers thinned to an even step, and never at a loss: thinning takes no number
that stands clear, no more of them than the crowding took, never the zero, and none that was typed
for its tick. Else the axis stays as the crowding left it.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.calc.axis_typed_overlay import is_typed
from quantized.calc.figure_page_frames import same_frame
from quantized.calc.figure_page_judge import page_texts
from quantized.calc.figure_reduction import reduction
from quantized.calc.figure_text_ink import Ink
from quantized.calc.figure_tick_crowd import is_numbers

__all__ = ["even_axis", "even_numbers", "even_step", "touched"]

# the least room between the boxes of two numbers, in font sizes: side by side, and stacked, where
# the box is half as tall again as its digits
_APART_EM = (0.2, -0.35)
_FEW = 3  # on a page drawn smaller an axis with fewer numbers takes back all that stand clear
_BY_EVENING = "_qz_evened"  # a number this module left off: not one the crowding took


def even_step(shown: Sequence[int], keep: int | None = None) -> list[int]:
    """The most of the tick positions ``shown`` (ascending) that form an even step from one end of
    them to the other (the wider of two equally long ones), with ``keep`` among them; all of them
    when they are one already."""
    if len(shown) < 3:
        return list(shown)
    have, low, high = set(shown), shown[0], shown[-1]
    best: Sequence[int] = ()
    for step in range(1, high - low + 1):
        for start in range(low, low + step):
            run = range(start, high + 1, step)
            if keep is not None and keep not in run:
                continue
            wider = not best or (len(run), run[-1] - run[0]) > (len(best), best[-1] - best[0])
            if wider and have.issuperset(run):
                best = run
    return list(best)


def _shown(label: Any) -> bool:
    return bool(label.get_visible() and label.get_text().strip())


def _gaps(labels: Sequence[Any], along: int) -> list[float]:
    """The room between the boxes of each two neighbours of ``labels``, in px."""
    if len(labels) < 2:
        return []
    renderer = labels[0].figure.canvas.get_renderer()
    boxes = [t.get_window_extent(renderer) for t in labels]
    return [
        float(max(b.min[along] - a.max[along], a.min[along] - b.max[along]))
        for a, b in zip(boxes, boxes[1:], strict=False)
    ]


def _least_gap(axis: Any, labels: Sequence[Any]) -> float:
    em = float(labels[0].get_fontsize()) * float(axis.figure.dpi) / 72.0
    return _APART_EM[0 if axis.axis_name == "x" else 1] * em


def _bring_back(axis: Any, labels: Sequence[Any], holes: Sequence[int]) -> list[int]:
    """Show the numbers ``holes`` that stand clear of every text and of the other panels' frames;
    returns the ones that do."""
    fig = axis.figure
    renderer = fig.canvas.get_renderer()
    along = 0 if axis.axis_name == "x" else 1
    own = {id(t) for t in labels}
    gap = min([_least_gap(axis, labels), *_gaps([t for t in labels if _shown(t)], along)]) - 1.0
    others = [(t.art, t.box) for t in page_texts(fig, renderer) if id(t.art) not in own]
    frame = axis.axes.get_window_extent(renderer)
    beside = [
        tuple(b.extents)
        for ax in fig.qz_page_axes[0]
        if ax.axison and not (b := ax.get_window_extent(renderer)).padded(-2.0).overlaps(frame)
    ]
    ink = Ink(fig)
    back = []
    for i in holes:
        label = labels[i]
        label.set_visible(True)
        e = label.get_window_extent(renderer)
        box = (float(e.x0), float(e.y0), float(e.x1), float(e.y1))
        near = [t.get_window_extent(renderer) for t in labels if t is not label and _shown(t)]
        clear = (
            all(max(n.min[along] - e.max[along], e.min[along] - n.max[along]) >= gap for n in near)
            and not any(ink.on(label, box, f) for f in beside)
            and not any(
                min(e.x1, b[2]) > max(e.x0, b[0]) and min(e.y1, b[3]) > max(e.y0, b[1])
                for _, b in others
            )
        )
        if clear and not ink.off_page(label, box):
            back.append(i)
        else:
            label.set_visible(False)
    return back


def even_axis(axis: Any) -> None:
    """Close the holes in ``axis``' numbers (each side), or thin the rest to match (module
    docstring)."""
    axis.get_majorticklabels()  # the formatter writes the texts without a draw
    lo, hi = sorted(axis.get_view_interval())
    tol = (hi - lo) * 1e-6
    ticks = sorted(
        (t for t in axis.get_major_ticks() if lo - tol <= t.get_loc() <= hi + tol),
        key=lambda t: float(t.get_loc()),
    )
    zero = next((i for i, t in enumerate(ticks) if abs(float(t.get_loc())) <= tol), None)
    typed = {i for i, t in enumerate(ticks) if is_typed(axis, float(t.get_loc()))}
    for side in ("label1", "label2"):
        labels = [getattr(t, side) for t in ticks]
        shown = [i for i, t in enumerate(labels) if _shown(t)]
        if not is_numbers([labels[i] for i in shown]):
            continue  # names are never dropped for the look of the step
        few = 0 < len(shown) < _FEW and reduction(axis.figure) < 1.0
        if few or len(even_step(shown)) < len(shown):
            shown = _closed(axis, labels, shown, zero, bool(typed))
        _parted(axis, labels, shown, zero, typed)


def touched(axis: Any, label: Any) -> bool:
    """Whether another text of the page lies on ``label``."""
    renderer, ink = axis.figure.canvas.get_renderer(), Ink(axis.figure)
    texts = page_texts(axis.figure, renderer)
    own = next((t for t in texts if t.art is label), None)
    return own is not None and any(
        ink.touch(label, own.box, t.art, t.box) for t in texts if t.art is not label
    )


def _closed(
    axis: Any, labels: Sequence[Any], shown: list[int], zero: int | None, typed: bool
) -> list[int]:
    """``shown`` made an even step, or as it was; the labels follow."""
    few = len(shown) < _FEW  # then the ends as well
    holes = [
        i
        for i in (range(len(labels)) if few else range(shown[0], shown[-1]))
        if not labels[i].get_visible()
        and labels[i].get_text().strip()
        and not getattr(labels[i], _BY_EVENING, False)
    ]
    back = _bring_back(axis, labels, holes) if holes else []
    now = sorted([*shown, *back])
    kept = even_step(now, zero if zero in now else None)
    taken = [i for i in shown if i not in kept]
    if taken and (typed or len(taken) > len(holes) - len(back)):
        kept = shown  # it would cost more than the hole did
    elif not all(touched(axis, labels[i]) for i in taken):
        kept = shown  # a number that can be read stays, whatever the look of the step
    for i in now:
        if i not in kept:
            labels[i].set_visible(False)
            setattr(labels[i], _BY_EVENING, i in shown)
    return kept


def _parted(
    axis: Any, labels: Sequence[Any], shown: list[int], zero: int | None, typed: set[int]
) -> None:
    """A short axis whose own numbers lie on each other: every second one, then every fourth. With
    ``typed`` ones among them, first the automatic ones that lie on those."""
    if len(shown) < 2:
        return
    along = 0 if axis.axis_name == "x" else 1
    least = min(_least_gap(axis, labels), 0.0)
    kept = [
        i
        for i in shown
        if i in typed
        or all(min(_gaps([labels[i], labels[j]], along)) >= least for j in shown if j in typed)
    ]
    while len(kept) > 1 and min(_gaps([labels[i] for i in kept], along)) < least:
        kept = kept[kept.index(zero) % 2 if zero in kept else 0 :: 2]
    for i in shown:
        if i not in kept:
            labels[i].set_visible(False)
            setattr(labels[i], _BY_EVENING, True)


def even_numbers(fig: Any) -> None:
    """Even every panel's numbers again as a guarded page is saved: the crowding rule of
    ``figure_tick_fit``, an inset's own thinning and ticks that only the final size brings can each
    leave a hole in the middle of a scale."""
    held = getattr(fig, "qz_page_axes", None)
    if not held or not hasattr(fig, "qz_guard_numbers"):
        return
    panels = [ax for ax in held[0] if ax.axison]  # insets too
    for ax in fig.axes:
        if any(same_frame(ax, own) for own in panels):  # the panel and its twins
            for axis in (ax.xaxis, ax.yaxis):
                if axis.get_visible():
                    even_axis(axis)
