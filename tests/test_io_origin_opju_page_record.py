"""The page size of a ``.opju`` graph page and the notes attached to the page (F-356 to F-360).

Synthetic headers lock the two record shapes and every fail-closed gate; the ``realdata`` tests
replay the whole import against Origin's own read-back (``page_size_oracle/page_size.json``, local
only, written by ``tools/plot_corpus/page_size_oracle.py``).
"""

from __future__ import annotations

import json
import os
import re
import struct
from pathlib import Path
from typing import Any

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import figures_opju
from quantized.io.origin_project.annotation_marks import _not_layer_fractions
from quantized.io.origin_project.opju_figure_curves import opju_pages
from quantized.io.origin_project.opju_figure_text import _object_headers
from quantized.io.origin_project.opju_page_record import (
    assign_page_sizes,
    opju_page_size_record,
    page_dims,
)
from quantized.io.origin_project.opju_text_frames import with_framed_text
from quantized.io.origin_project.origin_richtext import clean_richtext
from test_io_origin_opju_text_position import AXES, FRAME, GEOM, _obj

PAGE = (6000, 4500)


def _payload(w: int, h: int, n: int = 12) -> bytes:
    return struct.pack("<4H", 74, 74, 16, 140) + struct.pack("<2H", w, h) + b"\x00" * (n - 12)


def _short(
    name: str, w: int, h: int, *, tag: int = 0x90, n: int = 12, idv: bytes = b"\x7a"
) -> bytes:
    head = b"\x0a\x80" + idv + bytes([len(name) + 2, 0, 0]) + name.encode()
    return head + bytes([tag, n]) + _payload(w, h, n) + b"\x84\x07" + b"\x00" * 20


def _long(name: str, w: int, h: int) -> bytes:
    cut = name.encode()[:24]
    head = b"\x0a\x80\x95\x01\x27\x00\x00" + cut + b"\x00"
    return head + _payload(w, h) + b"\x84\x07" + b"\x00" * 20


@pytest.mark.parametrize("tag", [0x8A, 0x90, 0x9F])
@pytest.mark.parametrize("n", [0x0C, 0x0F])
def test_the_size_is_the_pair_at_payload_offset_8(tag: int, n: int) -> None:
    got = opju_page_size_record(_short("Graph5", 6432, 4923, tag=tag, n=n), 0)
    assert got == {"width": 6432, "height": 4923}


def test_a_two_byte_id_and_a_leading_zero_are_skipped() -> None:
    assert opju_page_size_record(_short("Graph5", 100, 50, idv=b"\x82\x01"), 0) == {
        "width": 100,
        "height": 50,
    }
    b = b"\x0a\x00" + _short("Graph5", 100, 50)[1:]
    assert opju_page_size_record(b, 0) == {"width": 100, "height": 50}


def test_a_name_over_24_bytes_is_cut_and_the_payload_has_no_tag() -> None:
    got = opju_page_size_record(_long("Modulation_TCR_Graph_Template_x", 3307, 2008), 0)
    assert got == {"width": 3307, "height": 2008}


@pytest.mark.parametrize(
    "mutate",
    [
        lambda b: b[:5] + b"\x01" + b[6:],  # the two zero bytes after the length are not zero
        lambda b: b.replace(b"\x90\x0c", b"\x70\x0c"),  # a tag byte below 0x80
        lambda b: b.replace(b"\x90\x0c", b"\x90\x0b"),  # a length byte this does not read
        lambda b: b[:4],  # truncated
        lambda b: b"\x0b" + b[1:],  # not a page header
    ],
)
def test_an_unrecognised_header_reads_no_size(mutate: Any) -> None:
    assert opju_page_size_record(mutate(_short("Graph5", 6432, 4923)), 0) is None


@pytest.mark.parametrize("wh", [(0, 4923), (6432, 0)])
def test_a_zero_side_reads_no_size(wh: tuple[int, int]) -> None:
    assert opju_page_size_record(_short("Graph5", *wh), 0) is None


def test_a_frame_outside_the_page_reads_no_size() -> None:
    b = _short("Graph5", 6432, 4923)
    assert opju_page_size_record(b, 0, [(100, 100, 6432, 4923)]) is not None
    assert opju_page_size_record(b, 0, [(100, 100, 6433, 4923)]) is None
    assert opju_page_size_record(b, 0, [(100, 100, 6000, 4924)]) is None
    assert page_dims(b, 0, (100, 100, 6000, 4000)) == (6432, 4923)
    assert page_dims(b, 0, (100, 100, 7000, 4000)) is None


def test_assign_page_sizes_pops_the_page_index_and_fails_closed() -> None:
    b = _short("Graph5", 6432, 4923) + _short("G2", 5000, 4000)
    figs: list[dict[str, Any]] = [
        {"_page_idx": 0, "frame": {"left": 1, "top": 1, "right": 6000, "bottom": 4000}},
        {"_page_idx": 1, "frame": {"left": 1, "top": 1, "right": 6000, "bottom": 4000}},
        {"_page_idx": -1, "frame": None},
    ]
    assign_page_sizes(figs, b, [0, len(_short("Graph5", 6432, 4923))])
    assert figs[0]["page"] == {"width": 6432, "height": 4923}
    assert figs[1]["page"] is None  # the frame is wider than that page
    assert figs[2]["page"] is None
    assert all("_page_idx" not in f for f in figs)


def _page_note(a: float, b: float, **kw: Any) -> list[dict[str, Any]]:
    raw = _obj("Text", "(a)", a, b, flag=kw.pop("flag", 0x21), **kw)
    got = with_framed_text(None, raw, 0, len(raw), geometry=GEOM, page=PAGE)
    assert got is not None
    return got.annotation_marks


def test_a_page_note_inside_the_frame_is_placed_from_the_page_fraction() -> None:
    # page fraction 0.25 / 0.5 = page units 1500 / 2250 = frame fractions 500 / 4400, 1750 / 3500
    (m,) = _page_note(0.25, 0.5)
    assert m["text"] == "(a)"
    assert m["x"] == pytest.approx(AXES[0] + 500 / 4400 * (AXES[1] - AXES[0]))
    assert m["y"] == pytest.approx(AXES[3] - 0.5 * (AXES[3] - AXES[2]))


@pytest.mark.parametrize(
    "ab",
    [(0.05, 0.5), (0.25, 0.05), (0.97, 0.5), (0.25, 0.97)],
)
def test_a_page_note_outside_the_frame_is_listed_not_drawn(ab: tuple[float, float]) -> None:
    # the corner lies left of, above, or so far right / below that the box ends outside the frame
    assert _page_note(*ab) == []


def test_a_page_note_without_a_page_size_or_with_a_wrong_flag_is_not_drawn() -> None:
    raw = _obj("Text", "(a)", 0.25, 0.5, flag=0x21)
    assert with_framed_text(None, raw, 0, len(raw), geometry=GEOM, page=None).annotation_marks == []  # type: ignore[union-attr]
    assert _page_note(0.25, 0.5, flag=0x22) == []  # data-attached: never read as a page fraction
    assert len(_page_note(0.25, 0.5, flag=0x20)) == 1  # layer-attached: the fraction of the frame


def test_a_rotated_page_note_is_not_drawn() -> None:
    assert _page_note(0.25, 0.5, rot=bytes([0x05, 0, 0, 0x84, 0x03, 0x1A])) == []


@pytest.mark.parametrize("code", [0x06, 0x0E, 0x08, 0x80])
def test_a_page_or_data_note_whose_anchor_is_not_top_left_is_not_drawn(code: int) -> None:
    # `86 01 <code>` after the style run is Origin's anchor 4 / 6 / 3 / 0 (F-360): the field is
    # the top-centre, bottom-centre, ... of the box, not its corner
    style = bytes([0x86, 0x01, code])
    assert _page_note(0.25, 0.5, style_code=style) == []
    drawn = _data_note(5.0, 150.0, style_code=style)
    if code in (0x06, 0x0E):  # F-365: the centre anchors are drawn (test_io_origin_opju_page_notes)
        assert [m["anchor"] for m in drawn] == ["tc" if code == 0x06 else "bc"]
    else:
        assert drawn == []


def _data_note(x: float, y: float, **kw: Any) -> list[dict[str, Any]]:
    raw = _obj("Text", "***", x, y, flag=kw.pop("flag", 0x22), **kw)
    got = with_framed_text(None, raw, 0, len(raw), geometry=GEOM, page=PAGE)
    assert got is not None
    return got.annotation_marks


def test_a_data_attached_top_left_note_is_drawn_at_its_data_corner() -> None:
    (m,) = _data_note(5.0, 150.0)
    assert (m["x"], m["y"]) == pytest.approx((5.0, 150.0))


def test_a_data_attached_note_on_a_log_axis_keeps_its_data_corner() -> None:
    geometry = ((1.0, 1000.0, 10.0, 10000.0), True, True, FRAME)
    raw = _obj("Text", "***", 10.0, 1000.0, flag=0x22)
    got = with_framed_text(None, raw, 0, len(raw), geometry=geometry, page=PAGE)
    assert got is not None
    (m,) = got.annotation_marks
    assert (m["x"], m["y"]) == pytest.approx((10.0, 1000.0))


@pytest.mark.parametrize("xy", [(-1.0, 150.0), (5.0, 250.0), (5.0, 50.0), (9.9, 150.0)])
def test_a_data_attached_note_outside_the_frame_is_not_drawn(xy: tuple[float, float]) -> None:
    assert _data_note(*xy) == []  # off the axis, or the box ends past the frame


def test_a_data_attached_note_on_a_log_axis_with_a_non_positive_value_is_not_drawn() -> None:
    geometry = ((1.0, 1000.0, 10.0, 10000.0), True, True, FRAME)
    raw = _obj("Text", "***", -1.0, 1000.0, flag=0x22)
    got = with_framed_text(None, raw, 0, len(raw), geometry=geometry, page=PAGE)
    assert got is not None and got.annotation_marks == []


@pytest.mark.parametrize(("flag", "drawn"), [(0x20, False), (0x21, True), (0x22, True)])
def test_the_fixed_distance_reader_refuses_a_page_or_data_attached_pair(
    flag: int, drawn: bool
) -> None:
    raw = _obj("Text", "x", 0.25, 0.5, flag=flag)
    (pos, _name) = _object_headers(raw, 0, len(raw))[0]
    assert _not_layer_fractions(raw, pos) is drawn


def test_the_fixed_distance_reader_refuses_a_rotated_note() -> None:
    raw = _obj("Text", "x", 0.25, 0.5, rot=b"\x05\x00\x00\x84\x03\x1a")
    (pos, _name) = _object_headers(raw, 0, len(raw))[0]
    assert _not_layer_fractions(raw, pos)
    plain = _obj("Text", "x", 0.25, 0.5)
    assert not _not_layer_fractions(plain, _object_headers(plain, 0, len(plain))[0][0])


# ---------------------------------------------------------------- the real corpus


def _oracle(name: str, folder: str) -> dict[str, Any] | None:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    path = root / folder / name
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))  # type: ignore[no-any-return]
    except (OSError, ValueError):
        return None


def _projects(oracle: dict[str, Any]) -> Any:
    corpus = origin_corpus_dir()
    for rel, row in oracle.items():
        path = corpus / rel
        if rel == "_meta" or row.get("status") != "ok" or not rel.endswith(".opju"):
            continue
        if path.is_file():
            yield rel, row, path.read_bytes()


@pytest.mark.realdata
def test_realdata_every_decoded_page_size_is_origins_and_most_pages_decode() -> None:
    oracle = _oracle("page_size.json", "page_size_oracle")
    if not oracle:
        pytest.skip("page size oracle absent")
    right = wrong = none = 0
    for _rel, row, raw in _projects(oracle):
        starts: dict[str, int] = {}
        for off, name in opju_pages(raw):
            starts.setdefault(name, off)
        figs = figures_opju.extract_figures_opju(raw)
        want = {p["name"]: p for p in row["pages"] if p.get("width") is not None}
        seen: set[str] = set()
        for f in figs:
            n = f["name"]
            if n in seen or n not in want or n not in starts:
                continue
            seen.add(n)
            got = f["page"]
            if got is None:
                none += 1
            elif (got["width"], got["height"]) == (int(want[n]["width"]), int(want[n]["height"])):
                right += 1
            else:
                wrong += 1
    assert wrong == 0
    assert right > 1500  # 1,948 of 1,991 graph pages at the time of writing; 7 before F-356
    assert none < right / 10


def _object_texts(legends: dict[str, Any], rel: str) -> dict[tuple[str, int, str], str]:
    out: dict[tuple[str, int, str], str] = {}
    for page in legends.get(rel, {}).get("pages", []):
        for layer in page.get("layers", []):
            for o in layer["objects"]:
                out[(page["name"], layer["index"], o["name"])] = o.get("text") or ""
    return out


def _key(text: str) -> str:
    return re.sub(r"\s+", "", clean_richtext(text or ""))


@pytest.mark.realdata
def test_realdata_every_page_or_data_attached_note_sits_where_origin_puts_it() -> None:
    """Every mark whose text is the text of a page- or data-attached object of its layer lies on
    the box ``left`` / ``top`` Origin reports for one object of that text (a corner, taken back to
    page units through the decoded frame); and notes of both modes are drawn at all."""
    oracle = _oracle("page_size.json", "page_size_oracle")
    legends = _oracle("legends.json", "legend_oracle")
    if not oracle or not legends:
        pytest.skip("oracle absent")
    drawn = {1: 0, 2: 0}
    for rel, row, raw in _projects(oracle):
        texts = _object_texts(legends, rel)
        pages = {p["name"]: p for p in row["pages"] if p.get("width") is not None}
        for f in figures_opju.extract_figures_opju(raw):
            p = pages.get(f["name"])
            if p is None or f["layer"] - 1 >= len(p["layers"]) or not f.get("frame"):
                continue
            if f["x_log"] or f["y_log"]:
                continue
            index = f["layer"] - 1
            objs = [
                (o, _key(texts.get((f["name"], index, o["name"]), "")))
                for o in p["layers"][index]["objects"]
                if o["name"] != "legend"
            ]
            fr = f["frame"]
            for m in f["annotation_marks"]:
                if "anchor" in m:  # a centred note: tests/test_io_origin_opju_page_notes.py
                    continue
                same = [o for o, key in objs if key and key == _key(m["text"])]
                if not any(o["attach"] in (1, 2) for o in same):
                    continue
                fx = (m["x"] - f["x_from"]) / (f["x_to"] - f["x_from"])
                fy = (m["y"] - f["y_to"]) / (f["y_from"] - f["y_to"])
                px = fr["left"] + fx * (fr["right"] - fr["left"])
                py = fr["top"] + fy * (fr["bottom"] - fr["top"])
                near = [
                    o
                    for o in same
                    if abs(px - o["left"]) / p["width"] < 0.003
                    and abs(py - o["top"]) / p["height"] < 0.003
                ]
                assert near, (rel, f["name"], f["layer"], m["text"])
                for o in near:
                    if o["attach"] in drawn:
                        drawn[int(o["attach"])] += 1
                        break
    assert drawn[1] >= 30  # 38 at the time of writing
    assert drawn[2] >= 300  # 385 at the time of writing
