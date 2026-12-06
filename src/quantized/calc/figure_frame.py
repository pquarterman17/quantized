"""A frame of its own round a plot area (``overrides["frame"]``, ``PlotView.plotFrame``).

A rectangle round the axes' plot area, centred on its edge as a spine is, over the axes' lines:
``{"color": "#rrggbb" | None, "width_pt": float}``. A single plot, a cell of a panel window and
a panel of an imported page (``figure_page_polish``) draw the same box; the screen draws it as an
outline of ``u.over`` (``frontend/src/lib/plotFrameDraw.ts``), a screen pixel being 72/96 pt.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Any

from matplotlib.patches import Rectangle

__all__ = ["apply_frame", "draw_panel_frame", "validate_frame"]

#: The widest frame, in points (``MAX_FRAME_PT`` in ``lib/panelFrame.ts``).
MAX_FRAME_PT = 12.0


def validate_frame(frame: Any) -> None:
    """Raise ``ValueError`` on a malformed ``frame`` override; ``None`` is no frame."""
    if frame is None:
        return
    if not isinstance(frame, Mapping):
        raise ValueError("frame must be a {color, width_pt} map")
    color, width = frame.get("color"), frame.get("width_pt")
    hexed = isinstance(color, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", color)
    if color is not None and not hexed:
        raise ValueError("frame color must be #rrggbb")
    if isinstance(width, bool) or not isinstance(width, (int, float)):
        raise ValueError("frame width_pt must be a number")
    if not 0 < width <= MAX_FRAME_PT:
        raise ValueError(f"frame width_pt must be above 0 and at most {MAX_FRAME_PT:g}")


def draw_panel_frame(ax: Any, frame: Any) -> None:
    """A rectangle of its own round ``ax``'s plot area, centred on its edge as a spine is, over the
    axes' lines: ``frame`` is ``{"color": "#rrggbb" | None, "width_pt": float}``."""
    ax.add_patch(
        Rectangle(
            (0.0, 0.0),
            1.0,
            1.0,
            transform=ax.transAxes,
            fill=False,
            edgecolor=frame.get("color") or "black",
            linewidth=float(frame["width_pt"]),
            clip_on=False,
            zorder=10,
        )
    )


def apply_frame(ax: Any, frame: Any) -> None:
    """Draw the ``frame`` override on ``ax``; an absent one draws nothing."""
    if isinstance(frame, Mapping):
        draw_panel_frame(ax, frame)
