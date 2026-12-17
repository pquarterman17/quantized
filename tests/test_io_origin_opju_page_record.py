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
from quantized.io.origin_project.annotation_marks import record_fractions
from quantized.io.origin_project.opju_figure_curves import opju_pages
from quantized.io.origin_project.opju_page_record import (
    assign_page_sizes,
    opju_page_size_record,
    page_dims,
)
from quantized.io.origin_project.opju_text_frames import with_framed_text
from quantized.io.origin_project.opju_text_records import text_records
from quantized.io.origin_project.origin_richtext import clean_richtext
from test_io_origin_opju_text_position import AXES, FRAME, GEOM, _obj

PAGE = (6000, 4500)


def pack(raw: bytes) -> bytes:
    """``raw`` as Origin packs it (``opju_blocks``): runs of three or more, literals in between."""
    out, lit, i = bytearray(), bytearray(), 0

    def flush() -> None:
        for k in range(0, len(lit), 0x7F):
            part = lit[k : k + 0x7F]
            out.append(len(part))
            out.extend(part)
        lit.clear()

    while i < len(raw):
        n = 1
        while i + n < len(raw) and raw[i + n] == raw[i] and n < 66:
            n += 1
        if n < 3:
            lit.append(raw[i])
            i += 1
            continue
        flush()
        out.extend((0x80 | (n - 3),) if raw[i] == 0 else (0xC0 | (n - 3), raw[i]))
        i += n
    flush()
    return bytes(out)


def header(
    name: str,
    w: int,
    h: int,
    *,
    kind: int = 0x10,
    x: int = 74,
    y: int = 74,
    pad: bool = False,
    res: tuple[int, int] | None = None,
) -> bytes:
    """A packed window header: name at 2, ``x`` / ``y`` at 27, the size at 35, the kind at 50 and,
    when ``res`` is given, the resolution pair at 87."""
    raw = bytearray(195)
    if res is not None:
        struct.pack_into("<2H", raw, 87, *res)
    raw[2 : 2 + min(len(name.encode()), 24)] = name.encode()[:24]
    struct.pack_into("<6H", raw, 27, x, y, 16, 140, w, h)
    struct.pack_into("<2H", raw, 46, 19, 19)
    raw[50] = kind
    raw[60:70] = b"TEMPLATE_1"
    tokens = pack(bytes(raw))
    n = len(tokens)
    varint = bytes([n]) if n < 0x80 else bytes([n & 0x7F | 0x80, n >> 7])
    return b"\x0a" + (b"\x00" if pad else b"") + b"\x80" + varint + tokens


@pytest.mark.parametrize("pad", [False, True])
@pytest.mark.parametrize(
    "name",
    ["G", "Graph5", "fig_XGboost_tuning_LOCO", "Modulation_TCR_Graph_Template_x", "Graph111"],
)
@pytest.mark.parametrize(
    ("x", "y"),  # zero and repeated bytes move every token
    [(74, 74), (0, 0), (74, 0), (0x0101, 0x0101), (65000, 3)],
)
def test_the_size_is_the_windows_own_pair_however_the_header_packs(
    name: str, x: int, y: int, pad: bool
) -> None:
    for w, h in [(6432, 4923), (0x2020, 0x2020), (6846, 0x1300), (257, 65535)]:
        b = b"\xff" * 7 + header(name, w, h, x=x, y=y, pad=pad) + b"\xff" * 9
        assert opju_page_size_record(b, 7) == {"width": w, "height": h}
        assert page_dims(b, 7) == (w, h)


def test_a_stream_of_128_bytes_or_more_has_a_two_byte_length() -> None:
    raw = bytearray(header("Graph5", 6432, 4923))
    assert raw[2] < 0x80
    long = bytearray(199)
    long[2:8] = b"Graph5"
    struct.pack_into("<2H", long, 35, 6432, 4923)
    long[60:190] = bytes(1 + i % 200 for i in range(130))
    tokens = pack(bytes(long))
    assert len(tokens) >= 0x80
    b = b"\x0a\x80" + bytes([len(tokens) & 0x7F | 0x80, 1]) + tokens
    assert opju_page_size_record(b, 0) == {"width": 6432, "height": 4923}


def test_a_header_that_does_not_expand_exactly_reads_no_size() -> None:
    good = header("Graph5", 6432, 4923)
    assert opju_page_size_record(good, 0) is not None
    for bad in (
        good[:30],  # truncated
        b"\x0b" + good[1:],  # not a window header
        good[:1] + b"\x81" + good[2:],  # no block lead
        good[:2] + bytes([good[2] - 1]) + good[3:],  # one token short: expands, but to less
        good[:2] + bytes([20]) + good[3:],  # the stream ends inside a literal
        good[:3] + b"\x00" + good[4:],  # a zero literal count is no token
        b"",
        b"\x0a\x80",
    ):
        assert opju_page_size_record(bad, 0) is None
    named = bytearray(195)  # a name field with no NUL in it is no name
    named[2:27] = b"n" * 25
    struct.pack_into("<2H", named, 35, 6432, 4923)
    tokens = pack(bytes(named))
    assert opju_page_size_record(b"\x0a\x80" + bytes([len(tokens)]) + tokens, 0) is None


@pytest.mark.parametrize("res", [600, 720, 72, 4800, 300])
def test_the_resolution_is_the_windows_own_pair_at_87(res: int) -> None:
    b = header("Graph5", 6432, 4923, res=(res, res))
    assert opju_page_size_record(b, 0) == {"width": 6432, "height": 4923, "resx": res, "resy": res}
    assert page_dims(b, 0) == (6432, 4923)


@pytest.mark.parametrize("res", [(0, 0), (600, 720), (71, 71), (4801, 4801), (65535, 65535)])
def test_a_resolution_that_is_absent_or_implausible_keeps_the_size_without_it(
    res: tuple[int, int],
) -> None:
    b = header("Graph5", 6432, 4923, res=res)
    assert opju_page_size_record(b, 0) == {"width": 6432, "height": 4923}


@pytest.mark.parametrize("wh", [(0, 4923), (6432, 0)])
def test_a_zero_side_reads_no_size(wh: tuple[int, int]) -> None:
    assert opju_page_size_record(header("Graph5", *wh), 0) is None


def test_assign_page_sizes_pops_the_page_index_and_fails_closed() -> None:
    b = header("Graph5", 6432, 4923) + header("G2", 5000, 4000)
    figs: list[dict[str, Any]] = [
        {"_page_idx": 0, "frame": {"left": 1, "top": 1, "right": 6000, "bottom": 4000}},
        {"_page_idx": 1, "frame": {"left": 1, "top": 1, "right": 6000, "bottom": 4000}},
        {"_page_idx": -1, "frame": None},
    ]
    assign_page_sizes(figs, b, [0, len(header("Graph5", 6432, 4923))])
    assert figs[0]["page"] == {"width": 6432, "height": 4923}
    assert figs[1]["page"] == {"width": 5000, "height": 4000}  # a wider frame: a layer off the page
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
def test_a_page_note_of_another_anchor_is_not_drawn_and_a_data_note_is_drawn_on_it(
    code: int,
) -> None:
    # `86 01 <code>` after the style run is Origin's anchor 4 / 6 / 3 / 0 (F-360): the field is
    # the top-centre, bottom-centre, ... of the box, not its corner
    style = bytes([0x86, 0x01, code])
    if code != 0x80:
        assert _page_note(0.25, 0.5, style_code=style) == []
    drawn = _data_note(5.0, 150.0, style_code=style)
    if code in (0x06, 0x0E):  # F-365: the centre anchors are drawn (test_io_origin_opju_page_notes)
        assert [m["anchor"] for m in drawn] == ["tc" if code == 0x06 else "bc"]
    elif code == 0x80:  # F-441: anchor 0 with a left halign names the text's corner
        assert [m.get("anchor") for m in drawn] == [None]
    else:  # F-442, F-1001: anchor 3 is the box's bottom-left, drawn on that corner
        assert [m["anchor"] for m in drawn] == ["bl"]


def _data_note(x: float, y: float, **kw: Any) -> list[dict[str, Any]]:
    raw = _obj("Text", "***", x, y, flag=kw.pop("flag", 0x22), **kw)
    got = with_framed_text(None, raw, 0, len(raw), geometry=GEOM, page=PAGE)
    assert got is not None
    return got.annotation_marks


def test_a_data_attached_top_left_note_hangs_from_its_box_centre() -> None:
    # the corner is the data point (F-360); the 900-unit box is 0.2045 of the frame's 10 units
    (m,) = _data_note(5.0, 150.0)
    centre = 5.0 + 0.5 * 900 / 4400 * 10  # F-1464
    assert (m["x"], m["y"], m["anchor"]) == (pytest.approx(centre), 150.0, "tc")


def test_a_data_attached_note_on_a_log_axis_is_centred_in_log_space() -> None:
    geometry = ((1.0, 1000.0, 10.0, 10000.0), True, True, FRAME)
    raw = _obj("Text", "***", 10.0, 1000.0, flag=0x22)
    got = with_framed_text(None, raw, 0, len(raw), geometry=geometry, page=PAGE)
    assert got is not None
    (m,) = got.annotation_marks
    # the corner is at 1/3 of three decades; half the 900 / 4400 box on, in log space
    centre = 10 ** (3 * (1 / 3 + 0.5 * 900 / 4400))
    assert (m["x"], m["y"]) == pytest.approx((centre, 1000.0), rel=1e-6)


@pytest.mark.parametrize("xy", [(-1.0, 150.0), (5.0, 250.0), (5.0, 50.0), (9.9, 150.0)])
def test_a_data_attached_note_outside_the_frame_is_not_drawn(xy: tuple[float, float]) -> None:
    assert _data_note(*xy) == []  # off the axis, or the box ends past the frame


def test_a_data_attached_note_on_a_log_axis_with_a_non_positive_value_is_not_drawn() -> None:
    geometry = ((1.0, 1000.0, 10.0, 10000.0), True, True, FRAME)
    raw = _obj("Text", "***", -1.0, 1000.0, flag=0x22)
    got = with_framed_text(None, raw, 0, len(raw), geometry=geometry, page=PAGE)
    assert got is not None and got.annotation_marks == []


@pytest.mark.parametrize(("flag", "layer_fractions"), [(0x20, True), (0x21, False), (0x22, False)])
def test_the_direct_frame_reader_refuses_a_page_or_data_attached_pair(
    flag: int, layer_fractions: bool
) -> None:
    raw = _obj("Text", "x", 0.25, 0.5, flag=flag)
    (rec,) = text_records(raw, 0, len(raw))
    assert (record_fractions(rec) is not None) is layer_fractions


def test_the_direct_frame_reader_refuses_a_rotated_note() -> None:
    raw = _obj("Text", "x", 0.25, 0.5, rot=900)
    (rec,) = text_records(raw, 0, len(raw))
    assert record_fractions(rec) is None
    plain = _obj("Text", "x", 0.25, 0.5)
    assert record_fractions(text_records(plain, 0, len(plain))[0]) == (0.25, 0.5)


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
    right = wrong = none = resolved = 0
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
                res = (int(want[n]["resx"]), int(want[n]["resy"]))
                assert (got.get("resx"), got.get("resy")) in (res, (None, None)), (_rel, n)
                resolved += got.get("resx") is not None
            else:
                wrong += 1
    assert wrong == 0
    assert right > 1900
    assert none == 0  # every graph page Origin read back decodes
    assert resolved == right  # and so does its resolution, equal to page.resx / page.resy (F-470)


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
                if m.get("anchor", "tc") != "tc":  # other centres: test_io_origin_opju_page_notes
                    continue
                same = [o for o, key in objs if key and key == _key(m["text"])]
                if not any(o["attach"] in (1, 2) for o in same):
                    continue
                fx = (m["x"] - f["x_from"]) / (f["x_to"] - f["x_from"])
                fy = (m["y"] - f["y_to"]) / (f["y_from"] - f["y_to"])
                px = fr["left"] + fx * (fr["right"] - fr["left"])
                py = fr["top"] + fy * (fr["bottom"] - fr["top"])
                # a data-attached single-line note hangs from its box's top-centre (F-1464)
                half = {"tc": 0.5}.get(m.get("anchor", ""), 0.0)
                near = [
                    o
                    for o in same
                    if abs(px - half * o["width"] - o["left"]) / p["width"] < 0.003
                    and abs(py - o["top"]) / p["height"] < 0.003
                ]
                assert near, (rel, f["name"], f["layer"], m["text"])
                for o in near:
                    if o["attach"] in drawn:
                        drawn[int(o["attach"])] += 1
                        break
    assert drawn[1] >= 30  # 38 at the time of writing
    assert drawn[2] >= 300  # 385 at the time of writing
