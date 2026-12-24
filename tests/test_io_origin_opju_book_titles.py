"""``.opju`` book titles (ledger F-1533) and column records of every packing (F-1534).

Synthetic bytes in the general shape of a window header and a column property block.
"""

from __future__ import annotations

import pytest

from quantized.io.origin_project import opju_book_title
from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_book_title import add_opju_book_titles, window_label
from quantized.io.origin_project.opju_column_fixed import record_prefix
from quantized.io.origin_project.opju_curve_token import column_id_records
from quantized.io.origin_project.windows import BookMeta


def _pack(raw: bytes) -> bytes:
    """The writer's token stream: runs of three or more packed, the rest literal."""
    out, lit, i = bytearray(), bytearray(), 0

    def flush() -> None:
        while lit:
            part = lit[:127]
            del lit[:127]
            out.append(len(part))
            out.extend(part)

    while i < len(raw):
        n = 1
        while i + n < len(raw) and raw[i + n] == raw[i] and n < 66:
            n += 1
        if n < 3:
            lit.append(raw[i])
            i += 1
            continue
        flush()
        out.extend([0x80 | (n - 3)] if raw[i] == 0 else [0xC0 | (n - 3), raw[i]])
        i += n
    flush()
    return bytes(out)


def _varint(n: int) -> bytes:
    return bytes([n]) if n < 0x80 else bytes([n & 0x7F | 0x80, n >> 7])


def _window(name: str, label: bytes, *, fixed: int = 195) -> bytes:
    raw = bytearray(fixed)
    raw[2 : 2 + len(name)] = name.encode()
    raw[111] = 0xAA
    raw[-3] = 0x7F
    packed = _pack(bytes(raw))
    text = label + b"\x00" if label else b""
    return (
        b"\x0a\x00\x80" + _varint(len(packed)) + packed + _varint(len(text)) + text
        + b"\x00\x0a\xc4\x01"
    )  # fmt: skip


@pytest.mark.parametrize(
    ("label", "want"),
    [
        (b"Run 7, cooled", "Run 7, cooled"),
        ("Größe µm".encode(), "Größe µm"),
        (b"", ""),
        (b"t" * 200, "t" * 200),
        (b"all.csv\r\npart_1\r\npart_2", "all.csv\r\npart_1\r\npart_2"),
    ],
)
def test_the_label_follows_the_unpacked_header(label: bytes, want: str) -> None:
    assert window_label(_window("Book1", label), 0) == want


def test_a_header_of_another_shape_has_no_label() -> None:
    assert window_label(_window("Book1", b"Title", fixed=180), 0) is None
    assert window_label(b"\x0a\x00\x80\x05\x02ab", 0) is None
    assert window_label(b"\x01" * 40, 0) is None


def test_books_take_the_first_line_and_a_name_used_twice_takes_none(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    windows = [("A1", b"all.csv\r\npart"), ("B1", b""), ("C1", b"x"), ("C1", b"y")]
    windows += [("D1", b"\r\nz")]
    b, starts = b"", []
    for name, label in windows:
        starts.append((len(b), name))
        b += _window(name, label)
    monkeypatch.setattr(opju_book_title, "span_pages", lambda _b, _p: starts)
    metas = {"C1": BookMeta("C1", "kept")}
    titles = add_opju_book_titles(metas, b, ["A1@2", "B1", "C1"])
    assert titles == {"A1": "all.csv", "B1": "B1", "D1": "D1"}
    assert {k: m.long_name for k, m in metas.items()} == {
        "C1": "kept", "A1": "all.csv", "B1": "B1"
    }  # fmt: skip


def _block(cid: int, name: str, begin: int = 0, end: int = 0) -> bytes:
    raw = bytearray(519)
    raw[0], raw[6], raw[0x1E] = 0x10, 9, 9
    raw[4:6] = cid.to_bytes(2, "little")
    raw[7:11], raw[11:15] = begin.to_bytes(4, "little"), end.to_bytes(4, "little")
    raw[0x12 : 0x12 + len(name)] = name.encode()
    raw[0x25:0x27] = b"\x21\x61"
    raw[1] = 1 if cid == 0x0E else 0
    tokens = _pack(bytes(raw))
    assert rle_expand(tokens, 0, len(tokens), 519) == bytes(raw)
    return b"\x80" + bytes([len(tokens)]) + tokens


@pytest.mark.parametrize(
    ("cid", "name"),
    [
        (0x0909, "VA"),  # the id and the flag after it are one repeat token
        (0x0E, "N"),  # a non-zero byte before the id: one longer literal
        (0x1234, "AAA"),  # the name is a repeat token right after a zero run
        (0x41, "B"),
    ],
)
def test_a_column_record_is_found_and_read_in_every_packing(cid: int, name: str) -> None:
    b = b"\x00" * 9 + _block(cid, name) + b"\x00" * 9
    ((off, got, _fields),) = column_id_records(b, 0, len(b))
    assert (off, got) == (11, cid)
    prefix = record_prefix(b, off)
    assert prefix is not None
    buf = prefix[0]
    assert buf[0x12 : 0x12 + len(name) + 1] == name.encode() + b"\x00" and buf[0x25:0x27] == b"!a"
    assert column_id_records(b, 12, len(b)) == []  # outside the span asked for
