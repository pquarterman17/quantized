"""The automatic axis titles of an all-histogram plot: ``figure_hist.hist_axis_titles`` against the
shared fixture ``tests/fixtures/wire/hist_titles.json`` (frontend half: ``lib/histTitles.test.ts``),
and through the real export route."""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app
from quantized.calc.figure_hist import hist_axis_titles

FX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "hist_titles.json").read_text("utf-8")
)


def _series(case: dict[str, Any]) -> tuple[list[Any], list[Any]]:
    series = [SimpleNamespace(label=s["label"], unit=s["unit"], axis=0) for s in case["series"]]
    styles = [
        None if s["hist"] is None else {"hist": {"norm": s["hist"]}} for s in case["series"]
    ]
    return series, styles


@pytest.mark.parametrize("case", FX["cases"], ids=lambda c: c["name"])
def test_titles_match_the_fixture(case: dict[str, Any]) -> None:
    series, styles = _series(case)
    x, y = hist_axis_titles(None, None, styles, series)
    assert (x, y) == (case["x"], case["y"])


def test_a_typed_title_wins_and_an_overlay_never_counts() -> None:
    series, styles = _series(FX["cases"][0])
    assert hist_axis_titles("My X", None, styles, series) == ("My X", "Count")
    assert hist_axis_titles(None, "My Y", styles, series) == ("v", "My Y")
    assert hist_axis_titles("A", "B", styles, series) == ("A", "B")
    with_fit = [*series, SimpleNamespace(label="fit", unit="", axis=0)]
    assert hist_axis_titles(None, None, [*styles, None], with_fit, [False, True]) == ("v", "Count")


def test_the_export_route_titles_a_histogram_plot_and_leaves_a_line_plot_alone() -> None:
    client = TestClient(create_app())
    rng = np.random.default_rng(1)
    v = np.round(rng.gamma(3.0, 2.0, 60), 3)
    ds = {
        "time": list(range(60)), "values": [[float(x)] for x in v], "labels": ["v"], "units": ["m"],
        "metadata": {},
    }
    hist = {
        "begin": 0.0, "end": 20.0, "width": 2.0, "closed": "left", "lastBin": "full",
        "norm": "count",
    }
    base = {"dataset": ds, "y_keys": [0], "fmt": "svg"}
    got = client.post("/api/export/figure", json={**base, "series_styles": [{"hist": hist}]})
    assert got.status_code == 200, got.text
    svg = got.text
    assert "Count" in svg and "v (m)" in svg
    typed = client.post(
        "/api/export/figure",
        json={**base, "series_styles": [{"hist": hist}], "y_label": "Events"},
    )
    assert "Events" in typed.text
    assert "Count" not in typed.text
    plain = client.post("/api/export/figure", json=base)
    assert "Count" not in plain.text
