"""The graphic-object header block of an ``.opj`` graph layer.

Every named graph child (axis title, legend, ``Text*``, ``Line*``, ``Rect*``,
curve anchor) starts with one header block. The fields all readers use sit at
fixed offsets of its first 133 bytes (box at 3, position at 19 and 27, attach
flags at 40, name at 70). Newer Origin writers append a few bytes to the same
record, so the block is 137 or 138 bytes long instead of 133: 372 headers in
12 projects of the corpus (the Tsui template set, ``2graphs``,
``2folder-with-graphs``; ledger F-1060). A reader that tested ``size == 133``
lost every title, legend and text label of those pages.
"""

from __future__ import annotations

__all__ = ["OBJECT_HEADER_SIZES", "is_object_header_size"]

#: Block sizes of an object header: the original record and its longer forms.
OBJECT_HEADER_SIZES = frozenset({133, 137, 138})


def is_object_header_size(size: int) -> bool:
    """True when a block of ``size`` bytes can be an object header."""
    return size in OBJECT_HEADER_SIZES
