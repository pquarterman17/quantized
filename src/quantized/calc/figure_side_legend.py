"""A legend at the right of a figure that stays INSIDE the figure, at any width and any name.

``ax.legend(bbox_to_anchor=(1.05, 1))`` hangs the legend off the axes box; tight layout then
cannot always shrink the chart enough, and at a narrow or a wide figure the legend ran off the
edge ("Alp", "Bet"). This puts it on the FIGURE (top right), measures it, and gives the chart the
rest of the width. Long names wrap (a word longer than the line is broken, nothing is cut); when
the legend would still take more than ``max_frac`` of the figure its text shrinks, down to 6 pt.

Pure layer: figure in, figure out.
"""

from __future__ import annotations

import textwrap
from typing import Any

from quantized.calc.figure_legend_name import listed

WRAP = 22  # characters per legend line
MIN_PT = 6.0
NARROW_IN = 5.0  # a figure narrower than this puts the legend under the chart


def side_legend_layout(
    fig: Any,
    ax: Any,
    *,
    frameon: bool,
    fontsize: float,
    bottom: float = 0.0,
    max_frac: float = 0.42,
    max_chars: int | None = None,
    max_h: float = 0.4,
) -> None:
    """Put ``ax``'s legend at the figure's top right and lay the chart out in the width left.

    ``bottom`` is the figure fraction kept free under the chart for a caption."""
    handles, labels = listed(ax)
    if not handles:
        fig.tight_layout(rect=(0.0, bottom, 1.0, 1.0))
        return
    if max_chars is not None:  # a name cut to fit: an ellipsis says so (the caller notes it)
        labels = [
            lb if len(lb) <= max_chars else lb[: max_chars - 1] + chr(0x2026) for lb in labels
        ]
    wrapped = [
        "\n".join(
            textwrap.wrap(label, WRAP, break_long_words=True, break_on_hyphens=False) or [label]
        )
        for label in labels
    ]
    narrow = float(fig.get_figwidth()) < NARROW_IN
    size = float(fontsize)
    while True:
        if (
            narrow
        ):  # no room beside the chart: the legend goes under it, as wide as the figure allows
            cols = len(handles)
            while True:
                legend = fig.legend(
                    handles,
                    wrapped,
                    loc="lower center",
                    bbox_to_anchor=(0.5, bottom + 0.005),
                    frameon=frameon,
                    fontsize=size,
                    ncols=cols,
                )
                fig.canvas.draw()
                if (
                    float(legend.get_window_extent().width) <= 0.96 * float(fig.bbox.width)
                    or cols == 1
                ):
                    break
                legend.remove()
                cols -= 1
            extent = float(legend.get_window_extent().height) / float(fig.bbox.height)
            ok = extent <= max_h
        else:
            legend = fig.legend(
                handles,
                wrapped,
                loc="upper right",
                bbox_to_anchor=(0.995, 0.995),
                frameon=frameon,
                fontsize=size,
            )
            fig.canvas.draw()
            extent = float(legend.get_window_extent().width) / float(fig.bbox.width)
            ok = extent <= max_frac
        if ok or size <= MIN_PT:
            break
        legend.remove()
        size = max(MIN_PT, size - 1.0)
    if narrow:
        low = bottom + extent + 0.015
        fig.tight_layout(rect=(0.0, low, 1.0, 1.0))
        _fit_inside(fig, ax, (0.01, low, 0.99, 0.99))
        return
    right = max(0.2, 1.0 - extent - 0.01)
    fig.tight_layout(rect=(0.0, bottom, right, 1.0))
    _fit_inside(fig, ax, (0.01, bottom + 0.005, right - 0.01, 0.99))


def _fit_inside(fig: Any, ax: Any, box: tuple[float, float, float, float]) -> None:
    """Shrink and move ``ax`` until everything it draws (names, labels) lies inside ``box``.

    Tight layout cannot do it for an equal-aspect axes with labels hung outside it: the labels
    then ran past the figure's edge or under the legend."""
    x0, y0, x1, y1 = box
    for _ in range(12):
        fig.canvas.draw()
        tb = ax.get_tightbbox(fig.canvas.get_renderer()).transformed(fig.transFigure.inverted())
        scale = min(1.0, (x1 - x0) / tb.width, (y1 - y0) / tb.height)
        pos = ax.get_position()
        cx, cy = pos.x0 + pos.width / 2, pos.y0 + pos.height / 2
        w, h = pos.width * scale, pos.height * scale
        # move so the drawn extent is centred in the box
        dx = (x0 + x1) / 2 - (tb.x0 + tb.width / 2)
        dy = (y0 + y1) / 2 - (tb.y0 + tb.height / 2)
        ax.set_position((cx + dx - w / 2, cy + dy - h / 2, w, h))
        if scale >= 0.9995 and abs(dx) < 5e-4 and abs(dy) < 5e-4:
            break


def footer(fig: Any, texts: list[str], *, fontsize: float) -> float:
    """Write ``texts`` under the chart, centred and wrapped to the figure's width (never cut).

    Returns the figure fraction they take, for ``side_legend_layout``'s ``bottom``."""
    texts = [t for t in texts if t]
    if not texts:
        return 0.0
    width_pt = float(fig.get_figwidth()) * 72.0 * 0.94
    chars = max(16, int(width_pt / (fontsize * 0.6)))
    lines: list[str] = []
    for t in texts:
        lines += textwrap.wrap(t, chars, break_long_words=True, break_on_hyphens=False) or [t]
    fig.text(0.5, 0.01, chr(10).join(lines), ha="center", va="bottom", fontsize=fontsize)
    return 0.01 + len(lines) * fontsize * 1.35 / (float(fig.get_figheight()) * 72.0)
