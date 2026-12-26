"""What a reader finds on a finished page (:func:`shown_on`), and whether another version of the
page still shows all of it (:meth:`Shown.keeps`).

Panels a user placed by hand may lie on each other: the later one hides what the earlier one prints
under it. So a text counts only where most of its letters can be seen. ``figure_page_plan`` asks
this before it changes the text of such a page.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from quantized.calc.figure_page_judge import PageText, page_texts
from quantized.calc.figure_reduction import reduction
from quantized.calc.figure_text_ink import Box, Ink

__all__ = ["Shown", "shown_on"]

_FRAME_PX = 0.75  # px of the written page two frames may differ by: rounding


def _box(b: Any) -> Box:
    return (float(b.x0), float(b.y0), float(b.x1), float(b.y1))


@dataclass(frozen=True)
class Shown:
    frames: tuple[Box, ...]  # in px of the written page
    names: Counter[tuple[int, str, str]]  # titles, legend entries, letters, notes: (panel, axis, _)
    numbers: Counter[tuple[int, str]]  # how many each axis (panel, axis) prints
    touching: int  # pairs of texts that lie on each other, and texts under their panel's legend
    cut: int = 0  # texts the page's edge cuts
    clashing: frozenset[frozenset[int]] = frozenset()  # panels with texts on each other
    covered: frozenset[frozenset[int]] = frozenset()  # panels of which one hides text of the other

    def keeps(self, other: Shown) -> bool:
        """Whether this page shows what ``other`` shows, in the same frames, with no more texts on
        each other."""
        moved = any(
            abs(a - b) > _FRAME_PX
            for mine, its in zip(self.frames, other.frames, strict=True)
            for a, b in zip(mine, its, strict=True)
        )
        fewer = any(self.numbers[axis] < n for axis, n in other.numbers.items())
        lost = other.names - self.names
        whole = {(i, axis): text for i, axis, text in self.names if axis}
        gone = [
            name for name in lost if not name[1] or not whole.get(name[:2], "").startswith(name[2])
        ]  # a title shown in full where only a part of it stood is not lost
        return not (moved or fewer or gone) and self.touching <= other.touching


def _hidden_by(ink: Ink, t: PageText, panels: Sequence[Any], frames: Sequence[Box]) -> int | None:
    """The panel painted later that covers most of the letters of ``t``, or None."""
    if t.owner < 0:
        return None
    for i, (ax, frame) in enumerate(zip(panels, frames, strict=True)):
        over = ax.patch.get_visible() and ax.get_zorder() > panels[t.owner].get_zorder()
        if i != t.owner and over and ink.on(t.art, t.box, frame):
            if 2 * ink.within(t.art, t.box, frame) > int(ink.of(t.art, t.box)[2].sum()):
                return i
    return None


def shown_on(fig: Any, drawn: bool = False) -> Shown:
    """What stands on ``fig``, as it is written: a legend or a title may still find its place as
    the page is drawn, so it is drawn first, unless it has just been (``drawn``)."""
    if not drawn:
        fig.canvas.draw()
    renderer = fig.canvas.get_renderer()
    panels, k, ink = fig.qz_page_axes[0], reduction(fig), Ink(fig)
    frames = [_box(ax.get_window_extent(renderer)) for ax in panels]
    every = page_texts(fig, renderer)
    on_page = [t for t in every if not ink.off_page(t.art, t.box)]
    under = [_hidden_by(ink, t, panels, frames) for t in on_page]
    texts = [t for t, over in zip(on_page, under, strict=True) if over is None]
    clashes = [
        frozenset((a.owner, b.owner))
        for n, a in enumerate(texts)
        for b in texts[n + 1 :]
        if not (a.kind == b.kind == "legend" and a.owner == b.owner)
        and ink.touch(a.art, a.box, b.art, b.box)
    ]
    touching = len(clashes)
    for i, ax in enumerate(panels):
        legend = ax.get_legend()
        if legend is not None and legend.get_visible():
            area = _box(legend.get_window_extent(renderer))
            touching += sum(
                t.owner == i and t.kind != "legend" and ink.on(t.art, t.box, area) for t in texts
            )
    fig.qz_shown = Shown(
        tuple((x0 * k, y0 * k, x1 * k, y1 * k) for x0, y0, x1, y1 in frames),
        Counter(
            (t.owner, t.axis if t.kind == "title" else "", " ".join(t.text.split()).rstrip("…"))
            for t in texts
            if t.kind != "number"
        ),
        Counter((t.owner, t.axis) for t in texts if t.kind == "number"),
        touching,
        len(every) - len(on_page),
        frozenset(p for p in clashes if len(p) == 2 and -1 not in p),
        frozenset(
            frozenset((t.owner, over))
            for t, over in zip(on_page, under, strict=True)
            if over is not None
        ),
    )
    return fig.qz_shown  # type: ignore[no-any-return]
