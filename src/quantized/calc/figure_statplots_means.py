"""The connect-group-means line of the box / strip statistics figure (split out of
``figure_statplots`` for its module-size ceiling, behaviour unchanged)."""

from __future__ import annotations

from typing import Any

import numpy as np

from quantized.calc.figure_group_notes import connect_segments
from quantized.calc.statplots import box_stats as _box_stats

__all__ = ["draw_connect_means_line"]


def draw_connect_means_line(
    ax: Any, groups: list[np.ndarray], ticks: list[float], labels: list[str],
    breaks: list[bool] | None = None,
    tiers: list[tuple[str, str]] | None = None,
    box_stats: list[dict[str, Any] | None] | None = None,
) -> None:
    """Connect-group-means line (JMP_GAP J5 residual): a dashed line through
    each group's mean, in on-screen category order -- the "interaction plot"
    read for a box/strip plot grouped by a categorical column. Reads the
    SAME ``box_stats`` mean the summary marker uses, never a second/
    independent computation. Broken into segments exactly where the screen
    breaks it (``figure_group_notes.connect_segments``): at an empty slot and
    at a nested outer-factor boundary. ``tiers`` (P2.6 review finding 4) is
    the request's own ``axis_style.tiers`` -- when given, the outer-factor
    boundary is read straight off its pairs rather than re-split from
    ``labels``, so an outer level whose own text contains ``" / "`` breaks
    correctly too.

    ``box_stats`` (P2.6 review finding 10, optional, parallel to ``groups``,
    ``None`` entries for empty slots): the ALREADY-COMPUTED stats
    ``_draw_statplot`` shares with :func:`figure_stat_marks.overlay_summary`
    -- reused for the mean here instead of a third recomputation over the
    SAME groups. ``None`` (default) falls back to computing it here,
    byte-identical to before this fix."""
    empty = [g.size == 0 for g in groups]
    stats = box_stats if box_stats is not None else [None] * len(groups)
    for seg in connect_segments(labels, empty, breaks, tiers):
        if len(seg) < 2:
            continue
        means = [(stats[i] or _box_stats(groups[i]))["mean"] for i in seg]
        ax.plot(
            [ticks[i] for i in seg], means, color="black", linewidth=1.25, linestyle="--",
            zorder=5,
        )
