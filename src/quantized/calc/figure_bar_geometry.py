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


def bar_geometry(
    n_series: int, stacked: bool, rule: tuple[float, float] | None = None,
) -> list[tuple[float, float]]:
    """``(offset, width)`` of each bar of one category, in slots (``offset``: from the slot's
    centre). One bar when stacked. ``rule`` is ``(cluster, fill)``: the share of the slot the bars
    take together, and of its own share each bar fills (the user's bar width and gap, plan item 53,
    S58); ``None`` is the constants above."""
    cluster, fill = rule if rule is not None else (BAR_CLUSTER, BAR_FILL)
    if stacked:
        return [(0.0, cluster * fill)]
    n = max(0, n_series)
    share = cluster / max(1, n)
    return [((i - (n - 1) / 2) * share, share * fill) for i in range(n)]
