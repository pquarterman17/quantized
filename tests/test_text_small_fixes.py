"""Y tick sizes (F-881), Origin's legend row pitch (F-882) and a clock series' legend row.

The page-scale rules are pure; the legend tests drive the export route and read the figure.
Synthetic data only, plus one ``realdata`` anchor for the decoded Y sizes.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import matplotlib.figure
import matplotlib.pyplot as plt
import pytest
from fastapi.testclient import TestClient

from origin_corpus import has_project, origin_corpus_dir
from quantized.app import app
from quantized.calc import figure_page_scale as fps
from quantized.io.origin_project.figures_opju import extract_figures_opju
from quantized.io.origin_project.opju_tick_size import with_tick_pt

client = TestClient(app)


def test_y_tick_sizes_fall_back_left_then_bottom() -> None:
    assert fps.tick_y_pt({"tick": 28}) == (28, 28)
    assert fps.tick_y_pt({"tick": 28, "tick_y": 20}) == (20, 20)
    assert fps.tick_y_pt({"tick": 28, "tick_y": 20, "tick_y2": 12}) == (20, 12)
    assert fps.tick_y_pt({"x_title": 36}) == (32.4, 32.4)  # the ratio rule, no decoded size
    assert fps.tick_y_pt({}) == (None, None)


def test_with_tick_pt_keeps_the_y_sizes_beside_a_title_size() -> None:
    tick = {"text_pt": {"tick": 28, "tick_y": 36}}
    assert with_tick_pt({"text_pt": {"y_title": 36}}, tick)["text_pt"]["tick_y"] == 36


def test_apply_ticks_sizes_x_y_and_a_twin_separately() -> None:
    fig, ax = plt.subplots()
    twin = ax.twinx()
    text = {"tick": 28, "tick_y": 20, "tick_y2": 12}
    fps.apply_ticks(fig, ax, text, 10.0)  # fixed sizes: the app's 10 pt times each ratio to 28
    fig.canvas.draw()
    assert ax.get_xticklabels()[0].get_fontsize() == 10
    assert ax.get_yticklabels()[0].get_fontsize() == pytest.approx(10 * 20 / 28)
    # 12 / 28 clamps up to 0.6
    assert twin.get_yticklabels()[0].get_fontsize() == pytest.approx(6.0)
    plt.close(fig)


def test_an_origin_page_sets_origins_legend_row_gap() -> None:
    from quantized.calc.figure_styles import figure_style, style_names

    st = figure_style(style_names()[0])
    assert fps.page_rc(st, {}, 1.0, origin=True)["legend.labelspacing"] == fps.LEGEND_ROW_GAP
    assert "legend.labelspacing" not in fps.page_rc(st, {}, 1.0)


_DS = {
    "time": [float(i) for i in range(6)],
    "values": [[20.0 + i, 3600.0 * (9 + i)] for i in range(6)],
    "labels": ["Temp", "At"],
    "units": ["C", "s"],
    "metadata": {"time_columns": {"At": "clock"}},
}


def _figure(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json={"dataset": _DS, "fmt": "svg", **body})
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1]


def _legend_texts(fig: Any) -> list[str]:
    lgs = [ax.get_legend() for ax in fig.axes]
    return [t.get_text() for lg in lgs if lg for t in lg.get_texts()]


def test_a_clock_series_legend_row_shows_no_raw_seconds(monkeypatch: pytest.MonkeyPatch) -> None:
    fig = _figure(monkeypatch, {"y_keys": [0, 1], "y2_keys": [1]})
    rows = _legend_texts(fig)
    assert "At" in rows and "Temp (C)" in rows, rows


def test_a_number_series_in_seconds_keeps_its_unit_in_the_legend(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ds = {**_DS, "metadata": {}}
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig
    monkeypatch.setattr(
        matplotlib.figure.Figure, "savefig", lambda s, *a, **k: (kept.append(s), real(s, *a, **k))
    )
    r = client.post("/api/export/figure", json={"dataset": ds, "fmt": "svg", "y_keys": [0, 1]})
    monkeypatch.undo()
    assert r.status_code == 200
    assert "At (s)" in _legend_texts(kept[-1])


def test_an_origin_page_legend_rows_sit_1_2_ems_apart(monkeypatch: pytest.MonkeyPatch) -> None:
    ds = {**_DS, "metadata": {}, "labels": ["HHH", "EEE"], "units": ["", ""]}
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig
    monkeypatch.setattr(
        matplotlib.figure.Figure, "savefig", lambda s, *a, **k: (kept.append(s), real(s, *a, **k))
    )
    body = {
        "dataset": ds,
        "fmt": "png",
        "y_keys": [0, 1],
        "series_styles": [{"width": 1.5, "marker": False}, {"width": 1.5, "marker": False}],
        "width_in": 6,
        "height_in": 4.5,
        "origin_page": {"ref_width_in": 10.0, "text": {"x_title": 36, "legend": 28, "tick": 28}},
    }
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    fig = kept[-1]
    fig.canvas.draw()
    lg = next(ax.get_legend() for ax in fig.axes if ax.get_legend())
    t = lg.get_texts()
    em = t[0].get_fontsize() * fig.dpi / 72
    pitch = (t[0].get_window_extent().y0 - t[1].get_window_extent().y0) / em
    assert pitch == pytest.approx(1.2, abs=0.08)


@pytest.mark.realdata
def test_xrd_graph2_states_its_left_and_right_tick_sizes() -> None:
    corpus: Path = origin_corpus_dir()
    path = next(corpus.rglob("XRD.opju"), corpus / "XRD.opju")
    if not has_project(path):
        pytest.skip("XRD.opju is not in the local corpus")
    fig = next(f for f in extract_figures_opju(path.read_bytes()) if f["name"] == "Graph2")
    assert fig["text_pt"]["tick"] == 28 and fig["text_pt"]["tick_y"] == 36
