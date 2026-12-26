"""A Y title never crosses into another panel's frame (the export twin of ``statYTitleSlot.ts``).

On a page whose panels stand close, a long Y title ("RMSE (cm3/cm3)") can reach over the next
panel's plot area. After the page is laid out, a title whose box crosses the frame of another
panel is cut to its short name (the text before the unit's opening bracket); if that still crosses
it is not drawn. A title that crosses nothing is not touched, so a normal page is byte-identical.

Pure layer: mutates the passed figure's axes labels.
"""

from __future__ import annotations

import re
from typing import Any

from quantized.calc.figure_page_frames import same_frame
from quantized.calc.figure_page_left_out import title_cut

__all__ = ["keep_y_titles_off_frames"]

_UNIT = re.compile(r"(?<!\s)\s*[(\[].*$")


def _crosses(fig: Any, ax: Any, others: list[Any], renderer: Any) -> bool:
    ax.yaxis.get_tightbbox(renderer)  # lays the title out where it will be drawn
    box = ax.yaxis.label.get_window_extent(renderer)
    for other in others:
        frame = other.bbox
        if box.x0 < frame.x1 and frame.x0 < box.x1 and box.y0 < frame.y1 and frame.y0 < box.y1:
            return True
    return False


def keep_y_titles_off_frames(fig: Any) -> None:
    """Shorten, then drop, every Y title that crosses another panel's frame."""
    axes = [a for a in fig.axes if a.get_visible()]
    if len(axes) < 2:
        return
    if fig.get_layout_engine() is not None:
        # "constrained"/"tight" place the frames only when the figure is drawn; measured before
        # that, the second column's title still sits on the initial grid and "crosses" its
        # neighbour, so every Y title beyond the first column was dropped from a normal page.
        fig.canvas.draw()
    renderer = fig.canvas.get_renderer()
    for ax in axes:
        title = ax.yaxis.label
        text = title.get_text()
        if not title.get_visible() or not text.strip():
            continue
        # a twin axes shares this one's frame: it is not "another panel"
        others = [o for o in axes if not same_frame(o, ax)]
        if not _crosses(fig, ax, others, renderer):
            continue
        short = _UNIT.sub("", text).strip()
        if short and short != text:
            title.set_text(short)
            title_cut(ax.yaxis, text)
            if not _crosses(fig, ax, others, renderer):
                continue
        title.set_visible(False)
