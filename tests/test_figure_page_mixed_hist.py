"""The page export of a histogram inset, a scatter and a step_pre line (wave 39 mixed-hist-steps,
F-305..F-309): the panels of ``tests/fixtures/wire/mixed_hist_step.json`` at the page rects the
frontend sends (its half: ``frontend/src/components/Stage/MultiPanelStage.mixedHist.test.tsx``).
The inset draws the hand-counted bars and keeps its x title in compact fonts, the parent keeps its
normal ones, the step curve draws as ``steps-pre``."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.calc import figure_page_panel
from quantized.calc.figure_page import PagePanel, render_figure_page

W = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "mixed_hist_step.json").read_text("utf-8")
)


def _panels() -> list[PagePanel]:
    r = [tuple(x) for x in W["page_rects"]]
    cols = W["columns"]
    parent = PagePanel(
        W["time"],
        [("B", cols["B"])],
        row=0,
        col=0,
        page_rect=r[0],  # type: ignore[arg-type]
        x_label=W["parent"]["x_title"],
    )
    inset = PagePanel(
        W["time"],
        [(c, cols[c]) for c in W["inset"]["y"]],
        row=0,
        col=0,
        page_rect=r[1],  # type: ignore[arg-type]
        x_label=W["inset"]["x_title"],
        series_styles=[{"hist": W["inset"]["hist"], "bars": True} for _ in W["inset"]["y"]],
    )
    step = PagePanel(
        W["step"]["x"],
        [("D", W["step"]["y"])],
        row=0,
        col=1,
        page_rect=r[2],  # type: ignore[arg-type]
        y_label=W["step"]["y_title"],
        series_styles=[{"step": W["step"]["mode"], "width": 1.5}],
    )
    return [parent, inset, step]


def test_inset_bars_without_a_title_parent_title_kept_and_a_step_line_drawn_as_steps(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    axes: list[Any] = []
    real = figure_page_panel.draw_series_axes

    def spy(*a: Any, **kw: Any) -> Any:
        out = real(*a, **kw)
        axes.append(a[1] if len(a) > 1 else kw["ax"])
        return out

    monkeypatch.setattr(figure_page_panel, "draw_series_axes", spy)
    assert render_figure_page(_panels(), rows=1, cols=2, fmt="svg").startswith(b"<?xml")
    parent, step, inset = axes[-3:]  # placement order; a page redrawn at the band scale draws twice
    assert parent.get_xlabel() == W["parent"]["x_title"]
    assert inset.get_xlabel() == W["inset"]["x_title"]  # a shown title is never blanked
    assert inset.xaxis.label.get_fontsize() < parent.xaxis.label.get_fontsize()
    ticks = (inset.xaxis.get_ticklabels()[0], parent.xaxis.get_ticklabels()[0])
    assert ticks[0].get_fontsize() < ticks[1].get_fontsize()
    edges = np.asarray(W["inset"]["edges"], dtype=float)
    bars = [(p.get_x(), p.get_width(), p.get_height()) for p in inset.patches]
    want = [
        (edges[i], edges[i + 1] - edges[i], h)
        for counts in W["inset"]["count"]
        for i, h in enumerate(counts)
    ]
    np.testing.assert_allclose(bars, want, rtol=1e-12, atol=1e-15)
    (line,) = step.get_lines()
    assert line.get_drawstyle() == W["step"]["drawstyle"]
    np.testing.assert_allclose(line.get_ydata(), W["step"]["y"])
    assert step.get_ylabel() == W["step"]["y_title"]
    assert not inset.get_lines()  # the bar layer carries no line
