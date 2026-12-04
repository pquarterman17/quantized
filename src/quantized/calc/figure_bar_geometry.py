"""How wide the bars of a statistics bar figure are and where they stand in their category slot.

The twin of ``frontend/src/lib/barGeometry.ts`` (read its header for the rule and the evidence);
``tests/fixtures/wire/bar_geometry.json`` pins both. ``figure_categorical`` draws its bars from
here. Pure layer.
"""

from __future__ import annotations

__all__ = ["BAR_CAP", "BAR_CLUSTER", "BAR_FILL", "bar_geometry"]

BAR_CLUSTER = 0.8
BAR_FILL = 0.85
BAR_CAP = 0.06


def bar_geometry(n_series: int, stacked: bool) -> list[tuple[float, float]]:
    """``(offset, width)`` of each bar of one category, in slots (``offset``: from the slot's
    centre). One bar when stacked."""
    if stacked:
        return [(0.0, BAR_CLUSTER * BAR_FILL)]
    n = max(0, n_series)
    share = BAR_CLUSTER / max(1, n)
    return [((i - (n - 1) / 2) * share, share * BAR_FILL) for i in range(n)]
