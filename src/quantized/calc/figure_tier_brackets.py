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
    "BRACKET_TIP",
    "TURNED_MAX_CHARS",
    "bracket_names",
    "bracket_name_width",
    "cut_name",
    "draw_tier_brackets",
    "tier_bracket_spans",
]

#: Fraction of a run's width each end is pulled in (``lib/tierBrackets.BRACKET_INSET``).
BRACKET_INSET = 0.08
BRACKET_TIP = 4.0  # points (``statTierBrackets.BRACKET_TIP``, px on screen)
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


def cut_name(text: str, width: float, measure: Callable[[str], float]) -> str:
    """``text`` cut in the MIDDLE with an ellipsis until ``measure`` says it fits ``width``: names
    that differ only at their end stay different. Twin of ``lib/tierBrackets.cutName``."""
    if measure(text) <= width:
        return text
    for keep in range(len(text) - 1, 0, -1):
        head = text[: -(-keep // 2)]
        tail = text[len(text) - keep // 2 :] if keep > 1 else ""
        cut = f"{head}\u2026{tail}"
        if measure(cut) <= width:
            return cut
    return "\u2026"


#: Longest a turned name is drawn, in tick-font characters (``lib/tierBrackets.TURNED_MAX_CHARS``).
TURNED_MAX_CHARS = 14


def bracket_names(
    texts: Sequence[str],
    widths: Sequence[float],
    measure: Callable[[str], float],
    line_h: float,
    max_lines: int = 3,
) -> tuple[list[list[str]], bool]:
    """The names under a row of brackets, as ``(lines per name, turned)``. Each name is broken at
    word breaks into at most ``max_lines`` lines no wider than its bracket; when any name cannot be,
    ALL names are turned to read upward, whole (cut in the middle past ``TURNED_MAX_CHARS``), since
    a cut that makes two names equal loses both. When even a turned line is wider than the narrowest
    bracket no name is drawn. Twin of ``lib/tierBrackets.bracketNames``."""
    wrapped = [
        [t] if measure(t) <= w else wrap_to_width(t, measure, w, max_lines)
        for t, w in zip(texts, widths, strict=True)
    ]
    if all(lines is not None for lines in wrapped):
        return [lines for lines in wrapped if lines is not None], False
    if line_h > min(widths):
        return [[""] for _ in texts], False
    room = TURNED_MAX_CHARS * measure("0")
    return [[cut_name(t, room, measure)] for t in texts], True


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
            marker=MarkerStyle(TICKUP), markersize=BRACKET_TIP, markeredgewidth=_WIDTH,
            solid_capstyle="butt", gid="tier-bracket",
        ))
