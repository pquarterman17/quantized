"""Per-ridge colours and the legend rows of the Stat ridgeline (opt-in).

A ridge is painted ``palette[level]`` (``level`` = its position, or the facet-wide level
the stage gave it). The opt-in ``colors`` list REPLACES palette entries by that same
index: ``colors[i]`` (a ``#rrggbb`` hex, or ``None`` to keep the palette's) is the colour
of every ridge whose level is ``i``, so a level keeps one colour in every panel of a facet
grid, on screen (``lib/statRidgeStyle.ts``) and in the export. Absent, nothing changes.

At most ``MAX_RIDGE_COLORS`` entries (the palette's own length): a longer list would
paint levels the palette repeats (``level % 8``) differently on screen and in export.

Opt-in look (``fill alpha``, ``outline``): a ridge's fill opacity (default ``RIDGE_ALPHA``) and an
outline of ``RIDGE_OUTLINE_COLOR`` stroked over the fill along the OPEN path base, curve, base
(the curve and the two vertical ends, never the baseline), as Origin's default ridgeline draws it.
Screen and export both read these two constants.

The legend lists one row per ridge, its group's name in the ridge's colour; the plot's
own legend setting switches it off (``calc.figure_dist2.draw_ridgeline``). Pure.
"""

from __future__ import annotations

import re
from collections.abc import Sequence

__all__ = [
    "MAX_RIDGE_COLORS",
    "RIDGE_ALPHA",
    "RIDGE_OUTLINE_COLOR",
    "ridge_alpha",
    "ridge_legend_rows",
    "ridge_palette",
]

MAX_RIDGE_COLORS = 8
RIDGE_ALPHA = 0.7  # the fill opacity unless the opt-in ``alpha`` says otherwise
RIDGE_OUTLINE_COLOR = "#000000"
_HEX = re.compile(r"#[0-9a-fA-F]{6}")


def ridge_palette(
    palette: Sequence[str] | None, colors: Sequence[str | None] | None
) -> list[str] | None:
    """``palette`` with entry ``i`` replaced by ``colors[i]`` where that is set. With no
    palette (no theme resolved) the replaced entries sit on matplotlib's ``C0..`` cycle."""
    if not colors:
        return None if palette is None else list(palette)
    if len(colors) > MAX_RIDGE_COLORS:
        raise ValueError(f"at most {MAX_RIDGE_COLORS} ridge colours")
    for c in colors:
        if c is not None and not _HEX.fullmatch(c):
            raise ValueError("a ridge colour must be a #rrggbb hex")
    base = list(palette) if palette else [f"C{i}" for i in range(MAX_RIDGE_COLORS)]
    if len(colors) > len(base):
        raise ValueError(f"ridge colours past the palette's {len(base)} entries")
    return [c or base[i] for i, c in enumerate(colors)] + base[len(colors):]


def ridge_alpha(alpha: float | None) -> float:
    """The fill opacity: ``RIDGE_ALPHA`` when absent, else a number in ``(0, 1]``."""
    if alpha is None:
        return RIDGE_ALPHA
    if isinstance(alpha, bool) or not 0 < alpha <= 1:
        raise ValueError("the fill opacity must be within (0, 1]")
    return float(alpha)


def ridge_legend_rows(
    labels: Sequence[str] | None, colors: Sequence[str | None] | None, n: int
) -> list[tuple[str, str]]:
    """``(label, colour)`` per ridge, top ridge first (an unnamed ridge is ``group k``)."""
    rows: list[tuple[str, str]] = []
    for k in range(n):
        # An empty name is an unnamed ridge: ``group k``, as on screen (lib/statDist2Extra).
        name = (str(labels[k]) if labels and k < len(labels) else "") or f"group {k + 1}"
        c = colors[k] if colors and k < len(colors) else None
        rows.append((name, c or f"C{k % 10}"))
    return rows
