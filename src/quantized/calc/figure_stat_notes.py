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

__all__ = ["apply_stat_notes", "draw_notes"]


def _sized(note: Mapping[str, Any], width_pt: float) -> dict[str, Any]:
    """``note`` with its ``size_frac`` (a share of the plot's width) turned into ``size`` points."""
    out = {k: v for k, v in note.items() if k != "size_frac"}
    frac = note.get("size_frac")
    if isinstance(frac, (int, float)) and not isinstance(frac, bool) and 0 < frac <= 1:
        out["size"] = max(4.0, min(200.0, float(frac) * width_pt))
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
    notes = [_sized(n, width_pt) for n in notes]
    apply_annotations(fig, ax, notes, size)  # shapes paint last, over the notes
    _apply_shapes(fig, ax, shapes, size)
