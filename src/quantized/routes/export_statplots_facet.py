"""The request model of one small-multiple panel of ``POST /api/export/statplot-figure`` (split from
``export_statplots.py``, which sits at its 500-line ceiling)."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel

from quantized.routes.export_statplots_box import RightAxisFields
from quantized.routes.export_statplots_dist2 import MarginalOptions
from quantized.routes.export_statplots_dist3 import Dist3Options

__all__ = ["StatplotFacet", "stat_facet_panels"]


class StatplotFacet(BaseModel):
    """One box/violin small-multiple panel (GUI_INTERACTION #12 slice 4b —
    StatStage's faceted export). ``kind`` is per-facet MODE FIDELITY: the
    interactive StatStage computes each facet slice independently and a
    violin slice whose OWN ``/api/statplots/violin`` call failed degrades to
    a box plot for just that slice (never fabricating a KDE) — an explicit
    per-facet ``kind`` reproduces that same mixed grid on export; omitted
    falls back to the request's own top-level ``kind``."""

    label: str
    kind: str | None = None
    data: list[list[float]]
    labels: list[str] | None = None
    # P2.6 review finding 2: this panel's own canvas y-domain (box only —
    # see StatplotFigureRequest.y_domain's doc). None = today's
    # autoscale-to-drawn-artists behaviour.
    y_domain: tuple[float, float] | None = None
    # P2.6 review finding 4: this panel's OWN [outer, inner] pairs, one per
    # `labels` entry -- never the request's SHARED top-level
    # `axis_style.tiers` (see CategoryAxisStyle.tiers's doc). None = no
    # tiering for this panel beyond the shared `axis_style.tiered` gate.
    tiers: list[tuple[str, str]] | None = None
    # JMP_GAP J5 residual (closed 2026-09-29): this panel's groups' ORIGINAL
    # dataset rows, parallel to `data` -- its jittered points use the screen's
    # `(row, category)` hash. None = no jittered points in this panel (the
    # rule before panels carried rows, `figure_stat_marks.facet_marks`).
    point_row_indices: list[list[int]] | None = None
    # Where this panel's connect-means line lifts (the flat `connect_breaks`,
    # per panel). The line itself is the request's `show_connect_means`.
    connect_breaks: list[bool] | None = None
    # P1.4 Color-by: this panel's groups' colour levels (the request's `palette`).
    color_levels: list[int | None] | None = None
    # Item 20: this panel's own options when the plot is a half / split violin, paired, lollipop or
    # a histogram stacked by a group (`kind` names the plot, ``data`` holds this panel's groups).
    dist3: Dist3Options | None = None
    # Item 20: this panel's own marginal options when the plot is a marginal scatter
    # (``data`` = ``[xs, ys]`` of its rows).
    marginal: MarginalOptions | None = None
    # F-985: the groups of THIS panel drawn against a right-hand Y, and its span (``on`` parallel to
    # ``data``; the typed span is the same in every panel, an absent one is this panel's own).
    right: RightAxisFields | None = None


def stat_facet_panels(
    facets: list[StatplotFacet], palette: Any, position_colors: Any
) -> list[dict[str, Any]]:
    """The panels ``calc.figure_facets.render_stat_facets_figure`` takes, one per request facet."""
    return [
        {
            "label": f.label, "kind": f.kind, "data": f.data, "labels": f.labels,
            "y_domain": f.y_domain, "tiers": f.tiers,
            "point_row_indices": f.point_row_indices, "connect_breaks": f.connect_breaks,
            "colors": position_colors(f.color_levels, palette, len(f.data)),
            "right": f.right.model_dump() if f.right else None,
        }
        for f in facets
    ]
