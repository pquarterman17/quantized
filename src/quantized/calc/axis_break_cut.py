"""Which plotted values sit inside an elided stretch of a broken axis.

A value strictly between a break's ends is not on the axis any more: the broken axis draws it
in the break's gap (linearly, ``calc.axis_break_math.break_forward``), not to scale, and the
plot says nothing about it. This module is the ONE predicate that finds those values and the
one-line note that names them. The screen (``frontend/src/lib/axisBreakCut.ts``, a twin pinned
by ``tests/fixtures/wire/stat_value_breaks.json``) and the matplotlib export call it with the
same inputs; neither moves nor hides the value.

Pure: no numpy, no matplotlib (the export routes import it at startup).
"""

from __future__ import annotations

import math
from collections.abc import Iterable
from typing import Any

from quantized.calc.axis_break_math import normalize_breaks

__all__ = ["cut_count", "cut_note", "values_in_cut"]


def values_in_cut(values: Iterable[float], raw_breaks: Any) -> list[float]:
    """The finite ``values`` that lie inside an elided stretch, in order."""
    breaks = normalize_breaks(raw_breaks)
    return [float(v) for v in values if math.isfinite(v) and any(lo < v < hi for lo, hi in breaks)]


def cut_count(values: Iterable[float], raw_breaks: Any) -> int:
    return len(values_in_cut(values, raw_breaks))


def cut_note(values: Iterable[float], raw_breaks: Any) -> str | None:
    """The one-line note for the plotted ``values``, or ``None`` when none lies inside a break
    (so a plot without such a value keeps exactly the figure it always had)."""
    n = cut_count(values, raw_breaks)
    if not n:
        return None
    if n == 1:
        return "1 plotted value lies inside an elided stretch: drawn in the break gap, not to scale"
    return f"{n} plotted values lie inside an elided stretch: drawn in the break gap, not to scale"
