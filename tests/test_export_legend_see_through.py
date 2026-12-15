"""Every exported legend's automatic face is see-through (alpha 0.2) with an opaque frame.

Owner decision 2026-12-14: the face used to be a near-solid paper colour that hid a curve under
it. ``figure_legend_face.see_through_legends`` runs in ``savefig_bytes``; a face the user or an
import set (``_qz_own_face``) is kept.
"""

from __future__ import annotations

import re

import numpy as np
import pytest
from matplotlib.figure import Figure

from quantized.calc.figure_legend_face import FACE_ALPHA, see_through_legends
from quantized.calc.figure_legend_look import style_look
from quantized.calc.figure_render import new_figure, render_scope, savefig_bytes


def _fig(**legend_kw: object) -> Figure:
    fig = new_figure(figsize=(4, 3))
    ax = fig.subplots()
    x = np.linspace(0, 1, 50)
    ax.plot(x, x, label="a")
    ax.plot(x, 1 - x, label="b")
    ax.legend(loc="center", **legend_kw)
    return fig


def test_default_framed_legend_face_is_20_percent_and_edge_opaque() -> None:
    with render_scope():
        fig = _fig(frameon=True)  # matplotlib's own default is framealpha 0.8 on both
        savefig_bytes(fig, "png")
        frame = fig.axes[0].get_legend().get_frame()
        assert frame.get_facecolor()[3] == pytest.approx(FACE_ALPHA) == pytest.approx(0.2)
        assert frame.get_edgecolor()[3] == 1.0
        assert frame.get_alpha() is None


def test_explicit_framealpha_one_is_also_made_see_through() -> None:
    with render_scope():
        fig = _fig(frameon=True, framealpha=1.0)
        assert see_through_legends(fig) == 1
        frame = fig.axes[0].get_legend().get_frame()
        assert frame.get_facecolor()[3] == pytest.approx(0.2)
        assert frame.get_edgecolor()[3] == 1.0


def test_rule_is_idempotent() -> None:
    with render_scope():
        fig = _fig(frameon=True)
        see_through_legends(fig)
        see_through_legends(fig)
        assert fig.axes[0].get_legend().get_frame().get_facecolor()[3] == pytest.approx(0.2)


def test_explicit_fill_and_no_fill_are_kept() -> None:
    with render_scope():
        fig = _fig(frameon=True)
        lg = fig.axes[0].get_legend()
        style_look(lg, {"bg": "#ffeecc", "bg_alpha": 0.9})
        see_through_legends(fig)
        assert lg.get_frame().get_facecolor()[3] == pytest.approx(0.9)
        style_look(lg, {"bg": "#ffeecc", "bg_alpha": 0.0})
        see_through_legends(fig)
        assert lg.get_frame().get_facecolor()[3] == 0.0


def test_frameless_legend_stays_frameless() -> None:
    with render_scope():
        fig = _fig(frameon=False)
        assert see_through_legends(fig) == 0
        assert not fig.axes[0].get_legend().get_frame_on()


def test_svg_has_translucent_face_and_opaque_stroke() -> None:
    with render_scope():
        fig = _fig(frameon=True)
        svg = savefig_bytes(fig, "svg").decode()
    patch = re.search(r'<g id="legend_1">\s*<g id="patch_\d+">\s*<path[^>]*style="([^"]*)"', svg)
    assert patch, "legend patch not found"
    style = patch.group(1)
    assert "fill-opacity: 0.2" in style
    assert "stroke-opacity" not in style or "stroke-opacity: 1" in style
