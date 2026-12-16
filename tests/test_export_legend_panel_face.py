"""A page panel's legend gets the same face rule as a single plot's (owner 2026-12-15).

The app's own default face (``bg_auto``) is see-through where the legend has room and the mostly
solid reading face where a curve passes through it; a face the user or an import set is kept."""

from __future__ import annotations

import numpy as np
import pytest
from matplotlib.figure import Figure

from quantized.calc.figure_legend_fit import READING_FACE_ALPHA
from quantized.calc.figure_legend_look import style_look, validate_legend_look
from quantized.calc.figure_render import new_figure, render_scope, savefig_bytes

_DEFAULT = {"bg": "axes", "bg_alpha": 0.2, "frame_width": 0}


def _panel(
    look: dict[str, object], *, crossing: bool, loc: str = "upper right", y: float = 0.92
) -> Figure:
    fig = new_figure(figsize=(4, 3))
    ax = fig.subplots()
    x = np.linspace(0, 1, 60)
    ax.plot(x, y + 0 * x if crossing else 0.1 + 0 * x, label="a")
    ax.plot(x, x * 0.5, label="b")
    ax.set_ylim(0, 1)
    style_look(ax.legend(loc=loc), look)
    return fig


def _alpha(fig: Figure) -> float:
    return float(fig.axes[0].get_legend().get_frame().get_facecolor()[3])


def test_a_panel_legend_a_curve_crosses_gets_the_reading_face() -> None:
    with render_scope():
        fig = _panel({**_DEFAULT, "bg_auto": True}, crossing=True)
        savefig_bytes(fig, "png")
        assert _alpha(fig) == pytest.approx(READING_FACE_ALPHA)


def test_a_panel_legend_with_room_keeps_the_see_through_face() -> None:
    with render_scope():
        fig = _panel({**_DEFAULT, "bg_auto": True}, crossing=False)
        savefig_bytes(fig, "png")
        assert _alpha(fig) == pytest.approx(0.2)


def test_a_face_the_user_or_an_import_set_is_kept_over_a_curve() -> None:
    with render_scope():
        fig = _panel(_DEFAULT, crossing=True)  # no bg_auto: the face is a stated one
        savefig_bytes(fig, "png")
        assert _alpha(fig) == pytest.approx(0.2)


def test_an_anchored_panel_legend_is_fitted_too() -> None:
    with render_scope():
        fig = _panel({**_DEFAULT, "bg_auto": True}, crossing=True, loc="center", y=0.5)
        savefig_bytes(fig, "png")
        assert _alpha(fig) == pytest.approx(READING_FACE_ALPHA)


def test_bg_auto_must_be_a_boolean() -> None:
    validate_legend_look({"bg_auto": True})
    with pytest.raises(ValueError):
        validate_legend_look({"bg_auto": "yes"})
