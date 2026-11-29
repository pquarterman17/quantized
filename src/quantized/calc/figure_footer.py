"""The footer lines of one exported figure: which line each footnote takes, and how much
band the layout keeps clear for them.

Two notes can land in the same figure's footer (a point-label overlap note, the cut-value
note of a broken Y axis, or the same note once per panel of a page). Each takes the next
line up from the bottom edge, and :func:`footer_band` tells ``calc.figure_layout`` how tall
the band is. One note alone takes exactly the band it always had.

Pure: duck-typed on the figure, no matplotlib.
"""

from __future__ import annotations

from typing import Any

from quantized.calc.figure_group_notes import CAVEAT_BAND, FOOTNOTE_LINE_PT

__all__ = ["footer_band", "footer_y", "take_footer_line"]

_ATTR = "_qz_footer_lines"


def _step(fig: Any) -> float:
    return float(FOOTNOTE_LINE_PT) / (72.0 * float(fig.get_figheight()))


def take_footer_line(fig: Any) -> int:
    """Claim the next free footer line of ``fig`` (0 = the bottom one)."""
    n = int(getattr(fig, _ATTR, 0))
    setattr(fig, _ATTR, n + 1)
    return n


def footer_y(fig: Any, line: int) -> float:
    """The figure-fraction y of footer line ``line`` (line 0 is where a lone note always sat)."""
    return 0.01 + line * _step(fig)


def footer_band(fig: Any) -> float:
    """The bottom band (figure fraction) the claimed footer lines need: the single-note band
    for one line, a line more for each further one."""
    lines = int(getattr(fig, _ATTR, 0))
    return CAVEAT_BAND + max(lines - 1, 0) * _step(fig)
