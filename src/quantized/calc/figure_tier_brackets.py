"""Group brackets under a two-tier category axis (plan item 53, S24).

Each outer level of a nested axis gets one bracket spanning its run of slots, the level's name
under it, instead of the thin separators between runs. Where a bracket starts and ends is ONE rule
with the canvas (``lib/tierBrackets.ts``), pinned by ``tests/fixtures/wire/tier_brackets.json``.
The line is drawn in points below the axes so it never depends on the data scale.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any

from matplotlib.lines import Line2D
from matplotlib.markers import TICKUP, MarkerStyle
from matplotlib.transforms import ScaledTranslation, blended_transform_factory

from quantized.calc.figure_label_fit import wrap_to_width

__all__ = [
    "BRACKET_INSET",
    "bracket_name_lines",
    "bracket_name_width",
    "draw_tier_brackets",
    "tier_bracket_spans",
]

#: Fraction of a run's width each end is pulled in (``lib/tierBrackets.BRACKET_INSET``).
BRACKET_INSET = 0.08
_TIP_POINTS = 4.0
_COLOUR = "0.45"
_WIDTH = 0.8


def tier_bracket_spans(
    centers: Sequence[float], runs: Sequence[tuple[int, int]], pitch: float,
) -> list[tuple[float, float]]:
    """Where each run's bracket starts and ends, in the unit of ``centers`` (slot centres)."""
    n = len(centers)
    lead = centers[1] - centers[0] if n > 1 else pitch
    trail = centers[n - 1] - centers[n - 2] if n > 1 else pitch
    spans: list[tuple[float, float]] = []
    for first, last in runs:
        lo = (centers[first - 1] + centers[first]) / 2 if first > 0 else centers[first] - lead / 2
        hi = (centers[last] + centers[last + 1]) / 2 if last < n - 1 else centers[last] + trail / 2
        inset = (hi - lo) * BRACKET_INSET
        spans.append((lo + inset, hi - inset))
    return spans


def bracket_name_width(slots: int, pitch: float) -> float:
    """The width a name may take under its bracket: the run's slots less the insets."""
    return slots * pitch * (1 - 2 * BRACKET_INSET)


def bracket_name_lines(
    text: str,
    width: float,
    measure: Callable[[str], float],
    cut: Callable[[str, float], str],
    max_lines: int = 3,
) -> list[str]:
    """A level's name as lines no wider than ``width`` under its bracket (at most ``max_lines``):
    broken at word breaks, or, when a single word is wider or more lines are needed, the whole name
    on one line cut with an ellipsis by ``cut``. Twin of ``lib/tierBrackets.bracketNameLines``."""
    if measure(text) <= width:
        return [text]
    return wrap_to_width(text, measure, width, max_lines) or [cut(text, width)]


def draw_tier_brackets(
    ax: Any, ticks: Sequence[float], runs: Sequence[tuple[str, int, int]], depth: float,
) -> None:
    """One bracket per run, ``depth`` points under the axes, its tips turned up."""
    spans = tier_bracket_spans(list(ticks), [(first, last) for _, first, last in runs], 1.0)
    where = blended_transform_factory(ax.transData, ax.transAxes) + ScaledTranslation(
        0, -depth / 72.0, ax.figure.dpi_scale_trans,
    )
    for lo, hi in spans:
        ax.add_artist(Line2D(
            [lo, hi], [0, 0], transform=where, color=_COLOUR, linewidth=_WIDTH, clip_on=False,
            marker=MarkerStyle(TICKUP), markersize=_TIP_POINTS, markeredgewidth=_WIDTH,
            solid_capstyle="butt", gid="tier-bracket",
        ))
