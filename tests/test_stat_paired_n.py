"""Paired before-after of three or more columns (Origin's Before-After of N columns).

One polyline per subject through every column at x = 0..N-1, a per-column mean +- CI, and the
two-column plot untouched. The frontend painter is pinned to the same wire fixture
(``Stage/statPairedN.parity.test.ts``): ``tests/fixtures/wire/stat_paired_n.json``.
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
from scipy import stats as sps

from quantized.app import app
from quantized.calc.figure_dist3 import draw_paired
from quantized.calc.statplots_paired import paired_geometry, paired_series

client = TestClient(app)
WIRE = Path(__file__).parent / "fixtures" / "wire"
FX: dict[str, Any] = json.loads((WIRE / "stat_paired_n.json").read_text(encoding="utf-8"))
TWO: dict[str, Any] = json.loads((WIRE / "stat_paired.json").read_text(encoding="utf-8"))


def _same(got: Any, want: Any) -> bool:
    """Equal as the wire fixture, floats to 1e-12 (platform libm rounds the last digit)."""
    if isinstance(want, dict):
        return (
            isinstance(got, dict)
            and got.keys() == want.keys()
            and all(_same(got[k], want[k]) for k in want)
        )
    if isinstance(want, list):
        return (
            isinstance(got, list)
            and len(got) == len(want)
            and all(_same(g, w) for g, w in zip(got, want, strict=True))
        )
    if isinstance(want, float) and isinstance(got, (int, float)):
        return bool(got == pytest.approx(want, rel=1e-12, abs=1e-15))
    return bool(got == want)


def _ax() -> Any:
    fig = Figure()
    FigureCanvasAgg(fig)
    return fig.add_subplot()


def test_rows_need_every_column_and_each_column_gets_its_ci() -> None:
    nan = float("nan")
    cols = [[1.0, 2.0, 3.0, nan], [2.0, 3.0, 5.0, 1.0], [3.0, 2.0, 4.0, 1.0]]
    r = paired_series(*cols)
    assert r["n"] == 3 and r["columns"] == [c[:3] for c in cols]
    assert r["before"] == cols[0][:3] and r["after"] == cols[2][:3]
    t = sps.t.ppf(0.975, 2)
    for side, c in zip(r["sides"], cols, strict=True):
        v = np.asarray(c[:3])
        assert side["mean"] == pytest.approx(v.mean())
        assert side["hi"] - side["mean"] == pytest.approx(t * v.std(ddof=1) / np.sqrt(3))


def test_geometry_is_one_polyline_through_every_column() -> None:
    r = paired_series([1.0, 3.0, 2.0], [2.0, 2.0, 5.0], [0.0, 4.0, 3.0], [9.0, 9.5, 8.0])
    geo = paired_geometry(r, ci=True)
    assert geo["x_domain"] == [-0.5, 3.5]
    assert geo["lines"][1] == [[0.0, 3.0], [1.0, 2.0], [2.0, 4.0], [3.0, 9.5]]
    assert [[p[0] for p in pts] for pts in geo["points"]] == [[float(k)] * 3 for k in range(4)]
    assert [m["x"] for m in geo["means"]] == [0.0, 1.0, 2.0, 3.0]
    assert geo["after"] == [[3.0, v] for v in (9.0, 9.5, 8.0)]
    ys = [p[1] for pts in geo["points"] for p in pts]
    ys += [v for m in geo["means"] for v in (m["lo"], m["hi"])]
    assert geo["y_domain"][0] < min(ys) and geo["y_domain"][1] > max(ys)


def test_direction_is_the_last_column_against_the_first() -> None:
    r = paired_series([1.0, 3.0, 2.0], [9.0, 0.0, 2.0], [2.0, 1.0, 2.0])
    geo = paired_geometry(r, ci=False, direction=True)
    assert geo["directions"] == ["up", "down", "same"]
    labels = [row["label"] for row in geo["legend"]]
    assert labels == ["increase (1)", "decrease (1)", "no change (1)"]


def test_two_columns_are_what_they_were() -> None:
    r = paired_series(*TWO["request"]["data"])
    assert "columns" not in r and set(r) == {"n", "before", "after", "sides"}
    geo = paired_geometry(r, True)
    assert "points" not in geo and geo["x_domain"] == [-0.5, 1.5]
    assert _same(json.loads(json.dumps(geo)), TWO["geometry"])


def test_refusals() -> None:
    with pytest.raises(ValueError, match="same number of rows"):
        paired_series([1.0, 2.0], [1.0, 2.0], [1.0])
    with pytest.raises(ValueError, match="every value finite"):
        paired_series([1.0, float("nan")], [1.0, 2.0], [3.0, 4.0])


def test_the_fixture_is_this_geometry() -> None:
    r = paired_series(*FX["request"]["data"])
    assert _same(json.loads(json.dumps(r)), FX["response"])
    assert _same(json.loads(json.dumps(paired_geometry(r, True))), FX["geometry"])


def test_export_draws_the_fixture_geometry() -> None:
    req, geo = FX["request"], FX["geometry"]
    ax = _ax()
    draw_paired(ax, req["data"], req["labels"], ci=True)
    lines = next(c for c in ax.collections if c.get_gid() == "paired-lines")
    segs = lines.get_segments()
    assert len(segs) == len(geo["lines"]) and all(len(s) == 4 for s in segs)
    np.testing.assert_allclose(np.asarray(segs), geo["lines"], rtol=0, atol=1e-9)
    for k, pts in enumerate(geo["points"]):
        got = next(c for c in ax.collections if c.get_gid() == f"paired-col-{k}")
        np.testing.assert_allclose(np.asarray(got.get_offsets()), pts, rtol=0, atol=1e-9)
    assert list(ax.get_xlim()) == pytest.approx(geo["x_domain"])
    assert list(ax.get_ylim()) == pytest.approx(geo["y_domain"])
    assert [t.get_text() for t in ax.get_xticklabels()] == req["labels"]
    assert {ln.get_gid() for ln in ax.lines if (ln.get_gid() or "").startswith("paired-mean-")} == {
        f"paired-mean-{k}" for k in range(4)
    }


def test_unlabelled_columns_are_numbered_and_one_column_is_refused() -> None:
    ax = _ax()
    draw_paired(ax, FX["request"]["data"], None)
    assert [t.get_text() for t in ax.get_xticklabels()] == ["1", "2", "3", "4"]
    with pytest.raises(ValueError, match="two columns"):
        draw_paired(_ax(), FX["request"]["data"][:1], None)


def test_the_export_route_draws_four_columns() -> None:
    r = client.post("/api/export/statplot-figure", json=FX["request"])
    assert r.status_code == 200, r.text
    ids = {e.get("id") or "" for e in ET.fromstring(r.text).iter()}
    assert {"paired-lines", "paired-col-0", "paired-col-3", "paired-mean-3"} <= ids
    assert "paired-before" not in ids
