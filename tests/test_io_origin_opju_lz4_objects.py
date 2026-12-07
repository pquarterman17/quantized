"""The LZ4-packed object attachments of an ``.opju`` (ledger F-583).

``<name> 05 01 <n varint> 00 <size u32> <LZ4 block>``: ``unpack_objects`` splices the decoded bytes
in the place of the compressed ones. The synthetic blocks are built by a small LZ4 writer here (a
literal run, then matches), never by the decoder under test.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from origin_corpus import has_project, origin_corpus_dir
from origin_packing import pack_record
from quantized.io.origin_project.opju_blocks import lz4_block
from quantized.io.origin_project.opju_curve_token import CURVE_TOKEN
from quantized.io.origin_project.opju_lz4_objects import OBJECT_NAME, object_blocks, unpack_objects
from quantized.io.origin_project.opju_style_record import opju_style_record


def _ext(n: int) -> bytes:
    out = bytearray()
    while n >= 255:
        out.append(255)
        n -= 255
    out.append(n)
    return bytes(out)


def lz4_encode(parts: list[tuple[str, object]]) -> bytes:
    """LZ4 block from ``("lit", bytes)`` and ``("match", (offset, length))`` parts: each match
    follows the literals before it; the block ends on literals."""
    out = bytearray()
    lit = b""
    for kind, value in parts:
        if kind == "lit":
            lit += bytes(value)  # type: ignore[arg-type]
            continue
        offset, length = value  # type: ignore[misc]
        ll, ml = len(lit), length - 4
        out.append((min(ll, 15) << 4) | min(ml, 15))
        if ll >= 15:
            out += _ext(ll - 15)
        out += lit + offset.to_bytes(2, "little")
        if ml >= 15:
            out += _ext(ml - 15)
        lit = b""
    out.append(min(len(lit), 15) << 4)
    if len(lit) >= 15:
        out += _ext(len(lit) - 15)
    return bytes(out + lit)


def _varint(n: int) -> bytes:
    out = bytearray()
    while True:
        low = n & 0x7F
        n >>= 7
        out.append(low | (0x80 if n else 0))
        if not n:
            return bytes(out)


def attachment(decoded: bytes, packed: bytes, *, size: int | None = None) -> bytes:
    """``_SEPD 05 01 <n> 00 <size> <packed>`` as the file frames an object attachment."""
    n = 4 + len(packed)
    return OBJECT_NAME + _varint(n) + b"\x00" + (len(decoded) if size is None else size).to_bytes(
        4, "little"
    ) + packed


def _token_with_match() -> tuple[bytes, bytes]:
    """A curve token whose style data repeats a 40-byte run, which LZ4 writes as a match into the
    first copy (so a raw search of the packed block meets the token half copied), and the decoded
    bytes that hold it plain."""
    pattern = bytes((i * 11) % 251 + 1 for i in range(40))
    rec = bytearray(519)
    rec[0] = 1
    rec[4:7] = (3).to_bytes(2, "little") + b"	"
    rec[76] = 0xC8
    rec[380:420] = pattern
    rec[420:460] = pattern
    rec[460:510] = bytes((i * 7) % 253 + 1 for i in range(50))
    obj = pack_record(bytes(rec))[0]
    at = obj.find(pattern)
    assert obj[at + 40 : at + 80] == pattern
    packed = lz4_encode([("lit", obj[: at + 40]), ("match", (40, 40)), ("lit", obj[at + 80 :])])
    assert lz4_block(packed, len(obj)) == obj
    return obj, packed


def test_a_token_that_lz4_writes_as_a_match_is_read_plain_after_unpacking() -> None:
    decoded, packed = _token_with_match()
    b = b"\x00" * 7 + attachment(decoded, packed) + b"\x00" * 5
    assert [t for t in CURVE_TOKEN.finditer(b) if opju_style_record(b, t.start() + 3)] == []
    (blk,) = object_blocks(b)
    assert blk[2] == decoded
    spliced = unpack_objects(b)
    assert decoded in spliced and len(spliced) > len(b)
    found = [t for t in CURVE_TOKEN.finditer(spliced) if opju_style_record(spliced, t.start() + 3)]
    assert len(found) == 1
    assert unpack_objects(spliced) is spliced  # an unpacked file is not unpacked again


def test_a_block_that_does_not_decode_to_its_stated_size_is_left_alone() -> None:
    decoded, packed = _token_with_match()
    wrong_size = attachment(decoded, packed, size=len(decoded) + 1)
    for bad in (wrong_size, attachment(decoded, packed[:-3])):
        b = b"\x00" * 7 + bad
        assert object_blocks(b) == []
        assert unpack_objects(b) is b


def test_text_that_only_looks_like_a_frame_is_no_object() -> None:
    assert object_blocks(OBJECT_NAME) == []
    assert object_blocks(OBJECT_NAME + b"\xff\xff\xff\xff\xff\xff\xff") == []
    assert object_blocks(OBJECT_NAME + b"\x20\x01" + bytes(40)) == []  # the byte after n is not 0


_CORPUS = "origin/public"


@pytest.mark.realdata
def test_realdata_every_curve_token_inside_an_object_block_expands_exactly() -> None:
    """The 232 curve tokens of the public corpus that do not expand lie inside these blocks: after
    unpacking every token of a block is a record (the census: 216 blocks, 1,946 tokens, 49
    projects); computed at run time."""
    root = origin_corpus_dir().parent / _CORPUS
    if not root.is_dir():
        pytest.skip("public corpus not present")
    blocks = tokens = ok = 0
    for path in sorted(root.glob("**/*.opju")):
        if not has_project(path):
            continue
        for _s, _e, raw in object_blocks(Path(path).read_bytes()):
            blocks += 1
            for t in CURVE_TOKEN.finditer(raw):
                tokens += 1
                ok += opju_style_record(raw, t.start() + 3) is not None
    if blocks == 0:
        pytest.skip("no object blocks in this corpus")
    assert tokens > 0 and ok == tokens, (blocks, tokens, ok)
