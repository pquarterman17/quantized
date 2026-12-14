"""Multi-panel page layout math (FIGURE_AUTHORING_WORKFLOW_PLAN F3.5): the
pure, matplotlib-object-free pieces of "adjustable spacing, shared/
independent axes, link/unlink, alignment, and recommended resize modes" --
split out of ``calc.figure_page`` to keep that module under its 500-line
ceiling (the same reason ``figure_break.py``/``figure_labels.py``/
``figure_overrides.py`` exist separately, rather than growing the composer
module itself).

Three small, independently testable concerns:

- :func:`validate_layout` -- raise on an unknown ``resize_mode`` or an
  out-of-range gap.
- :func:`layout_engine_kwargs` -- ``resize_mode`` -> the matplotlib
  ``Figure(layout=...)`` engine name plus the gridspec ``wspace``/``hspace``
  kwargs that apply under it. matplotlib's own vocabulary
  (``Figure.set_layout_engine``): ``"constrained"`` (this module's default,
  and the RECOMMENDED mode for an ordinary grid page -- it auto-avoids
  overlapping titles/labels while still respecting an explicit gap, since a
  gridspec's ``wspace``/``hspace`` are an ADDITIVE floor under constrained
  layout, not a replacement for its own padding), ``"tight"`` (recommended
  when minimizing whitespace matters more than an exact gap -- it trims the
  rendered bounding box post-layout and recomputes its own spacing, so an
  explicit row/col gap is NOT honored in this mode -- a real, named
  tradeoff, not a silently dropped setting), or ``"none"`` (fixed manual
  spacing only -- the gridspec's ``wspace``/``hspace`` apply exactly, with
  no automatic adjustment; this is what free page-coordinate placement has
  always used implicitly, offered here on the grid path too as an explicit
  escape hatch for when constrained layout's own adjustments fight a
  deliberately tight gap).
- :func:`share_targets` -- for "shared/independent axes" + "link/unlink":
  which EARLIER panel (by placement-order index) each panel should share
  its x/y axis with, when the page links that axis. Today's link
  granularity is page-wide ("link all" / "unlink all") -- the acceptance
  journey (A6: "link then unlink axes" on a 2x2 page) only needs that core,
  not arbitrary per-row/per-column link groups. This function is the one
  seam a future per-group link feature would extend without touching
  ``calc.figure_page``'s axes-construction loop.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

__all__ = [
    "LAYOUT_RESIZE_MODES",
    "layout_engine_kwargs",
    "rect_inside",
    "rect_overlaps",
    "group_share_targets",
    "share_targets",
    "validate_layout",
]

LAYOUT_RESIZE_MODES = ("constrained", "tight", "none")

# Generous fraction-of-average-panel-size bound (matplotlib's own default is
# ~0.2) -- guards absurd values without constraining legitimate use.
_MAX_GAP = 10.0


def validate_layout(row_gap: float | None, col_gap: float | None, resize_mode: str) -> None:
    """Raise ``ValueError`` on an unknown ``resize_mode`` or an out-of-range
    gap. ``None`` (the default -- "don't override the engine's own
    spacing") is always valid regardless of ``resize_mode``."""
    if resize_mode not in LAYOUT_RESIZE_MODES:
        raise ValueError(f"resize_mode must be one of {LAYOUT_RESIZE_MODES}")
    for name, gap in (("row_gap", row_gap), ("col_gap", col_gap)):
        if gap is not None and not (0.0 <= gap <= _MAX_GAP):
            raise ValueError(f"{name} must be between 0 and {_MAX_GAP}")


def layout_engine_kwargs(
    resize_mode: str, row_gap: float | None, col_gap: float | None
) -> tuple[str | None, dict[str, float]]:
    """(matplotlib ``layout`` engine name or ``None``, gridspec
    ``wspace``/``hspace`` kwargs to pass alongside it). ``"tight"`` ignores
    an explicit gap (its own whitespace-trimming pass recomputes spacing
    from scratch); ``"constrained"`` and ``"none"`` both pass ``wspace``/
    ``hspace`` straight through to the gridspec (`"constrained"` then
    treats it as an additive floor over its own padding; ``"none"`` honors
    it exactly, with no further adjustment). ``row_gap``/``col_gap`` of
    ``None`` (the default) omits the corresponding kwarg entirely, so the
    gridspec falls back to matplotlib's own default spacing -- today's
    exact, byte-identical rendering."""
    engine = None if resize_mode == "none" else resize_mode
    if resize_mode == "tight":
        return engine, {}
    spacing: dict[str, float] = {}
    if col_gap is not None:
        spacing["wspace"] = col_gap
    if row_gap is not None:
        spacing["hspace"] = row_gap
    return engine, spacing


def share_targets(n: int, link: bool, facet_mask: Sequence[bool] | None = None) -> list[int | None]:
    """For each of ``n`` panels in placement order, the index of the
    earlier panel it should matplotlib ``sharex``/``sharey`` with, or
    ``None`` (no sharing). ``link=False`` -> every panel independent
    (today's behaviour, byte-identical). ``link=True`` -> every panel after
    the ANCHOR shares with the anchor -- matplotlib's shared-axis autoscale
    then unions every member's data range onto one set of limits, which is
    exactly "shared axes" (panels become visually comparable), the page's
    "link all" core.

    ``facet_mask`` (F4.4 follow-up, fix round 2, V3): ``facet_mask[i] is
    True`` marks panel ``i`` as a faceted panel (``calc.figure_page_facets``)
    -- its "axes" is an invisible cell-frame with no data scale, so it must
    NEVER be a link source or target. The anchor every other panel links to
    is the FIRST NON-facet panel (``None`` omitted, or an all-``False``
    mask, keeps today's unconditional "anchor on index 0" -- byte-identical
    when no panel is a facet). Anchoring on a bare index 0 REGARDLESS of
    facet status was a latent placement-order bug (present since the
    predecessor raster-image-panel version of this opt-out too, just never
    covered by a test): a facet panel placed FIRST made every OTHER pair of
    ordinary panels fail to link as well, since the sole anchor (panel 0)
    was itself disqualified from being anyone's sharex/sharey source.
    Every panel is a facet panel -> nothing to anchor on -> no links at all."""
    if not link or n <= 1:
        return [None] * n
    mask = list(facet_mask) if facet_mask is not None else [False] * n
    anchor = next((i for i in range(n) if not mask[i]), None)
    if anchor is None:
        return [None] * n
    return [None if mask[i] or i == anchor else anchor for i in range(n)]


def group_share_targets(
    groups: Sequence[str | None], facet_mask: Sequence[bool] | None = None
) -> list[int | None]:
    """:func:`share_targets` for link GROUPS: ``groups[i]`` names the group panel ``i`` links its
    axis in (``None`` = none). Every panel after the first non-facet member of its group shares
    with that member; a group of one links nothing. One group holding every panel is the page-wide
    "link all" (same answer as ``share_targets(n, True, facet_mask)``)."""
    n = len(groups)
    mask = list(facet_mask) if facet_mask is not None else [False] * n
    anchors: dict[str, int] = {}
    out: list[int | None] = [None] * n
    for i, g in enumerate(groups):
        if g is None or mask[i]:
            continue
        if g in anchors:
            out[i] = anchors[g]
        else:
            anchors[g] = i
    return out


def rect_inside(
    rect: tuple[float, float, float, float], others: Sequence[tuple[float, float, float, float]]
) -> bool:
    """``True`` when the page rect ``(x, y, w, h)`` lies inside one of ``others`` and is not the
    same rectangle: an INSET panel (the frontend's ``originInsets``), which free placement draws
    above its parent (a higher z-order; the axes face is opaque). The same page-unit edges give
    the same answer as on screen; a half-pixel of float slop does not make a frame an inset."""
    x, y, w, h = rect
    eps = 1e-9
    for ox, oy, ow, oh in others:
        within = (
            x >= ox - eps and y >= oy - eps and x + w <= ox + ow + eps and y + h <= oy + oh + eps
        )
        same = abs(x - ox) < eps and abs(y - oy) < eps and abs(w - ow) < eps and abs(h - oh) < eps
        if within and not same:
            return True
    return False


def compact_inset_x_axis(ax: Any) -> None:
    """Shrink an inset's x tick labels and x title (never blank them; its y axis too, below) so
    both fit in the strip
    between the inset's bottom edge and its parent's x axis, as the screen's compact inset axis
    does (``frontend/src/lib/insetAxes.ts``): Origin shows an inset's title (``xb.show`` = 1)."""
    ticks = ax.xaxis.get_ticklabels()
    size = float(ticks[0].get_fontsize()) if ticks else 8.0
    ax.tick_params(axis="x", labelsize=size * 0.75, length=2, pad=1)
    ax.xaxis.label.set_fontsize(float(ax.xaxis.label.get_fontsize()) * 0.8)
    ax.xaxis.labelpad = 1
    compact_inset_y_axis(ax)


def compact_inset_y_axis(ax: Any) -> None:
    """Shrink an inset's y tick labels and y title (never blank them) so the title no longer sits
    on top of its
    parent's data, as the screen's compact inset y axis does (``frontend/src/lib/insetAxes.ts``)."""
    ticks = ax.yaxis.get_ticklabels()
    size = float(ticks[0].get_fontsize()) if ticks else 8.0
    ax.tick_params(axis="y", labelsize=size * 0.75, length=2, pad=1)
    ax.yaxis.label.set_fontsize(float(ax.yaxis.label.get_fontsize()) * 0.8)
    ax.yaxis.labelpad = 1


def rect_overlaps(
    rect: tuple[float, float, float, float],
    others: Sequence[tuple[float, float, float, float]],
) -> bool:
    """``True`` when the page rect ``(x, y, w, h)`` covers over 2 % of the smaller of itself and
    one of ``others`` (a layer that stands partly over an earlier one, as an Origin inset that
    hangs past its parent's frame does): drawn above it on an opaque face, as the screen's
    ``spatialFrameFit`` does. Frames that only touch do not count."""
    x, y, w, h = rect
    for ox, oy, ow, oh in others:
        across = max(0.0, min(x + w, ox + ow) - max(x, ox))
        down = max(0.0, min(y + h, oy + oh) - max(y, oy))
        cover = across * down
        if cover > 0.02 * min(w * h, ow * oh):
            return True
    return False
