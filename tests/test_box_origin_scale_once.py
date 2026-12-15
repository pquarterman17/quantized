"""Origin's box sizes on a stat panel are sized ONCE (F-887, F-1211).

``scale_box_layout`` multiplies the line widths a look lists as Origin's by ``f`` and draws a
marked symbol at its FIXED size (``figure_origin_text``: the preset's tick size times its ratio to
Origin's tick size); the panel's own glyph shrink (``figure_page_stat.scale_glyphs``) must then
leave those artists alone, while a size the user typed still follows the panel's width.
"""

from __future__ import annotations

from dataclasses import replace
from typing import Any

import matplotlib
import numpy as np
import pytest

matplotlib.use("Agg")

from quantized.calc import figure_page_scale as fps  # noqa: E402
from quantized.calc.figure_page import PagePanel  # noqa: E402
from quantized.calc.figure_page_panel import _draw_stat_panel  # noqa: E402
from quantized.calc.figure_styles import figure_style  # noqa: E402

F = 0.5
PANEL_IN = 3.0  # a 3 in page whose panel fills 0.8 of it, against a 6.4 in preset
PRESET_IN = 6.4
# Origin's tick size on the page: a 10 pt mean beside it is 10 / 16 of the preset's tick size
ORIGIN_TICK = 16.0


def _look(**kw: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "style": "box", "fill": "#669999", "fill_alpha": 1.0, "edge": "#000000",
        "edge_width": 1.5, "median": "#000000", "median_width": 1.0, "whisker": "#000000",
        "whisker_width": 2.0, "whisker_dash": None, "cap": 50.0, "width": 0.6,
        "outliers": None, "median_mark": None, "percentiles": [],
        "mean": {"shape": "square", "size": 10.0, "fill": "#ff0000", "edge": "#ff0000"},
    }  # fmt: skip
    return {**base, **kw}


def _draw(look: dict[str, Any]) -> Any:
    import matplotlib.pyplot as plt

    st = replace(figure_style("aps"), fig_width_cm=PRESET_IN * 2.54)
    fig = plt.figure(figsize=(PANEL_IN, 2.5))
    ax = fig.add_axes((0.1, 0.1, 0.8, 0.8))
    data = np.arange(1.0, 11.0).tolist()
    stat = {"kind": "box", "data": [data], "labels": ["a"], "box_layout": {"looks": [look]}}
    panel = PagePanel(x=[], series=(), row=0, col=0, stat=stat, origin_text={"tick": ORIGIN_TICK})
    _draw_stat_panel(fig, ax, panel, st, F)
    return fig, ax


def _widths(ax: Any) -> dict[str, float]:
    lines = ax.get_lines()
    mean = next(ln for ln in lines if ln.get_marker() == "s")  # the look's mean (the summary is ^)
    plain = sorted(ln.get_linewidth() for ln in lines if ln is not mean)
    return {
        "mean": mean.get_markersize(),
        "edge": ax.patches[0].get_linewidth(),
        "lines": plain,
    }  # fmt: skip


def test_origin_sized_box_artists_are_sized_once() -> None:
    k = PANEL_IN * 0.8 / (0.8 * PRESET_IN)
    assert k < 1  # the glyph shrink is in force on this panel
    look = _look(origin_sized=["edge_width", "median_width"])
    look["mean"]["origin_pt"] = True
    fig, ax = _draw(look)
    got = _widths(ax)
    # the FedPB-like mean: FIXED at the preset's tick size (aps: 9 pt) x 10 / 16, then not
    # shrunk again by k
    assert got["mean"] == pytest.approx(figure_style("aps").font_size * 10.0 / ORIGIN_TICK)
    assert got["edge"] == pytest.approx(1.5 * F)  # and the 1.5 pt border
    assert any(w == pytest.approx(1.0 * F) for w in got["lines"])  # the median
    assert any(w == pytest.approx(2.0 * k) for w in got["lines"])  # a typed whisker: shrunk by k
    assert fps.ORIGIN_SIZED_ATTR


def test_without_a_page_scale_nothing_is_tagged_and_the_glyph_shrink_applies() -> None:
    k = PANEL_IN * 0.8 / (0.8 * PRESET_IN)
    look = _look(origin_sized=["edge_width"])
    look["mean"]["origin_pt"] = True
    assert fps.scale_box_layout({"looks": [look]}, None) == {"looks": [look]}
    # an unscaled layout (no `origin_page`): the artists are untagged, so they shrink with the panel
    import matplotlib.pyplot as plt

    from quantized.calc.figure_page_stat import scale_glyphs
    from quantized.calc.figure_statplots import draw_statplot_axes

    st = replace(figure_style("aps"), fig_width_cm=PRESET_IN * 2.54)
    fig = plt.figure(figsize=(PANEL_IN, 2.5))
    ax = fig.add_axes((0.1, 0.1, 0.8, 0.8))
    data = np.arange(1.0, 11.0).tolist()
    draw_statplot_axes(ax, "box", [data], ["a"], st, box_layout={"looks": [_look()]})
    scale_glyphs(ax, fig.get_figwidth(), st.fig_width_in)
    mean = next(ln for ln in ax.get_lines() if ln.get_marker() == "s")
    assert mean.get_markersize() == pytest.approx(10.0 * k)


def test_a_whisker_dash_is_never_scaled() -> None:
    look = _look(origin_sized=["whisker_width"], whisker_dash=[4.0, 2.0])
    out = fps.scale_box_layout({"looks": [look]}, 2.0)
    assert out is not None
    got = out["looks"][0]
    assert got["whisker_width"] == 4.0 and got["whisker_dash"] == [4.0, 2.0]
