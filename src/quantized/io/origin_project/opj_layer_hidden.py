"""A layer Origin hides (``layer.show`` = 0), in an ``.opj`` (F-1031) and an ``.opju`` (F-1526).

Bit ``0x20`` of byte 175 of the layer-continuation block is the layer's hidden flag. Origin 2026b
COM read-back (``layer.show``) of every layer of 11 corpus projects: 4 layers carry the bit and
all 4 are hidden, the other 189 (bytes ``0x00``, ``0x02``, ``0x82``) are shown. A hidden layer
draws nothing in Origin, so its plots, text and axes must not reach the page: XRD1's three hidden
layers (a full-page overlay among them) drew colliding tick numbers over the visible panels.

An ``.opju`` layer record is the same record in sparse form (``opju_layer_record``), and the flag is
the same byte: COM ``layer.show`` over 3,102 layers, 21 hidden (``0xA2``, ``0x22``) and 3,081 shown.
Two of the shown ones hold ``0x20`` alone, so the flag counts only with bit ``0x02`` beside it.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_layer_record import authenticated_record, expand_sparse

__all__ = ["layer_hidden", "opju_layer_hidden"]

_FLAG_OFFSET = 175
_HIDDEN = 0x22


def layer_hidden(layer_payload: bytes) -> bool:
    """``True`` when the layer-continuation block marks its layer hidden."""
    return len(layer_payload) > _FLAG_OFFSET and layer_payload[_FLAG_OFFSET] & _HIDDEN == _HIDDEN


def opju_layer_hidden(b: bytes, anchor: int) -> bool:
    """``True`` when the ``.opju`` layer record at ``anchor`` authenticates and marks its layer
    hidden; a record that does not authenticate hides nothing."""
    if authenticated_record(b, anchor) is None:
        return False
    return layer_hidden(expand_sparse(b, anchor, _FLAG_OFFSET + 1) or b"")
