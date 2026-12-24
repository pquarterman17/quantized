"""Curves attached to the SECOND Y axis inside one Origin layer (F-1600).

Synthetic bytes and figures for the flag, the scale and the split (CI). The corpus anchors, whose
values Origin reads back, skip without their files.
"""

from __future__ import annotations

from typing import Any

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import opju_second_axis, read_origin_project_all
from quantized.io.origin_project.fidelity import assess_origin_figures
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_attached_axis import attached_fields
from quantized.io.origin_project.opju_auto_titles import apply_auto_titles
from quantized.io.origin_project.opju_second_axis import (
    second_axis_fields,
    split_second_axis,
)
from test_io_origin_right_axis_range import _leaf, _packed, _range_leaf, _tree, _value

_SOP = origin_corpus_dir() / (
    "public/Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju"
)


def _literal(data: bytes) -> bytes:
    return b"".join(
        bytes([len(data[i : i + 127])]) + data[i : i + 127] for i in range(0, len(data), 127)
    )


def _varint(n: int) -> bytes:
    return bytes([n]) if n < 128 else bytes([(n & 0x7F) | 0x80, n >> 7])


def _curve_bytes(flag: int, *, tag_at: int = 148, text: int = 1, gap: bytes = b"") -> bytes:
    """A curve record (its id chunk at byte 4), then ``gap``, then its format object with a
    string of ``text`` bytes before the flag."""
    record = b"\x01\x01" + b"\x80" * 40
    obj = bytearray(b"\x58\x00\x00\x00\x98\x03\x40\xb3" + bytes(600))
    obj[tag_at : tag_at + 4] = bytes.fromhex("51111111")
    obj[tag_at + 8 : tag_at + 12] = text.to_bytes(4, "little")
    obj[tag_at + 230 + text] = flag
    raw = b"\x01\x58\x80" + _literal(bytes(obj[4:13])) + _literal(bytes(obj[13:]))
    return bytes([0x80, len(record)]) + record + gap + b"\x00" + _varint(len(raw)) + raw


@pytest.mark.parametrize(
    ("kwargs", "attached"),
    [
        ({"flag": 0x10}, True),
        ({"flag": 0x40}, False),
        ({"flag": 0x50, "text": 9}, True),  # a label format before the flag moves it
        ({"flag": 0x10, "tag_at": 156}, True),
        ({"flag": 0x10, "gap": b"\x0a\x05SYSTE"}, True),  # a group's first plot: blocks between
    ],
)
def test_the_attached_bit_is_read_from_the_curve_s_format_object(
    kwargs: dict[str, Any], attached: bool
) -> None:
    assert attached_fields(_curve_bytes(**kwargs), 4) == ({"secondY": True} if attached else {})


def test_a_record_with_no_format_object_is_not_attached() -> None:
    assert attached_fields(_curve_bytes(0x10)[:44], 4) == {}


def _scale_fields(monkeypatch: pytest.MonkeyPatch, leaf: bytes, *, reverse: bool) -> dict[str, Any]:
    record = bytearray(100)
    record[45] = 0x08 if reverse else 0
    monkeypatch.setattr(opju_second_axis, "authenticated_record", lambda b, a: bytes(record))
    b = _packed(_tree(leaf))
    return second_axis_fields(b, 0, len(b), [{"secondY": True}])


def test_the_second_scale_and_its_side(monkeypatch: pytest.MonkeyPatch) -> None:
    linear = _range_leaf(-0.15, 0.15, 0.05)
    want = {"from": -0.15, "to": 0.15, "step": 0.05, "log": False}
    assert _scale_fields(monkeypatch, linear, reverse=False) == {"second_y": want}
    # a reversed X axis moves the first Y axis to the right, so the second one is on the left
    assert _scale_fields(monkeypatch, linear, reverse=True) == {"second_y": {**want, "left": True}}


def test_a_log_scale_reads_and_another_scale_type_says_unread(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    flags = bytes.fromhex("062400b80fc00f82100600800189900100 00a006800033 0210")
    values = _value(1.0) + _value(100.0) + _value(1.0)
    log = _scale_fields(monkeypatch, _leaf(flags, values + b"\x01\x01\x08"), reverse=False)
    assert log["second_y"]["log"] is True
    other = _scale_fields(monkeypatch, _leaf(flags, values + b"\x02\x01\x08"), reverse=False)
    assert other == {"second_y_unread": True}


def test_no_attached_curve_reads_no_scale() -> None:
    assert second_axis_fields(b"", 0, 0, [{"y": "B"}]) == {}


def _figure(**extra: Any) -> dict[str, Any]:
    return {
        "name": "Graph1", "layer": 1, "y_from": -60.0, "y_to": 60.0, "y_step": 20.0,
        "frame": {"left": 0, "top": 0, "right": 100, "bottom": 100},
        "y_log": False, "y_title": "Voltage (mV)", "y2_title": "Current (mA)",
        "legend_labels": [r"\l(1) %(1)", r"\l(2) %(2)", r"\l(3) %(3)"],
        "curves": [{"y": "B"}, {"y": "C", "secondY": True}, {"y": "D"}],
        "second_y": {"from": -150.0, "to": 150.0, "step": 50.0, "log": False},
        **extra,
    }  # fmt: skip


def test_a_layer_with_an_attached_curve_becomes_one_layer_per_scale() -> None:
    other = {"name": "Graph1", "layer": 2, "curves": []}
    first, second, kept = split_second_axis([_figure(), other])
    assert [c["y"] for c in first["curves"]] == ["B", "D"]
    assert (first["y_from"], first["y_to"], first["y_title"]) == (-60.0, 60.0, "Voltage (mV)")
    assert [c["y"] for c in second["curves"]] == ["C"]
    assert (second["y_from"], second["y_to"], second["y_step"]) == (-150.0, 150.0, 50.0)
    assert second["y_title"] == "Current (mA)"
    assert (first["layer"], second["layer"], kept) == (1, 3, other)
    # "%(n)" counts the half's own curves
    assert first["legend_labels"] == [r"\l(1) %(1)", r"\l(3) %(2)"]
    assert second["legend_labels"] == [r"\l(2) %(1)"]


def test_the_second_scale_leads_when_origin_draws_it_on_the_left() -> None:
    shape = {"x1": 0.0, "y1": 30.0, "x2": 1.0, "y2": -30.0}
    mark = {"text": "a", "x": 0.0, "y": 30.0}
    scale = {"from": -150.0, "to": 150.0, "step": 50.0, "log": False, "left": True}
    left, right = split_second_axis(
        [_figure(second_y=scale, drawn_shapes=[shape], annotation_marks=[mark])]
    )
    assert left["y_to"] == 150.0 and right["y_to"] == 60.0
    # a shape is drawn in the left half's units; a note stays with the scale it was placed on
    assert left["drawn_shapes"] == [{**shape, "y1": 75.0, "y2": -75.0}]
    assert right["annotation_marks"] == [mark] and "annotation_marks" not in left


def test_a_layer_whose_curves_are_all_attached_takes_the_second_scale() -> None:
    fig = _figure(
        curves=[{"y": "C", "secondY": True}], legend_labels=[], y_title_hidden=True,
        drawn_shapes=[{"y1": 30.0, "y2": -60.0, "pts": [[0.0, 60.0]]}],
    )  # fmt: skip
    (only,) = split_second_axis([fig])
    assert (only["layer"], only["y_to"], only["y_title"]) == (1, 150.0, "Current (mA)")
    assert "y_title_hidden" not in only
    assert only["drawn_shapes"] == [{"y1": 75.0, "y2": -150.0, "pts": [[0.0, 150.0]]}]


def test_the_divide_by_factor_follows_its_side() -> None:
    divide = {"bottom": 60.0, "left": 0.001, "right": 0.01}
    first, second = split_second_axis([_figure(tick_label_divide=divide)])
    assert first["tick_label_divide"] == {"bottom": 60.0, "left": 0.001}
    assert second["tick_label_divide"] == {"bottom": 60.0, "left": 0.01}


def test_a_layer_whose_attached_curve_was_left_out_gains_no_empty_layer() -> None:
    fig = _figure(curves=[{"y": "B"}], legend_labels=[])
    (out,) = split_second_axis([fig])
    assert out["curves"] == [{"y": "B"}] and out["y_to"] == 60.0 and "second_y" not in out


def test_a_stat_layer_keeps_its_own_right_axis_path() -> None:
    fig = _figure(stat_right_y={"left": ["B"], "right": ["C"]})
    (out,) = split_second_axis([fig])
    assert len(out["curves"]) == 3 and "second_y" not in out and "second_y_unread" not in out


def test_curves_that_cannot_be_split_are_named_in_the_fidelity_note() -> None:
    (out,) = split_second_axis([_figure(map={"x": "A"})])
    assert out["second_y_unread"] is True
    figs, _ = assess_origin_figures([out], container="opju")
    assert "second_axis_curves_drawn_on_first_scale" in figs[0]["fidelity"]["omissions"]


def test_an_automatic_right_title_names_the_first_attached_curve() -> None:
    from quantized.datastruct import DataStruct

    book = DataStruct.create(
        [1.0], [[1.0, 2.0]], labels=["first", "second"], units=["", ""],
        metadata={"origin_book": "Book1", "origin_column_names": ["B", "C"]},
    )  # fmt: skip
    curves = [{"book": "Book1", "y": "B"}, {"book": "Book1", "y": "C", "secondY": True}]
    (out,) = apply_auto_titles(
        [{"curves": curves, "y_title": "%(?Y)", "y2_title": "%(?Y)"}], [book]
    )
    assert (out["y_title"], out["y2_title"]) == ("first", "second")


@pytest.mark.realdata
def test_the_corpus_red_curve_reads_on_its_own_scale() -> None:
    """SOP_meas Graph2 layer 5: Origin reads the second scale as -0.15 to 0.15 (divided by 0.001,
    "Current Error (mA)", on the left because X is reversed)."""
    if not has_project(_SOP):
        pytest.skip("corpus file not present")
    primary, books = read_origin_project_all(_SOP)
    figures, _ = origin_figures_and_fidelity(_SOP.read_bytes(), ".opju", books, primary)
    layers = {f["layer"]: f for f in figures if f["name"] == "Graph2"}
    red, other = layers[5], layers[6]
    assert [c["y"] for c in red["curves"]] == ["D"]
    assert (red["y_from"], red["y_to"], red["y_step"]) == (-0.15, 0.15, 0.05)
    assert red["y_title"] == "Current Error (mA)"
    assert red["tick_label_divide"] == {"left": 0.001}
    assert [c["y"] for c in other["curves"]] == ["E"]
    assert (other["y_from"], other["y_to"]) == (-0.06, 0.06)
