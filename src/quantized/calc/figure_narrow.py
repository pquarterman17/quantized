"""The narrow-figure rule of the radar and Smith exports (a figure under 5 in wide).

The chart gets its room FIRST: its rim is at least 55 % of the figure's width. To get there, in
this order: every text of the figure (names, rim labels, ticks, caption, legend) shrinks together,
down to 6 pt; long names wrap; the inner numbers are thinned (they never overlap); then, when no
figure height was asked for, the figure grows in height. A height the user typed wins: the figure
keeps it and the legend names are cut with an ellipsis (a response note says so). A wide figure
draws exactly as before (one pass, no checks).

Each renderer gives ``fit_narrow`` a ``draw(size, fit)`` that builds the whole figure and answers
(figure, rim diameter as a fraction of the width, whether two labels overlap).

Pure layer: figure in, figure out.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable
from dataclasses import dataclass
from typing import Any

from quantized.calc.figure_warnings import note_figure_warning

NARROW_IN = 5.0  # a figure narrower than this is a journal column
MIN_PT = 6.0
MIN_DIAMETER = 0.55  # of the figure's width
SCALES = (1.0, 0.85, 0.72, 0.62, 0.0)  # 0.0 = every text at the 6 pt floor
GROW = (1.0, 1.2, 1.45, 1.75, 2.1)  # the figure's height, times the default
MAX_HEIGHT_PER_WIDTH = 1.7  # a grown figure is never taller than this times its width
LEGEND_CHARS = (40, 28, 20, 14)  # the legend names cut to this many characters (typed height only)


@dataclass(frozen=True)
class Fit:
    """How the texts of one candidate figure are sized and thinned."""

    scale: float = 1.0
    thin: bool = False
    wrap: int | None = None
    legend_chars: int | None = None
    legend_max_h: float = 0.4

    def pt(self, base: float) -> float:
        """``base`` pt scaled, never under 6 pt (and never over ``base``)."""
        return base if self.scale >= 1.0 else max(MIN_PT, min(base, base * self.scale))

    def size(self, base: float) -> float | None:
        """The font size to pass for a text that has none of its own (None = matplotlib's)."""
        return None if self.scale >= 1.0 else self.pt(base)


DEFAULT = Fit()

Draw = Callable[[tuple[float, float], Fit], tuple[Any, float, bool]]


def overlapping(fig: Any, texts: Iterable[Any]) -> bool:
    """Do any two of the visible, non-empty ``texts`` overlap on the drawn figure?"""
    fig.canvas.draw()
    renderer = fig.canvas.get_renderer()
    boxes = [t.get_window_extent(renderer) for t in texts if t.get_text() and t.get_visible()]
    for i, a in enumerate(boxes):
        for b in boxes[i + 1 :]:
            if a.x0 < b.x1 - 0.5 and b.x0 < a.x1 - 0.5 and a.y0 < b.y1 - 0.5 and b.y0 < a.y1 - 0.5:
                return True
    return False


def fit_narrow(
    draw: Draw, *, width_in: float, height_in: float | None, default_height_in: float
) -> Any:
    """The figure for ``width_in``: ``draw`` once when wide, the search above when narrow."""
    if width_in >= NARROW_IN:
        return draw((width_in, height_in or default_height_in), DEFAULT)[0]
    typed = height_in is not None
    base_h = float(height_in or default_height_in)
    heights = (
        [base_h]
        if typed
        else sorted({min(base_h * g, width_in * MAX_HEIGHT_PER_WIDTH) for g in GROW})
    )
    heights = [max(h, base_h) for h in heights]
    candidates: list[Fit] = []
    for scale in SCALES:
        for thin in (False, True):
            candidates.append(Fit(scale=scale or 1e-9, thin=thin, wrap=14 if scale < 1.0 else None))
    best: tuple[tuple[bool, float], Any, Fit] | None = None
    for h in heights:
        for fit in candidates:
            fig, diameter, overlap = draw((width_in, h), fit)
            if diameter >= MIN_DIAMETER and not overlap:
                return fig
            score = (not overlap, diameter)
            if best is None or score > best[0]:
                best = (score, fig, fit)
    if typed:  # the height is the user's: cut the legend names, say so
        floor = Fit(scale=1e-9, thin=True, wrap=14, legend_max_h=0.25)
        for chars in LEGEND_CHARS:
            fit = Fit(**{**floor.__dict__, "legend_chars": chars})
            fig, diameter, overlap = draw((width_in, base_h), fit)
            score = (not overlap, diameter)
            if best is None or score > best[0]:
                best = (score, fig, fit)
            if diameter >= MIN_DIAMETER and not overlap:
                note_figure_warning(
                    f"legend names shortened to {chars} characters to fit the figure"
                )
                return fig
    assert best is not None
    if best[2].legend_chars:
        note_figure_warning(f"legend names shortened to {best[2].legend_chars} characters")
    return best[1]
