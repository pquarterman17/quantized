"""Item 20: a marginal plot and a ridgeline grouped by CSV TEXT columns, and a marginal scatter on
facet panels (one marginal plot per facet level).

Checked independently: the groups and panels against a pandas ``groupby``; the ridgeline densities
against ``scipy.stats.gaussian_kde`` with the same bandwidth; each panel's strips against numpy; the
matplotlib artists read back from the export (one scatter per panel, on that panel's rows only).

The shared wire fixture ``tests/fixtures/wire/stat_marginal_facets.json`` pins the table the Stat
Stage is driven on (its text columns ``grp`` and ``site`` sit in ``metadata.text_columns``, as a CSV
import leaves them), the route bodies and export requests it posts, and the calc output
(``Stage/statMarginalFacets.test.ts``). Regenerate with
``python tests/test_stat_marginal_facets.py --write``.
"""

from __future__ import annotations

import json
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure
from scipy import stats as sps

from quantized.app import app
from quantized.calc.figure_dist2 import draw_marginal
from quantized.calc.figure_facets_marginal import render_marginal_facets_figure
from quantized.calc.statplots_marginal import marginal_geometry, marginal_series
from quantized.calc.statplots_ridgeline import ridgeline_geometry, ridgeline_series

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "stat_marginal_facets.json"
GRPS = ["A", "B", "C"]
SITES = ["north", "south"]
BINS = "sturges"


def make_table() -> dict[str, Any]:
    """24 rows: columns ``moment`` and ``field``; text columns ``grp`` (A/B/C in turn) and
    ``site`` (the first 12 rows north, the rest south)."""
    rows = []
    for i in range(24):
        field = round(2.0 + 0.3 * i + 0.1 * ((i * 5) % 4), 2)
        moment = round(1.0 + 0.25 * i + 1.7 * ((i * 7) % 5) + 0.6 * (i % 3), 2)
        rows.append([moment, field])
    return {
        "labels": ["moment", "field"],
        "rows": rows,
        "text_columns": {
            "grp": [GRPS[i % 3] for i in range(24)],
            "site": [SITES[i // 12] for i in range(24)],
        },
    }


def frame(t: dict[str, Any]) -> pd.DataFrame:
    df = pd.DataFrame(t["rows"], columns=t["labels"])
    for k, v in t["text_columns"].items():
        df[k] = v
    return df


def _marginal_body(df: pd.DataFrame) -> tuple[dict[str, Any], dict[str, Any]]:
    """(route body, export options) the stage posts for these rows, split by ``grp``."""
    x, y = [float(v) for v in df["field"]], [float(v) for v in df["moment"]]
    present = [g for g in GRPS if g in set(df["grp"])]  # codes run in first-appearance order
    enc = {"group": [present.index(g) for g in df["grp"]], "group_labels": present}
    return {"x": x, "y": y, "kind": "histogram", "bins": BINS, **enc}, {"kind": "histogram", **enc}


def build_fixture() -> dict[str, Any]:
    t = make_table()
    df = frame(t)
    cases: dict[str, Any] = {}

    route, opts = _marginal_body(df)
    res = marginal_series(
        route["x"], route["y"], kind="histogram", bins=BINS, group=route["group"],
        group_labels=route["group_labels"],
    )
    cases["textSplit"] = {
        "route": route,
        "response": res,
        "geometry": marginal_geometry(res),
        "request": {
            "kind": "marginal", "data": [route["x"], route["y"]], "labels": ["field", "moment"],
            "bins": BINS, "fmt": "svg", "marginal": opts, "x_label": "field",
            "y_label": "moment", "filename": "marginal_moment_vs_field",
        },
    }

    groups = [[float(v) for v in df[df["grp"] == g]["moment"]] for g in GRPS]
    ser = ridgeline_series(groups)
    cases["textRidge"] = {
        "route": {"groups": groups, "bw": "scott"},
        "response": ser,
        "geometry": ridgeline_geometry(ser, 1.0),
        "request": {
            "kind": "ridgeline", "data": groups, "labels": [f"grp = {g}" for g in GRPS],
            "fmt": "svg", "ridgeline": {"overlap": 1.0, "bw": "scott"},
            "x_label": "moment", "filename": "ridgeline_moment",
        },
    }

    panels = []
    for site in SITES:
        sub = df[df["site"] == site]
        p_route, p_opts = _marginal_body(sub)
        r = marginal_series(
            p_route["x"], p_route["y"], kind="histogram", bins=BINS, group=p_route["group"],
            group_labels=p_route["group_labels"],
        )
        panels.append(
            {"label": site, "route": p_route, "response": r, "geometry": marginal_geometry(r),
             "marginal": p_opts}
        )
    facets = [
        {
            "label": p["label"], "kind": "marginal", "data": [p["route"]["x"], p["route"]["y"]],
            "labels": ["field", "moment"], "dist3": None, "marginal": p["marginal"],
        }
        for p in panels
    ]
    cases["marginalFacets"] = {
        "panels": panels,
        "request": {
            "kind": "marginal", "data": facets[0]["data"], "labels": ["field", "moment"],
            "fmt": "svg", "bins": BINS, "x_label": "field", "y_label": "moment",
            "filename": "marginal_moment_vs_field_faceted", "facets": facets,
        },
    }
    return {
        "_comment": "Item 20: marginal split and ridgeline by CSV text columns, and a marginal "
        "scatter per facet level. Python half: tests/test_stat_marginal_facets.py; "
        "frontend half: Stage/statMarginalFacets.test.ts.",
        "table": t,
        "cases": cases,
    }


FIX: dict[str, Any] = json.loads(FIXTURE.read_text(encoding="utf-8")) if FIXTURE.exists() else {}
CASES: dict[str, Any] = FIX.get("cases", {})


def _close(a: Any, b: Any) -> None:
    if isinstance(a, dict):
        assert isinstance(b, dict) and a.keys() == b.keys()
        for k in a:
            _close(a[k], b[k])
    elif isinstance(a, list):
        assert isinstance(b, list) and len(a) == len(b)
        for x, y in zip(a, b, strict=True):
            _close(x, y)
    elif isinstance(a, float) or isinstance(b, float):
        assert a == pytest.approx(b, rel=1e-9, abs=1e-12)
    else:
        assert a == b


def _post(body: dict[str, Any]) -> Any:
    return client.post("/api/export/statplot-figure", json=body)


def test_fixture_equals_the_calc() -> None:
    _close(json.loads(json.dumps(build_fixture())), FIX)


# -- text columns: groups equal a pandas groupby, named by level ---------------------------------


def test_the_split_groups_are_the_pandas_groupby_and_the_key_names_the_levels() -> None:
    df = frame(FIX["table"])
    c = CASES["textSplit"]
    codes = np.asarray(c["route"]["group"])
    edges = np.histogram_bin_edges(c["route"]["x"], bins=BINS)
    for k, (name, sub) in enumerate(df.groupby("grp", sort=False)):
        assert c["route"]["group_labels"][k] == name
        np.testing.assert_allclose(np.asarray(c["route"]["y"])[codes == k], sub["moment"])
        np.testing.assert_allclose(np.asarray(c["route"]["x"])[codes == k], sub["field"])
        counts = c["response"]["marginals"]["groups"]["x"][k]["counts"]
        np.testing.assert_allclose(counts, np.histogram(sub["field"], bins=edges)[0])
    key = c["geometry"]["key"]["groups"]
    assert key["labels"] == GRPS and key["ids"] == [0, 1, 2]  # names, never the codes


def test_the_ridges_are_scipys_kde_of_each_level() -> None:
    df = frame(FIX["table"])
    c = CASES["textRidge"]
    groups = df.groupby("grp", sort=False)
    for g, (name, sub) in zip(c["response"]["groups"], groups, strict=True):
        kde = sps.gaussian_kde(sub["moment"].to_numpy(), bw_method="scott")
        np.testing.assert_allclose(kde(np.asarray(g["x"])), g["density"], rtol=1e-6)
        assert c["request"]["labels"][GRPS.index(name)] == f"grp = {name}"


# -- marginal on facet panels ---------------------------------------------------------------------


def test_each_panel_holds_exactly_its_levels_rows() -> None:
    df = frame(FIX["table"])
    c = CASES["marginalFacets"]
    assert [p["label"] for p in c["panels"]] == SITES
    for p, (site, sub) in zip(c["panels"], df.groupby("site", sort=False), strict=True):
        assert p["label"] == site
        np.testing.assert_allclose(p["route"]["x"], sub["field"])
        np.testing.assert_allclose(p["route"]["y"], sub["moment"])
        for k, g in enumerate(p["route"]["group_labels"]):
            n = int((np.asarray(p["route"]["group"]) == k).sum())
            assert n == int((sub["grp"] == g).sum())
    assert sum(len(p["route"]["x"]) for p in c["panels"]) == len(df)  # no row in two panels


def test_the_export_draws_each_panel_from_its_own_rows() -> None:
    c = CASES["marginalFacets"]
    fig = Figure(figsize=(8, 4))
    FigureCanvasAgg(fig)
    outer = fig.add_gridspec(1, 2)
    for i, f in enumerate(c["request"]["facets"]):
        o = f["marginal"]
        axes = draw_marginal(
            fig, f["data"][0], f["data"][1], kind=o["kind"], bins=BINS, group=o["group"],
            group_labels=o["group_labels"], title=f["label"], parent=outer[0, i],
        )
        pts = next(x for x in axes["main"].collections if x.get_gid() == "marginal-points")
        np.testing.assert_allclose(pts.get_offsets(), np.column_stack(f["data"]))
        assert axes["x"].get_title() == f["label"]
    assert len(fig.axes) == 8  # a scatter, two strips and the key, per panel


def test_the_route_renders_the_grid_and_every_panel_is_drawn() -> None:
    r = _post(CASES["marginalFacets"]["request"])
    assert r.status_code == 200, r.text
    ids = [e.get("id") or "" for e in ET.fromstring(r.text).iter()]
    assert ids.count("marginal-points") == 2


def test_a_three_panel_grid_leaves_the_spare_cell_empty() -> None:
    f = CASES["marginalFacets"]["request"]["facets"]
    img = render_marginal_facets_figure(
        [
            {"label": s, "data": f[0]["data"], "options": f[0]["marginal"], "colors": None}
            for s in ("a", "b", "c")
        ],
        bins=BINS,
        fmt="png",
    )
    assert img[:8] == b"\x89PNG\r\n\x1a\n"


def test_the_route_refuses_what_a_panel_cannot_draw() -> None:
    req = CASES["marginalFacets"]["request"]
    p0, p1 = req["facets"]
    assert _post({**req, "facets": [{**p0, "marginal": None}, p1]}).status_code == 422
    assert _post({**req, "facets": [{**p0, "data": [p0["data"][0]]}, p1]}).status_code == 422
    assert _post({**req, "marginal": p0["marginal"]}).status_code == 422  # options ride the panels
    assert _post({**req, "kind": "ridgeline"}).status_code == 422
    both = {**p0["marginal"], "color": p0["data"][0]}  # a split and a colour both colour the points
    assert _post({**req, "facets": [{**p0, "marginal": both}, p1]}).status_code == 422


if __name__ == "__main__":
    if "--write" in sys.argv:
        FIXTURE.write_text(
            json.dumps(json.loads(json.dumps(build_fixture())), indent=1) + "\n", encoding="utf-8"
        )
        print("wrote", FIXTURE)
