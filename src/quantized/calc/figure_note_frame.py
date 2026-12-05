"""Keep an imported note inside its plot frame (the export twin of ``lib/noteKeepInFrame.ts``).

A note of an Origin page (a ``corner`` text box) that starts INSIDE its frame but runs over the
frame's edge is moved back inside by the overlap, and made smaller (never below
:data:`MIN_PX`) only when it is larger than the frame itself. A note whose own corner is off the
frame stays where Origin put it. Drawing only: the saved place is not changed. The numbers are
pinned by ``tests/fixtures/wire/note_in_frame.json``, which a vitest and a pytest both read.

Pure layer: mutates the given figure's notes.
"""

from __future__ import annotations

import math
from typing import Any

__all__ = ["MIN_PX", "keep_in_frame", "keep_notes_in_frame", "mark_corner_note", "shift_into"]

MIN_PX = 6.0  # the smallest text size (CSS px) a note is shrunk to
_EPS = 0.5
PAD_PT = 2.25  # a moved box stands this far inside the frame line, not on it (3 px on the canvas)


def mark_corner_note(note: Any) -> None:
    """Tag a drawn corner note so :func:`keep_notes_in_frame` finds it."""
    note._qz_corner = True


def shift_into(lo: float, size: float, start: float, end: float) -> float:
    """How far the span ``lo .. lo + size`` moves to stand in ``start .. end``; its start wins
    when it is longer than the room."""
    move = min(0.0, end - (lo + size))
    return max(move, start - lo) if lo + move < start else move


def keep_in_frame(
    box: tuple[float, float, float, float],
    frame: tuple[float, float, float, float],
    size_px: float,
    pad: float = 0.0,
) -> tuple[float, float, float] | None:
    """``(dx, dy, k)`` that puts ``box`` inside ``frame`` less ``pad`` on every side (both ``left,
    top, width, height``, y DOWN), or ``None`` when its corner is off the frame or nothing
    crosses."""
    left, top, w, h = box
    f_left, f_top, f_w, f_h = frame[0] + pad, frame[1] + pad, frame[2] - 2 * pad, frame[3] - 2 * pad
    e_left, e_top, e_w, e_h = frame  # its corner is judged against the frame line itself
    starts = (
        e_left - _EPS <= left <= e_left + e_w + _EPS and e_top - _EPS <= top <= e_top + e_h + _EPS
    )
    if not starts or not (w > 0 and h > 0):
        return None
    k = max(MIN_PX / size_px, min(1.0, f_w / w, f_h / h))
    k = min(k, 1.0)
    dx = shift_into(left, w * k, f_left, f_left + f_w)
    dy = shift_into(top, h * k, f_top, f_top + f_h)
    return (dx, dy, k) if (dx or dy or k < 1.0) else None


def keep_notes_in_frame(fig: Any) -> int:
    """Move every tagged note of ``fig`` that crosses its axes' frame; returns how many moved."""
    renderer = fig.canvas.get_renderer()
    moved = 0
    for ax in fig.axes:
        frame = ax.get_window_extent(renderer)
        for note in ax.texts:
            if not getattr(note, "_qz_corner", False) or not note.get_visible():
                continue
            box = note.get_window_extent(renderer)
            if not all(math.isfinite(v) for v in (box.x0, box.x1, box.y0, box.y1)):
                continue
            size = float(note.get_fontsize())
            fit = keep_in_frame(
                (box.x0, frame.y1 - box.y1, box.width, box.height),
                (frame.x0, 0.0, frame.width, frame.height),
                size * 96.0 / 72.0,
                PAD_PT * fig.dpi / 72.0,
            )
            if fit is None:
                continue
            dx, dy, k = fit
            if k < 1.0:
                note.set_fontsize(size * k)
            x0, y0 = note.xyann
            scale = 72.0 / fig.dpi
            note.xyann = (x0 + dx * scale, y0 - dy * scale)  # y of the box is DOWN, the offset UP
            moved += 1
    return moved
