"""One Y title over a stack of short panels (``calc.figure_shared_title``)."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pytest

from quantized.calc.figure_shared_title import Cell, share_titles, shared_y_titles

FX = json.loads((Path(__file__).parent / "fixtures/wire/shared_title.json").read_text("utf8"))


@pytest.mark.parametrize("case", FX["cases"], ids=lambda c: c["name"])
def test_wire_cases(case: dict) -> None:
    cells = [Cell(tuple(c["rect"]), c["label"], c["px"], c["inset"]) for c in case["cells"]]
    groups = shared_y_titles(cells)
    got = [[g.owner, list(g.members), list(g.drop), g.text, g.scale] for g in groups]
    assert got == case["expect"]


def test_a_stack_gets_one_title_in_the_figure() -> None:
    fig = plt.figure(figsize=(4, 3), dpi=100)
    axes = [fig.add_axes((0.2, 0.9 - 0.15 * (i + 1), 0.7, 0.15)) for i in range(5)]
    axes[2].set_ylabel("Spin asymmetry (arb. units)")
    fig.canvas.draw()
    assert share_titles(fig, axes) == 1
    assert axes[2].get_ylabel() == ""
    shared = [t for t in fig.texts if t.get_gid() == "shared_y_title"]
    assert [t.get_text() for t in shared] == ["Spin asymmetry (arb. units)"]
    r = fig.canvas.get_renderer()
    top, bottom = axes[0].get_window_extent(r), axes[4].get_window_extent(r)
    box = shared[0].get_window_extent(r)
    assert bottom.y0 <= box.y0 and box.y1 <= top.y1


def test_a_title_that_fits_is_left_alone() -> None:
    fig = plt.figure(figsize=(4, 3), dpi=100)
    ax = fig.add_axes((0.2, 0.2, 0.7, 0.7))
    ax.set_ylabel("Counts")
    fig.canvas.draw()
    assert share_titles(fig, [ax]) == 0
    assert ax.get_ylabel() == "Counts"
