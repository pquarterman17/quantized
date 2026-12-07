"""The notes and drawn shapes of a statistics figure (``text_fonts["notes"]``; the canvas twin is
``components/Stage/StatNoteLayer.tsx``).

The stage resolves every note and shape of the plot into the axes' own units (a category slot k
stands at x = k, ``0.5 .. n + 0.5``; a numeric axis at its data values) and leaves out those whose
category is not on the axis (``lib/statNotePin.ts``), so what is posted is exactly what the canvas
draws. Here they go through the code of the line figures: ``calc.figure_notes.apply_annotations``
and ``calc.figure_shapes._apply_shapes``::

    {"annotations": [<override note>...], "shapes": [<override shape>...]}

Pure layer: mutates the given figure's main axes.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import matplotlib as mpl

from quantized.calc.figure_note_look import validate_note_looks
from quantized.calc.figure_notes import apply_annotations
from quantized.calc.figure_shapes import _apply_shapes, _validate_shapes
from quantized.calc.figure_stat_axes import _main_axes
from quantized.calc.figure_stat_note_lift import lift_clear_of_caps

__all__ = ["apply_stat_notes", "draw_notes"]


def _share(v: Any, hi: float) -> float | None:
    ok = isinstance(v, (int, float)) and not isinstance(v, bool) and 0 < v <= hi
    return float(v) if ok else None


def _sized(note: Mapping[str, Any], width_pt: float, title_pt: float) -> dict[str, Any]:
    """``note`` with ``size_title`` (a share of the axis title's size: an imported Origin note) or
    ``size_frac`` (a share of the plot's width) turned into ``size`` points."""
    out = {k: v for k, v in note.items() if k not in ("size_frac", "size_title")}
    share = _share(note.get("size_title"), 3.0)
    if share is not None:
        out["size"] = max(4.0, min(200.0, share * title_pt))
        return out
    frac = _share(note.get("size_frac"), 1.0)
    if frac is not None:
        out["size"] = max(4.0, min(200.0, frac * width_pt))
    return out


def apply_stat_notes(fig: Any, spec: Any) -> None:
    """Draw ``spec`` (module doc) on the plot axes; ``None`` or an empty spec changes nothing."""
    if not isinstance(spec, Mapping):
        return
    axes = _main_axes(fig)
    if axes:
        draw_notes(fig, axes[0], spec)


def draw_notes(fig: Any, ax: Any, spec: Mapping[str, Any]) -> None:
    """Draw ``spec`` on the axes ``ax`` (a figure's plot axes, or a page panel's)."""
    notes = list(spec.get("annotations") or [])
    shapes = list(spec.get("shapes") or [])
    if not (notes or shapes):
        return
    validate_note_looks(notes)
    _validate_shapes(shapes)
    size = float(mpl.rcParams["font.size"])
    # a note drawn at a size of its own keeps its share of the plot's width (the axes as they stand)
    width_pt = ax.get_position().width * fig.get_figwidth() * 72.0
    title_pt = float(ax.xaxis.label.get_fontsize())
    notes = lift_clear_of_caps(fig, ax, [_sized(n, width_pt, title_pt) for n in notes])
    apply_annotations(fig, ax, notes, size)  # shapes paint last, over the notes
    _apply_shapes(fig, ax, shapes, size)
