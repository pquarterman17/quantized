"""The paper halo of an imported note that data or a tick crosses (twin of ``lib/noteFace.ts``).

An imported Origin note (a ``corner`` text box without a box of its own) that a curve, a symbol, a
tick mark or a tick label crosses gets a paper-coloured stroke round its glyphs, so its text reads
and the data is hidden only right at the strokes (a box would cut a peak's tip). Drawing only:
the note keeps its place and text; a note nobody crosses is not touched. Run on the probe after
``keep_notes_in_frame``; returns the operations the real figure replays. Pure layer.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from quantized.calc.figure_ink_hits import marker_hits, tick_hits, ticks_under
from quantized.calc.figure_legend_fit import _paper, curve_hits
from quantized.calc.figure_text_halo import add_halo

__all__ = ["HALO_PT", "face_notes"]

HALO_PT = 3.0  # the paper-coloured stroke round every glyph; the canvas strokes 4 px


def _op(ai: int, ti: int, paper: Any) -> Callable[[Any], None]:
    def op(fig: Any) -> None:
        ax = fig.axes[ai]
        note = ax.texts[ti]
        note._qz_halo = True  # the overlap checks read it
        if getattr(note, "_qz_runs", False):  # a rich note: its overlay draws a halo per run
            note._qz_halo_rich = (paper, HALO_PT)
            return

        def targets(_renderer: Any) -> list[Any]:
            return [note]

        def box_of(one: Any, renderer: Any) -> Any:
            return one.get_window_extent(renderer).padded(HALO_PT * fig.dpi / 72.0)

        order = ax.__dict__.setdefault("_qz_faced", [])
        order.append(note)

        def keep(renderer: Any) -> list[Any]:
            later = [box_of(n, renderer) for n in order[order.index(note) + 1 :]]
            return [
                t
                for t in ticks_under(fig, box_of(note, renderer), renderer)
                if not any(t.get_window_extent(renderer).overlaps(b) for b in later)
            ]

        add_halo(ax, targets, paper, HALO_PT, note.get_zorder(), keep=keep)

    return op


def face_notes(fig: Any) -> list[Callable[[Any], None]]:
    """Give every crossed imported note of the probe ``fig`` its halo (applied here); the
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
