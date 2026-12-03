""".opju column labels with a run of equal characters (decode-ledger F-490).

A label record is ``<varint length><run-length packed tokens>``; its UNPACKED
bytes are ``<long name>\\r\\n<unit>\\r\\n<comment><NUL>``. Three or more equal
characters in a row ("2000", "III", "...", "---", the zeros of
"mu = 0.000000") pack as ``c0|k <fill>``. A reader that walked literal chunks
only matched no such record, so the column lost its WHOLE label (long name,
unit and comment): ``Mott_Schottky.opju`` showed "FHz BiOBr0.5Cl0.5" where
Origin shows "2000Hz ...".

Synthetic bytes pin the class (the packer below is the grammar of
``opju_blocks.rle_expand`` run in reverse, nothing from a file). The
``realdata`` anchors compute their expectation at run time from an
independent reader: the same project saved as ``.opj``, whose labels are plain
NUL-terminated text.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

import pytest

from quantized.io.origin_project.opju import _bind_by_record
from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_column_fixed import record_name, record_prefix
from quantized.io.origin_project.opju_label_place import parse_label_record, structural_label
from quantized.io.origin_project.windows_opju import _find_label, opju_window_metadata
from test_io_origin_figures_opju import _opju_page_header
from test_io_origin_opju_numeric_columns import _MAGIC, _numeric_record


def pack(data: bytes) -> bytes:
    """Run-length pack ``data``: a run of 3..66 equal bytes is ``c0|k <b>`` (zeros: ``80|k``),
    everything else is literal tokens of at most 127 bytes."""
    out = bytearray()
    lit = bytearray()

    def flush() -> None:
        for i in range(0, len(lit), 127):
            chunk = lit[i : i + 127]
            out.append(len(chunk))
            out.extend(chunk)
        lit.clear()

    i = 0
    while i < len(data):
        j = i
        while j < len(data) and data[j] == data[i] and j - i < 66:
            j += 1
        if j - i >= 3:
            flush()
            out.extend((0x80 | (j - i - 3),) if data[i] == 0 else (0xC0 | (j - i - 3), data[i]))
            i = j
        else:
            lit.append(data[i])
            i += 1
    flush()
    return bytes(out)


def packed_label(text: str) -> bytes:
    """A label record: the varint length of the packed tokens, then the tokens."""
    tokens = pack(text.encode("utf-8") + b"\x00")
    assert rle_expand(tokens, 0, len(tokens)) == text.encode("utf-8") + b"\x00"
    n = len(tokens)
    return (bytes([n]) if n < 0x80 else bytes([(n & 0x7F) | 0x80, n >> 7])) + tokens


_RUNS = [
    "2000Hz\r\n\r\nGate 000",
    "III\r\n\r\nroman",
    "...\r\n---\r\n   padded",
    "Fit\r\nmu = 0.000000",
    "Date MM/DD/YYYY HH:MM",
    "a\r\n" + "x" * 300,  # one run longer than a fill token holds: several tokens
]


@pytest.mark.parametrize("text", _RUNS)
def test_a_label_with_a_run_is_read_whole(text: str) -> None:
    rec = packed_label(text)
    assert re.search(rb"[\xc0-\xff]", rec), "the fixture must hold a fill token"
    assert _find_label(b"\x00" + rec + b"\x00", 1, len(rec) + 1) == text


def test_the_old_literal_only_label_still_reads() -> None:
    plain = b"\x0d\x0c" + b"Moment\r\nemu" + b"\x00"  # one literal token
    assert _find_label(plain, 0, len(plain)) == "Moment\r\nemu"


def test_a_zero_run_inside_a_label_is_not_a_label() -> None:
    """A NUL run puts NULs in the text, which no label holds: fail closed."""
    tokens = bytes([3, 0x41, 0x42, 0x43, 0x80, 1, 0x44, 1, 0])  # "ABC" + 3 NULs + "D" + NUL
    rec = bytes([len(tokens)]) + tokens
    assert rle_expand(rec, 1, len(tokens)) == b"ABC\x00\x00\x00D\x00"
    assert _find_label(rec, 0, len(rec)) is None


def _book_with_labels(name: str, labels: list[str]) -> tuple[bytes, dict[str, list[str]]]:
    cols = []
    for i, text in enumerate(labels):
        letter = chr(ord("A") + i)
        cols.append((letter, 3 if i == 0 else 0, text))
    body = b"".join(
        _numeric_record(i + 1, letter, code, 1 if code == 0 else 0, fmt=9) + packed_label(text)
        for i, (letter, code, text) in enumerate(cols)
    )
    blob = _MAGIC + _opju_page_header(name) + b"\x00" * 64 + body + b"\x00" * 64
    return blob, {name: [letter for letter, _c, _t in cols]}


def test_every_column_of_a_book_keeps_its_label_by_position_and_by_name() -> None:
    labels = ["time\r\ns", "2000Hz\r\nV\r\nGate 000", "III\r\n...", "---\r\n\r\n   x", "plain\r\nA"]
    blob, cols = _book_with_labels("Lab", labels)
    want = {
        letter: tuple((text.split("\r\n") + ["", "", ""])[:3])
        for letter, text in zip("ABCDE", labels, strict=True)
    }
    positional = opju_window_metadata(blob, cols)["Lab"]
    got = {c: (m.long_name, m.unit, m.comment) for c, m in positional.columns.items()}
    assert got == want
    named = _bind_by_record(blob, opju_window_metadata(blob, cols), cols)["Lab"]
    assert {c: (m.long_name, m.unit, m.comment) for c, m in named.columns.items()} == want


def test_a_book_whose_own_name_holds_a_run_is_found_and_labelled() -> None:
    """A book, and its window header, named ``Book111``: the name is found, the labels bind."""
    blob, cols = _book_with_labels("Book111", ["xAAA\r\nunit", "yyyy\r\nV"])
    meta = _bind_by_record(blob, opju_window_metadata(blob, cols), cols)
    assert {c: m.long_name for c, m in meta["Book111"].columns.items()} == {
        "A": "xAAA",
        "B": "yyyy",
    }


def test_a_short_name_of_equal_letters_reads() -> None:
    """The record's name field is packed like any other bytes: ``XXXXXXXX`` is ``c5 58``."""
    head = b"\x07\x10\x01\x00\x00\x05\x00\x0b"  # offsets 0..6, id 5
    tokens = head + b"\x81\x01\x32" + b"\x82\x01\x00" + bytes([0xC5, 0x58])  # name at 18
    tokens += bytes([0x80 + 35 - 26 - 3, 4]) + b"\x00\x00\x01\x60"
    got = record_prefix(tokens, 0)
    assert got is not None
    assert record_name(*got) == "X" * 8


# -- realdata anchors ---------------------------------------------------------


def _corpus_pairs(corpus_dir: Path) -> list[Path]:
    return sorted(p for p in corpus_dir.rglob("*.opju") if p.with_suffix(".opj").is_file())


@pytest.mark.realdata
def test_paired_opj_and_opju_agree_on_every_label(corpus_dir: Path) -> None:
    """The same project saved in both containers: ``.opj`` labels are plain text (no packing), so
    every column's long name, unit and comment must be equal in the ``.opju`` reading."""
    from quantized.io.origin_project.opj import parse_opj
    from quantized.io.origin_project.opju import parse_opju

    pairs = _corpus_pairs(corpus_dir)
    if not pairs:
        pytest.skip("no paired .opj/.opju in the corpus")
    checked = 0
    for path in pairs:
        try:
            ref = parse_opj(path.with_suffix(".opj")).books_meta
            got = parse_opju(path).books_meta
        except Exception:  # an unreadable specimen is another test's business
            continue
        for key, book in ref.items():
            if key not in got:
                continue
            for col, meta in book.columns.items():
                other = got[key].columns.get(col)
                if other is None:
                    continue
                checked += 1
                assert (other.long_name, other.unit, other.comment) == (
                    meta.long_name,
                    meta.unit,
                    meta.comment,
                ), (path.name, key, col)
    assert checked > 0


@pytest.mark.realdata
def test_mott_schottky_frequency_comments_are_a_progression(corpus_dir: Path) -> None:
    """Columns D, F, H, J, L, N hold the comments 1500 ... 4000 Hz in steps of 500: the ones with
    three equal digits (2000, 3000, 4000) used to be missing. The expectation is the progression
    computed from the first column."""
    from quantized.io.origin_project.opju import parse_opju

    found = sorted(corpus_dir.rglob("Mott_Schottky.opju"))
    if not found:
        pytest.skip("Mott_Schottky.opju not present")
    meta = parse_opju(found[0]).books_meta
    book = next(b for b in meta.values() if "D" in b.columns and "N" in b.columns)
    first = int(book.columns["D"].comment)
    want = {c: str(first + 500 * k) for k, c in enumerate("DFHJLN")}
    assert {c: book.columns[c].comment for c in "DFHJLN"} == want


# -- the fixed place after a column's property block (F-510) ---------------------------------------


def _block(col_id: int = 3, size: int = 519) -> bytes:
    """A column property block ``80 <clen> <tokens>``: ``10 00 00 00 <id> ...``, zeros elsewhere."""
    raw = bytearray(size)
    raw[0] = 0x10
    raw[4:6] = col_id.to_bytes(2, "little")
    raw[17], raw[18], raw[37], raw[38] = 3, ord("B"), 0x21, 0x61  # designation, name, marker
    tokens = pack(bytes(raw))
    assert rle_expand(tokens, 0, len(tokens)) == bytes(raw)
    assert tokens[0] == 0x01 and len(tokens) < 0x80
    return bytes([0x80, len(tokens)]) + tokens


_FORMS = {
    "after 00": lambda rec: b"\x00" + rec,
    "after 01 00 0a": lambda rec: b"\x01\x00\x0a" + rec,
    "after a skip token": lambda rec: b"\x9a\x01\x00\x0a" + rec,
}


@pytest.mark.parametrize("form", list(_FORMS))
@pytest.mark.parametrize(
    "text",
    [
        "25-0",  # a bare long name that starts with a digit
        "2",
        "\\g(m)A",  # Origin's own escapes carry a backslash
        "Current\r\n\\g(m)A\r\n0",
        "LED 2700 K This work",
        "a<b>c",
    ],
)
def test_the_label_at_the_fixed_place_is_read_whole(form: str, text: str) -> None:
    blob = b"\x00" * 16 + _block() + _FORMS[form](packed_label(text)) + b"\x00" * 64
    start = blob.index(b"\x80", 16) + 3  # inside the block
    assert _find_label(blob, start, len(blob)) == text


def test_an_empty_label_at_the_fixed_place_is_no_label_not_a_cue_to_search() -> None:
    """`02 01 00` is the empty label. The scan used to go on into whatever followed and could
    return a fragment of a storage blob as the column's name."""
    blob = (
        b"\x00" * 16
        + _block()
        + b"\x01\x00\x0a"
        + packed_label("")
        + packed_label("Blob")
        + b"\x00" * 9
    )
    start = blob.index(b"\x80", 16) + 3
    assert _find_label(blob, start, len(blob)) is None


def test_the_older_515_byte_block_is_found_too() -> None:
    blob = b"\x00" * 16 + _block(size=515) + b"\x00" + packed_label("10") + b"\x00" * 64
    assert _find_label(blob, blob.index(b"\x80", 16) + 3, len(blob)) == "10"


def test_without_a_property_block_the_scan_keeps_its_old_rules() -> None:
    """No block, no fixed place: a bare name that starts with a digit is still refused there."""
    blob = b"\x00" * 16 + b"\x00" + packed_label("25-0") + b"\x00" * 64
    assert _find_label(blob, 0, len(blob)) is None


@pytest.mark.realdata
def test_every_com_read_back_label_is_imported_equal() -> None:
    """Origin's own long name, unit and comment of every column of every project with a COM
    read-back (``specimens/ground_truth/*/index.json``): none differs, none is missing."""
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"))
    import label_judge

    from origin_corpus import origin_corpus_dir

    corpus_dir = origin_corpus_dir()
    gt = corpus_dir / "specimens" / "ground_truth"
    if not gt.is_dir():
        pytest.skip("no COM read-back folder")
    judged = 0
    for index_json in sorted(gt.glob("*/index.json")):
        stem = index_json.parent.name
        project = next(
            (
                p
                for d in (corpus_dir, corpus_dir / "specimens")
                if (p := d / f"{stem}.opju").is_file()
            ),
            None,
        )
        if project is None:
            continue
        counts, bad = label_judge.judge_stem(project, index_json)
        judged += sum(n for (_k, v), n in counts.items() if v == "equal")
        assert not bad, bad[:5]
    assert judged > 0


def test_a_block_that_names_another_column_gives_no_label() -> None:
    """The positional reader can land in another column's block: the label there is not this
    column's (the block names ``B``)."""
    blob = b"\x00" * 16 + _block() + b"\x00" + packed_label("belongs to B") + b"\x00" * 64
    inside = blob.index(b"\x80", 16) + 3
    assert structural_label(blob, inside, "B") == "belongs to B"
    assert structural_label(blob, inside, "Z") == ""
    assert structural_label(blob, inside) == "belongs to B"


def test_a_label_after_a_storage_blob_is_found() -> None:
    """``<n> 01 0b SYSTEM ..`` (a blob of n bytes), ``0a``, then the record."""
    blob_body = b"\x01\x0bSYSTEM" + b"\x03\x00\x58\x01\x98\x02\x03"
    rec = packed_label("Independent Variable")
    blob = (
        b"\x00" * 16 + _block() + bytes([len(blob_body)]) + blob_body + b"\x0a" + rec + b"\x00" * 9
    )
    assert structural_label(blob, blob.index(b"\x80", 16) + 3) == "Independent Variable"


def test_no_label_record_at_all_is_an_empty_label() -> None:
    blob = b"\x00" * 16 + _block() + b"\x00\x00\x00" + b"\x80\x31" + b"\x00" * 40
    assert structural_label(blob, blob.index(b"\x80", 16) + 3) == ""


@pytest.mark.realdata
def test_a_link_table_book_takes_no_label_from_the_next_book() -> None:
    """``Table56`` / ``Table63`` of the Meyer-Jackson project hold only ``cell://`` links: Origin
    (COM, ``column_oracle``) lists column A with no long name; the positional reader used to hand
    them the label of another book's column A."""
    from origin_corpus import origin_corpus_dir
    from quantized.io.origin_project.opju import parse_opju

    found = sorted(origin_corpus_dir().rglob("Figure 3 and 4 amplitude - rise time data.opju"))
    if not found:
        pytest.skip("project not present")
    meta = parse_opju(found[0]).books_meta
    for book in ("Table56", "Table63"):
        if book in meta:
            assert all(not c.long_name for c in meta[book].columns.values()), book


def test_empty_fields_under_the_same_length_are_not_part_of_the_label() -> None:
    """``0c 0b Leff CR LF mm 00 0a 00``: the length covers the NUL and the next (empty) field."""
    rec = bytes([0x0C, 0x0B]) + b"Leff\r\nmm\x00\x0a\x00"
    blob = b"\x00" * 16 + _block() + b"\x01\x00\x0a" + rec + b"\x00" * 9
    assert structural_label(blob, blob.index(b"\x80", 16) + 3) == "Leff\r\nmm"
    stray = bytes([0x0C, 0x0B]) + b"Leff\x00mm\x00\x0a\x00 "
    assert parse_label_record(b"\x00" + stray[:-1] + b"\x00", 1) is None
