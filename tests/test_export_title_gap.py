"""A small panel keeps its axis titles clear of the tick numbers, as the canvas does."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import pytest

from quantized.calc import figure_title_gap as gap
from quantized.calc.figure_page_bands import scale_axes

WIRE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "title_gap.json").read_text("utf-8")
)


def test_the_constants_are_the_wire_fixtures() -> None:
    assert gap.MIN_GAP_PX == WIRE["min_px"]
    assert gap.GAP_EM == WIRE["em"]


@pytest.mark.parametrize("case", WIRE["cases"], ids=lambda c: f"{c['title_px']}px")
def test_the_floor_follows_the_title_size(case: dict[str, Any]) -> None:
    fig, ax = plt.subplots()
    ax.set_xlabel("Time")
    ax.xaxis.label.set_fontsize(case["title_px"] * WIRE["pt_per_px"])
    want = case["gap_px"] * WIRE["pt_per_px"]
    assert gap.min_labelpad_pt(ax.xaxis) == pytest.approx(want)
    plt.close(fig)


def test_a_small_panel_keeps_a_gap_between_numbers_and_title() -> None:
    fig, ax = plt.subplots()
    ax.set_xlabel("Feeding time (d)")
    ax.set_ylabel("AST (U/L)")
    ax.xaxis.labelpad = ax.yaxis.labelpad = 4.0
    scale_axes(ax, 0.3, (0, None), (0, None), (200.0, 140.0))
    for axis in (ax.xaxis, ax.yaxis):
        assert float(axis.labelpad) >= gap.min_labelpad_pt(axis) > 4.0 * 0.3 * 0.7
    plt.close(fig)


def test_a_full_size_panel_is_left_alone() -> None:
    fig, ax = plt.subplots()
    ax.set_xlabel("x")
    ax.xaxis.labelpad = 4.0
    scale_axes(ax, 1.0, (0, None), (0, None), (800.0, 600.0))
    assert ax.xaxis.labelpad == 4.0
    plt.close(fig)
