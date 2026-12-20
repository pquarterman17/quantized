"""A log value axis on the violin, histogram, CDF and Q-Q plots (``calc.statplots_log``).

The rule: values at or below zero are left out (and counted in the footnote), the violin density
and the histogram bins are estimated on ln(value), the Q-Q plot is the log-normal one. The screen
twin is ``frontend/src/lib/statLogMask.ts``; the footnote sentences are pinned by
``fixtures/wire/stat_log_values.json``."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import matplotlib
import numpy as np
import pytest
from fastapi.testclient import TestClient

from _per_test_rng import per_test_rng
from quantized.app import app
from quantized.calc.figure_qq import qq_geometry
from quantized.calc.statplots import histogram, histogram_multi, qq_plot, violin_kde
from quantized.calc.statplots_cdf import cdf_series
from quantized.calc.statplots_hist_opts import histogram_options
from quantized.calc.statplots_log import dropped_note, log_value_axis

matplotlib.use("Agg")
client = TestClient(app)
WIRE_FILE = Path(__file__).parent / "fixtures" / "wire" / "stat_log_values.json"
WIRE = json.loads(WIRE_FILE.read_text("utf-8"))
RNG = per_test_rng(7)
LOGNORMAL = [float(v) for v in np.exp(RNG.normal(1.0, 0.8, 80))]
WITH_ZEROS = [*LOGNORMAL, 0.0, -3.0, 0.0]
STAT = "/api/export/statplot-figure"


def test_footnote_sentences_match_the_wire_fixture() -> None:
    for case in WIRE["notes"]:
        assert dropped_note(case["kind"], case["n"]) == case["note"]


def test_value_axis_by_kind() -> None:
    log = {"x": {"scale": "linear"}, "y": {"scale": "log"}}
    assert log_value_axis("violin", log) and log_value_axis("qq", log)
    assert not log_value_axis("histogram", log)  # its value axis is X
    assert log_value_axis("histogram", {"x": {"scale": "ln"}})
    assert log_value_axis("cdf", {"x": {"scale": "log2"}})
    assert log_value_axis("qq", {"x": {"scale": "log"}}, "data")
    assert not log_value_axis("box", log) and not log_value_axis("violin", None)


def test_violin_is_estimated_in_log_space() -> None:
    k = violin_kde(WITH_ZEROS, log=True, n_points=200)
    x = np.asarray(k["x"])
    assert x.min() > 0 and k["n"] == len(LOGNORMAL)  # the zeros and the negative are left out
    ref = violin_kde(np.log(LOGNORMAL), n_points=200)
    assert np.allclose(np.log(x), ref["x"]) and np.allclose(k["density"], ref["density"])
    # the density integrates to one over ln(value), and is NOT a linear-space kde of the values
    assert np.trapezoid(k["density"], np.log(x)) == pytest.approx(1.0, abs=0.02)
    linear = violin_kde(LOGNORMAL, n_points=200)
    assert not np.allclose(k["density"], linear["density"])


def test_histogram_bins_are_log_spaced() -> None:
    h = histogram(WITH_ZEROS, bins=8, log=True)
    edges = np.asarray(h["edges"])
    assert h["n"] == len(LOGNORMAL) and sum(h["counts"]) == len(LOGNORMAL)
    ratios = edges[1:] / edges[:-1]
    assert np.allclose(ratios, ratios[0])  # equal width on a log axis
    linear = histogram(LOGNORMAL, bins=8)
    assert not np.allclose(np.diff(linear["edges"]), np.diff(edges))
    multi = histogram_multi([WITH_ZEROS, LOGNORMAL[:20]], bins=6, log=True)
    e2 = np.asarray(multi["edges"])
    assert np.allclose(e2[1:] / e2[:-1], (e2[1:] / e2[:-1])[0])
    assert multi["series"][0]["n"] == len(LOGNORMAL)


def test_histogram_density_is_per_unit_of_the_value() -> None:
    h = histogram(LOGNORMAL, bins=10, density=True, log=True)
    area = float(np.sum(np.asarray(h["counts"]) * np.diff(h["edges"])))
    assert area == pytest.approx(1.0)


def test_fixed_bins_are_refused_on_a_log_axis() -> None:
    with pytest.raises(ValueError, match="log-spaced"):
        histogram_options([LOGNORMAL], fixed={"width": 1.0}, log=True)
    ok = histogram_options([WITH_ZEROS], bins=5, height="percent", log=True)
    assert ok["n"] == len(LOGNORMAL) and ok["edges"][0] > 0


def test_cdf_domain_stays_above_zero() -> None:
    lin = cdf_series([[0.5, 1.0, 40.0]])
    assert lin["domain"][0] < 0.5
    res = cdf_series([[0.0, 0.5, 1.0, 40.0, -2.0]], log=True, fit="lognorm")
    assert res["series"][0]["n"] == 3 and res["domain"][0] > 0
    assert min(res["series"][0]["fit"]["x"]) > 0
    assert res["series"][0]["x"] == [0.5, 1.0, 40.0]


def test_qq_is_the_lognormal_plot() -> None:
    res = qq_plot(WITH_ZEROS, log=True, band="order")
    ref = qq_plot(np.log(LOGNORMAL), band="order")
    assert res["log"] is True and res["n"] == len(LOGNORMAL)
    assert res["sample_quantiles"] == pytest.approx(np.sort(LOGNORMAL))
    assert res["slope"] == pytest.approx(ref["slope"])
    assert res["intercept"] == pytest.approx(ref["intercept"])
    assert res["band"]["lower"] == pytest.approx(np.exp(ref["band"]["lower"]))
    geo = qq_geometry(res)
    (t0, y0), (t1, y1) = geo["line"]
    assert y0 > 0 and y1 > 0  # always drawable, and straight on a log axis:
    assert (math.log(y1) - math.log(y0)) / (t1 - t0) == pytest.approx(res["slope"])
    swapped = qq_geometry(res, "data")
    assert swapped["line"][0] == [y0, t0]


def test_the_routes_take_log() -> None:
    body = {"data": WITH_ZEROS, "log": True}
    v = client.post("/api/statplots/violin", json=body).json()
    assert min(v["x"]) > 0
    h = client.post("/api/statplots/histogram", json={**body, "bins": 6}).json()
    assert h["edges"][0] > 0 and h["n"] == len(LOGNORMAL)
    multi = {"columns": [WITH_ZEROS], "log": True}
    hm = client.post("/api/statplots/histogram-multi", json=multi).json()
    assert hm["edges"][0] > 0
    q = client.post("/api/statplots/qq", json=body).json()
    assert q["log"] is True
    c = client.post("/api/statplots/cdf", json={"columns": [WITH_ZEROS], "log": True}).json()
    assert c["domain"][0] > 0
    refused = client.post("/api/statplots/histogram", json={**body, "fixed": {"width": 1.0}})
    assert refused.status_code == 422 and "log-spaced" in refused.text


# ── the export ───────────────────────────────────────────────────────────────


@pytest.fixture
def figures(monkeypatch: pytest.MonkeyPatch) -> list[Any]:
    import quantized.calc.figure_statplots as sp

    got: list[Any] = []
    real = sp.style_figure

    def spy(fig: Any, spec: Any) -> None:
        real(fig, spec)
        got.append(fig)

    monkeypatch.setattr(sp, "style_figure", spy)
    return got


def _post(kind: str, scale_on: str, data: Any, **extra: Any) -> None:
    axes = {"x": {"scale": "linear"}, "y": {"scale": "linear"}}
    axes[scale_on] = {"scale": "log"}
    body = {"kind": kind, "data": data, "fmt": "png", "dpi": 40, "stat_axes": axes, **extra}
    r = client.post(STAT, json=body)
    assert r.status_code == 200, r.text


def test_exported_violin_is_drawn_from_the_log_density(figures: list[Any]) -> None:
    _post("violin", "y", [WITH_ZEROS, LOGNORMAL[:40]], labels=["a", "b"])
    ax = figures[-1].axes[0]
    assert ax.get_yscale() == "log"
    bodies = [c for c in ax.collections if hasattr(c, "get_paths") and c.get_paths()]
    ys = np.concatenate([p.vertices[:, 1] for c in bodies for p in c.get_paths()])
    assert ys.min() > 0 and ys.min() == pytest.approx(min(LOGNORMAL), rel=1e-6)
    assert ys.max() >= max(LOGNORMAL) * 0.999


def test_exported_histogram_has_log_spaced_bars(figures: list[Any]) -> None:
    _post("histogram", "x", WITH_ZEROS, bins=8)
    ax = figures[-1].axes[0]
    assert ax.get_xscale() == "log"
    patches = [p for p in ax.patches]
    lefts = np.array([p.get_x() for p in patches])
    rights = lefts + np.array([p.get_width() for p in patches])
    assert lefts.min() > 0 and sum(p.get_height() for p in patches) == len(LOGNORMAL)
    assert np.allclose(rights / lefts, (rights / lefts)[0])


def test_exported_cdf_and_qq(figures: list[Any]) -> None:
    _post("cdf", "x", [WITH_ZEROS])
    ax = figures[-1].axes[0]
    assert ax.get_xscale() == "log"
    step = ax.lines[0].get_xdata()
    assert min(step) > 0
    _post("qq", "y", WITH_ZEROS)
    ax = figures[-1].axes[0]
    assert ax.get_yscale() == "log"
    line = [ln for ln in ax.lines if ln.get_gid() == "qq-line"][0]
    assert min(line.get_ydata()) > 0
    pts = [c for c in ax.collections if c.get_gid() == "qq-points"][0].get_offsets()
    assert sorted(float(y) for _x, y in pts) == pytest.approx(sorted(LOGNORMAL))


@pytest.fixture
def applied(monkeypatch: pytest.MonkeyPatch) -> list[Any]:
    """Every figure the page's axis settings reached (dist2 / dist3 renders have their own call)."""
    import quantized.calc.figure_stat_axes as sa

    got: list[Any] = []
    real = sa.apply_stat_axes

    def spy(fig: Any, spec: Any) -> None:
        real(fig, spec)
        got.append(fig)

    monkeypatch.setattr(sa, "apply_stat_axes", spy)
    return got


def _marginal(figures: list[Any], axes: dict[str, Any], kind: str) -> Any:
    x = [0.1 * i for i in range(30)]
    y = [(i * 7 % 11) / 3 for i in range(30)]
    body = {
        "kind": "marginal", "data": [x, y], "labels": ["f", "m"], "bins": 6, "fmt": "png",
        "dpi": 40,
        "marginal": {"kind": kind}, "stat_axes": axes,
    }
    assert client.post(STAT, json=body).status_code == 200
    return figures[-1]


@pytest.mark.parametrize("kind", ["histogram", "box"])
def test_marginal_takes_a_range_and_a_reversal_on_the_main_axes_only(
    applied: list[Any], kind: str
) -> None:
    axes = {"x": {"lim": [0.5, 2.0], "reversed": True}, "y": {"lim": [1.0, 3.0]}}
    fig = _marginal(applied, axes, kind)
    main = [a for a in fig.axes if not getattr(a, "_qz_strip", False)][0]
    assert main.get_xlim() == (2.0, 0.5) and main.get_ylim() == (1.0, 3.0)
    top, right = [a for a in fig.axes if getattr(a, "_qz_strip", False)]
    assert top.get_ylim() == (0.0, 1.0)  # the strips keep their own
    assert right.get_xlim() == (0.0, 1.0)


def test_lollipop_takes_a_range_and_a_reversal(applied: list[Any]) -> None:
    body = {
        "kind": "lollipop", "data": [[1.0, 2.0, 3.0], [4.0, 5.0, 9.0]], "labels": ["a", "b"],
        "fmt": "png", "dpi": 40, "dist3": {"type": "lollipop", "stat": "mean"},
        "stat_axes": {"y": {"lim": [0.0, 12.0], "reversed": True}},
    }
    assert client.post(STAT, json=body).status_code == 200
    assert applied[-1].axes[0].get_ylim() == (12.0, 0.0)
