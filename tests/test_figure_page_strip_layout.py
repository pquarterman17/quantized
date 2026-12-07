"""A histogram strip under its scatter on a figure page, laid out by decoded FRAMES.

browser-look37 W1/B2. ``tests/fixtures/wire/strip_layout.json`` holds SOP_meas Graph4's first
column: a scatter frame of 898 x 898 page units over a strip frame of 898 x 236. The frontend's
``framedPage`` turns those frames into ``page_rects`` (its half:
``frontend/src/lib/framedPageExport.test.ts``). This test renders exactly those rects and checks
that each axes IS its frame (the plot area, not the outer box) and that the strip's bars are
numpy's counts."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.calc import figure_page_panel
from quantized.calc.figure_page import PagePanel, render_figure_page

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "strip_layout.json"
FX = json.loads(FIXTURE.read_text("utf-8"))


def _render(monkeypatch: pytest.MonkeyPatch) -> list[Any]:
    seen: list[Any] = []
    real = figure_page_panel.draw_series_axes

    def spy(*a: Any, **kw: Any) -> Any:
        out = real(*a, **kw)
        seen.append(a[1] if len(a) > 1 else kw["ax"])
        return out

    monkeypatch.setattr(figure_page_panel, "draw_series_axes", spy)
    sc, st = FX["scatter"], FX["strip"]
    hist = {
        "begin": st["begin"],
        "end": st["end"],
        "width": st["width"],
        "closed": "left",
        "lastBin": "full",
        "norm": "count",
    }
    rects = [tuple(r) for r in FX["page_rects"]]
    panels = [
        PagePanel(sc["x"], [("y", sc["y"])], row=0, col=0, page_rect=rects[0]),  # type: ignore[arg-type]
        PagePanel(
            list(range(len(st["values"]))),
            [("v", st["values"])],
            row=1,
            col=0,
            page_rect=rects[1],  # type: ignore[arg-type]
            series_styles=[{"hist": hist, "bars": True}],
        ),
    ]
    fig = FX["figure"]
    out = render_figure_page(
        panels, rows=2, cols=1, fmt="svg", width_in=fig["width_in"], height_in=fig["height_in"]
    )
    assert out.startswith(b"<?xml")
    return seen


def test_each_axes_is_its_frame_and_the_strip_keeps_its_share(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    scatter_ax, strip_ax = _render(monkeypatch)
    for ax, (x, y, w, h) in zip((scatter_ax, strip_ax), FX["page_rects"], strict=True):
        np.testing.assert_allclose(ax.get_position().bounds, (x, 1 - y - h, w, h), atol=1e-9)
    fr = FX["frames"]
    want = (fr[1]["bottom"] - fr[1]["top"]) / (fr[0]["bottom"] - fr[0]["top"])  # 236 / 898
    got = strip_ax.get_position().height / scatter_ax.get_position().height
    np.testing.assert_allclose(got, want, rtol=1e-9)
    assert 0.26 < got < 0.27


def test_the_strip_bars_are_numpys_counts(monkeypatch: pytest.MonkeyPatch) -> None:
    _, strip_ax = _render(monkeypatch)
    st = FX["strip"]
    edges = np.asarray(st["edges"], dtype=float)
    counts, _ = np.histogram(st["values"], bins=edges)  # left-closed, last bin closed
    assert counts.tolist() == st["counts"]
    heights = [p.get_height() for p in strip_ax.patches]
    np.testing.assert_allclose(heights, counts, rtol=0, atol=1e-12)
