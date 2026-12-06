"""An error whisker over a bar of its own ink stays seen (``calc.figure_bar_whisker``).

The rule is pinned by ``fixtures/wire/bar_whisker_ink.json``, which the stage test loads too."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pytest  # noqa: E402

from quantized.calc.figure_bar_whisker import WHISKER_MIN_CONTRAST, whisker_inside_ink  # noqa: E402
from quantized.calc.figure_categorical import _draw_categorical_bars  # noqa: E402

WIRE = Path(__file__).parent / "fixtures" / "wire" / "bar_whisker_ink.json"
FIX = json.loads(WIRE.read_text(encoding="utf-8"))


def _rgb(h: str) -> tuple[float, float, float]:
    return (float(int(h[1:3], 16)), float(int(h[3:5], 16)), float(int(h[5:7], 16)))


def test_the_threshold_is_the_screens() -> None:
    assert FIX["min_contrast"] == WHISKER_MIN_CONTRAST


@pytest.mark.parametrize("case", FIX["cases"], ids=lambda c: c["name"])
def test_the_ink_matches_the_screen(case: dict) -> None:
    got = whisker_inside_ink(
        _rgb(case["ink"]), _rgb(case["face"]), case["alpha"], _rgb(case["paper"])
    )
    assert got == case["expect"]


def _mine(palette: list[str], stacked: bool = False, alpha: float | None = None) -> list:
    fig, ax = plt.subplots()
    looks = [{"fill_color": palette[0], "fill_alpha": alpha}] if alpha is not None else None
    _draw_categorical_bars(
        ax, ["A", "B"], ["s"], np.array([[5.0], [4.0]]), np.array([[1.0], [1.0]]), stacked,
        palette=palette, series_looks=looks,
    )
    # ours sit just over the errorbar's zorder
    out = [
        (matplotlib.colors.to_hex(line.get_color()), line.get_zorder())
        for line in ax.lines
        if line.get_zorder() % 1
    ]
    plt.close(fig)
    return out


def test_an_opaque_black_bar_gets_its_whisker_drawn_again_in_white() -> None:
    for stacked in (False, True):
        got = _mine(["#000000"], stacked, alpha=1.0)
        # the stem and both caps of two bars
        assert len(got) == 6 and {c for c, _ in got} == {"#ffffff"}


def test_a_bar_the_ink_reads_on_is_drawn_as_before() -> None:
    assert _mine(["#a785fc"]) == []
    assert _mine(["#a785fc"], stacked=True) == []
