"""The data labels of an imported Origin bar plot (F-1270): text, offsets and the export drawing.

The text and shift rules are the fixture ``tests/fixtures/wire/bar_value_origin.json`` the canvas reads
too (``frontend/src/lib/barValueOrigin.test.ts``).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from quantized.calc.figure_bar_value_origin import (
    OriginLook,
    label_shift,
    number_text,
    percent_text,
    read_origin_look,
)
from quantized.calc.figure_bar_values import read_bar_value

FIX: dict[str, Any] = json.loads(
    (Path(__file__).parent / "fixtures/wire/bar_value_origin.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("c", FIX["number"], ids=lambda c: repr(c["v"]))
def test_the_general_number_text_is_origins(c: dict[str, Any]) -> None:
    assert number_text(c["v"]) == c["text"]


@pytest.mark.parametrize("c", FIX["percent"], ids=lambda c: repr(c["v"]))
def test_the_percent_text_is_origins(c: dict[str, Any]) -> None:
    assert percent_text(c["v"]) == c["text"]


@pytest.mark.parametrize("c", FIX["shift"], ids=lambda c: f"{c['look']}-{c['value']}")
def test_the_offset_moves_the_label_as_measured(c: dict[str, Any]) -> None:
    look = OriginLook("outside", 1.0, float(c["look"]["dx"]), float(c["look"]["dy"]), False)
    got = label_shift(look, float(c["size"]), float(c["value"]), bool(c["turned"]))
    if c["expect"] is None:
        assert got is None
    else:
        assert got is not None
        assert got == pytest.approx(c["expect"], abs=1e-5)


def test_a_bad_look_reads_as_none_and_a_users_label_wins() -> None:
    ok = {"position": "outside", "ratio": 1.0, "dx": 0, "dy": 0}
    assert read_origin_look(ok) is not None
    for bad in (
        {**ok, "position": "inside"},
        {**ok, "ratio": 0.1},
        {**ok, "ratio": float("nan")},
        {**ok, "dx": -1},
        {**ok, "dy": 5000},
        "outside",
        None,
    ):
        assert read_origin_look(bad) is None
    assert read_bar_value({"bar_value_origin": ok}).origin is not None  # type: ignore[union-attr]
    mine = read_bar_value({"bar_value": "centre", "bar_value_origin": ok})
    assert mine is not None and mine.origin is None and mine.position == "centre"
