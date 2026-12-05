"""A legend with large markers keeps them off their text and off each other (ledger F-785).

Origin symbols are sized in Origin's points (a 12 pt circle beside an 8 pt font). matplotlib's
legend handle is a fixed box, so such a marker used to reach its label and touch the row above or
below. ``calc.figure_legend_marker_room`` widens the handle and the row gap only when a marker
needs it.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib as mpl
import matplotlib.figure
import pytest
from fastapi.testclient import TestClient
from matplotlib.lines import Line2D

from quantized.app import app
from quantized.calc.figure_legend_marker_room import fit_kwargs, marker_extent

client = TestClient(app)
BASE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "legend_look.json").read_text(encoding="utf-8")
)["cases"][0]["request"]


def _export(monkeypatch: pytest.MonkeyPatch, size: float) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    styles = [
        {"marker": True, "marker_size": size, "marker_shape": "circle", "width": 0},
        {"marker": True, "marker_size": size * 1.25, "marker_shape": "triangle", "width": 0},
    ]
    r = client.post("/api/export/figure", json={**BASE, "y_keys": [0, 1], "series_styles": styles})
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[0]


def _boxes(fig: Any) -> tuple[list[tuple[float, float, float, float]], list[Any]]:
    """Window boxes (pixels) of each legend row's marker, and each row's text."""
    fig.canvas.draw()
    legend = fig.axes[0].get_legend()
    scale = fig.dpi / 72.0
    markers = []
    for h in legend.legend_handles:
        assert isinstance(h, Line2D)
        w, hh = marker_extent(h) or (0.0, 0.0)
        x, y = h.get_transform().transform(h.get_xydata()[0])
        markers.append(
            (x - w * scale / 2, y - hh * scale / 2, x + w * scale / 2, y + hh * scale / 2)
        )
    return markers, list(legend.get_texts())


@pytest.mark.parametrize("size", [11, 14, 30])
def test_a_large_marker_stays_off_its_label_and_off_the_next_row(
    monkeypatch: pytest.MonkeyPatch, size: float
) -> None:
    fig = _export(monkeypatch, size)
    markers, texts = _boxes(fig)
    for (_x0, _y0, x1, _y1), text in zip(markers, texts, strict=True):
        assert x1 < text.get_window_extent().x0  # clear space before the label
    (a, b) = markers
    assert a[1] > b[3] or b[1] > a[3]  # the two markers do not touch vertically


def test_markers_that_fit_the_default_handle_leave_the_legend_as_it_was(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fig = _export(monkeypatch, 5)
    legend = fig.axes[0].get_legend()
    assert legend.handlelength == mpl.rcParams["legend.handlelength"]
    assert legend.labelspacing == mpl.rcParams["legend.labelspacing"]


def test_fit_kwargs_is_empty_for_ordinary_markers_and_grows_for_large_ones() -> None:
    def line(size: float, marker: str = "o") -> Line2D:
        return Line2D([0], [0], marker=marker, markersize=size, linestyle="None")

    assert fit_kwargs([line(5), line(6, "^")], {"fontsize": 10}) == {}
    assert fit_kwargs([Line2D([0], [1])], {}) == {}  # no marker
    big = fit_kwargs([line(30), line(30, "^")], {"fontsize": 10})
    assert big["handlelength"] > 2.0 and big["labelspacing"] > 0.5
    assert fit_kwargs([line(30)], {"fontsize": 10}).keys() == {"handlelength"}  # one row: no gap
    # a size the caller already made room for is left alone
    assert fit_kwargs([line(30)], {"fontsize": 10, "handlelength": 4.0}) == {}
