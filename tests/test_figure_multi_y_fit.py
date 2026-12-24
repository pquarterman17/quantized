"""Y3+ axes are fitted to what they hold (``calc.figure_multi_y_fit``, F-1223).

Measured on the rendered figure: each slot is its tick numbers (and title when it has one) plus a
gap, every mark stays on the page at a small width, the frame keeps its share of the page or the
text shrinks together, and an automatically placed legend stays off every curve, of every axis.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.calc import figure as figure_mod

X = np.linspace(0.0, 40.0, 40)
SERIES = [
    ("rise", 0.7 * (1 - np.exp(-X / 8))),
    ("y2", 3.78 + 0.035 * (1 - np.exp(-X / 8))),
    ("y3", 7.27 + 0.19 * (1 - np.exp(-X / 8))),
]
PAGE = {
    "ref_width_in": 10.72,
    "text": {"legend": 22, "x_title": 22, "tick": 18},
    "frame": [0.096, 0.199, 0.853, 0.864],
}


def _render(width: float, *, y3_label: str = " ", **kw: Any) -> Any:
    """The figure before it is saved, captured through ``savefig_bytes``."""
    caught: list[Any] = []
    real = figure_mod.savefig_bytes

    def grab(fig: Any, *a: Any, **k: Any) -> bytes:
        caught.append(fig)
        return real(fig, *a, **k)

    figure_mod.savefig_bytes = grab
    try:
        figure_mod.render_figure(
            X,
            SERIES,
            fmt="png",
            dpi=100,
            width_in=width,
            height_in=width * 0.76,
            x_label="X",
            y2_mask=[False, True, False],
            y2_label=" ",
            extra_y=[{"mask": [False, False, True], "label": y3_label, "lim": [7.27, 7.46]}],
            origin_page=PAGE,
            overrides={"legend": {"show": True, "loc": "auto"}, "y2_lim": [3.785, 3.8175]},
            **kw,
        )
    finally:
        figure_mod.savefig_bytes = real
    return caught[0]


def _marks(fig: Any) -> Any:
    renderer = fig.canvas.get_renderer()
    return fig.get_tightbbox(renderer), fig.get_size_inches()


@pytest.mark.parametrize("width", [3.5, 7.0, 10.72])
def test_every_axis_stands_on_the_page(width: float) -> None:
    fig = _render(width)
    box, size = _marks(fig)
    assert box.x0 >= -0.01 and box.x1 <= size[0] + 0.01
    assert box.y0 >= -0.01 and box.y1 <= size[1] + 0.01


@pytest.mark.parametrize("width", [3.5, 7.0, 10.72])
def test_the_frame_keeps_its_share_of_the_page(width: float) -> None:
    fig = _render(width)
    assert fig.axes[0].get_position().width >= 0.4 - 1e-6


def test_a_slot_is_what_its_numbers_need_not_a_fixed_sixty_points() -> None:
    fig = _render(7.0)
    twins = [a for a in fig.axes[1:] if a.axison and a.spines["right"].get_visible()]
    offs = [a.spines["right"].get_position()[1] for a in twins]
    assert offs[0] == 0.0
    assert 10.0 < offs[1] < 60.0  # four numbers of a few digits: well under the screen's slot


def test_a_titled_axis_takes_its_title_band_a_blank_one_does_not() -> None:
    blank = _render(4.5, y3_label=" ")
    titled = _render(4.5, y3_label="Algorithmic Complexity Values")
    last = lambda f: [a for a in f.axes if getattr(a, "qz_extra_y", False)][-1]  # noqa: E731
    assert not last(blank).yaxis.label.get_visible()
    assert last(titled).yaxis.label.get_visible()
    assert titled.axes[0].get_position().width < blank.axes[0].get_position().width


@pytest.mark.parametrize("width", [3.5, 7.0, 10.72])
def test_the_legend_covers_no_curve_of_any_axis(width: float) -> None:
    fig = _render(width)
    renderer = fig.canvas.get_renderer()
    legend = fig.axes[0].get_legend()
    box = legend.get_window_extent(renderer)
    for ax in fig.axes:
        for line in ax.get_lines():
            pts = line.get_transform().transform(
                np.column_stack([line.get_xdata(), line.get_ydata()])
            )
            inside = (
                (pts[:, 0] >= box.x0)
                & (pts[:, 0] <= box.x1)
                & (pts[:, 1] >= box.y0)
                & (pts[:, 1] <= box.y1)
            )
            assert not inside.any(), (width, line.get_label())


@pytest.mark.parametrize("width", [3.5, 10.72])
def test_an_axis_whose_line_is_hidden_keeps_its_slot(width: float) -> None:
    """Y2's numbers were overprinted by Y3's, which took its place."""
    fig = _render(width, y2_fmt={"mode": "auto", "digits": 2, "lines": {"line": {"show": False}}})
    renderer = fig.canvas.get_renderer()
    y2, y3 = (a.yaxis.get_tightbbox(renderer) for a in fig.axes[1:3])
    assert y2.x1 < y3.x0
    box, size = _marks(fig)
    assert box.x1 <= size[0] + 0.01
