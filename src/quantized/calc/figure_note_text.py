"""An imported Origin note as a plain text box in the export (F-347).

On screen (``frontend/src/lib/annotationGeometry.ts``) an annotation with ``corner: true`` is the
text's TOP-LEFT corner at ``(x, y)``: no anchor dot, no 6 px offset, and a line break in the text
starts a new line (line height 1.3 x the font size, the canvas' own). Every other annotation keeps
the dot with the label 4.5 pt right of it and above it.
``tests/fixtures/wire/note_corner.json`` pins both sides to the same numbers.

The corner is the box's corner as drawn: Origin stores it as the screen's left and top even on a
reversed axis (F-341), so the data point is the screen corner and nothing is mirrored here. The
text is never clipped to the axes, as on screen, where a note is drawn wherever its corner is on
the canvas.

Pure layer: mapping in, kwargs out.
"""

from __future__ import annotations

from typing import Any

__all__ = ["CORNER_LINE_SPACING", "corner_kwargs", "corner_text", "is_corner"]

_CENTRED = {
    "tc": ("top", "center"),
    "bc": ("bottom", "center"),
    "cc": ("center", "center"),
    # Origin's anchors 7, 3 and 9 (F-1001): the point is that corner of the box
    "tr": ("top", "right"),
    "bl": ("bottom", "left"),
    "br": ("bottom", "right"),
}

CORNER_LINE_SPACING = 1.3  # line height as a multiple of the font size, the canvas' fontPx * 1.3


def is_corner(ann: Any) -> bool:
    """Whether the annotation is an imported text box: ``corner`` is ``true`` (the point is the
    top-left corner), ``"tc"`` / ``"bc"`` (top / bottom centre: Origin's anchor 4 / 6, F-365),
    ``"cc"`` (its centre, F-665) or ``"tr"`` / ``"bl"`` / ``"br"`` (Origin's anchors 7 / 3 / 9,
    F-1001)."""
    return bool(ann.get("corner") is True or ann.get("corner") in _CENTRED)


def corner_kwargs(anchor: Any = True) -> dict[str, Any]:
    """The ``ax.annotate`` keywords that put the text's top-left corner on the point, or with
    ``anchor`` ``"tc"`` / ``"bc"`` its top / bottom centre."""
    va, ha = _CENTRED.get(anchor, ("top", "left"))
    return {
        "xytext": (0.0, 0.0),
        "textcoords": "offset points",
        "va": va,
        "ha": ha,
        "multialignment": ha if ha == "center" else "left",  # the screen keeps the rows flush left
        "linespacing": CORNER_LINE_SPACING,
        "annotation_clip": False,
    }


def corner_text(text: str) -> str:
    """The text with every line break as a plain line feed (the canvas splits on CR-LF or LF;
    matplotlib draws a carriage return as a missing glyph)."""
    return text.replace("\r\n", "\n").replace("\r", "\n")
