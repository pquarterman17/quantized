"""The paper face of an imported note that data or a tick crosses (twin of ``lib/noteFace.ts``).

An imported Origin note (a ``corner`` text box without a box of its own) that a curve, a symbol, a
tick mark or a tick label crosses is drawn on the plot's paper colour at :data:`FACE_ALPHA`, as an
imported legend is (``figure_legend_fit``). Drawing only: the note keeps its place and text; a note
nobody crosses is not touched. Run on the probe after ``keep_notes_in_frame``; returns the
operations the real figure replays. Pure layer.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from quantized.calc.figure_ink_hits import marker_hits, tick_hits
from quantized.calc.figure_legend_fit import FACE_ALPHA, _paper, curve_hits

__all__ = ["face_notes"]

_PAD = 0.15  # the face stands this far (share of the text size) around the text


def _op(ai: int, ti: int, paper: Any) -> Callable[[Any], None]:
    def op(fig: Any) -> None:
        note = fig.axes[ai].texts[ti]
        note.set_bbox(
            {
                "boxstyle": f"square,pad={_PAD}",
                "facecolor": paper,
                "alpha": FACE_ALPHA,
                "edgecolor": "none",
            }
        )

    return op


def face_notes(fig: Any) -> list[Callable[[Any], None]]:
    """Give every crossed imported note of the probe ``fig`` its face (applied here); the
    operations are returned for the real figure."""
    rend = fig.canvas.get_renderer()
    ops: list[Callable[[Any], None]] = []
    for ai, ax in enumerate(fig.axes):
        for ti, note in enumerate(ax.texts):
            if (
                not getattr(note, "_qz_corner", False)
                or getattr(note, "_qz_framed", False)
                or not note.get_visible()
                or not note.get_text().strip()
            ):
                continue
            bb = note.get_window_extent(rend)
            if curve_hits(fig, bb) + marker_hits(fig, bb) + tick_hits(fig, bb) < 1:
                continue
            op = _op(ai, ti, _paper(fig, ax))
            op(fig)
            ops.append(op)
    return ops
