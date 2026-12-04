"""The look of a curve's drop lines (wave 53): colour, width, dash, every n-th point.

The export half of ``frontend/src/lib/dropLook.ts`` and ``uplotDropLines.ts``; the shared
fixture ``tests/fixtures/wire/drop_look.json`` pins the rules on both sides. Wire keys of a
series style that has ``drop_lines``:

* ``drop_color`` -- ``#rrggbb`` (default: the curve's colour);
* ``drop_width`` -- points, 0.25 to 8 (default 1 once any look is set; 1 px reads as 1 pt);
* ``drop_dash`` -- ``dotted`` (3 on, 3 off), ``solid``, ``dashed`` (6, 3), ``dashdot``
  (6, 3, 1, 3), in points;
* ``drop_every`` -- an integer from 2: the first point, then every n-th by row position.

A bad value of any key reads as absent. With NO valid key the drop lines are drawn as before
(0.8 pt, dotted, under the curves). With any key they are drawn as the canvas draws them: over
the curves. Pure layer.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

__all__ = ["DASH_PATTERNS", "DropLook", "keeps", "read_drop_look"]

DASH_PATTERNS: dict[str, tuple[float, ...]] = {
    "dotted": (3.0, 3.0), "solid": (), "dashed": (6.0, 3.0), "dashdot": (6.0, 3.0, 1.0, 3.0),
}
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_EVERY_MAX = 100000


@dataclass(frozen=True)
class DropLook:
    color: str | None
    width: float | None
    dash: str | None
    every: int | None


def read_drop_look(spec: Mapping[str, Any] | None) -> DropLook | None:
    """The validated look of a series style, or ``None`` (today's drawing)."""
    if not spec:
        return None
    c, w, d, e = (spec.get(k) for k in ("drop_color", "drop_width", "drop_dash", "drop_every"))
    color = c.lower() if isinstance(c, str) and _HEX.match(c) else None
    width = (
        float(w)
        if isinstance(w, (int, float)) and not isinstance(w, bool)
        and math.isfinite(w) and 0.25 <= w <= 8
        else None
    )
    dash = d if isinstance(d, str) and d in DASH_PATTERNS else None
    every = e if isinstance(e, int) and not isinstance(e, bool) and 2 <= e <= _EVERY_MAX else None
    if color is None and width is None and dash is None and every is None:
        return None
    return DropLook(color, width, dash, every)


def keeps(i: int, every: int | None) -> bool:
    """Whether the point at position ``i`` gets a drop line."""
    return not every or i % every == 0


def linestyle(look: DropLook, width: float) -> Any:
    """The matplotlib line style of ``look``: a pattern in points whatever the width."""
    pattern = DASH_PATTERNS[look.dash or "dotted"]
    return (0, tuple(p / width for p in pattern)) if pattern else "solid"
