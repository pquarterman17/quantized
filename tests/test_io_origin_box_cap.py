"""The automatic whisker cap of a box page: BoxWidth and the unset cap length (F-1485 to F-1490).

Synthetic: the 8 bytes of an unset cap, a BoxWidth record before each ``_HISTOGRAM`` head, the
fail-closed paths. ``realdata``: the Degree-of-impact project's Graph124 (BoxWidth 100, cap unset,
COM read-back) and Graph306 (two layers, BoxWidth 100 and 50), and the judge's totals over the
owner corpus (``box_settings.json``, local only).
"""

from __future__ import annotations

import json
import os
import struct
from pathlib import Path

import pytest

from quantized.io.origin_project.opju_box_cap import auto_cap_pitch, box_widths, cap_is_unset

_UNSET = struct.pack("<d", -1.23456789e-300)


def _chunk(cap: bytes, size: int = 625) -> bytes:
    body = bytearray(size)
    body[85:93] = cap
    return bytes(body)


def _record(width: int, tag: int = 0x40) -> bytes:
    return b"\x0a\x80\x12\xf7\x00" + bytes([tag, 0, 0, width, 0, 0]) + b"\x05\x00" + b"\x00" * 30


def _page(*widths: int | None) -> bytes:
    out = b""
    for w in widths:
        rec = _record(w) if w is not None else b""
        out += b"\x00" * 40 + rec + b"\x00" * 60 + b"_HISTOGRAMAB"
    return out


def test_an_unset_cap_is_the_not_set_double_at_byte_85() -> None:
    assert cap_is_unset(_chunk(_UNSET)) is True
    assert cap_is_unset(_chunk(struct.pack("<d", 50.0))) is False
    assert cap_is_unset(_chunk(_UNSET, 641)) is True
    assert cap_is_unset(_chunk(_UNSET, 273)) is True
    assert cap_is_unset(_chunk(_UNSET, 19)) is None  # a chunk whose place is not proven


def test_each_head_takes_the_record_before_it_and_a_group_inherits_the_first() -> None:
    assert box_widths(_page(100, None, None)) == [100, 100, 100]  # one record, three plots
    assert box_widths(_page(37, 53)) == [37, 53]  # loose plots own a record each
    assert box_widths(_page(None)) == [None]
    assert box_widths(_record(41, 0x41) + _page(None)[:0] + _page(None)) == [41]  # set tag too


def test_the_cap_is_a_tenth_of_the_box_width_in_pitches() -> None:
    chunks = [_chunk(_UNSET)] * 3
    assert auto_cap_pitch(_page(100, None, None), chunks, 3) == pytest.approx(0.1)
    assert auto_cap_pitch(_page(50, None, None), chunks, 3) == pytest.approx(0.05)
    assert auto_cap_pitch(_page(37, None, None), chunks, 3) == pytest.approx(0.037)


def test_anything_unproven_reads_nothing() -> None:
    chunks = [_chunk(_UNSET)] * 3
    page = _page(100, None, None)
    assert auto_cap_pitch(page, [*chunks[:2], _chunk(struct.pack("<d", 50.0))], 3) is None
    assert auto_cap_pitch(page, chunks, 2) is None  # heads and plots disagree
    assert auto_cap_pitch(_page(100, 50, None), chunks, 3) is None  # two widths
    assert auto_cap_pitch(_page(None, None, None), chunks, 3) is None  # no record
    assert auto_cap_pitch(_page(0, None, None), chunks, 3) is None  # out of range
    assert auto_cap_pitch(page, [_chunk(_UNSET, 19)] * 3, 3) is None
    assert auto_cap_pitch(page, [], 0) is None


_DEGREE = (
    "origin/public/zihaonian_MCM/paper_chart/"
    "Degree of impact of single stock commission changes on final returns.opju"
)


@pytest.mark.realdata
def test_realdata_graph124_and_graph306(corpus_dir: Path) -> None:
    from quantized.io.origin_project.opju_page_titles import page_span
    from quantized.io.origin_project.opju_stat_labels import _plot_chunks

    path = corpus_dir / _DEGREE
    if not path.is_file():
        pytest.skip("Degree of impact not present")
    b = path.read_bytes()
    span = page_span(b, "Graph124")
    assert span is not None
    page = b[span[0] : span[1]]
    chunks = _plot_chunks(page)
    assert [cap_is_unset(c) for c in chunks] == [True] * 4  # COM: not set on all four
    assert box_widths(page) == [100] * 4  # COM BoxWidth 100
    assert auto_cap_pitch(page, chunks, 4) == pytest.approx(0.1)
    span = page_span(b, "Graph306")
    assert span is not None
    assert box_widths(b[span[0] : span[1]]) == [100, 100, 100, 50, 50, 50]  # COM, two layers


@pytest.mark.realdata
def test_realdata_judge_over_the_owner_corpus(corpus_dir: Path) -> None:
    from quantized.io.origin_project.opju_page_titles import page_span
    from quantized.io.origin_project.opju_stat_labels import _plot_chunks

    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    oracle = root / "box_settings_oracle" / "box_settings.json"
    if not oracle.is_file():
        pytest.skip("box_settings.json is local only")
    data = json.loads(oracle.read_text(encoding="utf-8"))
    wrong = ok = 0
    for rel, row in data.items():
        path = corpus_dir / "origin" / rel
        if rel == "_meta" or row.get("status") != "ok" or not path.is_file():
            continue
        raw = path.read_bytes()
        for page in row["pages"]:
            span = page_span(raw, page["name"])
            plots = [pl for lay in page["layers"] for pl in lay["plots"]]
            if span is None:
                continue
            region = raw[span[0] : span[1]]
            widths = box_widths(region)
            if len(widths) != len(plots):
                continue
            for w, pl in zip(widths, plots, strict=True):
                want = next(int(float(v)) for k, v in pl["tree"].items() if k.endswith("BoxWidth"))
                if w is None:
                    continue
                ok += w == want
                wrong += w != want
            for c, pl in zip(_plot_chunks(region), plots, strict=False):
                unset = next(
                    v for k, v in pl["tree"].items() if k.endswith("WhiskerCapsLength")
                ) == "-1.23456789e-300"
                got = cap_is_unset(c)
                wrong += got is not None and got != unset
    assert wrong == 0
    assert ok >= 600  # 621 of the 670 plots read (the rest: violin and soil-deep pages)


@pytest.mark.realdata
def test_realdata_the_pipeline_carries_the_cap_to_graph124_only(corpus_dir: Path) -> None:
    from quantized.io.origin_project import read_origin_project_all
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

    path = corpus_dir / _DEGREE
    if not path.is_file():
        pytest.skip("Degree of impact not present")
    primary, books = read_origin_project_all(path)
    figs, _ = origin_figures_and_fidelity(path.read_bytes(), ".opju", books, primary)
    looks = {str(f["name"]): f.get("box_look") or {} for f in figs}
    assert looks["Graph124"]["cap_pitch"] == pytest.approx(0.1)  # Origin's picture: 55 px on 548
    # a dots-only layer draws no caps, and a page with no look has nothing to carry it
    assert "cap_pitch" not in looks["Graph125"]
    assert "cap_pitch" not in looks.get("Graph7", {})
