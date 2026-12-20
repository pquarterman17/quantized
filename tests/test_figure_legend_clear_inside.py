"""An automatic legend that fits its frame but covers a curve: a clear place inside (the text
a little smaller if that is what it takes), else below the plot, else the reading face as before.
A legend that is clear stays; a legend the user placed never moves; a hand-placed axes box is
never moved."""

from __future__ import annotations

from typing import Any
from unittest.mock import patch

import numpy as np
from matplotlib.figure import Figure

from quantized.calc.figure import render_figure
from quantized.calc.figure_legend_fit import READING_FACE_ALPHA, curve_hits

H = np.linspace(-1, 1, 200)
Q = np.linspace(0.01, 0.3, 300)


def _fig(series: list[tuple[str, Any]], x: Any, width: float, **kw: Any) -> Figure:
    cap: dict[str, Figure] = {}
    real = Figure.savefig

    def grab(self: Figure, *a: Any, **k: Any) -> Any:
        cap["fig"] = self
        return real(self, *a, **k)

    with patch.object(Figure, "savefig", grab):
        render_figure(x, series, fmt="png", width_in=width, dpi=100, **kw)
    fig = cap["fig"]
    fig.canvas.draw()
    return fig


def _legend_hits(fig: Figure) -> int:
    leg = fig.axes[0].get_legend()
    return curve_hits(fig, leg.get_window_extent(fig.canvas.get_renderer()))


def _eight() -> list[tuple[str, Any]]:
    cols = [
        10 ** (-(k * 0.15) - 6 * Q * (1 + 0.1 * k)) * (1 + 0.15 * np.cos(80 * Q + k))
        for k in range(8)
    ]
    return [(f"R {k}", c) for k, c in enumerate(cols)]


def _crowd() -> list[tuple[str, Any]]:
    """Twelve curves that fill the frame: no corner is free of them."""
    return [(f"C {k}", k / 11 + 0.08 * np.sin(30 * Q + k)) for k in range(12)]


def _loop() -> list[tuple[str, Any]]:
    return [("M up", np.tanh(4 * (H - 0.15))), ("M down", np.tanh(4 * (H + 0.15)))]


def test_a_legend_covering_curves_moves_to_a_clear_place_inside_and_the_plot_is_not_shrunk() -> (
    None
):
    fig = _fig(_loop(), H, 2.5)
    assert _legend_hits(fig) == 0
    assert getattr(fig.axes[0].get_legend(), "_loc", None) != 9  # inside, not below the plot
    box = fig.axes[0].get_position()
    clear = _fig([("only", np.tanh(4 * H))], H, 2.5, overrides={"legend": {"show": False}})
    assert abs(box.height - clear.axes[0].get_position().height) < 1e-6  # the plot kept its height


def test_with_no_clear_place_inside_the_legend_goes_below_and_covers_nothing() -> None:
    fig = _fig(_crowd(), Q, 2.5)
    leg = fig.axes[0].get_legend()
    assert _legend_hits(fig) == 0
    rend = fig.canvas.get_renderer()
    assert leg.get_window_extent(rend).y1 < fig.axes[0].get_window_extent(rend).y0  # below the plot


def test_a_larger_figure_keeps_its_legend_inside() -> None:
    fig = _fig(_eight(), Q, 6.5, y_scale="log")
    assert _legend_hits(fig) == 0
    assert getattr(fig.axes[0].get_legend(), "_loc", None) != 9


def test_a_legend_the_user_placed_never_moves() -> None:
    fig = _fig(
        _eight(), Q, 2.5, y_scale="log", overrides={"legend": {"show": True, "loc": "upper left"}}
    )
    assert fig.axes[0].get_legend()._loc == 2  # upper left, as asked, whatever it covers


def test_a_hand_placed_axes_box_is_never_moved_for_the_legend() -> None:
    fig = _fig(_eight(), Q, 2.5, y_scale="log", overrides={"margins": {"left": 0.3, "bottom": 0.3}})
    pos = fig.axes[0].get_position()
    assert pos.x0 == np.float64(0.3) or abs(pos.x0 - 0.3) < 1e-9
    assert abs(pos.y0 - 0.3) < 1e-9
    assert getattr(fig.axes[0].get_legend(), "_loc", None) != 9


def test_a_legend_that_cannot_move_off_the_curves_keeps_a_reading_face() -> None:
    fig = _fig(_crowd(), Q, 2.5, overrides={"margins": {"left": 0.2, "bottom": 0.2}})
    leg = fig.axes[0].get_legend()
    assert _legend_hits(fig) > 0  # no clear place, and the plot is the user's
    assert leg.get_frame_on()
    assert abs(leg.get_frame().get_facecolor()[3] - READING_FACE_ALPHA) < 1e-9


def _labels_on(series: tuple[str, Any], n: int = 20) -> list[dict[str, Any]]:
    """Peak labels the app placed (``look.auto``), spread along a curve."""
    out = []
    for i in np.linspace(10, Q.size - 10, n).astype(int):
        out.append(
            {
                "x": float(Q[i]),
                "y": float(series[1][i]),
                "text": f"{Q[i]:.2f}",
                "look": {"auto": 40.0},
            }
        )
    return out


def test_peak_labels_still_to_be_laid_out_do_not_keep_the_legend_from_moving() -> None:
    series = _crowd()
    fig = _fig(
        series,
        Q,
        2.5,
        overrides={"legend": {"show": True}, "annotations": _labels_on(series[0])},
    )
    rend = fig.canvas.get_renderer()
    leg = fig.axes[0].get_legend().get_window_extent(rend)
    assert curve_hits(fig, leg) == 0, "the legend is off the curves"
    for t in fig.axes[0].texts:
        if t.get_visible():
            assert not t.get_window_extent(rend).overlaps(leg), "and off every label"


def test_a_legend_over_a_curve_and_a_note_goes_through_the_same_search() -> None:
    series = _crowd()
    probe = _fig(series, Q, 2.5, overrides={"legend": {"show": True}, "annotations": []})
    ax = probe.axes[0]
    # where the legend stood before the fit, which put it below the plot: a note there, in the plot
    spot = ax.get_legend().get_window_extent(probe.canvas.get_renderer())
    cx = ax.transData.inverted().transform(
        ((spot.x0 + spot.x1) / 2, ax.get_window_extent().y0 + 30)
    )
    note = {"x": float(cx[0]), "y": float(cx[1]), "text": "annealed 2 h", "dot": False}
    fig = _fig(series, Q, 2.5, overrides={"legend": {"show": True}, "annotations": [note]})
    rend = fig.canvas.get_renderer()
    leg = fig.axes[0].get_legend().get_window_extent(rend)
    user = next(t for t in fig.axes[0].texts if t.get_text() == "annealed 2 h")
    assert curve_hits(fig, leg) == 0
    assert not leg.overlaps(user.get_window_extent(rend)), "off the user's note"


def test_a_range_raised_for_a_text_does_not_put_the_legend_under_a_table() -> None:
    """The legend is placed in the final Y range: a text at the top line raises the range, and the
    free band that opens there holds a table the user placed."""
    x = np.linspace(0, 10, 400)
    y = 1 - 0.95 * np.exp(-(((x[:, None] - np.arange(1, 10)) / 0.12) ** 2)).sum(axis=1)
    overrides = {
        "legend": {"show": True, "loc": "auto"},
        "annotations": [
            {"x": 1.5, "y": 1.0, "text": "3680.09", "rotate": 90, "dx": 0.4, "dy": 1.1}
        ],
        "layers": [
            {
                "kind": "table",
                "at": [0.4, 0.05, 0.55, 0.3],
                "rows": [["Parameter", "Value"], ["R2", "0.9998"], ["Peaks", "9"]],
                "header": True,
            }
        ],
    }
    for width in (3.4, 6.5):
        curves = [("Transmittance", y), ("fit: 9 peaks", y * 0.99)]
        fig = _fig(curves, x, width, overrides=overrides)
        assert fig.axes[0].get_ylim()[1] > 1.105  # the text did raise the range
        rend = fig.canvas.get_renderer()
        leg = fig.axes[0].get_legend().get_window_extent(rend)
        assert not any(leg.overlaps(t.get_window_extent(rend)) for t in fig.axes[0].tables)
        assert _legend_hits(fig) == 0
