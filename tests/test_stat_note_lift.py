"""A letter over a bar stays clear of the bar's error cap (``calc.figure_stat_note_lift``).

The lift is pinned by ``fixtures/wire/stat_note_lift.json``, which the stage test loads too."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import pytest  # noqa: E402

from quantized.calc.figure_stat_note_lift import CAP_GAP_PT, lift_clear_of_caps  # noqa: E402

WIRE = Path(__file__).parent / "fixtures" / "wire" / "stat_note_lift.json"
FIX = json.loads(WIRE.read_text(encoding="utf-8"))


def _axes(h_pt: float, lo: float, hi: float):
    fig_h = h_pt + 144.0  # the axes are h_pt tall, 72 pt of margin each side
    fig = plt.figure(figsize=(4, fig_h / 72.0), dpi=100)
    ax = fig.add_axes((0.1, 72.0 / fig_h, 0.8, h_pt / fig_h))
    ax.set_xlim(0, 3)
    ax.set_ylim(lo, hi)
    return fig, ax


def test_the_gap_is_the_screens() -> None:
    assert FIX["gap_pt"] == CAP_GAP_PT


@pytest.mark.parametrize("case", FIX["cases"], ids=lambda c: c["name"])
def test_the_lift_matches_the_screen(case: dict) -> None:
    fig, ax = _axes(case["h"], case["lo"], case["hi"])
    note = {"x": 1.0, "y": case["y"], "size": case["size"], "clear_cap": case["cap"], "text": "b"}
    out = lift_clear_of_caps(fig, ax, [note])
    plt.close(fig)
    assert "clear_cap" not in out[0]
    assert out[0]["y"] == pytest.approx(case["expect"], abs=1e-6)


def test_a_note_without_a_cap_is_untouched() -> None:
    fig, ax = _axes(200, 0, 40)
    note = {"x": 1.0, "y": 20.0, "size": 8.0, "text": "b"}
    assert lift_clear_of_caps(fig, ax, [note]) == [note]
    page = {**note, "anchor": "page", "clear_cap": 19.0}
    assert lift_clear_of_caps(fig, ax, [page])[0]["y"] == 20.0
    plt.close(fig)


@pytest.mark.parametrize("case", FIX["stacks"], ids=lambda c: c["name"])
def test_letters_over_one_bar_stay_apart(case: dict) -> None:
    fig, ax = _axes(case["h"], case["lo"], case["hi"])
    notes = [
        {
            "x": 1.0,
            "y": y,
            "size": case["size"],
            "clear_cap": case["cap"],
            "clear_at": 1.0,
            "clear_over": case.get("others", []),
        }
        for y in case["y"]
    ]
    out = lift_clear_of_caps(fig, ax, notes)
    plt.close(fig)
    assert [n["y"] for n in out] == pytest.approx(case["expect"], abs=1e-6)


def test_a_letter_over_the_frame_makes_room_in_the_top_margin() -> None:
    fig = plt.figure(figsize=(4, 4), dpi=100)
    ax = fig.add_axes((0.1, 0.1, 0.8, 0.88))  # 0.12 x 288 = 35 pt of margin above
    ax.set_xlim(0, 3)
    ax.set_ylim(0, 40)
    note = {"x": 1.0, "y": 38.0, "size": 18.0, "clear_cap": 37.0, "clear_at": 1.0, "text": "a"}
    out = lift_clear_of_caps(fig, ax, [note])
    pos = ax.get_position()
    assert pos.y1 < 0.98  # the axes gave room; the axis range is untouched
    assert ax.get_ylim() == (0.0, 40.0)
    _, top = ax.transData.transform((1.0, out[0]["y"]))
    assert top / fig.dpi * 72.0 <= fig.get_figheight() * 72.0  # the letter is on the figure
    plt.close(fig)
