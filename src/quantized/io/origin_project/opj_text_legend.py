"""The legend text of an ``.opj`` layer that is not the ``Legend`` object's swatch list.

**A ``Text`` object of ``\\l(n)`` lines is a legend** (F-640, proven on ``.opju``; F-1551 here).
A legend drawn or pasted as ``Text`` / ``Text<n>`` names its plots like any legend and Origin draws
it as one (``DO.opj`` Graph1 / Graph6 caption their curves this way). A shown object of that name
whose text holds a swatch is added to the layer's legend; with a ``Legend`` object too, the two
merge as the ``.opju`` boxes do (``opju_legend_names.merge_legend_lines``). A hidden one is left
alone (byte 40 bit ``0x10`` of its header, ``opj_title_hidden``).

**A ``Legend`` with no swatch is a note** (:func:`free_text_legend_mark`, F-1061).

Pure library: headers and lines in, lines out.
"""

from __future__ import annotations

import re
from typing import Any

from quantized.io.origin_project.annotation_marks import build_mark
from quantized.io.origin_project.opj_title_hidden import object_hidden
from quantized.io.origin_project.opju_legend_names import merge_legend_lines

__all__ = ["TextLegends", "free_text_legend_mark"]

_TEXT_NAME = re.compile(r"Text\d*\Z")
_ENTRY = re.compile(r"\\l\(\d")


class TextLegends:
    """The ``Text`` legend boxes of one layer, noted header by header."""

    def __init__(self) -> None:
        self._open = False  # the last header was a shown ``Text`` object
        self._boxes: list[tuple[list[str], tuple[float, float] | None]] = []

    def header(self, name: str | None, header: bytes) -> None:
        self._open = bool(name and _TEXT_NAME.match(name)) and not object_hidden(header)

    def take(self, lines: list[str], fracs: tuple[float, float] | None) -> bool:
        """True when ``lines`` (the text of the last header's object) are a legend box's."""
        if not self._open or not any(_ENTRY.search(t) for t in lines):
            return False
        self._open = False
        self._boxes.append((lines, fracs))
        return True

    def merged(
        self, legend: list[str], fracs: tuple[float, float] | None
    ) -> tuple[list[str], tuple[float, float] | None]:
        """``(legend lines, its box place)`` with the ``Text`` boxes added, the ``Legend``
        object's first; unchanged when the layer has none."""
        if not self._boxes:
            return legend, fracs
        groups = [legend] if any(_ENTRY.search(t) for t in legend) else []
        place = fracs if groups else self._boxes[0][1]
        return merge_legend_lines([*groups, *(lines for lines, _ in self._boxes)]), place


def free_text_legend_mark(
    lines: list[str],
    fracs: tuple[float, float] | None,
    ranges: tuple[float, float, float, float],
    logs: tuple[bool, bool],
) -> dict[str, Any] | None:
    """The text of a Legend object that holds no ``\\l(n)`` swatch entry, as a positioned note.

    Origin lets a user type any text into a legend (XRD3 ``Graph4``: "PDF#77-1374 TiNb2O7" and
    "s-TNO-1100-12h", XRD1's sample names). With no swatch it names no curve, so the legend-label
    reader drops it and the page lost the words Origin draws (F-1061). Position: the legend box's
    top-left, the corner every note uses."""
    if not lines or any("\\l(" in t for t in lines):
        return None
    return build_mark(fracs, lines, *ranges, *logs)
