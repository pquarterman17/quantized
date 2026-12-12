"""The export of a fill between two plots with a colour per side (ledger F-950)."""

from __future__ import annotations

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib.colors import to_hex  # noqa: E402

from quantized.calc.figure_fill_apply import apply_fill  # noqa: E402
from quantized.calc.figure_group_styles import _level_style  # noqa: E402


def _draw(fill: dict[str, object]) -> list[tuple[str, float]]:
    x = np.linspace(0.0, 4.0, 81)
    y, other = np.sin(x), np.zeros_like(x)
    fig, ax = plt.subplots()
    apply_fill(ax, x, y, [("a", y), ("b", other)], 0, {"fill": fill}, "#123456")
    out = [(to_hex(c.get_facecolor()[0]), float(c.get_facecolor()[0][3])) for c in ax.collections]
    plt.close(fig)
    return out


def test_two_colours_one_per_side_the_opacity_in_the_colour() -> None:
    got = _draw({"vs": 1, "above": "#00FF0080", "below": "#FF000040"})
    assert [(c, round(a, 2)) for c, a in got] == [("#00ff00", 0.5), ("#ff0000", 0.25)]


def test_a_colour_without_opacity_takes_the_plain_fills() -> None:
    got = _draw({"vs": 1, "above": "#00FF00", "below": "#FF0000"})
    assert got == [("#00ff00", 0.25), ("#ff0000", 0.25)]


def test_a_fill_without_colours_stays_the_one_colour_fill() -> None:
    assert _draw({"vs": 1}) == [("#123456", 0.25)]


def test_a_bad_colour_falls_back() -> None:
    assert _draw({"vs": 1, "above": "green", "below": "#FF0000"}) == [("#123456", 0.25)]


def test_the_band_covers_each_side_only_where_the_series_is_on_it() -> None:
    x = np.linspace(0.0, 4.0, 81)
    y = np.sin(x)
    fig, ax = plt.subplots()
    fill = {"vs": 1, "above": "#00FF00", "below": "#FF0000"}
    apply_fill(ax, x, y, [("a", y), ("b", 0 * y)], 0, {"fill": fill}, "k")
    above, below = ax.collections  # the region above the series first: sin < 0 only for x > pi
    ya = np.concatenate([p.vertices[:, 1] for p in above.get_paths()])
    yb = np.concatenate([p.vertices[:, 1] for p in below.get_paths()])
    assert ya.max() <= 1e-9 and ya.min() < -0.7 and yb.min() >= -1e-9 and yb.max() > 0.9
    plt.close(fig)


def test_group_levels_keep_the_colours() -> None:
    out = _level_style({"fill": {"vs": 1, "above": "#00FF00", "below": "#FF0000"}}, 2)
    assert out["fill"] == {"vs": 2, "above": "#00FF00", "below": "#FF0000"}
