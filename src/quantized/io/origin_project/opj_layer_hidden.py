"""A layer Origin hides (``layer.show`` = 0) in an ``.opj`` (F-1031).

Bit ``0x20`` of byte 175 of the layer-continuation block is the layer's hidden flag. Origin 2026b
COM read-back (``layer.show``) of every layer of 11 corpus projects: 4 layers carry the bit and
all 4 are hidden, the other 189 (bytes ``0x00``, ``0x02``, ``0x82``) are shown. A hidden layer
draws nothing in Origin, so its plots, text and axes must not reach the page: XRD1's three hidden
layers (a full-page overlay among them) drew colliding tick numbers over the visible panels.
"""

from __future__ import annotations

__all__ = ["layer_hidden"]

_FLAG_OFFSET = 175
_HIDDEN = 0x20


def layer_hidden(layer_payload: bytes) -> bool:
    """``True`` when the layer-continuation block marks its layer hidden."""
    return len(layer_payload) > _FLAG_OFFSET and bool(layer_payload[_FLAG_OFFSET] & _HIDDEN)
