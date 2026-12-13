"""A synthetic ``.opju`` text object in the grammar Origin writes (F-441), for the tests.

``text_object`` builds the two run-length packed blocks (``80 <clen> <tokens>``): a header of
``header_len`` unpacked bytes (type 0, the page box, the position as two f64, the attach nibble and
the hidden bit, the name) and a body of 103 / 111 bytes (rotation, font size, ``halign``, the anchor
code), then the text as ``<tlen> <text> 00``. The packing is the canonical one, so the old
name-header shape (``8a 01 10 83 <len> <name>``) also appears in it, as in Origin's files.
"""

from __future__ import annotations

import struct

from test_io_origin_opju_drawn_shapes import _block

ANCHOR_CODE = {1: 0x00, 0: 0x80, 4: 0x06, 6: 0x0E, 3: 0x08, 7: 0x02, 9: 0x0A, 5: 0x26}


def text_object(
    name: str,
    text: str,
    a: float = 0.25,
    b: float = 0.5,
    *,
    attach: int = 0,
    hidden: bool = False,
    anchor: int = 1,
    halign: int = 0,
    rot: int = 0,
    size: tuple[int, int] | None = (900, 300),
    box_left_top: tuple[int, int] = (0, 0),
    header_len: int = 138,
    font: int = 22,
    colour: int = 0,
    text_bytes: bytes | None = None,
    body_len: int | None = None,
    frame: tuple[int, int] | None = None,
    fill: int | None = None,
    shade: int = 0,
) -> bytes:
    """``frame`` is ``(line width in 1/500 pt, line ocolor)``, ``fill`` the fill ocolor and
    ``shade`` its transparency in percent; every one absent is Origin's own "none"."""
    head = bytearray(header_len)
    head[49] = 1  # a non-zero byte so the zero run before ``10`` packs as ``8a`` (13 zeros)
    head[63] = 0x10
    w, h = size if size is not None else (0, 0)
    struct.pack_into("<4h", head, 3, *box_left_top, box_left_top[0] + w, box_left_top[1] + h)
    struct.pack_into("<2d", head, 19, a, b)
    head[40] = attach | (0x10 if hidden else 0)
    head[70 : 70 + len(name)] = name.encode()
    struct.pack_into("<I", head, 107, colour)
    head[111] = shade
    body = bytearray(body_len or (103 if header_len < 150 else 111))
    struct.pack_into("<H", body, 2, rot)
    struct.pack_into("<H", body, 4, font)
    body[8] = {0: 0x00, 1: 0x06}[halign]
    none = 0xFFFFFFFC
    struct.pack_into("<I", body, 26, none if fill is None else fill)
    struct.pack_into("<H", body, 40, frame[0] if frame else 250)
    struct.pack_into("<I", body, 42, frame[1] if frame else none)
    body[60] = 6  # the zero run before the style run is then exactly 27 bytes (``98 07 7c ..``)
    body[88:95] = bytes([0x7C, 0, 0x7C, 0, 0x7C, 0, 0x7C])
    if len(body) > 102:
        body[102] = ANCHOR_CODE[anchor]
    raw = (text_bytes if text_bytes is not None else text.encode()) + b"\x00"
    n = len(raw)
    length = bytes([n]) if n < 0x80 else bytes([0x80 | n & 0x7F, n >> 7])
    return (
        b"\x00" * 4
        + _block(bytes(head))
        + b"\x00"
        + _block(bytes(body))
        + length
        + raw
        + b"\x00\x0a\x00\x00\x00"
        + b"\x00" * 6
    )
