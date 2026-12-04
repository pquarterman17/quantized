"""A legend is the object whose text names plots, whatever Origin called it (F-640 to F-649).

**The gap.** The import knew one legend object: the one named ``Legend``. Origin names an
object by its creation: a legend COPIED from another graph (a box drawn once, pasted onto
twelve pages) is ``Text6`` or ``Text7`` there, and its text is the same ``\\l(1) C`` / ``\\l(2) M``
lines. Origin draws it as the layer's legend; the import counted no ``Legend`` object, said
``show_legend: False`` (a wrong statement) and left the curves on their column letters.
Census over the public corpus (``legend_names`` probe): 836 legend texts in an object named
``Legend``, 22 in ``Text`` / ``Text<n>`` (7 projects, 22 layers).

**The rule.** A visible text object named ``Text`` or ``Text<n>`` whose text holds ``\\l(n)``
swatch lines is a legend of its layer. Then:

* With no object named ``Legend``, that object IS the legend: labels, box place, point size,
  title, listing (``legend_unlisted``) and ``show_legend`` come from the same readers as a
  ``Legend`` object's. Its text is never also a note.
* With a ``Legend`` AND such an object, or with two or more of them, the app has ONE legend
  per layer. It lists the plots of every box, in stream order, at the FIRST box's place. When
  two boxes name the same plot (the same ``\\l(n)``, or the same ``\\l(layer.plot)``) the first
  box's caption wins and the repeat is dropped. A line that is not an entry (a title) is kept
  from the first box only. The row order is the app's own (plot order), not the text's.
* A hidden object stays hidden: it is not a legend, and a layer whose only legend is hidden
  still says ``show_legend: False``.
* Two objects named ``Legend``, or an object name shared by two objects of the window, are not
  decided here (the readers already refuse them): no object is adopted, fail closed.

Pure library: records in, positions out. ``opju_text_records`` unpacks the objects.
"""

from __future__ import annotations

import re
from collections.abc import Sequence

from quantized.io.origin_project.figure_text import (
    _LEGEND_DOTTED_RE,
    _LEGEND_LINE_RE,
    _LEGEND_SEG_RE,
)
from quantized.io.origin_project.opju_text_records import TextRecord, record_at

__all__ = ["adopted_legends", "merge_legend_lines"]

_ENTRY = re.compile(r"\\l\(\d")
_TEXT_NAME = re.compile(r"Text\d*\Z")


def adopted_legends(
    headers: Sequence[tuple[int, str]], records: Sequence[TextRecord]
) -> list[tuple[int, TextRecord]]:
    """``(header position, record)`` of each text object adopted as a legend, in stream order.

    ``headers`` are the window's object-name headers (``opju_figure_text._object_headers``),
    ``records`` its unpacked text records. Empty when the window holds no such object, or when
    two objects are named ``Legend`` (module docstring).
    """
    names = [n for _, n in headers]
    if sum(1 for n in names if n.lower() == "legend") > 1:
        return []
    out: list[tuple[int, TextRecord]] = []
    for pos, name in headers:
        if not _TEXT_NAME.match(name) or names.count(name) != 1:
            continue
        rec = record_at(list(records), pos, name)
        if rec is None or rec.hidden or not rec.text or not _ENTRY.search(rec.text):
            continue
        out.append((pos, rec))
    return out


def _key(seg: str) -> tuple[int | None, int, int] | None:
    """The plot a legend segment names: ``(layer or None, plot)`` plus a tag, or ``None``."""
    m = _LEGEND_DOTTED_RE.match(seg)
    if m:
        return int(m.group(1)), int(m.group(2)), 1
    m2 = _LEGEND_LINE_RE.match(seg)
    return (None, int(m2.group(1)), 0) if m2 else None


def merge_legend_lines(objects: Sequence[Sequence[str]]) -> list[str]:
    """The lines of one legend made from the lines of several boxes (module docstring).

    The first box's lines stay whole. Of every later box only the entries whose plot no earlier
    box names are kept, one per line; its title lines are dropped.
    """
    seen: set[tuple[int | None, int]] = set()
    out: list[str] = []
    for i, lines in enumerate(objects):
        for line in lines:
            for seg in (s for s in _LEGEND_SEG_RE.split(line) if s.strip()):
                key = _key(seg)
                if key is None:
                    if i == 0:
                        out.append(seg)
                elif i == 0 or (key[0], key[1]) not in seen:
                    seen.add((key[0], key[1]))
                    out.append(seg)
    return out
