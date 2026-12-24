"""A layer dragged off its page is not a panel (F-370 to F-372).

The frame quad is a signed 16-bit value, read where that is proven; the page size is read from a
graph page's own header, not from a workbook's window; a layer wholly outside the page says so.
The ``realdata`` tests replay the whole import against Origin's read-back
(``page_size_oracle/page_size.json``: ``layer.left`` / ``.top`` / ``.width`` / ``.height``).
"""

from __future__ import annotations

import json
import os
import struct
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import figures_opju
from quantized.io.origin_project.fidelity import _figure_fidelity
from quantized.io.origin_project.figure_geometry import (
    layer_off_page,
    opj_layer_frame,
    opju_layer_frame,
    signed_quad,
)
from quantized.io.origin_project.opju_page_record import assign_page_sizes, opju_page_size_record
from test_io_origin_opju_page_record import header

MARK = b"\x12\x00\x20\x22"
SCREEN_PAIRS = {(1920, 1080), (1024, 768), (2560, 1440), (1366, 768)}


def _u16(v: int) -> int:
    return v & 0xFFFF


# ---------------------------------------------------------------- the sign of a frame edge


def test_a_negative_edge_is_read_where_the_page_is_known_and_small() -> None:
    q = (_u16(-1284), 2840, _u16(-386), 3076)
    assert signed_quad(q, (4134, 3384)) == (-1284, 2840, -386, 3076)
    assert signed_quad((10, 20, 300, 400), (4134, 3384)) == (10, 20, 300, 400)  # nothing to sign


def test_the_sign_is_not_read_without_a_page_or_on_a_page_over_32767() -> None:
    q = (_u16(-1284), 2840, _u16(-386), 3076)
    assert signed_quad(q, None) == q
    # a 58,218-wide page holds real edges above 32,767 (PerceivedRiskandPrediction Graph28)
    wide = (33790, 973, 38178, 4505)
    assert signed_quad(wide, (58218, 15520)) == wide


def test_an_edge_more_than_a_page_span_off_stays_as_read() -> None:
    far = (_u16(-32597), _u16(-6634), 27651, 8450)  # a unit-3 layer of one corpus file: no frame
    assert signed_quad(far, (998, 777)) == far


def test_both_containers_pass_the_page_to_the_sign() -> None:
    quad = (_u16(-1284), 2840, _u16(-386), 3076)
    b = bytes(20) + MARK + struct.pack("<4H", *quad) + bytes(20)
    assert opju_layer_frame(b, 0, len(b), (4134, 3384)) == (-1284, 2840, -386, 3076)
    assert opju_layer_frame(b, 0, len(b)) == (64252, 2840, 65150, 3076)  # no page: as before
    payload = bytearray(130)
    struct.pack_into("<4H", payload, 113, *quad)
    assert opj_layer_frame(bytes(payload), (4134, 3384)) == (-1284, 2840, -386, 3076)
    assert opj_layer_frame(bytes(payload)) == (64252, 2840, 65150, 3076)


@pytest.mark.parametrize(
    ("frame", "page", "off"),
    [
        ((-1284, 2840, -386, 3076), (4134, 3384), True),  # wholly left
        ((803, -4649, 5186, -1121), (5252, 4384), True),  # wholly above
        ((-1284, 2840, -386, 3076), None, True),  # wholly left, no page needed
        ((4200, 100, 4900, 900), (4134, 3384), True),  # wholly right
        ((100, 3400, 900, 3900), (4134, 3384), True),  # wholly below
        ((3627, 1331, 4572, 2276), (4134, 3755), False),  # partly right
        ((-49, 492, 2650, 2217), (6432, 4923), False),  # partly left
        ((4200, 100, 4900, 900), None, False),  # right of a page that is not known: never guessed
        (None, (4134, 3384), False),
    ],
)
def test_a_layer_is_off_the_page_only_when_wholly_outside(
    frame: tuple[int, int, int, int] | None, page: tuple[int, int] | None, off: bool
) -> None:
    assert layer_off_page(frame, page) is off


# ---------------------------------------------------------------- which header is a page


def _header(name: str, w: int, h: int, kind: int) -> bytes:
    return header(name, w, h, kind=kind)


@pytest.mark.parametrize("flag", [0x10, 0x11, 0x12, 0x01])
def test_a_graph_page_header_reads_its_size(flag: int) -> None:
    assert opju_page_size_record(_header("Graph1", 6432, 4923, flag), 0) == {
        "width": 6432,
        "height": 4923,
    }


@pytest.mark.parametrize("flag", [0x50, 0x51])
def test_a_workbook_window_is_no_page_size(flag: int) -> None:
    assert opju_page_size_record(_header("Book2", 1920, 1080, flag), 0) is None
    # ... wherever the header's zeros fall: the kind byte is at one place once it is expanded
    assert opju_page_size_record(header("Book2", 1920, 1080, kind=flag, x=0, y=0), 0) is None


def _fig(page_idx: int, frame: tuple[int, int, int, int], *, graph: bool = True) -> dict[str, Any]:
    left, top, right, bottom = frame
    return {
        "_page_idx": page_idx,
        "_graph_page": graph,
        "frame": {"left": left, "top": top, "right": right, "bottom": bottom},
    }


def test_the_page_assignment_marks_the_layers_wholly_off_the_page() -> None:
    b = _header("Graph54", 4134, 3384, 0x10)
    figs = [
        _fig(0, (186, 155, 1084, 1053)),
        _fig(0, (3627, 1331, 4572, 2276)),  # partly off to the right: still a panel
        _fig(0, (-1284, 2840, -386, 3076)),  # wholly left: off the page
    ]
    assign_page_sizes(figs, b, [0])
    assert [f["page"] for f in figs] == [{"width": 4134, "height": 3384}] * 3
    assert [bool(f.get("off_page")) for f in figs] == [False, False, True]
    assert all("_page_idx" not in f and "_graph_page" not in f for f in figs)


def test_a_graph_in_a_workbook_gets_no_page_size_from_the_window() -> None:
    b = _header("Book2", 1920, 1080, 0x50)
    (fig,) = [_fig(0, (1227, 554, 5895, 3990), graph=False)]
    assign_page_sizes([fig], b, [0])
    assert fig["page"] is None
    assert not fig.get("off_page")


def test_a_layer_wholly_off_the_page_is_on_the_fidelity_omissions() -> None:
    base = {"curves": [], "annotations": [], "frame": {"left": 1}, "page": {"width": 1}}
    assert "off_page_layer" not in _figure_fidelity(dict(base))["omissions"]
    assert "off_page_layer" in _figure_fidelity({**base, "off_page": True})["omissions"]


# ---------------------------------------------------------------- the real corpus


def _oracle() -> dict[str, Any] | None:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    path = root / "page_size_oracle" / "page_size.json"
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))  # type: ignore[no-any-return]
    except (OSError, ValueError):
        return None


def _scan() -> Any:
    oracle = _oracle()
    if not oracle:
        pytest.skip("page size oracle absent")
    corpus = origin_corpus_dir()
    for rel, row in oracle.items():
        path = corpus / rel
        if rel == "_meta" or row.get("status") != "ok" or not rel.endswith(".opju"):
            continue
        if path.is_file():
            pages = {p["name"]: p for p in row["pages"] if p.get("width") is not None}
            # the frames of the layers Origin hides (F-1526) are judged too
            with patch.object(figures_opju, "opju_layer_hidden", return_value=False):
                figs = figures_opju.extract_figures_opju(path.read_bytes())
            yield pages, figs


def _origin_frame(layer: dict[str, Any], page: dict[str, Any], resx: float) -> tuple[float, ...]:
    """Origin's layer rectangle in page units (unit 1: percent of the page; 3: cm; 4: mm)."""
    left, top, width, height = (layer[k] for k in ("left", "top", "width", "height"))
    unit = layer["unit"]
    if unit == 1:
        sx, sy = page["width"] / 100, page["height"] / 100
    else:
        sx = sy = resx / (2.54 if unit == 3 else 25.4)
    return (left * sx, top * sy, (left + width) * sx, (top + height) * sy)


@pytest.mark.realdata
def test_realdata_every_decoded_frame_is_origins_and_the_negative_ones_decode() -> None:
    """Layers of unit 1 / 3 / 4 whose frame decodes equal Origin's rectangle, 0 wrong; every layer
    with a negative edge in Origin's read-back (8) decodes with that edge."""
    right = wrong = negative = 0
    for pages, figs in _scan():
        for f in figs:
            page = pages.get(f["name"])
            if page is None or f["layer"] > len(page["layers"]) or not f.get("frame"):
                continue
            layer = page["layers"][f["layer"] - 1]
            if layer["unit"] not in (1, 3, 4):
                continue
            fr = f["frame"]
            got = (fr["left"], fr["top"], fr["right"], fr["bottom"])
            want = _origin_frame(layer, page, page["resx"])
            if all(abs(a - b) <= 2.5 for a, b in zip(got, want, strict=True)):
                right += 1
                negative += min(got) < 0
            else:
                wrong += 1
    assert wrong == 0
    assert right > 2400  # 2,576 at the time of writing
    assert negative >= 8


@pytest.mark.realdata
def test_realdata_no_page_takes_a_screen_size_and_the_off_page_layers_are_origins() -> None:
    off: list[tuple[str, int]] = []
    for pages, figs in _scan():
        for f in figs:
            size = f["page"]
            assert size is None or (size["width"], size["height"]) not in SCREEN_PAIRS
            page = pages.get(f["name"])
            if f.get("off_page") and page is not None and f["layer"] <= len(page["layers"]):
                layer = page["layers"][f["layer"] - 1]
                want = _origin_frame(layer, page, page["resx"])
                outside = want[2] <= 0 or want[3] <= 0 or want[0] >= page["width"]
                assert outside or want[1] >= page["height"]  # Origin puts it wholly outside too
                off.append((f["name"], f["layer"]))
    known = {("Graph4", 1), ("Graph4", 2), ("Graph4", 3), ("Graph54", 13), ("Graph54", 14)}
    assert known <= set(off)
