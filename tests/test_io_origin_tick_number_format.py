"""Origin's percent tick numbers of an ``.opju`` axis (F-1151, F-1700, ``opju_tick_labels``).

Percent is Origin's CUSTOM display (``numFormat`` 6) with the format string ``#%``; format 6 alone
is not. Synthetic records and leaves pin each condition; the ``realdata`` tests judge every axis
of the corpus that is in format 6 against what Origin's own export of the page draws, and replay
Origin's read-back of the format numbers (``tick_format_oracle``, local only).
"""

from __future__ import annotations

import json
import os
import struct
from pathlib import Path

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import read_origin_books
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_cart_ticks import cart_custom_formats, leaf_custom_format
from quantized.io.origin_project.opju_page_titles import opju_pages
from quantized.io.origin_project.opju_right_axis_range import _layer_anchors
from quantized.io.origin_project.opju_tick_labels import (
    axis_records,
    tick_number_formats_of_records,
)

_SIDE = b"\xf7\xff"


def _records(**codes: int) -> list[bytes]:
    """Twelve 519-byte axis records; the side records (2, 4 X; 8, 10 Y) carry ``f7 ff``, the
    primary ones show their numbers, and ``x`` / ``y`` set byte 37 of the primary side."""
    recs = [bytearray(519) for _ in range(12)]
    for i in (2, 4, 8, 10):
        recs[i][15:17] = _SIDE
    for axis, i in (("x", 2), ("y", 8)):
        recs[i][37] = codes.get(axis, 0)
        recs[i][38] = 0x40
    return [bytes(r) for r in recs]


_PCT = {"x": "#%", "y": "#%"}


def _read(recs: list[bytes], custom: dict[str, str] = _PCT) -> dict[str, dict[str, str]]:
    return tick_number_formats_of_records(recs, custom)


# numFormat 6 as the file writes it, plain and edited
@pytest.mark.parametrize("code", [0x50, 0xD0])
def test_custom_display_with_the_percent_string_is_percent(code: int) -> None:
    assert _read(_records(y=code)) == {"tick_number_format": {"y": "percent"}}
    assert _read(_records(x=code, y=code))["tick_number_format"] == {
        "x": "percent",
        "y": "percent",
    }


@pytest.mark.parametrize("custom", [{}, {"y": ".1"}, {"y": ".2"}, {"y": ".2%"}, {"y": "%"}])
def test_custom_display_with_another_string_is_not_percent(custom: dict[str, str]) -> None:
    # named in the list of what is missing, not silent
    assert _read(_records(y=0x50), custom) == {"number_format_not_drawn": ["y"]}


def test_the_percent_string_of_the_other_axis_does_not_count() -> None:
    assert _read(_records(y=0x50), {"x": "#%"}) == {"number_format_not_drawn": ["y"]}


@pytest.mark.parametrize("code", [0x00, 0x80, 0x10, 0x20, 0x30, 0x40, 0x60, 0x70])
def test_the_percent_string_under_another_format_is_not_percent(code: int) -> None:
    # 0x60 is format 7, 0x70 format 8; 0x00 and 0x80 are the default (1); the rest 2 to 5
    assert _read(_records(y=code)) == {}


def test_a_label_type_that_is_not_numbers_is_never_read() -> None:
    assert _read(_records(x=0x56)) == {}  # type 6 (a column's labels)
    assert _read(_records(x=0x57)) == {}  # type 7


def test_a_side_that_hides_its_numbers_is_not_read() -> None:
    recs = _records(y=0x50)
    hidden = bytearray(recs[8])
    hidden[38] = 0
    recs[8] = bytes(hidden)
    assert _read(recs) == {}


def test_the_other_side_of_an_axis_is_only_named() -> None:
    recs = _records()
    top = bytearray(recs[4])
    top[37] = 0x50
    top[38] = 0x40
    recs[4] = bytes(top)
    assert _read(recs) == {"number_format_not_drawn": ["top"]}


def test_a_layer_that_is_not_the_2d_shape_reads_nothing() -> None:
    assert _read(_records(y=0x50)[:11]) == {}
    recs = _records(y=0x50)
    bad = bytearray(recs[8])
    bad[15:17] = b"\x00\x00"
    recs[8] = bytes(bad)
    assert _read(recs) == {}


def _leaf(tail: bytes, flags: bytes = bytes.fromhex("880180800101810120")) -> bytes:
    return bytes((0x0D, 0x04, len(flags))) + flags + tail


def test_the_custom_string_is_read_from_the_short_leaf() -> None:
    assert leaf_custom_format(_leaf(b"\x02#%\x00\x00")) == "#%"
    assert leaf_custom_format(_leaf(b"\x02.1\x00\x00")) == ".1"
    assert leaf_custom_format(_leaf(b"\x00\x00\x00")) is None  # no string
    assert leaf_custom_format(_leaf(b"\x02#%\x00\x00\x07")) is None  # more values follow
    assert leaf_custom_format(_leaf(b"\x02#%")) is None  # cut short
    assert leaf_custom_format(b"\x0d\x04") is None


# the two other places Origin keeps the string, from copies of corpus files with the string set to
# ``#%`` through Origin (a second layer's long leaf; a leaf with a typed tick table)
_LONG = bytes.fromhex(
    "0a041b800110840188801301006201442cf80d0100fc03000080fcf8fb43ffff0300022325808080020001148f0e"
)


def _after_table(text: str) -> bytes:
    raw = text.encode()
    entry = b"\x23" + struct.pack("<d", 0.002) + b"\x030.5"
    return _leaf(b"\x01" + entry + bytes((len(raw),)) + raw + b"\x00\xf8\x01")


def test_the_custom_string_is_read_in_a_long_leaf_and_after_a_typed_table() -> None:
    assert leaf_custom_format(_LONG) == "#%"
    assert leaf_custom_format(_after_table("#%")) == "#%"
    assert leaf_custom_format(_after_table("#.#%")) == "#.#%"  # read, and then named as not drawn
    assert leaf_custom_format(_LONG[:-8]) is None  # cut short
    assert leaf_custom_format(_LONG + _LONG[-16:]) is None  # two candidates: neither


# ---- Origin's own read-back ---------------------------------------------------------------------


def _oracle() -> dict[str, dict[str, list[dict[str, object]]]] | None:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    path = root / "tick_format_oracle" / "tick_format.json"
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))  # type: ignore[no-any-return]
    except (OSError, ValueError):
        return None


@pytest.mark.realdata
def test_realdata_the_format_nibble_is_origins_numformat_and_percent_needs_six() -> None:
    oracle = _oracle()
    if not oracle:
        pytest.skip("tick format oracle absent")
    corpus = origin_corpus_dir()
    judged = six = wrong = 0
    for rel, row in oracle.items():
        path = corpus / rel
        if rel == "_meta" or not path.is_file():
            continue
        raw = path.read_bytes()
        pages = opju_pages(raw)
        spans = {}
        for k, (off, name) in enumerate(pages):
            spans.setdefault(name, (off, pages[k + 1][0] if k + 1 < len(pages) else len(raw)))
        for pg in row["pages"]:
            span = spans.get(pg["name"])
            recs = axis_records(raw, *span) if span else []
            if not span or len(recs) != 12 * len(pg["layers"]):
                continue
            for k, layer in enumerate(pg["layers"]):
                grp = recs[12 * k : 12 * k + 12]
                # ``#%`` on both axes: the widest answer the records can give
                got = tick_number_formats_of_records(grp, _PCT).get("tick_number_format", {})
                for axis, i in (("x", 2), ("y", 8)):
                    if grp[i][37] & 0x0F:  # not a numbers label: its number is another field
                        continue
                    judged += 1
                    custom = layer[f"{axis}.numFormat"] == 6
                    six += custom
                    wrong += axis in got and not custom
                    wrong += ((grp[i][37] >> 4) & 7) + 1 != layer[f"{axis}.numFormat"]
    assert wrong == 0
    assert judged > 1000 and six >= 10  # 11 format-6 sides at the time of writing


_MOBILE = "public/mobilebandwidth_Artifacts/plots/Figure_{}.opju"
_TEA = "public/niloofarcrno_Techno-Economic-Model/TEA_ExcelGraphs.opju"
# Every left / bottom axis of the corpus in numFormat 6, and whether Origin's export of the page
# writes it in percent (F-1700): (file, page, percent)
_FORMAT_SIX = [
    (_TEA, "Graph9", True),
    (_TEA, "Graph15", True),
    (_TEA, "Graph16", True),
    (_TEA, "Graph19", True),
    (_MOBILE.format(9), "Graph3", False),  # ``.1``: 0.0 ... 1.0
    (_MOBILE.format(9), "Graph1A", False),
    (_MOBILE.format(10), "Graph3", False),
    (_MOBILE.format(10), "Graph1A", False),
    (_MOBILE.format(14), "Graph4", False),  # typed tick labels, 0.5 ... 2.5
    (_MOBILE.format(16), "Graph4", False),
    (_MOBILE.format(17), "Graph4", False),
]


@pytest.mark.realdata
@pytest.mark.parametrize(("rel", "page", "percent"), _FORMAT_SIX)
def test_realdata_format_six_axes_read_as_origin_draws_them(
    rel: str, page: str, percent: bool
) -> None:
    project = origin_corpus_dir() / rel
    if not project.is_file():
        pytest.skip("project not present")
    raw = project.read_bytes()
    pages = opju_pages(raw)
    k = [name for _off, name in pages].index(page)
    start, end = pages[k][0], pages[k + 1][0] if k + 1 < len(pages) else len(raw)
    anchors = _layer_anchors(raw, start, end)  # layer 1 is the one in format 6
    window = (anchors[0], anchors[1] if len(anchors) > 1 else end)
    recs = axis_records(raw, *window)
    assert len(recs) == 12 and ((recs[8][37] >> 4) & 7) + 1 == 6
    got = tick_number_formats_of_records(recs, cart_custom_formats(raw, *window))
    # any other custom string is named in the list of what is missing
    assert got == (
        {"tick_number_format": {"y": "percent"}} if percent else {"number_format_not_drawn": ["y"]}
    )


@pytest.mark.realdata
def test_realdata_the_imported_figures_carry_percent_where_origin_draws_it() -> None:
    for rel, page, percent in _FORMAT_SIX:
        project = origin_corpus_dir() / rel
        if not project.is_file():
            pytest.skip("project not present")
        figs, _ = origin_figures_and_fidelity(
            project.read_bytes(), ".opju", read_origin_books(project)
        )
        for f in (f for f in figs if f["name"] == page and f.get("layer", 1) == 1):
            want = {"y": "percent"} if percent else None
            assert f.get("tick_number_format") == want, (rel, page)
