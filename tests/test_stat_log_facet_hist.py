"""A log value axis on a FACET GRID of histograms: every panel bins on ln(value) and is drawn on
the log axis, the footnote the screen shows rides under the grid, and a single histogram is
unchanged (``calc.statplots_log``; screen twin ``Stage/statFacetVariants.ts``)."""

from __future__ import annotations

from typing import Any

import matplotlib
import numpy as np
import pytest
from fastapi.testclient import TestClient

from _per_test_rng import per_test_rng
from quantized.app import app
from quantized.calc.statplots_log import dropped_note

matplotlib.use("Agg")
client = TestClient(app)
STAT = "/api/export/statplot-figure"
RNG = per_test_rng(11)
A = [float(v) for v in np.exp(RNG.normal(1.0, 0.8, 60))]
B = [float(v) for v in np.exp(RNG.normal(2.0, 0.5, 50))]


@pytest.fixture
def figures(monkeypatch: pytest.MonkeyPatch) -> list[Any]:
    import quantized.calc.figure_facets_dist3 as fd

    got: list[Any] = []
    real = fd.style_figure

    def spy(fig: Any, spec: Any) -> None:
        real(fig, spec)
        got.append(fig)

    monkeypatch.setattr(fd, "style_figure", spy)
    return got


def _post(scale: str, **extra: Any) -> None:
    axes = {"x": {"scale": scale}, "y": {"scale": "linear"}}
    facets = [
        {"label": "site 0", "kind": "histogram", "data": [A], "labels": ["v"]},
        {"label": "site 1", "kind": "histogram", "data": [B], "labels": ["v"]},
    ]
    body = {"kind": "histogram", "data": [A], "bins": 8, "fmt": "png", "dpi": 40,
            "facets": facets, "stat_axes": axes, **extra}
    r = client.post(STAT, json=body)
    assert r.status_code == 200, r.text


def _panels(fig: Any) -> list[Any]:
    return [a for a in fig.axes if a.patches]


def test_each_facet_panel_bins_on_the_log_axis(figures: list[Any]) -> None:
    _post("log")
    panels = _panels(figures[-1])
    assert len(panels) == 2
    for ax, sample in zip(panels, (A, B), strict=True):
        assert ax.get_xscale() == "log"
        lefts = np.array([p.get_x() for p in ax.patches])
        rights = lefts + np.array([p.get_width() for p in ax.patches])
        assert lefts.min() > 0 and sum(p.get_height() for p in ax.patches) == len(sample)
        assert np.allclose(rights / lefts, (rights / lefts)[0])  # equal width on the log axis


def test_linear_grid_keeps_linear_bins(figures: list[Any]) -> None:
    _post("linear")
    for ax in _panels(figures[-1]):
        assert ax.get_xscale() == "linear"
        widths = np.array([p.get_width() for p in ax.patches])
        assert np.allclose(widths, widths[0])


def test_footnote_rides_under_the_grid(figures: list[Any]) -> None:
    note = dropped_note("histogram", 3)
    assert note
    _post("log", error_note=note)
    texts = [t.get_text() for t in figures[-1].texts]
    assert any("at or below zero" in t for t in texts)
    _post("log")
    assert not any("at or below zero" in t.get_text() for t in figures[-1].texts)
