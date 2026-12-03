"""A panel that stands PARTLY off its page is cut at the page edge, as Origin cuts it (F-373).

An Origin layer may be dragged past the page edge: its frame (the plot area) then reaches beyond
``x + w <= 1``. Origin draws what lies on the page and nothing else. ``visible_page_rect`` is the
ONE rule for which such panels are drawn, on the exported page and on the screen's page fit
(``frontend/src/lib/originPanels.ts``, the same arithmetic); both are pinned by
``tests/fixtures/wire/page_cut.json``, asserted by ``tests/test_figure_page_cut.py`` and
``frontend/src/lib/pageEdgeCut.test.ts``.

The panel is DRAWN at its true place (the axes keep their full rectangle), and the figure's edge
cuts it: a tick, a title or a label that stays on the page is drawn, one past the edge is not. A
panel is refused rather than cut when the cut would take

* its y axis (the frame starts left of the page, or above it: the ticks and the title sit outside
  the frame, off the page), or
* more than half of its plot (a frame that far out is more likely a mismatched decode than a
  layer the author meant to cut).

Pure layer: numbers in, numbers out.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

__all__ = ["KEEP_FRACTION", "visible_page_rect"]

# The share of the plot (each way) that must stay on the page.
KEEP_FRACTION = 0.5
# Decode rounding: a frame a hair outside the exact unit square.
_EPS = 1e-6


def visible_page_rect(rect: Sequence[float]) -> tuple[float, float, float, float] | None:
    """The part of a page-normalised ``(x, y, w, h)`` (top-left origin) that lies on the page, or
    ``None`` when the panel must be refused (see the module doc). A rect wholly on the page comes
    back unchanged."""
    x, y, w, h = (float(v) for v in rect)
    if not all(math.isfinite(v) for v in (x, y, w, h)) or w <= 0 or h <= 0:
        return None
    if x < -_EPS or y < -_EPS or x >= 1 or y >= 1:
        return None
    vw = min(x + w, 1.0) - x
    vh = min(y + h, 1.0) - y
    if vw < KEEP_FRACTION * w - _EPS or vh < KEEP_FRACTION * h - _EPS:
        return None
    if x + w <= 1 + _EPS and y + h <= 1 + _EPS:
        return (x, y, w, h)  # on the page (a hair of rounding allowed): nothing is cut
    return (x, y, vw, vh)
