"""Committed slices and text labels drawn over a 2-D map figure (split out of ``figure_map``)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from matplotlib import patheffects

from quantized.calc.figure_labels import safe_mathtext_label

__all__ = ["draw_marks"]


def draw_marks(
    ax: Any, lines: Sequence[Sequence[float]], labels: Sequence[Mapping[str, Any]], size: float
) -> None:
    """Slices as dashed lines and labels as boxed text, in data coordinates;
    the axis limits are restored so a mark never widens the frame. White with
    a dark halo reads over every colormap, as the canvas' accent does on its
    dark theme."""
    if not lines and not labels:
        return
    xlim, ylim = ax.get_xlim(), ax.get_ylim()
    halo = [patheffects.withStroke(linewidth=2.6, foreground="black")]
    for line in lines:
        x0, y0, x1, y1 = (float(v) for v in line)
        ax.plot([x0, x1], [y0, y1], color="white", lw=1.25, ls=(0, (6, 3)), path_effects=halo)
    for lab in labels:
        ax.text(
            float(lab["x"]), float(lab["y"]), safe_mathtext_label(str(lab["text"])),
            ha="center", va="center", fontsize=size * 0.85,
            bbox={"boxstyle": "round,pad=0.25", "fc": "white", "ec": "0.35", "alpha": 0.85},
        )
    ax.set_xlim(xlim)
    ax.set_ylim(ylim)
