"""Origin's Percent tick-label format of an ``.opju`` axis (F-1150, ``opju_tick_labels``).

Synthetic axis records pin the byte rule and its refusals; the ``realdata`` tests replay Origin's
read-back of every layer of 35 projects (``tick_format_oracle``, local only) and the
TEA_ExcelGraphs ``Graph9`` axis.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import read_origin_books
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_page_titles import opju_pages
from quantized.io.origin_project.opju_tick_labels import (
    axis_records,
    tick_number_formats_of_records,
)

_SIDE = b"\xf7\xff"


def _records(**codes: int) -> list[bytes]:
    """Twelve 519-byte axis records; the side records (2, 4 X; 8, 10 Y) carry ``f7 ff``, and
    ``x`` / ``y`` set byte 37 of the primary side."""
    recs = [bytearray(519) for _ in range(12)]
    for i in (2, 4, 8, 10):
        recs[i][15:17] = _SIDE
    for axis, i in (("x", 2), ("y", 8)):
        recs[i][37] = codes.get(axis, 0)
    return [bytes(r) for r in recs]


# numFormat 6 as the file writes it, plain and edited
@pytest.mark.parametrize("code", [0x50, 0xD0])
def test_format_six_is_percent(code: int) -> None:
    assert tick_number_formats_of_records(_records(y=code)) == {
        "tick_number_format": {"y": "percent"}
    }
    assert tick_number_formats_of_records(_records(x=code, y=code))["tick_number_format"] == {
        "x": "percent",
        "y": "percent",
    }


@pytest.mark.parametrize("code", [0x00, 0x80, 0x10, 0x20, 0x30, 0x40, 0x60 | 0x00, 0x70])
def test_other_formats_are_not_reported(code: int) -> None:
    # 0x60 is format 7, 0x70 format 8; 0x00 and 0x80 are the default (1); the rest 2 to 5
    got = tick_number_formats_of_records(_records(y=code))
    assert got == {}


def test_a_label_type_that_is_not_numbers_is_never_read() -> None:
    assert tick_number_formats_of_records(_records(x=0x56)) == {}  # type 6 (a column's labels)
    assert tick_number_formats_of_records(_records(x=0x57)) == {}  # type 7


def test_the_other_side_of_an_axis_is_not_read() -> None:
    recs = _records()
    top = bytearray(recs[4])
    top[37] = 0x50
    recs[4] = bytes(top)
    assert tick_number_formats_of_records(recs) == {}


def test_a_layer_that_is_not_the_2d_shape_reads_nothing() -> None:
    assert tick_number_formats_of_records(_records(y=0x50)[:11]) == {}
    recs = _records(y=0x50)
    bad = bytearray(recs[8])
    bad[15:17] = b"\x00\x00"
    recs[8] = bytes(bad)
    assert tick_number_formats_of_records(recs) == {}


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
def test_realdata_the_format_nibble_is_origins_numformat_and_percent_is_six() -> None:
    oracle = _oracle()
    if not oracle:
        pytest.skip("tick format oracle absent")
    corpus = origin_corpus_dir()
    judged = percent = wrong = 0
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
                got = tick_number_formats_of_records(grp).get("tick_number_format", {})
                for axis, i in (("x", 2), ("y", 8)):
                    if grp[i][37] & 0x0F:  # not a numbers label: its number is another field
                        continue
                    judged += 1
                    is_percent = layer[f"{axis}.numFormat"] == 6
                    percent += is_percent
                    wrong += (axis in got) != is_percent
                    wrong += ((grp[i][37] >> 4) & 7) + 1 != layer[f"{axis}.numFormat"]
    assert wrong == 0
    assert judged > 1000 and percent >= 10  # 11 percent sides at the time of writing


@pytest.mark.realdata
def test_realdata_tea_graph9_value_axis_is_percent() -> None:
    project = origin_corpus_dir() / "public/niloofarcrno_Techno-Economic-Model/TEA_ExcelGraphs.opju"
    if not project.is_file():
        pytest.skip("TEA_ExcelGraphs not present")
    figs, _ = origin_figures_and_fidelity(
        project.read_bytes(), ".opju", read_origin_books(project)
    )
    (f,) = [f for f in figs if f["name"] == "Graph9"]
    assert f["tick_number_format"] == {"y": "percent"}
    (g,) = [f for f in figs if f["name"] == "Graph13"]  # a plain bar page: no format
    assert "tick_number_format" not in g
