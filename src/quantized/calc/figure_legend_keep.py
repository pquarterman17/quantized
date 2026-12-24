"""A legend after the first stays inside its plot frame on export, as an imported note does.

The canvas sizes a legend in screen px and the export in points of a page that may be much
smaller, so the same box (placed by its top-left corner as a fraction of the frame) can run past
the frame's right or bottom edge in the export: the text then crosses the frame line and the
tick numbers beyond it. A box whose own corner is inside its frame and whose far edge is not is
moved back by the overlap (``calc.figure_note_frame.keep_in_frame``, the rule an imported note
follows); a box whose corner is off the frame stays where it was put. Drawing only. Pure layer.
"""

from __future__ import annotations

from typing import Any

from quantized.calc.figure_note_frame import PAD_PT, keep_in_frame

__all__ = ["anchor_of", "keep_anchor", "set_anchor"]


def anchor_of(legend: Any) -> tuple[Any, str]:
    """The legend's anchor as (box, space): a fraction of its axes or of its figure, else the
    anchor itself. :func:`set_anchor` puts it on the same legend of ANOTHER copy of the figure:
    the anchor object holds the transform of the figure it was read from, so on the copy it
    stayed at that figure's pixels and an export at another dpi drew the legend elsewhere."""
    at = legend._bbox_to_anchor
    transform = getattr(at, "_transform", None)
    # "outside top" / "outside right" are given without a transform: matplotlib then keeps the
    # box as a fraction of the axes' own pixel box, which the copy's axes does not share
    if transform is not None and (
        transform is legend.axes.transAxes
        or getattr(transform, "_boxout", None) is legend.axes.bbox
    ):
        return at._bbox, "axes"
    if transform is not None and transform is legend.axes.figure.transFigure:
        return at._bbox, "figure"
    return at, ""


def set_anchor(legend: Any, anchor: tuple[Any, str]) -> None:
    """Put an :func:`anchor_of` on ``legend``, in the space of its own figure."""
    box, space = anchor
    ax = legend.axes
    spaces = {"axes": ax.transAxes, "figure": ax.figure.transFigure}
    if space:
        legend.set_bbox_to_anchor(box.bounds, spaces[space])
    else:
        legend._bbox_to_anchor = box


def keep_anchor(
    legend: Any, renderer: Any, frame: Any, anchor: tuple[float, float]
) -> tuple[float, float]:
    """``anchor`` (axes fractions, y UP) moved so ``legend``, drawn at it, stands inside ``frame``
    (the axes' window extent); ``anchor`` itself when it already does. The legend's anchor must
    already be set to ``anchor``."""
    if not (frame.width > 0 and frame.height > 0):
        return anchor
    top = legend.figure.bbox.height
    box = legend.get_window_extent(renderer)
    texts = legend.get_texts()
    size_px = float(texts[0].get_fontsize()) * 96.0 / 72.0 if texts else 12.0
    fit = keep_in_frame(
        (float(box.x0), top - float(box.y1), float(box.width), float(box.height)),
        (float(frame.x0), top - float(frame.y1), float(frame.width), float(frame.height)),
        size_px,
        PAD_PT * legend.figure.dpi / 72.0,
    )
    if fit is None:
        return anchor
    dx, dy, _ = fit  # a box larger than the frame keeps its start (the shrink is for text notes)
    return (anchor[0] + dx / frame.width, anchor[1] - dy / frame.height)
