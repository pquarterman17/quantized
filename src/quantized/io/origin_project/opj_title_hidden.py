"""An axis title Origin hides, in an ``.opj`` (F-1065).

The header block of every graph-child object (:mod:`opj_object_header`) holds its visibility in
bit ``0x10`` of byte 40, the same flag the ``.opju`` reader proves (F-214: ``0x22`` / ``0x02``
shown, ``0x32`` / ``0x12`` hidden). A layer whose axis Origin hides keeps its title object with the
text and ``show`` = 0, so a hidden object must read no title and the figure must say the axis is
hidden (``x_title_hidden`` / ``y_title_hidden`` / ``y2_title_hidden``, present and ``True`` only
when proven), so the plot draws nothing there rather than a label made from the column names.

Proven means ONE object of that name in the layer carrying the bit; two objects of one name prove
nothing (fail closed, F-330).

**An automatic title (F-1528).** The text scan of the layer drops the code ``%(?X)`` / ``%(?Y)``
(too few letters to be a word), so a shown title object that holds it read no title and the plot
drew a list of every column. :meth:`TitleVisibility.auto` gives the code back, for
``opju_auto_titles`` to resolve from the first curve as it does for an ``.opju``.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_auto_titles import auto_code
from quantized.io.origin_project.origin_richtext import clean_richtext

__all__ = ["TitleVisibility", "object_hidden"]

_FLAG_OFFSET = 40
_HIDDEN = 0x10
_AXIS = {"XB": "x", "YL": "y", "YR": "y2"}


def object_hidden(header: bytes) -> bool:
    """Whether the graph-child object of this header block is hidden (bit ``0x10`` of byte 40)."""
    return len(header) > _FLAG_OFFSET and bool(header[_FLAG_OFFSET] & _HIDDEN)


class TitleVisibility:
    """The visibility flags of one layer's axis-title objects, noted header by header."""

    def __init__(self) -> None:
        self._flags: dict[str, list[bool]] = {}
        self._codes: dict[str, str] = {}

    def note(self, name: str | None, header: bytes) -> None:
        """Record the title object whose header is ``header`` (any other object is ignored)."""
        if name in _AXIS and len(header) > _FLAG_OFFSET:
            self._flags.setdefault(_AXIS[name], []).append(bool(header[_FLAG_OFFSET] & _HIDDEN))

    def text(self, bucket: str, text: str | None) -> None:
        """Record the text of a title object (``bucket`` is its field) that is one auto code."""
        if text and "%(?" in text and auto_code(code := clean_richtext(text).strip()):
            self._codes.setdefault(bucket.removesuffix("_title"), code)

    def auto(self, axis: str) -> str:
        """The auto code of ``axis``' single, shown title object, else ``""``."""
        return self._codes.get(axis, "") if self._flags.get(axis) == [False] else ""

    def hidden(self) -> frozenset[str]:
        """The axes (``x`` / ``y`` / ``y2``) whose single title object is proven hidden."""
        return frozenset(a for a, flags in self._flags.items() if len(flags) == 1 and flags[0])
