"""Stat Stage Pareto chart: the numbers against pandas, the geometry, the wire fixture and the
export route. Frontend half of the fixture: Stage/statParetoParity.test.ts."""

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
from quantized.calc.statplots_pareto import (
    BAR_WIDTH,
    PARETO_MAX_CATEGORIES,
    cell_text,
    pareto_geometry,
    pareto_series,
)

client = TestClient(app)
FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_pareto.json").read_text(encoding="utf-8")
)["cases"]


def _close(a: Any, b: Any) -> None:
    if isinstance(b, dict):
        assert a.keys() == b.keys()
        for k in b:
            _close(a[k], b[k])
    elif isinstance(b, list):
        assert len(a) == len(b)
        for x, y in zip(a, b, strict=True):
            _close(x, y)
    elif isinstance(b, float):
        np.testing.assert_allclose(a, b, rtol=1e-12, atol=1e-12)
    else:
        assert a == b


@pytest.mark.parametrize("case", ["sum", "count"])
def test_series_matches_pandas(case: str) -> None:
    req = FIX[case]["request"]
    df = pd.DataFrame({"c": req["labels"], "v": req["data"] or 1.0})
    # pandas: value_counts for rows, groupby-sum for values; first-seen order breaks ties
    s = df.groupby("c", sort=False)["v"].sum().sort_values(ascending=False, kind="stable")
    res = pareto_series(req["labels"], req["data"] or None)
    assert res["labels"] == list(s.index)
    np.testing.assert_allclose(res["values"], s.to_numpy())
    np.testing.assert_allclose(res["percent"], (100 * s / s.sum()).to_numpy())
    np.testing.assert_allclose(res["cumulative"], (100 * s.cumsum() / s.sum()).to_numpy())
    assert res["kind"] == case
    assert res["cumulative"][-1] == pytest.approx(100.0)


def test_counts_equal_value_counts() -> None:
    labels = list("aabacccdbbbb")
    res = pareto_series(labels)
    vc = pd.Series(labels).value_counts()
    assert dict(zip(res["labels"], res["values"], strict=True)) == {
        k: float(v) for k, v in vc.items()
    }


def test_the_origin_specimen_numbers() -> None:
    # the ParetoRaw specimen: counts 42/27/15/9/4 -> 43.3, 27.84, 15.46, 9.28, 4.12 / 71.13 ...
    labels = ["alpha"] * 42 + ["beta"] * 27 + ["gamma"] * 15 + ["delta"] * 9 + ["eps"] * 4
    res = pareto_series(labels)
    geo = pareto_geometry(res, table=True)
    assert geo["table"]["cells"] == [
        ["42", "27", "15", "9", "4"],
        ["43.3", "27.84", "15.46", "9.28", "4.12"],
        ["43.3", "71.13", "86.6", "95.88", "100"],
    ]
    assert geo["y_domain"] == [0.0, 97.0]  # the left axis ends at the total, as Origin's 0..97


def test_table_first_row_names_the_summed_column() -> None:
    """C1: a summed table's first row is the value column's name (Origin's "Count" column stays
    "Count" when summed); a counted one says "Count"; no name says "Sum"."""
    res = pareto_series(["a", "a", "b"], [2.0, 3.0, 1.0])
    rows = lambda **kw: pareto_geometry(res, True, **kw)["table"]["rows"]  # noqa: E731
    assert rows(value_label="Score") == ["Score", "Percent", "Cum %"]
    assert rows() == ["Sum", "Percent", "Cum %"]
    assert pareto_geometry(pareto_series(["a"]), True, "Score")["table"]["rows"][0] == "Count"


def test_export_table_row_carries_the_value_column_name() -> None:
    req = FIX["sum"]["request"]
    r = client.post("/api/export/statplot-figure", json=req)
    assert r.status_code == 200, r.text
    texts = [t.text for t in ET.fromstring(r.text).iter() if t.text]
    # the Y axis title and the table's first row, as the screen draws it
    assert texts.count("value") == 2 and "Sum" not in texts


def test_geometry_layout() -> None:
    geo = pareto_geometry(pareto_series(["a", "a", "b"]))
    assert geo["x_domain"] == [-0.5, 1.5]
    assert geo["bars"][0] == [-BAR_WIDTH / 2, BAR_WIDTH / 2, 0.0, 2.0]
    # starts at 0 on the left edge; category k's running percent sits on its bar's right edge
    assert geo["line"][0] == [-0.5, 0.0]
    assert geo["line"][1][0] == 0.5 and geo["line"][2] == pytest.approx([1.5, 100.0])
    assert "table" not in geo


def test_cell_text() -> None:
    assert [cell_text(x) for x in (43.30, 100.0, 9.278, 0.0, 12345.678)] == [
        "43.3", "100", "9.28", "0", "12345.68"
    ]


def test_refusals() -> None:
    with pytest.raises(ValueError, match="non-negative"):
        pareto_series(["a", "b"], [1.0, -1.0])
    with pytest.raises(ValueError, match="sum to zero"):
        pareto_series(["a"], [0.0])
    with pytest.raises(ValueError, match="same length"):
        pareto_series(["a", "b"], [1.0])
    with pytest.raises(ValueError, match="exceed the Pareto limit"):
        pareto_series([str(i) for i in range(PARETO_MAX_CATEGORIES + 1)])
    # a non-finite value is skipped, not counted
    assert pareto_series(["a", "b"], [1.0, float("nan")])["labels"] == ["a"]


@pytest.mark.parametrize("case", ["sum", "count"])
def test_fixture_response_and_geometry(case: str) -> None:
    req = FIX[case]["request"]
    res = pareto_series(req["labels"], req["data"] or None)
    _close(res, FIX[case]["response"])
    _close(
        pareto_geometry(res, req["dist3"]["table"], req["dist3"].get("value_label")),
        FIX[case]["geometry"],
    )


def _ids(text: str) -> set[str]:
    return {e.get("id") or "" for e in ET.fromstring(text).iter()}


@pytest.mark.parametrize("case", ["sum", "count"])
def test_export_route_draws_the_geometry(case: str) -> None:
    req = FIX[case]["request"]
    r = client.post("/api/export/statplot-figure", json=req)
    assert r.status_code == 200, r.text
    ids = _ids(r.text)
    n = len(FIX[case]["geometry"]["bars"])
    assert {f"pareto-bar-{k}" for k in range(n)} <= ids and "pareto-line" in ids
    assert ("pareto-table" in ids) is req["dist3"]["table"]
    assert "Cumulative %" in [t.text for t in ET.fromstring(r.text).iter() if t.text]


def test_export_refusals() -> None:
    req = FIX["sum"]["request"]
    post = lambda b: client.post("/api/export/statplot-figure", json=b).status_code  # noqa: E731
    assert post({**req, "kind": "lollipop"}) == 422  # options of another plot
    assert post({**req, "data": req["data"][:-1]}) == 422  # one value per row
    assert post({**req, "labels": None}) == 422
    neg = [-1.0, *req["data"][1:]]
    assert post({**req, "data": neg}) == 422


def _refusal(colour: str) -> str:
    req = FIX["sum"]["request"]
    body = {**req, "dist3": {**req["dist3"], "bar_color": colour}}
    r = client.post("/api/export/statplot-figure", json=body)
    assert r.status_code == 422, r.text
    return r.text


def test_colour_refusal_says_what_the_value_is() -> None:
    """C2: a string that is not a colour says so; the oklch note is only for a CSS function."""
    plain = _refusal("red-ish")
    assert "bar_color" in plain and "is not a colour" in plain and "oklch" not in plain
    css = _refusal("oklch(0.7 0.1 200)")
    assert "bar_color" in css and "CSS function like oklch(...)" in css
    assert "is not a colour" not in css
