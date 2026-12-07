"""Histogram series (wave 36 hist-series): the shared binning rule and its export draw, pinned to
``tests/fixtures/wire/hist_series.json`` (frontend half: ``frontend/src/lib/histSeries.test.ts``).

Heights in the fixture are hand-counted; the tests here also recompute them with numpy, so the
fixture and the code under test are each checked against an independent count.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import numpy as np
import pytest

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from quantized.calc.figure_bars import stacked_series  # noqa: E402
from quantized.calc.figure_hist import draw_hist, hist_reasons  # noqa: E402
from quantized.calc.figure_warnings import collect_figure_warnings  # noqa: E402
from quantized.calc.hist_bins import (  # noqa: E402
    HistRefusal,
    hist_counts,
    hist_edges,
    hist_note,
    hist_spec,
)

FX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "hist_series.json").read_text("utf-8")
)
CASES: list[dict[str, Any]] = FX["cases"]
_NAME = {"ids": lambda c: c["name"]}


def _values(case: dict[str, Any]) -> np.ndarray:
    return np.array(case.get("values", FX["values"]), dtype=float)


@pytest.mark.parametrize("case", CASES, **_NAME)
def test_the_rule_matches_the_fixture(case: dict[str, Any]) -> None:
    if "invalid" in case:
        with pytest.raises(HistRefusal, match=case["invalid"]):
            hist_spec(case["spec"])
        return
    spec = hist_spec(case["spec"])
    np.testing.assert_allclose(hist_edges(spec), case["edges"], rtol=1e-12)
    if "refused" in case:
        with pytest.raises(HistRefusal) as why:
            hist_counts(_values(case), spec)
        assert str(why.value) == case["refused"]
        return
    for norm in ("count", "probability", "density"):
        edges, heights = hist_counts(_values(case), hist_spec({**case["spec"], "norm": norm}))
        np.testing.assert_allclose(edges, case["edges"], rtol=1e-12)
        np.testing.assert_allclose(heights, case[norm], rtol=1e-12, atol=1e-15)


@pytest.mark.parametrize("case", [c for c in CASES if "count" in c], **_NAME)
def test_counts_agree_with_numpy(case: dict[str, Any]) -> None:
    v = _values(case)
    v = v[np.isfinite(v)]
    edges = np.asarray(case["edges"], dtype=float)
    if case["spec"]["closed"] == "left":
        want = np.histogram(v, bins=edges)[0]  # numpy: [e_k, e_k+1), the last bin closed
    else:  # numpy has no right-closed form: mirror the axis
        want = np.histogram(-v, bins=-edges[::-1])[0][::-1]
    np.testing.assert_array_equal(case["count"], want)
    if case["spec"]["closed"] == "left":  # numpy's density is Origin's DataHeight 2, bin by bin
        np.testing.assert_allclose(case["density"], np.histogram(v, bins=edges, density=True)[0])
        np.testing.assert_allclose(case["probability"], want / v.size)


def test_a_value_on_an_interior_edge_goes_to_the_closure_side() -> None:
    base = {"begin": 0, "end": 20, "width": 10, "lastBin": "full"}
    left = hist_counts(np.array([10.0]), hist_spec({**base, "closed": "left"}))
    right = hist_counts(np.array([10.0]), hist_spec({**base, "closed": "right"}))
    assert list(left[1]) == [0, 1]
    assert list(right[1]) == [1, 0]


def test_refused_notes_are_pinned() -> None:
    for reason, note in FX["notes"].items():
        assert hist_note("A", reason) == note


@pytest.mark.parametrize("plot", FX["plots"], **_NAME)
def test_the_plot_rule_matches_the_fixture(plot: dict[str, Any]) -> None:
    got = hist_reasons(
        [np.array(s["values"], dtype=float) for s in plot["series"]],
        [s["hist"] for s in plot["series"]],
    )
    assert got == plot["reasons"]


def test_resolve_refuses_through_the_export_resolver_and_warns() -> None:
    plot = next(p for p in FX["plots"] if p["name"] == "histogram_beside_a_line")
    series = [("A", s["values"]) for s in plot["series"]]
    styles = [{"hist": s["hist"]} if s["hist"] else {} for s in plot["series"]]
    with collect_figure_warnings() as warnings:
        _, out = stacked_series(np.array([0.0, 1.0]), series, styles)
    assert out is not None
    assert "hist_refused" in out[0] and "hist_bins" not in out[0]
    assert warnings == [
        "Histogram of A: a histogram can only share a plot with other histograms; not drawn"
    ]


@pytest.mark.parametrize("case", [c for c in CASES if "count" in c], **_NAME)
def test_the_export_draws_the_fixture_bars(case: dict[str, Any]) -> None:
    values = _values(case).tolist()
    _, styles = stacked_series(np.zeros(len(values)), [("A", values)], [{"hist": case["spec"]}])
    assert styles is not None
    fig, ax = plt.subplots()
    try:
        artist, _ = draw_hist(ax, "A", {"color": "#1f77b4"}, styles[0])
        got = [(p.get_x(), p.get_width(), p.get_height()) for p in artist.patches]
    finally:
        plt.close(fig)
    edges = np.asarray(case["edges"], dtype=float)
    want = list(zip(edges[:-1], np.diff(edges), case["count"], strict=True))
    np.testing.assert_allclose(got, want, rtol=1e-12, atol=1e-15)


def test_a_refused_series_draws_nothing() -> None:
    fig, ax = plt.subplots()
    try:
        artist, _ = draw_hist(ax, "A", {}, {"hist": {}, "hist_refused": "x"})
        assert len(ax.patches) == 0
        assert len(artist.get_xdata()) == 0
    finally:
        plt.close(fig)


def test_a_whole_figure_renders_histograms_and_says_what_it_refused() -> None:
    from quantized.calc.figure import render_figure

    case = FX["cases"][0]
    vals = [v for v in FX["values"] if v is not None]
    spec = case["spec"]
    with collect_figure_warnings() as warnings:
        svg = render_figure(
            list(range(len(vals))),
            [("A", vals), ("B", [1.0] * len(vals))],
            fmt="svg",
            series_styles=[{"hist": spec}, {"hist": {**spec, "end": 60, "lastBin": "clip"}}],
        )
    assert isinstance(svg, bytes) and svg.startswith(b"<?xml")
    assert warnings == [
        "Histogram of A: overlaid histograms must share one bin range, width and last-bin rule; "
        "not drawn",
        "Histogram of B: overlaid histograms must share one bin range, width and last-bin rule; "
        "not drawn",
    ]


def test_a_page_draws_the_strip_under_the_scatter(monkeypatch: pytest.MonkeyPatch) -> None:
    """The page export (``figure_page.render_figure_page``) draws a two-panel page's strip
    through the same ``figure_hist`` as a single figure: the fixture's bars, scatter untouched."""
    from quantized.calc import figure_page_panel
    from quantized.calc.figure_page import PagePanel, render_figure_page

    page = FX["page"]
    seen: list[Any] = []
    real = figure_page_panel.draw_series_axes

    def spy(*a: Any, **kw: Any) -> Any:
        out = real(*a, **kw)
        seen.append(a[1] if len(a) > 1 else kw["ax"])
        return out

    monkeypatch.setattr(figure_page_panel, "draw_series_axes", spy)
    strip = page["strip"]
    panels = [
        PagePanel(page["time"], [("B", page["columns"]["B"])], row=0, col=0),
        PagePanel(
            page["time"],
            [(c, page["columns"][c]) for c in strip["y"]],
            row=1,
            col=0,
            series_styles=[{"hist": strip["hist"], "bars": True} for _ in strip["y"]],
            x_label="x",
        ),
    ]
    with collect_figure_warnings() as warnings:
        svg = render_figure_page(panels, rows=2, cols=1, fmt="svg")
    assert svg.startswith(b"<?xml")
    assert warnings == []
    assert len(seen) == 2
    assert not seen[0].patches  # the scatter panel draws no bars
    edges = np.asarray(strip["edges"], dtype=float)
    got = [(p.get_x(), p.get_width(), p.get_height()) for p in seen[1].patches]
    want = [
        (edges[i], edges[i + 1] - edges[i], h)
        for c in strip["y"]
        for i, h in enumerate(strip["heights"][c])
    ]
    np.testing.assert_allclose(got, want, rtol=1e-12, atol=1e-15)


@pytest.mark.parametrize("axis", FX["clip"]["axes"], **_NAME)
def test_a_page_axis_clips_the_full_bins(
    axis: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    """F-266: the strip's panel keeps the layer's own x range (``overrides.x_lim``) and the bars
    past it are clipped, not rescaled; the visible spans and heights are the fixture's."""
    from quantized.calc import figure_page_panel
    from quantized.calc.figure_page import PagePanel, render_figure_page

    clip = FX["clip"]
    case = next(c for c in CASES if c["name"] == clip["case"])
    vals = [v for v in FX["values"] if v is not None]
    seen: list[Any] = []
    real = figure_page_panel.draw_series_axes

    def spy(*a: Any, **kw: Any) -> Any:
        out = real(*a, **kw)
        seen.append(a[1] if len(a) > 1 else kw["ax"])
        return out

    monkeypatch.setattr(figure_page_panel, "draw_series_axes", spy)
    panel = PagePanel(
        list(range(len(vals))),
        [("A", vals)],
        row=0,
        col=0,
        page_rect=(0.1, 0.1, 0.8, 0.8),
        series_styles=[{"hist": case["spec"], "bars": True}],
        overrides={"x_lim": axis["x_lim"]},
    )
    assert render_figure_page([panel], rows=1, cols=1, fmt="svg").startswith(b"<?xml")
    (ax,) = seen
    lo, hi = ax.get_xlim()
    np.testing.assert_allclose([lo, hi], axis["x_lim"])
    spans, heights = [], []
    for p in ax.patches:  # what the axes shows: each bar intersected with the axis range
        left, right = max(p.get_x(), lo), min(p.get_x() + p.get_width(), hi)
        if right > left:
            spans.append([left, right])
            heights.append(p.get_height())
    np.testing.assert_allclose(spans, axis["visible"])
    np.testing.assert_allclose(heights, axis["heights"])
    assert len(ax.patches) == len(clip["edges"]) - 1  # the full bins are drawn, never trimmed
