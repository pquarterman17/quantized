"""Axis scale type of a ``.opju`` layer (ledger F-807 decode, F-831 wire)."""

from __future__ import annotations

import struct
from pathlib import Path

import pytest

from quantized.io.origin_project.figures_opju import extract_figures_opju
from quantized.io.origin_project.opju_layer_record import layer_record, layer_scale_types
from quantized.io.origin_project.opju_scale_type import (
    LOG_TYPES,
    SCALE_NAMES,
    TYPE_FLAGS,
    scale_type,
)
from quantized.io.origin_project.opju_scale_wire import DRAWN, with_scale_types


def _record(x: tuple[int, int] = (1, 0), y: tuple[int, int] = (1, 0)) -> bytes:
    """One layer record as the sparse stream the anchor starts: a single literal run."""
    buf = bytearray(110)
    buf[0:4] = b"\x00\x00\x1f\x00"
    for off, v in ((15, 2.0), (23, 98.0), (31, 20.0), (58, 2.0), (66, 98.0), (74, 20.0)):
        struct.pack_into("<d", buf, off, v)
    buf[55:57] = bytes(x)
    buf[98:100] = bytes(y)
    return bytes([110]) + bytes(buf)


def test_every_specimen_pair_reads_back_its_type() -> None:
    for code, (flag, byte) in TYPE_FLAGS.items():
        got = layer_scale_types(_record(x=(flag, byte), y=(1, 0)), 0)
        assert got == {"x": code}
        got = layer_scale_types(_record(x=(1, 0), y=(flag, byte)), 0)
        assert got == {"y": code}


def test_code_byte_is_type_minus_one() -> None:
    # F-807: byte 56 / 99 = layer.x.type - 1 (flag byte 1, or 8 for log-like types)
    for code, (_flag, byte) in TYPE_FLAGS.items():
        assert byte == code - 1
    assert len(SCALE_NAMES) == 14


def test_linear_and_log10_are_not_typed() -> None:
    assert layer_scale_types(_record(), 0) == {}
    assert layer_scale_types(_record(x=(8, 1), y=(4, 1)), 0) == {}
    assert layer_record(_record(x=(8, 1)), 0) is not None


def test_unproven_pair_fails_closed() -> None:
    rec = _record(x=(1, 0x20))
    assert layer_record(rec, 0) is None
    assert layer_scale_types(rec, 0) == {}
    assert scale_type(b"\x00" * 10, "y") is None


def test_typed_axis_never_reads_the_decade_heuristic() -> None:
    rec = layer_record(_record(x=(1, 2)), 0)  # probability, 2..98 : not log
    assert rec is not None and rec[4] is False
    rec = layer_record(_record(x=(8, 7)), 0)  # ln
    assert rec is not None and rec[4] is True


def test_wire_fields() -> None:
    fig = {"x_log": True, "y_log": True, "annotation_marks": [{"text": "a"}], "legend_pos": [1, 2]}
    out = with_scale_types(dict(fig), {"x": 4, "y": 6})
    assert out["x_scale_type"] == "probit" and out["x_log"] is False
    assert "y_scale_type" not in out and out["y_log"] is False
    assert out["axis_scale_not_drawn"] == ["y offset_reciprocal"]
    # probit is not uniform: the positioned objects are left out, counted
    assert out["annotation_marks"] == [] and out["legend_pos"] is None
    assert out["scale_marks_not_drawn"] == 2
    log = with_scale_types(dict(fig), {"y": 9})
    assert log["y_scale_type"] == "log2" and log["y_log"] is True
    assert log["annotation_marks"] == fig["annotation_marks"]  # a log axis keeps its marks
    same = {"x_log": False}
    assert with_scale_types(same, {}) is same


def test_drawn_set_matches_the_apps_scales() -> None:
    assert {SCALE_NAMES[c] for c in DRAWN} == {
        "probability", "probit", "reciprocal", "logit", "ln", "log2",
    }
    assert LOG_TYPES == {2, 8, 9}


SPECIMENS = Path.home() / "origin_specimens_w26" / "scales"


@pytest.mark.realdata
@pytest.mark.skipif(not SPECIMENS.is_dir(), reason="Origin-built scale specimens not present")
def test_specimens_import_with_their_type() -> None:
    """The Origin-built scale specimens, one graph per type (specimens_w26 section 2)."""
    for k in range(3, 15):
        for axis in "xy":
            fig = extract_figures_opju((SPECIMENS / f"{axis}{k}.opju").read_bytes())[0]
            name = SCALE_NAMES[k]
            if k in DRAWN:
                assert fig[f"{axis}_scale_type"] == name
                assert fig[f"{axis}_log"] is (k in LOG_TYPES)
            else:
                assert f"{axis}_scale_type" not in fig
                assert fig.get("axis_scale_not_drawn") == [f"{axis} {name}"]
            other = "y" if axis == "x" else "x"
            assert f"{other}_scale_type" not in fig
