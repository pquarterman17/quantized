"""The ``n=K`` captions above a box / violin / strip axis, thinned so none touch.

The caption is ``n=`` and the sample size above every slot. On a page with many boxes it is wider
than the slot, and neighbours overprint (``n=2795n=2408n=2102``): Origin box pages hold 12 to 24
boxes. Like the category tick labels (``figure_label_step``) only every ``step``-th caption is kept,
``step`` the smallest whole number at which a caption and the gap after it fit a slot. A roomy axis
gets step 1 and is not touched at all.

Twin of ``frontend/src/components/Stage/statRenderSlots.countStep``; both are pinned by
``tests/fixtures/wire/stat_count_step.json`` (each side feeds the rule its own caption width and slot
pitch).
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.calc.figure_category_axis import _axis_metrics
from quantized.calc.figure_label_step import category_label_step, thinned

__all__ = ["COUNT_FONT_EM", "COUNT_GAP_EM", "count_step", "thinned_counts"]

COUNT_FONT_EM = 0.833  # matplotlib's "small" over the tick font
COUNT_GAP_EM = 0.5  # the space (in caption font sizes) two kept captions leave between them


def count_step(widest: float, pitch: float, gap: float) -> int:
    """The step at which captions ``widest`` wide, ``gap`` apart, clear each other in slots ``pitch``
    wide (all in one unit). Step 1 when nothing touches."""
    return category_label_step(0, widest + gap, pitch, 0.0)


def thinned_counts(ax: Any, labels: Sequence[str]) -> list[str]:
    """``labels`` with the captions that would touch the one before them blanked (their ticks stay)."""
    if len(labels) < 2:
        return list(labels)
    measure, size, pitch = _axis_metrics(ax, len(labels))
    widest = max(measure(s) for s in labels) * COUNT_FONT_EM
    step = count_step(widest, pitch, size * COUNT_FONT_EM * COUNT_GAP_EM)
    return thinned(labels, step)
