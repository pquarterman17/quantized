"""The fixed size of an imported Origin text (``calc.figure_origin_text``, F-1210).

The screen's twin is ``frontend/src/lib/originTextSize.ts``; both read
``tests/fixtures/wire/origin_text_size.json``.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from quantized.calc import figure_origin_text as fot

FX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "origin_text_size.json").read_text(
        encoding="utf-8"
    )
)


def test_the_clamp_is_the_documented_one() -> None:
    assert [fot.RATIO_MIN, fot.RATIO_MAX] == FX["clamp"]


@pytest.mark.parametrize("case", FX["ratios"], ids=lambda c: c["name"])
def test_ratio_matches_the_wire_case(case: dict[str, float | None]) -> None:
    assert fot.ratio(case["pt"], case["tick"]) == pytest.approx(case["ratio"])  # type: ignore[arg-type]


@pytest.mark.parametrize("case", FX["ticks"], ids=lambda c: c["name"])
def test_tick_of_matches_the_wire_case(case: dict[str, object]) -> None:
    got = fot.tick_of(case["text"])  # type: ignore[arg-type]
    assert got == (pytest.approx(case["tick"]) if case["tick"] is not None else None)


def test_fixed_pt_is_the_app_size_times_the_ratio_whatever_the_page() -> None:
    # a 30 pt note beside 32 pt ticks is 30/32 of the app's tick size, at any base
    assert fot.fixed_pt(10.0, 30, 32) == pytest.approx(9.375)
    assert fot.fixed_pt(16.0, 30, 32) == pytest.approx(15.0)


def test_bad_values_never_make_huge_or_tiny_text() -> None:
    for bad in (float("nan"), float("inf"), -3.0, True, "x", None):
        assert 0.6 <= fot.ratio(bad, 20.0) <= 2.5  # type: ignore[arg-type]
        assert 0.6 <= fot.ratio(20.0, bad) <= 2.5  # type: ignore[arg-type]
