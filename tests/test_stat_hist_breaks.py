"""The Y-axis break of a split (several-series) histogram (item 51, stat-brk2).

A histogram's Y axis counts, so an elided stretch of counts is a break once there is more than one
series. The data is the ``stackByGroup`` histogram of ``stat_dist3_variants.json`` (22 values in
three lots on the shared edges 0.5 to 6.5): per bin the counts are [1, 3, 3, 1, 0, 0],
[0, 1, 1, 3, 1, 3] and [2, 2, 0, 0, 0, 1]. Counted by hand, the bar tops strictly inside the break:

* overlaid, break 0.5 to 2.5: the counts 1, 1 / 1, 1, 1 / 1 and 2, 2 are inside (8); the tallest
  top is 3, so the domain is 0 to 3 * 1.08.
* stacked (running totals 1, 3, 3, 1, 0, 0 / 1, 4, 4, 4, 1, 3 / 3, 6, 4, 4, 1, 4), break 2 to 3.5:
  the tops 3, 3 / 3 / 3 are inside (4); the domain is 0 to 6 * 1.08.
* 100 % stacked, break 20 to 60: the first lot's tops 33.3, 50 and 25 and the second lot's 33.3
  are inside (4); the domain is 0 to 105.

The matplotlib figure is read back through ``ax.transData``; the position oracle is written out
from the definition (the kept coordinate plus the gap), not taken from ``calc.axis_breaks``. The
canvas half is ``Stage/statHistBreaks.test.ts``.
"""

from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

from quantized.app import app
from quantized.calc.figure_hist_multi import draw_histogram_multi
from quantized.calc.statplots import histogram_multi
from quantized.calc.statplots_breaks import breaks_apply
from quantized.calc.statplots_hist_breaks import hist_cut_note, hist_tops, hist_value_domain

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "stat_hist_breaks.json"
CASES: dict[str, Any] = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]
NAMES = list(CASES)
URL = "/api/export/statplot-figure"
TOPS = {  # by hand, series by series, bin by bin
    "histOverlay": [1, 3, 3, 1, 0, 0, 0, 1, 1, 3, 1, 3, 2, 2, 0, 0, 0, 1],
    "histStack": [1, 3, 3, 1, 0, 0, 1, 4, 4, 4, 1, 3, 3, 6, 4, 4, 1, 4],
    "histPercent": [100 / 3, 50, 75, 25, 0, 0, 100 / 3, 200 / 3, 100, 100, 100, 75]
    + [100, 100, 100, 100, 100, 100],
}


def _fraction(v: float, breaks: list[list[float]], gap: float, d0: float, d1: float) -> float:
    def pos(x: float) -> float:
        out = x
        for lo, hi in breaks:
            out -= min(max(x - lo, 0.0), hi - lo)
            out += gap * min(max((x - lo) / (hi - lo), 0.0), 1.0)
        return out

    return (pos(v) - pos(d0)) / (pos(d1) - pos(d0))


def _result(name: str) -> dict[str, Any]:
    req = CASES[name]["request"]
    return histogram_multi([np.asarray(g, dtype=float) for g in req["data"]], bins=req["bins"])


def _opts(name: str) -> dict[str, Any]:
    return CASES[name]["request"]["dist3"]


def _drawn(name: str) -> tuple[Any, str | None]:
    req = CASES[name]["request"]
    fig = Figure(figsize=(6, 4))
    FigureCanvasAgg(fig)
    ax = fig.subplots()
    draw_histogram_multi(ax, req["data"], req["labels"], req["bins"], None, opts=_opts(name))
    fig.canvas.draw()
    return ax, hist_cut_note(req["data"], req["bins"], _opts(name))


@pytest.mark.parametrize("name", NAMES)
def test_the_tops_domain_and_count_are_what_the_data_says(name: str) -> None:
    case = CASES[name]
    opts = _opts(name)
    percent = bool(opts.get("percent"))
    tops = hist_tops(_result(name), bool(opts["stack"]), percent)
    np.testing.assert_allclose(tops, TOPS[name], rtol=0, atol=1e-9)
    np.testing.assert_allclose(case["tops"], TOPS[name], rtol=0, atol=1e-9)
    assert hist_value_domain(tops, percent) == pytest.approx(case["domain"])
    (lo, hi), = opts["breaks"]
    assert sum(lo < t < hi for t in TOPS[name]) == case["count"]
    assert hist_cut_note(case["request"]["data"], case["request"]["bins"], opts) == case["note"]


@pytest.mark.parametrize("name", NAMES)
def test_export_draws_the_bars_at_the_definition_fractions(name: str) -> None:
    case = CASES[name]
    ax, _note = _drawn(name)
    d0, d1 = case["domain"]
    assert list(ax.get_ylim()) == pytest.approx([d0, d1])  # the plot's own domain is kept
    breaks = _opts(name)["breaks"]
    kept = (d1 - d0) - sum(hi - lo for lo, hi in breaks)
    gap = 0.04 * kept
    box = ax.get_window_extent()
    k = 0
    for i in range(len(case["request"]["data"])):
        bars = [p for p in ax.patches if p.get_gid() == f"hist-bar-{i}"]
        assert len(bars) == len(TOPS[name]) // len(case["request"]["data"])
        for p in bars:
            top = p.get_y() + p.get_height()  # the data-space top of the bar
            y = ax.transData.transform((0.0, top))[1]
            want = _fraction(TOPS[name][k], breaks, gap, d0, d1)
            assert (y - box.y0) / box.height == pytest.approx(want, abs=1e-9)
            k += 1
    ticks = [float(t) for t in ax.yaxis.get_majorticklocs() if d0 - 1e-9 <= t <= d1 + 1e-9]
    assert not any(lo <= t <= hi for t in ticks for lo, hi in breaks)
    assert len([ln for ln in ax.lines if ln.get_label() == "_axis_break"]) == len(breaks)


@pytest.mark.parametrize("name", NAMES)
def test_export_route_carries_the_cut_note(name: str) -> None:
    case = CASES[name]
    r = client.post(URL, json=case["request"])
    assert r.status_code == 200, r.text
    texts = ["".join(t.itertext()) for t in ET.fromstring(r.text).iter() if t.tag.endswith("text")]
    assert case["note"] in texts
    plain = {k: v for k, v in case["request"]["dist3"].items() if k != "breaks"}
    r2 = client.post(URL, json={**case["request"], "dist3": plain})
    assert r2.status_code == 200 and "elided stretch" not in r2.text


def test_the_refusal_is_one_predicate_for_the_canvas_and_the_export() -> None:
    assert breaks_apply("histogram", {"series": 2}) and breaks_apply("histogram", {"series": 3})
    # a lone histogram breaks its count axis unless a fit makes the axis a density (stat-plots3)
    assert breaks_apply("histogram", {"series": 1}) and not breaks_apply("histogram", {})
    assert not breaks_apply("histogram", {"series": 1, "fit": "norm"})
    assert breaks_apply("histogram", {"series": 2, "fit": "norm"})
    case = CASES["histOverlay"]["request"]
    lone = {**case, "data": case["data"][:1], "labels": case["labels"][:1], "fit": "norm"}
    r = client.post(URL, json=lone)
    assert r.status_code == 422 and "count axis" in r.text
    flat = {**case, "data": case["data"][0], "fit": "norm"}  # one flat sample with a fit
    assert client.post(URL, json=flat).status_code == 422
    assert client.post(URL, json={**flat, "fit": None}).status_code == 200  # no fit: it breaks
    facet = {"label": "a", "data": case["data"], "labels": case["labels"], "dist3": case["dist3"]}
    body = {**case, "facets": [facet]}
    body.pop("dist3")
    assert client.post(URL, json=body).status_code == 422  # a facet grid draws each panel alone


@pytest.mark.parametrize("breaks", [[[1.0, 5.0], [4.0, 9.0]], [[5.0, 1.0]], [[1.0, "nan"]]])
def test_the_request_validator_refuses_bad_breaks(breaks: Any) -> None:
    req = CASES["histOverlay"]["request"]
    body = {**req, "dist3": {**req["dist3"], "breaks": breaks}}
    assert client.post(URL, json=body).status_code == 422


def test_a_plain_split_histogram_is_untouched() -> None:
    req = CASES["histOverlay"]["request"]
    fig = Figure()
    FigureCanvasAgg(fig)
    ax = fig.subplots()
    draw_histogram_multi(ax, req["data"], req["labels"], req["bins"], None, opts={"stack": False})
    assert ax.get_yscale() == "linear"
