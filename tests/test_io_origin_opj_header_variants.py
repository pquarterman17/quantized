"""``.opj`` object headers of 137 and 138 bytes, free-text legends, page-936 text (F-1060).

Newer Origin writers append bytes to the 133-byte object header (box at 3, position at 19 and 27,
attach at 40, name at 70). A reader that tested ``size == 133`` lost every axis title, legend and
text note of those pages: 372 headers in 12 projects. XRD3 ``Graph4`` is the anchor.
"""

from __future__ import annotations

import struct

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.figure_geometry import _OPJ_FRAME_OFFSET as FRAME_OFFSET
from quantized.io.origin_project.figure_text import _parse_legend_labels
from quantized.io.origin_project.figures import extract_figures
from quantized.io.origin_project.opj_object_header import is_object_header_size
from quantized.io.origin_project.opj_text_codec import decode_object_text


def _block(payload: bytes) -> bytes:
    return struct.pack("<I", len(payload)) + b"\n" + payload + b"\n"


def _zero() -> bytes:
    return struct.pack("<I", 0) + b"\n"


def _window(name: str) -> bytes:
    payload = b"\x00\x00" + name.encode("latin1") + b"\x00"
    return _block(payload + b"\x00" * (160 - len(payload)))


def _layer(x: tuple[float, float], y: tuple[float, float]) -> bytes:
    p = bytearray(240)
    p[0:4] = bytes([0, 0, 0x1F, 0])
    struct.pack_into("<dd", p, 15, *x)
    struct.pack_into("<dd", p, 58, *y)
    return _block(bytes(p))


def _header(name: str, size: int, a: float = 0.0, b: float = 0.0) -> bytes:
    p = bytearray(size)
    struct.pack_into("<dd", p, 19, a, b)
    p[70 : 70 + len(name) + 1] = name.encode("latin1") + b"\x00"
    return _block(bytes(p))


def _text(raw: bytes) -> bytes:
    return _block(raw + b"\x00")


def _object(name: str, size: int, text: bytes, a: float = 0.0, b: float = 0.0) -> bytes:
    # header, the 103-byte format block, then the text (`<text>\0`)
    return _header(name, size, a, b) + _block(bytes(103)) + _text(text)


def _page(*objects: bytes) -> list[dict]:
    blob = b"CPYA 4.3380 188 W64 #\n" + _zero() + _window("Graph1")
    blob += _layer((0.0, 10.0), (0.0, 100.0)) + b"".join(objects)
    return extract_figures(blob)


@pytest.mark.parametrize("size", [133, 137, 138])
def test_a_text_note_reads_the_same_in_every_header_size(size: int) -> None:
    (fig,) = _page(_object("Text", size, b"Peak label", 0.5, 0.25))
    assert fig["annotation_marks"] == [{"text": "Peak label", "x": 5.0, "y": 75.0}]


@pytest.mark.parametrize("size", [133, 137, 138])
def test_axis_titles_and_legend_route_by_name_in_every_header_size(size: int) -> None:
    (fig,) = _page(
        _object("XB", size, b"Field (Oe)"),
        _object("YL", size, b"Moment (emu)"),
        _object("Legend", size, rb"\l(1) Nb", 0.1, 0.1),
    )
    assert (fig["x_title"], fig["y_title"]) == ("Field (Oe)", "Moment (emu)")
    assert fig["legend_labels"] == ["Nb"]


def test_other_sizes_are_not_object_headers() -> None:
    assert [is_object_header_size(s) for s in (130, 133, 137, 138, 146, 427)] == [
        False, True, True, True, False, False,
    ]


def test_a_legend_without_a_swatch_is_a_note_at_the_legend_corner() -> None:
    # XRD3 Graph4: the legend object holds "s-TNO-1100-12h", no \l(n) entry
    (fig,) = _page(_object("Legend", 137, rb"\b(s-TNO-1100-12h)", 0.5, 0.25))
    assert fig["legend_labels"] == []
    assert fig["annotation_marks"] == [{"text": "s-TNO-1100-12h", "x": 5.0, "y": 75.0}]


def test_a_legend_with_swatches_is_not_also_a_note() -> None:
    (fig,) = _page(_object("Legend", 137, rb"\l(1) Nb", 0.5, 0.25))
    assert fig["annotation_marks"] == []


def test_a_wrapped_legend_line_loses_the_wrappers_close() -> None:
    line = r"\b(\l(1)\c-8(\b(   Commercial )))"
    assert _parse_legend_labels([line]) == ["   Commercial "]
    assert _parse_legend_labels([r"\l(1) Nb"]) == ["Nb"]  # no wrapper: unchanged


def test_a_curve_anchor_ends_the_note_before_it() -> None:
    anchor = bytearray(137)
    anchor[2] = 0x07
    (fig,) = _page(
        _object("Text", 137, b"Intensity", 0.5, 0.25),
        _block(bytes(anchor)),
        _block(b"brea" + bytes(60)),
    )
    assert [m["text"] for m in fig["annotation_marks"]] == ["Intensity"]


def test_page_936_text_decodes_as_chinese_and_western_text_does_not() -> None:
    assert decode_object_text(b"2\xa6\xc8(\xa1\xe3)") == "2θ(°)"
    assert decode_object_text("2θ (°)".encode()) == "2θ (°)"
    assert decode_object_text(b"5 \xb5m") == "5 \xb5m"
    assert decode_object_text(b"T (\xb0C)") == "T (\xb0C)"


def test_a_title_with_a_high_byte_is_not_cut_there() -> None:
    (fig,) = _page(_object("XB", 137, b"2 Theta (\xa1\xe3)"))
    assert fig["x_title"] == "2 Theta (°)"


def _turned_page(size: int, pair: tuple[float, float]) -> list[dict]:
    header = bytearray(size)
    struct.pack_into("<4H", header, 3, 200, 100, 300, 400)  # box x1 y1 x2 y2, page units
    struct.pack_into("<dd", header, 19, *pair)
    header[70:75] = b"Text\x00"
    fmt = bytearray(103)
    struct.pack_into("<H", fmt, 2, 900)
    blob = b"CPYA 4.3380 188 W64 #\n" + _zero() + _window("Graph1")
    layer = bytearray(_layer((0.0, 10.0), (0.0, 100.0)))
    struct.pack_into("<4H", layer, 5 + FRAME_OFFSET, 100, 50, 900, 450)  # the frame
    blob += bytes(layer) + _block(bytes(header)) + _block(bytes(fmt)) + _text(b"(222)")
    return extract_figures(blob)


def test_a_quarter_turned_opj_note_stands_on_its_box_centre() -> None:
    # Origin reports a turned note's x, y as its box centre (64 notes read back, F-1063)
    (fig,) = _turned_page(137, (0.1875, 0.625))  # the anchor lies inside the box
    (mark,) = fig["annotation_marks"]
    assert (mark["anchor"], mark["rot"], mark["text"]) == ("cc", 90, "(222)")
    assert (mark["x"], mark["y"]) == pytest.approx((1.875, 50.0))  # box centre (250, 250)


def test_a_turned_note_whose_box_does_not_hold_its_anchor_is_left_unplaced() -> None:
    # XRD1's two peak labels: the stored box is not Origin's, so no position is proven
    (fig,) = _turned_page(137, (0.9, 0.9))
    assert fig["annotation_marks"] == []


@pytest.mark.realdata
def test_realdata_xrd3_graph4_keeps_its_two_labels_and_titles() -> None:
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("XRD3.opj"))
    if not hits:
        pytest.skip("XRD3 not in the corpus")
    payload, _ = _import_with_books(hits[0])
    notes = {f["layer"]: [m["text"] for m in f["annotation_marks"]] for f in payload["figures"]}
    assert notes == {1: ["PDF#77-1374 TiNb₂O₇"], 2: ["s-TNO-1100-12h"]}
    assert payload["figures"][0]["x_title"] == "2 Theta (°)"
    assert payload["figures"][1]["y_title"] == "Intensity (a.u.)"


@pytest.mark.realdata
def test_realdata_every_137_project_page_names_its_titles_or_notes() -> None:
    from quantized.routes.parsers import _import_with_books

    root = origin_corpus_dir()
    names = ("XRD1", "XRD2", "CV-TEST", "C-RATE", "FTIR", "EMISSION", "CYCLING")
    found = 0
    for stem in names:
        for path in sorted(root.rglob(f"{stem}.opj")):
            payload, _ = _import_with_books(path)
            figs = payload["figures"]
            assert any(f["annotation_marks"] or f["x_title"] or f["legend_labels"] for f in figs)
            for f in figs:
                for m in f["annotation_marks"]:
                    assert "¦" not in m["text"] and "¡" not in m["text"]
            found += 1
    if not found:
        pytest.skip("template set not in the corpus")
