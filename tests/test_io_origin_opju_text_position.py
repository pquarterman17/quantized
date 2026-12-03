"""Position of framed 2026b Text and Legend objects (ledger F-335 to F-339).

Synthetic shapes lock the decode and every fail-closed gate; the ``realdata`` test replays the
whole import against Origin's own read-back (``legend_oracle/legends.json``, local only).
"""

from __future__ import annotations

import json
import math
import os
import re
import struct
from pathlib import Path
from typing import Any

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import figures_opju
from quantized.io.origin_project.opju_text_frames import with_framed_text
from quantized.io.origin_project.opju_text_position import left_anchored, text_placement
from quantized.io.origin_project.origin_richtext import clean_richtext

STYLE = bytes([0x98, 0x07, 0x7C, 0, 0x7C, 0, 0x7C, 0, 0x7C])
AXES = (0.0, 10.0, 100.0, 200.0)  # x_from, x_to, y_from, y_to
FRAME = (1000, 500, 5400, 4000)  # 4400 x 3500 page units
GEOM = (AXES, False, False, FRAME)
PLAIN = b"\x81\x01\x1a"  # rotation record: no rotation field = 0
ROT900 = b"\x05\x00\x00\x84\x03\x1a"


def _obj(
    name: str,
    text: str,
    a: float = 0.25,
    b: float = 0.5,
    *,
    n: int = 0x1F,
    flag: int = 0x20,
    anchor: int = 0x68,
    rot: bytes = PLAIN,
    size: tuple[int, int] | None = (900, 300),
    style_code: bytes = b"",
) -> bytes:
    tail = (
        b"\x88\x00\x0d"
        if n == 0x13
        else bytes([0x88, 0, 0x24, 0, 0, flag, 0x80, 5, 0, 0x1B, 0, 0xFB, 0xFF, 0xE5, 0xFF])
    )
    field = bytes([0x85, n]) + struct.pack("<dd", a, b) + tail
    assert len(field) == 2 + n
    sized = b"" if size is None else b"\x84\x04" + struct.pack("<HH", *size)
    style = bytes([0x85, 0x01, anchor, 0x90, 0x00, 0x80, 0x26]) + rot + b"\x82\x01\x08"
    head = bytes([0x8A, 0x01, 0x10, 0x83, len(name)]) + name.encode()
    after = (
        bytes([0x98, 0x02, 0xD5, 0x07])
        + style
        + sized
        + bytes([0x80, 0x02, 0x80, 0xFC, 0xC0, 0xFF])
    )
    raw = text.encode() + b"\x00"
    return (
        field
        + b"\x00\x00"
        + head
        + after
        + b"\x00" * 8
        + STYLE
        + style_code
        + b"\x8f"
        + bytes([len(raw)])
        + raw
        + b"\x00" * 20
    )


def _read(*objs: bytes, geometry: Any = GEOM) -> Any:
    b = b"".join(objs)
    return with_framed_text(None, b, 0, len(b), geometry=geometry)


def _marks(*objs: bytes, geometry: Any = GEOM) -> list[dict[str, Any]]:
    got = _read(*objs, geometry=geometry)
    return got.annotation_marks if got else []


def test_a_left_anchored_note_is_drawn_at_its_corner_in_data_units() -> None:
    (m,) = _marks(_obj("Text", "Peak", 0.25, 0.5))
    assert m["text"] == "Peak"
    assert m["x"] == pytest.approx(2.5)  # 0 + 0.25 * 10
    assert m["y"] == pytest.approx(150.0)  # 200 - 0.5 * 100, y counts from the TOP


@pytest.mark.parametrize("anchor", [0x28, 0x68, 0xE8])
def test_every_left_anchor_of_a_note_is_drawn(anchor: int) -> None:
    (m,) = _marks(_obj("Text", "Peak", anchor=anchor))
    assert m["text"] == "Peak"


def test_the_position_field_is_found_at_every_tail_length() -> None:
    for n in (0x13, 0x1F):
        (m,) = _marks(_obj("Text", "Peak", 0.1, 0.2, n=n))
        assert m["x"] == pytest.approx(1.0) and m["y"] == pytest.approx(180.0)


def test_a_log_axis_takes_the_fraction_of_the_decade_span() -> None:
    geom = ((1.0, 1000.0, 100.0, 200.0), True, False, FRAME)
    (m,) = _marks(_obj("Text", "Peak", 0.5, 0.5), geometry=geom)
    assert m["x"] == pytest.approx(10**1.5)


def test_a_reversed_axis_keeps_the_fraction_from_the_left_and_the_top() -> None:
    geom = ((10.0, 0.0, 100.0, 200.0), False, False, FRAME)
    (m,) = _marks(_obj("Text", "Peak", 0.25, 0.5), geometry=geom)
    assert m["x"] == pytest.approx(7.5)


def test_a_multi_line_note_is_one_mark() -> None:
    (m,) = _marks(_obj("Text", "T = 5 K\r\nB = 1 T"))
    assert m["text"] == "T = 5 K\nB = 1 T"


@pytest.mark.parametrize("flag", [0x21, 0x22, 0x01, 0x02])
def test_a_page_or_data_attached_object_without_a_page_size_is_listed_not_drawn(flag: int) -> None:
    got = _read(_obj("Text", "Peak", flag=flag))
    assert got is not None and got.annotations == ["Peak"] and got.annotation_marks == []


@pytest.mark.parametrize("anchor", [0x08, 0xC8, 0xFC, 0x04, 0x48])
def test_a_note_whose_field_is_not_its_left_edge_is_not_drawn(anchor: int) -> None:
    # 0x48 is a legend's left anchor, but a note's census proved only 0x28 and 0x68
    got = _read(_obj("Text", "Peak", anchor=anchor))
    assert got is not None and got.annotations == ["Peak"] and got.annotation_marks == []


@pytest.mark.parametrize("anchor", [0xC8, 0xFC, 0x28, 0x04])
def test_a_legend_whose_field_is_not_its_left_edge_gets_no_position(anchor: int) -> None:
    got = _read(_obj("Legend", "\\l(1) %(1)", anchor=anchor))
    assert got is not None and got.legend_labels == ["%(1)"] and got.legend_pos is None


def test_a_left_anchored_legend_gets_its_corner() -> None:
    got = _read(_obj("Legend", "\\l(1) %(1)", 0.1, 0.2, anchor=0x48))
    assert got is not None and got.legend_pos is not None
    assert got.legend_pos["x"] == pytest.approx(1.0) and got.legend_pos["y"] == pytest.approx(180.0)


def test_a_rotated_note_is_not_drawn() -> None:
    got = _read(_obj("Text", "Peak", rot=ROT900))
    assert got is not None and got.annotations == ["Peak"] and got.annotation_marks == []


def test_the_rotation_field_is_read_in_tenths_of_a_degree() -> None:
    b = _obj("Text", "Peak", rot=ROT900)
    p = text_placement(b, b.index(b"\x8a\x01\x10\x83"), 4)
    assert p is not None and p.rotation == 900 and p.size == (900, 300)
    b = _obj("Text", "Peak")
    p = text_placement(b, b.index(b"\x8a\x01\x10\x83"), 4)
    assert p is not None and p.rotation == 0 and left_anchored(p, False)


def test_a_note_without_a_decoded_box_size_is_not_drawn() -> None:
    got = _read(_obj("Text", "Peak", size=None))
    assert got is not None and got.annotation_marks == []


@pytest.mark.parametrize("ab", [(-0.05, 0.5), (1.2, 0.5), (0.25, -0.1), (0.25, 1.3)])
def test_an_object_whose_corner_is_outside_the_frame_is_not_drawn(ab: tuple[float, float]) -> None:
    assert _marks(_obj("Text", "Peak", *ab)) == []


def test_a_box_that_ends_past_the_frame_is_not_drawn() -> None:
    assert _marks(_obj("Text", "Peak", 0.99, 0.5, size=(900, 300))) == []
    assert _marks(_obj("Text", "Peak", 0.5, 0.99, size=(900, 300))) == []


def test_a_legend_wider_than_half_the_frame_gets_no_position() -> None:
    got = _read(_obj("Legend", "\\l(1) %(1)", 0.05, 0.1, anchor=0x48, size=(2500, 300)))
    assert got is not None and got.legend_pos is None


def test_no_geometry_means_no_position() -> None:
    assert _marks(_obj("Text", "Peak"), geometry=None) == []
    got = _read(_obj("Legend", "\\l(1) %(1)", anchor=0x48), geometry=None)
    assert got is not None and got.legend_pos is None


def test_a_degenerate_axis_or_a_missing_frame_draws_nothing() -> None:
    assert _marks(_obj("Text", "Peak"), geometry=((1.0, 1.0, 0.0, 1.0), False, False, FRAME)) == []
    assert _marks(_obj("Text", "Peak"), geometry=(AXES, False, False, None)) == []


def test_an_object_with_no_field_is_not_drawn() -> None:
    b = _obj("Text", "Peak")
    cut = b.index(b"\x8a\x01\x10\x83")
    got = with_framed_text(None, b[cut:], 0, len(b) - cut, geometry=GEOM)
    assert got is not None and got.annotations == ["Peak"] and got.annotation_marks == []


def test_a_routed_note_set_keeps_its_own_marks() -> None:
    from quantized.io.origin_project.opju_figure_text import FigureText

    routed = FigureText(
        "", "", "", [], "", ["Routed"], [{"text": "Routed", "x": 1.0, "y": 2.0}], None
    )
    b = _obj("Text", "Peak")
    got = with_framed_text(routed, b, 0, len(b), geometry=GEOM)
    assert got is not None and got.annotation_marks == [{"text": "Routed", "x": 1.0, "y": 2.0}]


def test_the_figure_import_hands_the_layer_geometry_to_the_framed_reader(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: list[Any] = []
    real = figures_opju.with_framed_text

    def spy(*args: Any, **kw: Any) -> Any:
        seen.append(args[6] if len(args) > 6 else kw.get("geometry"))
        return real(*args, **kw)

    monkeypatch.setattr(figures_opju, "with_framed_text", spy)
    paths = sorted(origin_corpus_dir().glob("*.opju"))
    if not paths:
        pytest.skip("no corpus project at the top of the Origin corpus")
    figs = figures_opju.extract_figures_opju(paths[0].read_bytes())
    if not figs:
        pytest.skip("the first top-level project has no figure")
    assert len(seen) == len(figs)
    for fig, g in zip(figs, seen, strict=True):
        assert g[0] == (fig["x_from"], fig["x_to"], fig["y_from"], fig["y_to"])
        assert (g[1], g[2]) == (fig["x_log"], fig["y_log"])


def _oracle() -> dict[str, Any] | None:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    path = root / "legend_oracle" / "legends.json"
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))  # type: ignore[no-any-return]
    except (OSError, ValueError):
        return None


def _frac(v: float, lo: float, hi: float, log: bool) -> float:
    if log and lo > 0 and hi > 0 and v > 0:
        return (math.log10(v) - math.log10(lo)) / (math.log10(hi) - math.log10(lo))
    return (v - lo) / (hi - lo)


def _key(text: str) -> str:
    first = clean_richtext(text or "").replace("\r", "\n").split("\n")[0]
    return re.sub(r"[^A-Za-z0-9]", "", first)[:8]


@pytest.mark.realdata
def test_realdata_every_new_position_sits_where_origin_puts_the_object(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Origin's ``x`` / ``y`` of an object is its box CENTRE, so a corner we draw must lie left of
    and above it, in axis fractions (log axes in decades): for every note and legend this reader
    places that the oracle covers. Only marks the framed reader adds are judged (the geometry-less
    run is the baseline); each is matched to the oracle object of the same text, once."""
    oracle = _oracle()
    if not oracle:
        pytest.skip("legend oracle absent")
    corpus = origin_corpus_dir()
    real = figures_opju.with_framed_text
    judged = {"note": 0, "legend": 0}
    wrong: list[tuple[str, str, int]] = []
    for rel, entry in oracle.items():
        path = corpus / rel
        if rel == "_meta" or entry.get("status") != "ok" or not rel.endswith(".opju"):
            continue
        if not path.is_file() or "specimens" in Path(rel).parts[:1]:
            continue
        raw = path.read_bytes()
        figs = figures_opju.extract_figures_opju(raw)
        with monkeypatch.context() as m:
            m.setattr(
                figures_opju,
                "with_framed_text",
                lambda r, b, s, e, fl=(), ly=0, geometry=None, page=None: real(
                    r, b, s, e, fl, ly, None
                ),
            )
            base = figures_opju.extract_figures_opju(raw)
        pages = {p.get("name"): p for p in entry["pages"] if "layers" in p}
        for fig, old in zip(figs, base, strict=True):
            layers = pages.get(fig["name"], {}).get("layers", [])
            if fig["layer"] - 1 >= len(layers):
                continue
            layer = layers[fig["layer"] - 1]
            xl, yl = fig["x_log"], fig["y_log"]
            ax = (fig["x_from"], fig["x_to"], fig["y_from"], fig["y_to"])
            used: set[int] = set()
            before = {json.dumps(x, sort_keys=True) for x in old["annotation_marks"]}
            for mark in fig["annotation_marks"]:
                if json.dumps(mark, sort_keys=True) in before:
                    continue
                best = None
                for i, o in enumerate(layer["objects"]):
                    if o.get("show") != 1 or i in used or o.get("attach") != 0:
                        continue
                    if _key(mark["text"]) != _key(o.get("text") or ""):
                        continue
                    dx = _frac(o["x"], ax[0], ax[1], xl) - _frac(mark["x"], ax[0], ax[1], xl)
                    dy = _frac(mark["y"], ax[2], ax[3], yl) - _frac(o["y"], ax[2], ax[3], yl)
                    if best is None or abs(dx - 0.07) + abs(dy - 0.03) < best[0]:
                        best = (abs(dx - 0.07) + abs(dy - 0.03), i, dx, dy)
                if best is None and any(
                    o.get("attach") in (1, 2) and _key(mark["text"]) == _key(o.get("text") or "")
                    for o in layer["objects"]
                ):
                    continue  # a page / data note: judged by the page oracle (F-358, F-360)
                assert best is not None, (rel, fig["name"], mark["text"])
                used.add(best[1])
                if best[2] <= -0.002 or best[3] <= -0.002:
                    wrong.append((Path(rel).name, fig["name"], fig["layer"]))
                judged["note"] += 1
            pos, was = fig["legend_pos"], old["legend_pos"]
            legend = layer["legend"]
            if pos and pos != was:
                assert legend.get("exists") and legend.get("show") == 1, (rel, fig["name"])
                assert legend.get("attach") == 0, (rel, fig["name"])
                dx = _frac(legend["x"], ax[0], ax[1], xl) - _frac(pos["x"], ax[0], ax[1], xl)
                dy = _frac(pos["y"], ax[2], ax[3], yl) - _frac(legend["y"], ax[2], ax[3], yl)
                assert dx > -0.002 and dy > -0.002, (rel, fig["name"], dx, dy)
                judged["legend"] += 1
    assert any(judged.values())
    # F-340: four SOP_meas notes (`old`, `fig_data_SOPvalid`, `fig_SOP_3to7`) once failed this:
    # their layers' x axes are drawn REVERSED by Origin's switch, so Origin's x sat 0.4 to 0.7
    # of the axis left of the corner. With the direction decoded, "left of Origin's centre"
    # is judged in the axis's own direction.
    assert not wrong, wrong
