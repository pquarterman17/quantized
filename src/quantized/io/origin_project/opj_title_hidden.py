"""An axis title Origin hides, in an ``.opj`` (F-1070).

The header block of every graph-child object (:mod:`opj_object_header`) holds its visibility in
bit ``0x10`` of byte 40, the same flag the ``.opju`` reader proves (F-214: ``0x22`` / ``0x02``
shown, ``0x32`` / ``0x12`` hidden). A layer whose axis Origin hides keeps its title object with the
text and ``show`` = 0, so a hidden object must read no title and the figure must say the axis is
hidden (``x_title_hidden`` / ``y_title_hidden`` / ``y2_title_hidden``, present and ``True`` only
when proven), so the plot draws nothing there rather than a label made from the column names.

Proven means ONE object of that name in the layer carrying the bit; two objects of one name prove
nothing (fail closed, F-330).
"""

from __future__ import annotations

__all__ = ["TitleVisibility"]

_FLAG_OFFSET = 40
_HIDDEN = 0x10
_AXIS = {"XB": "x", "YL": "y", "YR": "y2"}


class TitleVisibility:
    """The visibility flags of one layer's axis-title objects, noted header by header."""

    def __init__(self) -> None:
        self._flags: dict[str, list[bool]] = {}

    def note(self, name: str | None, header: bytes) -> None:
        """Record the title object whose header block is ``header`` (any other object is ignored)."""
        if name in _AXIS and len(header) > _FLAG_OFFSET:
            self._flags.setdefault(_AXIS[name], []).append(bool(header[_FLAG_OFFSET] & _HIDDEN))

    def hidden(self) -> frozenset[str]:
        """The axes (``x`` / ``y`` / ``y2``) whose single title object is proven hidden."""
        return frozenset(a for a, flags in self._flags.items() if len(flags) == 1 and flags[0])
