"""The Stat Pareto's opt-in layout of Origin's older ParetoBin page (F-920): the sheet's category
order kept, the cumulative line on the bar centres, the right axis top.

Calc, export route and the wire fixture ``stat_pareto_bin.json`` (its screen half is
``Stage/statParetoBin.test.ts``). The fixture is the MCM ``Graph2A`` bins (33 24 12 9 6 5 3 then
"Other" 8, read back from Origin: bars in the sheet's order, the line on x = 1..n); it holds what
THIS module computes and ``test_fixture_is_current`` fails when it drifts.
"""

from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.statplots_pareto import cutoff_crossing, pareto_geometry, pareto_series

PATH = Path(__file__).parent / "fixtures" / "wire" / "stat_pareto_bin.json"
LABELS = ["Shelf", "Additives", "Safety", "Package", "Bacteria", "Pesticide", "Raw", "Other"]
COUNTS = [33.0, 24.0, 12.0, 9.0, 6.0, 5.0, 3.0, 8.0]
client = TestClient(app)


def _request(**dist3: Any) -> dict[str, Any]:
    return {
        "kind": "pareto", "data": COUNTS, "labels": LABELS, "fmt": "svg", "x_label": "A",
        "y_label": "Count", "filename": "pareto_A",
        "dist3": {"type": "pareto", "count": False, "table": False, "value_label": "Count",
                  "bar_color": "#4e79a7", "line_color": "#f28e2b", **dist3},
    }


def _case(cutoff: float | None) -> dict[str, Any]:
    res = pareto_series(LABELS, COUNTS, keep_order=True)
    extra: dict[str, Any] = {"keep_order": True, "centred": True, "right_max": 110.0}
    if cutoff is not None:
        extra["cutoff"] = cutoff
    return {
        "request": _request(**extra), "response": res,
        "geometry": pareto_geometry(res, False, "Count", cutoff, True, 110.0),
    }


def test_fixture_is_current() -> None:
    want = {"_comment": "Stat Pareto ParetoBin layout wire fixture. Python half: "
            "tests/test_stat_pareto_bin.py; frontend half: Stage/statParetoBin.test.ts.",
            "cases": {"mcm_like": _case(None), "mcm_like_cutoff": _case(80.0)}}
    assert json.loads(PATH.read_text(encoding="utf-8")) == json.loads(json.dumps(want))


def test_keep_order_keeps_the_sheet_and_the_sort_would_move_other() -> None:
    kept = pareto_series(LABELS, COUNTS, keep_order=True)
    assert kept["labels"] == LABELS
    assert kept["values"] == COUNTS
    assert pareto_series(LABELS, COUNTS)["labels"][-3:] != LABELS[-3:]  # the default sorts
    np.testing.assert_allclose(kept["cumulative"], 100 * np.cumsum(COUNTS) / sum(COUNTS))
    assert kept["cumulative"][-1] == pytest.approx(100.0)


def test_keep_order_sums_repeated_categories_where_they_first_appear() -> None:
    res = pareto_series(["b", "a", "b", "c"], [1.0, 5.0, 2.0, 1.0], keep_order=True)
    assert res["labels"] == ["b", "a", "c"]
    assert res["values"] == [3.0, 5.0, 1.0]


def test_centred_line_starts_at_the_first_bar_on_the_bar_centres() -> None:
    res = pareto_series(LABELS, COUNTS, keep_order=True)
    geo = pareto_geometry(res, centred=True)
    assert geo["line"] == [[float(k), c] for k, c in enumerate(res["cumulative"])]
    # Origin's read-back of the MCM page: (1, 33), (2, 57) .. on bars 1..n (here 0-based)
    assert geo["line"][0] == [0.0, pytest.approx(33.0)]
    assert geo["line"][1] == [1.0, pytest.approx(57.0)]
    assert all(b[0] < p[0] < b[1] for b, p in zip(geo["bars"], geo["line"], strict=True))


def test_right_axis_top_only_moves_the_right_domain() -> None:
    res = pareto_series(LABELS, COUNTS)
    plain, tall = pareto_geometry(res), pareto_geometry(res, right_max=110.0)
    assert plain["y2_domain"] == [0.0, 100.0]
    assert tall["y2_domain"] == [0.0, 110.0]
    assert {k: v for k, v in tall.items() if k != "y2_domain"} == {
        k: v for k, v in plain.items() if k != "y2_domain"
    }


def test_defaults_are_the_plain_pareto() -> None:
    res = pareto_series(LABELS, COUNTS)
    assert pareto_geometry(res) == pareto_geometry(res, False, None, None, False, 100.0)
    assert pareto_geometry(res)["line"][0] == [-0.5, 0.0]
    assert [v for v in res["values"]] == sorted(res["values"], reverse=True)


@pytest.mark.parametrize("percent", [10.0, 33.0, 40.0, 69.0, 80.0, 99.0])
def test_centred_cutoff_is_where_the_drawn_line_first_reaches_it(percent: float) -> None:
    res = pareto_series(LABELS, COUNTS, keep_order=True)
    k, x = cutoff_crossing(res["cumulative"], percent, centred=True)
    xs, ys = zip(*pareto_geometry(res, centred=True)["line"], strict=True)
    if percent <= ys[0]:
        assert (k, x) == (0, 0.0)  # the line starts above it: the reference starts at the first bar
    else:
        assert x == pytest.approx(float(np.interp(percent, ys, xs)), abs=1e-12)
        assert k - 1 <= x <= k


def _gids(text: str) -> set[str]:
    return {e.get("id") or "" for e in ET.fromstring(text).iter()}


def _line_points(text: str) -> list[tuple[float, float]]:
    root = ET.fromstring(text)
    ns = {"s": "http://www.w3.org/2000/svg"}
    for g in root.iter("{http://www.w3.org/2000/svg}g"):
        if g.get("id") == "pareto-line":
            path = g.find("s:path", ns)
            assert path is not None
            d = (path.get("d") or "").replace("M", " ").replace("L", " ").split()
            return [(float(d[i]), float(d[i + 1])) for i in range(0, len(d) - 1, 2)]
    raise AssertionError("no pareto-line")


def test_export_draws_the_layout() -> None:
    plain = client.post("/api/export/statplot-figure", json=_request())
    tall = client.post(
        "/api/export/statplot-figure",
        json=_request(keep_order=True, centred=True, right_max=110.0),
    )
    assert plain.status_code == tall.status_code == 200, tall.text
    # a line with 8 vertices (the centres) instead of 9 (the leading 0 at the left edge)
    assert len(_line_points(plain.text)) == len(COUNTS) + 1
    assert len(_line_points(tall.text)) == len(COUNTS)
    assert {f"pareto-bar-{k}" for k in range(8)} <= _gids(tall.text)


def test_export_bars_follow_the_sheet_order() -> None:
    plain = client.post("/api/export/statplot-figure", json=_request())
    kept = client.post("/api/export/statplot-figure", json=_request(keep_order=True))
    assert plain.status_code == kept.status_code == 200
    assert plain.text != kept.text  # "Other" sits last in one, third from the end in the other


@pytest.mark.parametrize("bad", [99.0, 1001.0, 0.0, -5.0])
def test_the_route_refuses_a_right_axis_top_outside_100_to_1000(bad: float) -> None:
    r = client.post("/api/export/statplot-figure", json=_request(right_max=bad))
    assert r.status_code == 422


def test_draw_sets_the_right_axis_and_the_line_x() -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    from quantized.calc.figure_pareto import draw_pareto

    fig, ax = plt.subplots()
    draw_pareto(ax, COUNTS, LABELS, {"count": False, "keep_order": True, "centred": True,
                                     "right_max": 110.0})
    twin = next(a for a in fig.axes if a is not ax)
    assert twin.get_ylim() == (0.0, 110.0)
    (line,) = [ln for ln in twin.get_lines() if ln.get_gid() == "pareto-line"]
    assert list(line.get_xdata()) == [float(k) for k in range(len(COUNTS))]
    plt.close(fig)
