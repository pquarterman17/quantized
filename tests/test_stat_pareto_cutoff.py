"""The Pareto cut-off reference (F-195, F-197): Origin's dashed reference, drawn at a chosen
cumulative percent from the right axis to the cumulative line and down to the category axis.

The crossing is checked against pandas (the first category whose cumulative percent reaches the
cut-off) and against ``np.interp`` on the drawn polyline (the x where the line first reaches it);
the screen half is ``frontend/src/components/Stage/statParetoCutoff.test.ts`` on the same fixture.
"""

from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.statplots_pareto import cutoff_crossing, pareto_geometry, pareto_series

FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_pareto_cutoff.json").read_text(
        encoding="utf-8"
    )
)["cases"]
client = TestClient(app)


def _close(a: Any, b: Any) -> None:
    if isinstance(a, dict):
        assert a.keys() == b.keys()
        for k in a:
            _close(a[k], b[k])
    elif isinstance(a, (list, tuple)):
        assert len(a) == len(b)
        for x, y in zip(a, b, strict=True):
            _close(x, y)
    elif isinstance(a, float) or isinstance(b, float):
        assert a == pytest.approx(b, abs=1e-9)
    else:
        assert a == b


def _pandas_cumulative(labels: list[str]) -> pd.Series:
    counts = pd.Series(labels).value_counts(sort=True)  # descending
    return counts.cumsum() / counts.sum() * 100.0


@pytest.mark.parametrize("percent", [1.0, 25.0, 43.0, 50.0, 71.5, 80.0, 90.0, 99.0, 99.999])
def test_the_crossing_is_the_first_category_reaching_the_cutoff(percent: float) -> None:
    labels = ["a"] * 42 + ["b"] * 27 + ["c"] * 15 + ["d"] * 9 + ["e"] * 4
    cum = _pandas_cumulative(labels)
    res = pareto_series(labels)
    k, x = cutoff_crossing(res["cumulative"], percent)
    assert k == int((cum >= percent).to_numpy().argmax())  # pandas' first category at or past it
    xs, ys = zip(*pareto_geometry(res)["line"], strict=True)
    assert x == pytest.approx(float(np.interp(percent, ys, xs)), abs=1e-12)  # on the drawn line
    # and on the segment that ends at category k
    assert (k - 0.5 if k else -0.5) <= x <= k + 0.5


def test_the_specimens_reference_lands_between_beta_and_gamma() -> None:
    """Origin's picture (specimen.png): the 80 % line meets the cumulative line between the beta
    and gamma markers, at (2.073, 80) in the mode's coordinates."""
    labels = ["alpha"] * 42 + ["beta"] * 27 + ["gamma"] * 15 + ["delta"] * 9 + ["eps"] * 4
    geo = pareto_geometry(pareto_series(labels), cutoff=80.0)
    ref = geo["cutoff"]
    assert ref["k"] == 2  # gamma, the first category at 86.6 %
    assert ref["x"] == pytest.approx(1.5 + (80 - 6900 / 97) / (8400 / 97 - 6900 / 97), abs=1e-12)
    assert ref["horizontal"] == [[ref["x"], 80.0], [4.5, 80.0]]  # to the right axis
    assert ref["vertical"] == [[ref["x"], 80.0], [ref["x"], 0.0]]  # to the category axis


def test_a_cutoff_reached_exactly_sits_on_the_marker() -> None:
    res = pareto_series(["a", "b", "c"], [5.0, 3.0, 2.0])  # 50, 80, 100
    assert cutoff_crossing(res["cumulative"], 80.0) == (1, pytest.approx(1.5))


def test_no_cutoff_adds_nothing() -> None:
    res = pareto_series(["a", "b"], [2.0, 1.0])
    assert "cutoff" not in pareto_geometry(res)


@pytest.mark.parametrize("bad", [0.0, 100.0, -5.0, 120.0, float("nan"), float("inf")])
def test_a_cutoff_outside_zero_to_one_hundred_is_refused(bad: float) -> None:
    res = pareto_series(["a", "b"], [2.0, 1.0])
    with pytest.raises(ValueError, match="above 0 and below 100"):
        pareto_geometry(res, cutoff=bad)


@pytest.mark.parametrize("case", sorted(FIX))
def test_fixture_geometry(case: str) -> None:
    req = FIX[case]["request"]
    res = pareto_series(req["labels"], req["data"] or None)
    _close(res, FIX[case]["response"])
    _close(
        pareto_geometry(res, req["dist3"]["table"], None, req["dist3"]["cutoff"]),
        FIX[case]["geometry"],
    )


def _gids(text: str) -> set[str]:
    return {e.get("id") or "" for e in ET.fromstring(text).iter()}


@pytest.mark.parametrize("case", sorted(FIX))
def test_export_route_draws_the_reference_and_the_titles(case: str) -> None:
    req = FIX[case]["request"]
    r = client.post("/api/export/statplot-figure", json=req)
    assert r.status_code == 200, r.text
    assert {"pareto-cutoff-horizontal", "pareto-cutoff-vertical"} <= _gids(r.text)
    texts = [t.text for t in ET.fromstring(r.text).iter() if t.text]
    assert req["dist3"].get("right_label", "Cumulative %") in texts
    assert req["title"] in texts  # the plot's own title, already carried by the route


def test_export_without_a_cutoff_draws_none() -> None:
    req = json.loads(json.dumps(FIX["specimen_80"]["request"]))
    del req["dist3"]["cutoff"]
    r = client.post("/api/export/statplot-figure", json=req)
    assert r.status_code == 200, r.text
    assert not {g for g in _gids(r.text) if g.startswith("pareto-cutoff")}


@pytest.mark.parametrize("bad", [0, 100, -1, 150])
def test_the_route_refuses_a_cutoff_outside_the_open_interval(bad: float) -> None:
    req = json.loads(json.dumps(FIX["specimen_80"]["request"]))
    req["dist3"]["cutoff"] = bad
    assert client.post("/api/export/statplot-figure", json=req).status_code == 422
