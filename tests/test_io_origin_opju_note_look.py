"""The frame, fill and turn of a ``.opju`` note (F-1001 to F-1005).

Synthetic notes (``opju_text_builder``) pin the fixed fields found by the controlled specimens of
``tools/plot_corpus/note_arrow_specimens.py`` and what a mark carries; the ``realdata`` test
replays the corpus and checks every drawn frame against the record it came from."""

from __future__ import annotations

import os
import struct
from pathlib import Path
from typing import Any

import pytest

from opju_text_builder import text_object
from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.curve_style_color import ORIGIN_PALETTE
from quantized.io.origin_project.opju_note_look import frame_look, note_look
from quantized.io.origin_project.opju_text_frames import with_framed_text
from quantized.io.origin_project.opju_text_records import text_records

GEOM = ((0.0, 10.0, 100.0, 200.0), False, False, (1000, 500, 5400, 4000))


def _rec(**kw: Any) -> Any:
    b = text_object("Text", "Peak", 0.5, 0.5, **kw)
    (r,) = text_records(b, 0, len(b))
    return r


def test_a_note_without_a_frame_or_fill_says_nothing() -> None:
    assert frame_look(_rec()) == {} and note_look(_rec()).get("frame") is None


def test_a_frame_is_its_colour_and_width_and_a_zero_width_is_no_frame() -> None:
    # Origin's default frame: 0.5 pt (250 / 500), palette colour 0 (black)
    assert frame_look(_rec(frame=(250, 0))) == {"frame": {"stroke": "#000000"}, "frame_pt": 0.5}
    assert frame_look(_rec(frame=(1500, 1))) == {
        "frame": {"stroke": ORIGIN_PALETTE[1]},
        "frame_pt": 3.0,
    }
    # specimen frame/w0: showframe reads 0 for a width of 0, so the 24 SOP_meas notes have none
    assert frame_look(_rec(frame=(0, 0))) == {}


def test_a_fill_is_drawn_without_a_line_and_its_transparency_is_the_opacity() -> None:
    got = frame_look(_rec(fill=3, shade=30))  # palette 3 (blue), 30 % transparent
    assert got == {"frame": {"fill": ORIGIN_PALETTE[3], "opacity": 0.7}}
    assert frame_look(_rec(fill=3, shade=0))["frame"].get("opacity") is None
    both = frame_look(_rec(frame=(250, 0), fill=1))
    assert both == {"frame": {"stroke": "#000000", "fill": ORIGIN_PALETTE[1]}, "frame_pt": 0.5}


def test_the_fields_sit_where_the_specimens_put_them() -> None:
    r = _rec(frame=(1500, 3), fill=2, shade=50)
    assert struct.unpack_from("<I", r.body, 26)[0] == 2
    assert struct.unpack_from("<H", r.body, 40)[0] == 1500
    assert struct.unpack_from("<I", r.body, 42)[0] == 3
    assert r.shade == 50


def test_the_turn_is_in_degrees_counter_clockwise() -> None:
    assert note_look(_rec(rot=900))["rot"] == 90.0
    assert "rot" not in note_look(_rec())


def test_a_mark_carries_the_frame_and_the_turn() -> None:
    b = text_object("Text", "Peak", 0.5, 0.5, rot=900, size=(300, 600), frame=(250, 0), fill=1)
    got = with_framed_text(None, b, 0, len(b), geometry=GEOM, page=None)
    (m,) = got.annotation_marks
    assert m["rot"] == 90.0 and m["frame"]["stroke"] == "#000000" and m["frame_pt"] == 0.5
    assert m["anchor"] == "tr"  # a quarter turn of a top-left note turns about its top-right


@pytest.mark.realdata
def test_realdata_every_frame_drawn_is_the_record_it_came_from() -> None:
    root = origin_corpus_dir()
    if root is None or not os.path.isdir(root):
        pytest.skip("no Origin corpus")
    checked = 0
    for path in sorted(Path(root).rglob("*.opju"))[:150]:
        b = path.read_bytes()
        for r in text_records(b, 0, len(b)):
            look = frame_look(r)
            line = struct.unpack_from("<I", r.body, 42)[0]
            width = struct.unpack_from("<H", r.body, 40)[0]
            assert ("stroke" in look.get("frame", {})) == (line != 0xFFFFFFFC and width > 0)
            checked += 1
    assert checked > 0
