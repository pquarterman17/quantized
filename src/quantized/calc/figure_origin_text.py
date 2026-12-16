"""The size an imported Origin text is drawn at: FIXED, anchored to the app's own text size.

Origin states every text in points of ITS page, and a page is any size: a 30 pt note beside 32 pt
ticks on a 617 pt frame. Drawn in proportion to the page (the old rule) the text is huge on a big
page and unreadable on a small one, and the export of one figure at 3.5 in and at 7 in came out in
different point sizes. Owner decision 2026-12-15: every imported text is drawn at a FIXED height
anchored to the app's own tick-label size, whatever the page, the window or the export width::

    size = base * clamp(pt / tick_pt, RATIO_MIN, RATIO_MAX)

``base`` is the app's tick-label size (the figure style's ``font_size`` in an export, the plot's
tick px on the screen), ``pt`` the element's size in Origin and ``tick_pt`` Origin's tick-number
size on the same page. So an element keeps its RATIO to the tick numbers as Origin stored it (a
note of 30 pt beside 32 pt ticks is 30/32 of the app's tick size), and the ratio is clamped so that
a bad file cannot make huge or tiny text. A size the USER set is never routed through here.

This is the ONE chokepoint: the page export (``figure_page_scale``), the single-figure export, the
page letters, the statistics notes and the box marks all call :func:`fixed_pt`. The screen's twin is
``frontend/src/lib/originTextSize.ts``; ``tests/fixtures/wire/origin_text_size.json`` pins both.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

import math
from collections.abc import Mapping

__all__ = ["RATIO_MAX", "RATIO_MIN", "TICK_RATIO", "fixed_pt", "ratio", "tick_of"]

#: A size outside this share of Origin's tick-number size is drawn at the end of the range: under
#: 0.6 the text is unreadable beside the ticks, over 2.5 it no longer fits its band.
RATIO_MIN = 0.6
RATIO_MAX = 2.5
#: The tick labels' size over the axis title's, for a layer whose own tick size did not decode (a
#: decoded one always wins: F-871). The median over the 1,262 corpus layers that state both is 0.9
#: (28 / 36 on the Raman, XRD and UV-Vis pages, 18 / 22 on most others).
TICK_RATIO = 0.9


def _num(v: object) -> float | None:
    ok = isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and v > 0
    return float(v) if ok else None  # type: ignore[arg-type]


def tick_of(text: Mapping[str, float] | None) -> float | None:
    """Origin's tick-number size on a page: the decoded one, else the axis title's times
    ``TICK_RATIO``; ``None`` when the page decoded neither (nothing is then sized by a ratio)."""
    t = text or {}
    tick = _num(t.get("tick"))
    if tick is not None:
        return tick
    title = _num(t.get("x_title")) or _num(t.get("y_title")) or _num(t.get("y2_title"))
    return title * TICK_RATIO if title else None


def ratio(pt: float, tick: float | None) -> float:
    """``pt / tick`` clamped to ``[RATIO_MIN, RATIO_MAX]``; 1 when either size is unknown (the
    element then draws at the app's own tick size, never at an invented one)."""
    p, k = _num(pt), _num(tick)
    if p is None or k is None:
        return 1.0
    return min(RATIO_MAX, max(RATIO_MIN, p / k))


def fixed_pt(base: float, pt: float, tick: float | None) -> float:
    """The fixed size of an element Origin stored at ``pt`` beside ticks of ``tick``, at the app's
    tick size ``base`` (the module docstring)."""
    return base * ratio(pt, tick)
