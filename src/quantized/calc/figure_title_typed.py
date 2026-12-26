"""The fit of a plot title that holds the user's own line breaks.

No typed line is ever dropped. The title gets smaller until all of its lines (a long one broken
at its spaces) are within a third of the page height and within the title's width. Only at
:data:`MIN_TYPED_PT` may a line be cut, with an ellipsis on that line. A line with math (``$``)
is never broken or cut: the title goes on shrinking until it fits. Pure layer.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from matplotlib.figure import Figure
from matplotlib.text import Text

from quantized.calc.figure_title_wrap import cut_end, wrap_title

__all__ = ["MIN_MATH_PT", "MIN_TYPED_PT", "PAGE_SHARE", "fit_typed", "size_typed_titles"]

PAGE_SHARE = 1 / 3  # the most of the page height a typed title takes
PLOT_SHARE = 0.85  # the share of the page width a plot has, before it is laid out
MIN_TYPED_PT = 6.0  # below this a line is cut rather than shrunk
MIN_MATH_PT = 2.0  # a math line cannot be cut, so it may shrink past that
STEP = 0.92


def _sizes(size0: float, least: float) -> list[float]:
    out = [size0]
    while out[-1] * STEP > least:
        out.append(out[-1] * STEP)
    if out[-1] > least:
        out.append(least)
    return out


def _cut(line: str, room: float, measure: Callable[[str], float]) -> str:
    if "$" in line or measure(line) <= room:
        return line
    keep = len(line) - 1
    while keep > 1 and measure(cut_end(line, keep)) > room:
        keep -= 1
    return cut_end(line, keep)


def fit_typed(
    fig: Figure,
    rend: Any,
    lab: Text,
    room: float,
    measure_at: Callable[[float], Callable[[str], float]],
    trial: Callable[[str, float], bool],
) -> bool:
    """Fit ``lab``; True when it was changed. ``measure_at(pt)`` measures one line at that size,
    ``trial(text, pt)`` draws the title (giving it room) and says whether it collides with
    nothing."""
    text0, size0 = lab.get_text(), float(lab.get_fontsize())
    typed = str(getattr(lab, "_qz_typed", text0)).splitlines()
    high = fig.bbox.height * PAGE_SHARE

    def within() -> bool:
        box = lab.get_window_extent(rend)
        return bool(box.width <= room + 0.5 and box.height <= high + 0.5)

    def wrapped(size: float) -> str:
        measure = measure_at(size)
        return "\n".join(wrap_title(line, room, measure) for line in typed)

    lab.set_fontsize(size0)
    fig.canvas.draw()
    if within() and trial(text0, size0):
        return False
    least = min(MIN_TYPED_PT, size0)
    fits: tuple[str, float] | None = None  # the largest that fits but touches something
    for size in _sizes(size0, least):
        text = wrapped(size)
        lab.set_text(text)
        lab.set_fontsize(size)
        fig.canvas.draw()
        if not within():
            continue
        if trial(text, size):
            return True
        fits = fits or (text, size)
    if fits is None:  # even the smallest is too wide or too tall: cut, or shrink the math
        measure = measure_at(least)
        text = "\n".join(_cut(line, room, measure) for line in wrapped(least).split("\n"))
        fits = text, least
        if "$" in text:
            for size in _sizes(least, min(MIN_MATH_PT, least)):
                lab.set_text(text)
                lab.set_fontsize(size)
                fig.canvas.draw()
                fits = text, size
                if lab.get_window_extent(rend).width <= room + 0.5:
                    break
    trial(*fits)
    return True


def size_typed_titles(fig: Figure) -> None:
    """Before the layout: make a tall typed title small enough, so the layout reserves only what
    it takes (``tight_layout`` cannot solve for a title as tall as the page). The typed lines are
    kept on the artist, so the later fit breaks them again from the originals."""
    for ax in fig.axes:
        lab = ax.title
        if ax.name == "3d" or "\n" not in lab.get_text():
            continue
        fig.canvas.draw()
        rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
        lab._qz_typed = lab.get_text()  # type: ignore[attr-defined]

        def measure_at(size: float, lab: Text = lab, rend: Any = rend) -> Callable[[str], float]:
            lab.set_fontsize(size)
            props = lab.get_fontproperties()
            return lambda s: float(rend.get_text_width_height_descent(s, props, False)[0])

        def place(text: str, size: float, lab: Text = lab) -> bool:
            lab.set_text(text)
            lab.set_fontsize(size)
            return True

        fit_typed(fig, rend, lab, fig.bbox.width * PLOT_SHARE, measure_at, place)
