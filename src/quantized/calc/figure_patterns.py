"""Fill patterns of bars and areas: the ONE rule of the export (wave 50, ``bar-looks``).

The vocabulary and the numbers are shared with the canvas (``frontend/src/lib/fillPattern.ts``;
``tests/fixtures/wire/bar_look.json`` pins both): none, forward, backward, cross, horizontal,
vertical, grid, dots. A pattern is drawn in ``pattern_color`` with lines ``pattern_width`` points
wide, ``pattern_gap`` points apart along an axis.

matplotlib draws a hatch on a one-inch tile whose character count is its density: ``-`` is six
lines to the inch, but a DIAGONAL stands twice as far from the next along an axis (``/`` is 24
points, ``//`` 12), so a diagonal takes two characters per step. The gap a hatch can carry is then
``12 / n`` points for every pattern and the requested gap is rounded to the nearest ``n``
(:func:`snap_gap`). The canvas rounds the same way, so a figure and its export tile at the same
spacing (a test measures it in the picture). The hatch colour and line width are the patch's own
(``Patch.set_hatchcolor`` / ``set_hatch_linewidth``, matplotlib 3.11).

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping
from typing import Any

__all__ = [
    "DEFAULT_GAP_PT",
    "DEFAULT_WIDTH_PT",
    "HEX",
    "MAX_GAP_PT",
    "MIN_GAP_PT",
    "PATTERNS",
    "hatch_string",
    "snap_gap",
    "valid_pattern",
]

PATTERNS = ("none", "forward", "backward", "cross", "horizontal", "vertical", "grid", "dots")
_HATCH = {
    "forward": "//",
    "backward": "\\\\",
    "cross": "xx",
    "horizontal": "-",
    "vertical": "|",
    "grid": "+",
    "dots": ".",
}
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
TILE_PT = 12.0  # one repeat of the hatch character is a line every TILE_PT points
MIN_GAP_PT = 2.0  # six repeats: the densest hatch drawn
MAX_GAP_PT = TILE_PT
DEFAULT_GAP_PT = 12.0  # measured on Origin's own pictures: about 11.6 pt between stripes (F-660)
DEFAULT_WIDTH_PT = 0.75
MAX_WIDTH_PT = 20.0


def valid_pattern(value: Any) -> str | None:
    """The pattern name, or ``None`` when it is missing, ``none`` or unknown."""
    return value if isinstance(value, str) and value in _HATCH else None


def snap_gap(gap: Any) -> int:
    """The number of hatch characters (1 to 6) for a gap in points; a bad value is the default."""
    if isinstance(gap, bool) or not isinstance(gap, (int, float)) or not math.isfinite(gap):
        gap = DEFAULT_GAP_PT
    gap = min(MAX_GAP_PT, max(MIN_GAP_PT, float(gap)))
    return int(max(1, min(6, math.floor(TILE_PT / gap + 0.5))))  # half up, as the canvas does


def hatch_string(spec: Mapping[str, Any]) -> str | None:
    """The matplotlib hatch of ``spec``'s ``fill_pattern`` at its ``pattern_gap``, or ``None``."""
    name = valid_pattern(spec.get("fill_pattern"))
    if name is None:
        return None
    return _HATCH[name] * snap_gap(spec.get("pattern_gap"))
