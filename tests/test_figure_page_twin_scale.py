"""A panel of a page with a second Y axis shrinks as one: the right axis' numbers, tick marks, title
and markers take the panel's text size, as the left axis does (the right axis used to stay at full
size on a page whose band scale shrank the left one, and its title ran off the page)."""

from __future__ import annotations

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from quantized.calc import figure_page_bands as fpb  # noqa: E402


def _panel() -> tuple[plt.Figure, plt.Axes, plt.Axes]:
    fig = plt.figure(figsize=(4, 3))
    ax = fig.add_axes((0.2, 0.2, 0.6, 0.6))
    ax2 = ax.twinx()
    ax.plot([0, 1], [0, 1], marker="o", markersize=8)
    ax2.plot([0, 1], [5, 1], marker="s", markersize=8)
    ax.set_ylabel("left")
    ax2.set_ylabel("right")
    for a in (ax, ax2):
        a.tick_params(axis="y", labelsize=12)
        a.yaxis.label.set_fontsize(14)
    return fig, ax, ax2


def test_the_right_axis_shrinks_with_the_left_one() -> None:
    fig, ax, ax2 = _panel()
    try:
        fpb.scale_axes(ax, 0.5, (0, None), (0, None), (200.0, 150.0))
        assert ax.get_yticklabels()[0].get_fontsize() == 6.0
        assert ax2.get_yticklabels()[0].get_fontsize() == 6.0
        assert ax.yaxis.label.get_fontsize() == 7.0
        assert ax2.yaxis.label.get_fontsize() == 7.0
        # the markers of the second axis' curve shrink like the first axis' curve
        assert ax2.get_lines()[0].get_markersize() == ax.get_lines()[0].get_markersize() < 8.0
    finally:
        plt.close(fig)


def test_a_page_that_needs_no_shrinking_leaves_the_right_axis_alone() -> None:
    fig, ax, ax2 = _panel()
    try:
        fpb.scale_axes(ax, 1.0, (0, None), (0, None), (800.0, 600.0))
        assert ax2.get_yticklabels()[0].get_fontsize() == 12.0
        assert ax2.yaxis.label.get_fontsize() == 14.0
        assert ax2.get_lines()[0].get_markersize() == 8.0
    finally:
        plt.close(fig)


def test_another_panel_is_not_taken_for_a_twin() -> None:
    fig = plt.figure(figsize=(4, 3))
    a = fig.add_axes((0.1, 0.1, 0.35, 0.8))
    b = fig.add_axes((0.55, 0.1, 0.35, 0.8))
    try:
        b.tick_params(axis="y", labelsize=12)
        a.plot([0, 1], [0, 1])
        fpb.scale_axes(a, 0.5, (0, None), (0, None), (200.0, 150.0))
        assert b.get_yticklabels()[0].get_fontsize() == 12.0
    finally:
        plt.close(fig)
