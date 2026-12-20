"""An app-placed results table: rows without an error bar, gaps between peaks, broken lines."""

from __future__ import annotations

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np
import pytest

from quantized.calc.figure_point_hits import ink_samples
from quantized.calc.figure_table_place import auto_spot, box_cost, inside_spot


@pytest.fixture
def axes():
    fig, ax = plt.subplots(figsize=(4, 4), dpi=100)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    yield ax
    plt.close(fig)


def test_rows_without_an_error_bar_are_skipped(axes) -> None:
    """The smooth fit curve rides on appended rows, which have no bar (an empty segment)."""
    x = np.linspace(5, 95, 10)
    err = np.where(x < 50, 4.0, np.nan)
    axes.errorbar(x, x, yerr=np.vstack([err, err]), fmt="none")
    left, bottom, cost = auto_spot(axes, (0.2, 0.2), (0.4, 0.4))
    assert cost == (0, 0)
    assert box_cost(axes, (left, bottom, 0.2, 0.2)) == (0, 0)


def test_the_middle_of_a_long_error_bar_is_not_free(axes) -> None:
    axes.errorbar([50], [50], yerr=[[45], [45]], fmt="none")
    assert box_cost(axes, (0.4, 0.4, 0.2, 0.2))[1] > 0
    assert box_cost(axes, (0.1, 0.4, 0.2, 0.2)) == (0, 0)


def test_a_gap_just_wider_than_the_table_is_found(axes) -> None:
    """Walls leave one gap, 3 % wider than the table and its clearance, off the search grid."""
    pad = 5.0 / axes.get_window_extent().width
    lo, hi = 0.335, 0.335 + 0.30 + 2 * pad + 0.01
    walls = [0.02, 0.12, 0.22, lo, hi, *np.arange(hi + 0.08, 0.99, 0.08)]
    for w in walls:
        axes.plot([100 * w, 100 * w], [0, 100])
    left, _bottom, cost = auto_spot(axes, (0.30, 0.2), (0.6, 0.6))
    assert cost == (0, 0)
    assert lo + pad <= left <= hi - pad - 0.30


def test_a_broken_line_has_no_ink_across_its_gap(axes) -> None:
    axes.plot([0, 20, np.nan, 80, 100], [50, 50, np.nan, 50, 50])
    ink = ink_samples(axes.figure, axes)
    x = axes.transData.inverted().transform(ink[:, :2])[:, 0]
    assert not ((x > 21) & (x < 79)).any()
    assert (x < 20).any() and (x > 80).any()


def test_a_table_kept_inside_sits_close_to_the_data_before_it_covers_it(axes) -> None:
    """A gap of the table's width plus 3 px each side: too tight for the usual 5 px of air."""
    px = 1.0 / axes.get_window_extent().width
    lo = 0.4
    hi = lo + 0.30 + 6 * px
    for w in [0.02, 0.12, 0.22, 0.31, lo, hi, *np.arange(hi + 0.08, 0.99, 0.08)]:
        axes.plot([100 * w, 100 * w], [0, 100])
    assert auto_spot(axes, (0.30, 0.2), (0.6, 0.6))[2] != (0, 0)
    left, _bottom, cost = inside_spot(axes, (0.30, 0.2), (0.6, 0.6))
    assert cost == (0, 0)
    assert lo < left and left + 0.30 < hi


@pytest.mark.parametrize("points", [2, 40, 5000])
def test_a_curve_leaves_the_same_ink_however_dense_it_is(axes, points) -> None:
    """Steps under 2 px used to leave none: a table was then put on top of a dense curve."""
    x = np.linspace(0, 100, points)
    axes.plot(x, x)
    ink = ink_samples(axes.figure, axes)
    box = axes.get_window_extent()
    assert len(ink) == pytest.approx(np.hypot(box.width, box.height) / 2, abs=3)
    assert box_cost(axes, (0.4, 0.4, 0.2, 0.2))[1] > 20


def test_a_line_that_runs_far_outside_the_axes_counts_inside_only(axes) -> None:
    axes.plot([-1e9, 1e9], [50, 50])
    ink = ink_samples(axes.figure, axes)
    assert len(ink) == pytest.approx(axes.get_window_extent().width / 2, abs=3)
