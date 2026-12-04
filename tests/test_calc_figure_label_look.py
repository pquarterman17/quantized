"""The look of a curve's point labels in an export (wave 53): slot rule from the shared fixture."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pytest  # noqa: E402

from quantized.calc.figure import draw_series_axes  # noqa: E402
from quantized.calc.figure_label_look import label_slot, read_look, read_looks  # noqa: E402
from quantized.calc.figure_styles import figure_style  # noqa: E402

FIX = json.loads((Path(__file__).parent / "fixtures/wire/curve_label_look.json").read_text("utf-8"))


@pytest.mark.parametrize("case", FIX["slot"])
def test_slot_rule(case: dict) -> None:
    dx, dy, ha, va = label_slot(case["look"])
    assert {"dx": dx, "dy": dy, "ha": ha, "va": va} == case["expect"]


@pytest.mark.parametrize("case", FIX["read"])
def test_read_look(case: dict) -> None:
    assert read_look(case["raw"]) == case["expect"]


def test_looks_are_keyed_by_series_and_must_be_a_mapping() -> None:
    assert read_looks({"1": {"size": 10}, "x": {"size": 9}, "-1": {"size": 9}}) == {
        1: {"size": 10.0}
    }
    with pytest.raises(ValueError, match="looks"):
        read_looks([1])


def _draw(points_look: dict | None):
    fig, ax = plt.subplots()
    labels = {
        "points": [
            {"x": 1.0, "y": 2.0, "text": "A", "s": 0},
            {"x": 2.0, "y": 3.0, "text": "B", "s": 1},
        ]
    }
    if points_look is not None:
        labels["looks"] = points_look
    draw_series_axes(
        fig,
        ax,
        [1.0, 2.0],
        [("a", [2.0, 1.0]), ("b", [3.0, 2.0])],
        st=figure_style("aps"),
        ov={"point_labels": labels},
    )
    return fig, ax, [t for t in ax.texts]


def test_untouched_labels_are_as_ever() -> None:
    fig, _, texts = _draw(None)
    assert [t.get_text() for t in texts] == ["A", "B"]
    for t in texts:
        assert (
            t.xyann == (3, 3)
            and t.get_ha() == "left"
            and t.get_va() == "baseline"
            and t.get_rotation() == 0
        )
    plt.close(fig)


def test_a_curve_look_moves_sizes_colours_and_turns_only_its_labels() -> None:
    fig, _, (a, b) = _draw(
        {"1": {"position": "below", "offset": 5, "size": 14, "color": "#0000ff", "angle": 30}}
    )
    assert a.xyann == (3, 3) and a.get_va() == "baseline"
    assert b.xyann == (0.0, -5.0) and b.get_ha() == "center" and b.get_va() == "top"
    assert b.get_fontsize() == 14 and b.get_rotation() == 30
    assert b.get_color() == "#0000ff"
    plt.close(fig)


def test_looks_ride_the_real_renderer_and_a_bad_look_is_ignored() -> None:
    from quantized.calc.figure import render_figure

    x = np.linspace(0.0, 9.0, 10)
    points = [{"x": 1.0, "y": 2.0, "text": "ZED-1", "s": 0}]
    for looks in (
        {"0": {"position": "centre", "size": 14, "angle": 20, "color": "#cc0000"}},
        {"0": {"size": 1}},
    ):
        out = render_figure(
            x,
            [("s", x * 2.0)],
            fmt="svg",
            overrides={"point_labels": {"points": points, "looks": looks}},
        )
        assert "ZED-1" in (out.decode() if isinstance(out, bytes) else str(out))
    with pytest.raises(ValueError, match="looks"):
        render_figure(
            x,
            [("s", x * 2.0)],
            fmt="svg",
            overrides={"point_labels": {"points": points, "looks": [1]}},
        )
