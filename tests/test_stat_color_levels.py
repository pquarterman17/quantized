"""Item 20: categorical colour and size on the marginal plot, one colour per level across facet
panels, and the ridgeline's row names fitting the figure.

A TEXT-coded colour or size column (``grp``) is not a magnitude: its level ids go on the wire with
``color_levels`` / ``size_levels``, level ``i`` is palette entry ``i`` (colour) and the ``i``-th
of ``n`` even marker sizes (size), and the key names the levels. In a facet grid every panel
indexes the SAME level list, so a level keeps its colour when it is absent from a panel
(``south`` has no ``B``).

Checked independently: the per-level rows against a pandas ``groupby``; the level sizes against
``numpy.linspace`` over ``DEFAULT_SIZE_RANGE``; the matplotlib artists read back from the export
(the scatter's face colours equal the palette entry of each row's level, in every panel); the
ridgeline row names against the figure's own bounds.

The shared fixture ``tests/fixtures/wire/stat_color_levels.json`` pins the table the Stat Stage is
driven on, the route bodies and export requests it posts, and the calc output
(``Stage/statColorLevels.test.ts``). Regenerate with
``python tests/test_stat_color_levels.py --write``.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.colors import to_rgba
from matplotlib.figure import Figure

from quantized.app import app
from quantized.calc.figure_dist2 import draw_marginal, draw_ridgeline
from quantized.calc.figure_sizes import DEFAULT_SIZE_RANGE
from quantized.calc.statplots_marginal import marginal_geometry, marginal_series
from quantized.calc.statplots_ridgeline import ridgeline_series

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "stat_color_levels.json"
GRPS = ["A", "B", "C"]
SITES = ["north", "south"]
BINS = "sturges"
PALETTE = ["#e41a1c", "#377eb8", "#4daf4a", "#984ea3"]


def make_table() -> dict[str, Any]:
    """24 rows. ``grp`` runs A, B, C in the first 12 rows (``north``); in the last 12 (``south``) it
    is only A and C, so level B is absent from the second panel."""
    rows = []
    for i in range(24):
        field = round(2.0 + 0.3 * i + 0.1 * ((i * 5) % 4), 2)
        moment = round(1.0 + 0.25 * i + 1.7 * ((i * 7) % 5) + 0.6 * (i % 3), 2)
        rows.append([moment, field])
    grp = [GRPS[i % 3] if i < 12 else ("A" if i % 2 == 0 else "C") for i in range(24)]
    return {
        "labels": ["moment", "field"],
        "rows": rows,
        "text_columns": {"grp": grp, "site": [SITES[i // 12] for i in range(24)]},
    }


def frame(t: dict[str, Any]) -> pd.DataFrame:
    df = pd.DataFrame(t["rows"], columns=t["labels"])
    for k, v in t["text_columns"].items():
        df[k] = v
    return df


def codes(df: pd.DataFrame) -> list[int]:
    return [GRPS.index(g) for g in df["grp"]]  # the whole plot's level order, A B C


def _body(sub: pd.DataFrame, **enc: Any) -> dict[str, Any]:
    return {
        "x": [float(v) for v in sub["field"]], "y": [float(v) for v in sub["moment"]],
        "kind": "histogram", "bins": BINS, **enc,
    }


def _case(sub: pd.DataFrame, **enc: Any) -> dict[str, Any]:
    body = _body(sub, **enc)
    res = marginal_series(
        body["x"], body["y"], **{k: v for k, v in body.items() if k not in ("x", "y")}
    )
    opts = {k: v for k, v in body.items() if k not in ("x", "y", "kind", "bins")}
    request = {
        "kind": "marginal", "data": [body["x"], body["y"]], "labels": ["field", "moment"],
        "bins": BINS, "fmt": "svg", "marginal": {"kind": "histogram", **opts},
        "x_label": "field", "y_label": "moment", "filename": "marginal_moment_vs_field",
    }
    return {"route": body, "response": res, "geometry": marginal_geometry(res), "request": request}


def _facet_request(panels: list[dict[str, Any]]) -> dict[str, Any]:
    facets = [
        {"label": p["label"], "kind": "marginal", "data": p["request"]["data"],
         "labels": ["field", "moment"], "dist3": None, "marginal": p["request"]["marginal"]}
        for p in panels
    ]
    return {
        "kind": "marginal", "data": facets[0]["data"], "labels": ["field", "moment"],
        "fmt": "svg", "bins": BINS, "x_label": "field", "y_label": "moment",
        "filename": "marginal_moment_vs_field_faceted", "facets": facets,
    }


def build_fixture() -> dict[str, Any]:
    t = make_table()
    df = frame(t)
    cases: dict[str, Any] = {
        "colorLevels": _case(df, color=codes(df), color_label="grp", color_levels=GRPS),
        "sizeLevels": _case(df, size=codes(df), size_label="grp", size_levels=GRPS),
    }
    split, color, ridge = [], [], []
    for site in SITES:
        sub = df[df["site"] == site]
        c = codes(sub)
        split.append({"label": site, **_case(sub, group=c, group_labels=GRPS)})
        color.append(
            {"label": site, **_case(sub, color=c, color_label="grp", color_levels=GRPS)}
        )
        present = [g for g in GRPS if g in set(sub["grp"])]
        groups = [[float(v) for v in sub[sub["grp"] == g]["moment"]] for g in present]
        ridge.append({
            "label": site, "groups": groups, "response": ridgeline_series(groups),
            "labels": [f"grp = {g}" for g in present],
            "color_levels": [GRPS.index(g) for g in present],
        })
    ridge_facets = [
        {"label": r["label"], "kind": "ridgeline", "data": r["groups"], "labels": r["labels"],
         "dist3": {"type": "ridgeline", "overlap": 1.0, "bw": "scott"},
         "color_levels": r["color_levels"]}
        for r in ridge
    ]
    cases["facetSplit"] = {"panels": split, "request": _facet_request(split)}
    cases["facetColor"] = {"panels": color, "request": _facet_request(color)}
    cases["ridgeFacets"] = {
        "panels": ridge,
        "request": {
            "kind": "ridgeline", "data": ridge[0]["groups"], "labels": ridge[0]["labels"],
            "fmt": "svg", "x_label": "moment", "filename": "ridgeline_moment_faceted",
            "facets": ridge_facets,
        },
    }
    return {
        "_comment": "Item 20: categorical colour / size on the marginal plot, one colour per level "
        "across facet panels. Python half: tests/test_stat_color_levels.py; frontend half: "
        "Stage/statColorLevels.test.ts.",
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
    return client.post("/api/export/statplot-figure", json={**body, "palette": PALETTE})


def _points(fig: Figure) -> list[Any]:
    return [c for ax in fig.axes for c in ax.collections if c.get_gid() == "marginal-points"]


def test_fixture_equals_the_calc() -> None:
    _close(json.loads(json.dumps(build_fixture())), FIX)


# -- categorical colour and size -----------------------------------------------------------------


def test_colour_levels_are_ids_not_a_gradient_and_the_key_names_them() -> None:
    c = CASES["colorLevels"]
    df = frame(FIX["table"])
    assert c["response"]["color"]["levels"] == GRPS
    np.testing.assert_array_equal(c["response"]["color"]["z"], [GRPS.index(g) for g in df["grp"]])
    geo = c["geometry"]
    assert "fills" not in geo  # no viridis gradient over codes
    assert geo["point_color"] == [GRPS.index(g) for g in df["grp"]]
    assert geo["key"]["color_levels"] == {
        "label": "grp", "ids": [0, 1, 2], "labels": GRPS, "more": 0,
    }
    assert "color" not in geo["key"]


def test_one_marker_size_per_level_spaced_evenly_over_the_size_range() -> None:
    c = CASES["sizeLevels"]
    df = frame(FIX["table"])
    want = np.linspace(DEFAULT_SIZE_RANGE[0], DEFAULT_SIZE_RANGE[1], len(GRPS))
    diam = np.asarray(c["geometry"]["diameters"])
    for k, g in enumerate(GRPS):
        np.testing.assert_allclose(diam[(df["grp"] == g).to_numpy()], want[k])
    key = c["geometry"]["key"]["size"]
    assert key["labels"] == GRPS and key["more"] == 0
    np.testing.assert_allclose([d for _, d in key["marks"]], want)


def test_a_numeric_column_keeps_its_gradient() -> None:
    res = marginal_series([1, 2, 3, 4], [4, 3, 2, 1], color=[0, 1, 2, 3], color_label="c")
    geo = marginal_geometry(res)
    assert len(geo["fills"]) == 4 and "point_color" not in geo
    assert "levels" not in res["color"] and set(geo["key"]) == {"color"}


def test_a_level_id_past_the_names_is_refused_and_levels_need_their_column() -> None:
    with pytest.raises(ValueError, match="past the last level"):
        marginal_series([1, 2, 3], [1, 2, 3], color=[0, 1, 3], color_levels=["a", "b", "c"])
    with pytest.raises(ValueError, match="need their"):
        marginal_series([1, 2, 3], [1, 2, 3], color_levels=["a"])
    with pytest.raises(ValueError, match="use one"):
        marginal_series([1, 2], [1, 2], group=[0, 1], color=[0, 1], color_levels=["a", "b"])


def test_the_route_takes_levels_and_refuses_too_many() -> None:
    c = CASES["colorLevels"]
    r = client.post("/api/statplots/marginal", json=c["route"])
    assert r.status_code == 200, r.text
    assert r.json()["color"]["levels"] == GRPS
    r = client.post("/api/statplots/marginal", json={**c["route"], "color_levels": ["x"] * 65})
    assert r.status_code == 422
    r = client.post("/api/statplots/marginal", json={**c["route"], "color": None})
    assert r.status_code == 422


def test_the_export_paints_each_row_in_its_levels_palette_entry_and_names_the_levels() -> None:
    c = CASES["colorLevels"]
    assert _post(c["request"]).status_code == 200
    df = frame(FIX["table"])
    fig = Figure(figsize=(6, 4))
    FigureCanvasAgg(fig)
    axes = draw_marginal(
        fig, c["route"]["x"], c["route"]["y"], bins=BINS, color_by=c["route"]["color"],
        color_label="grp", color_levels=GRPS, group_colors=PALETTE,
    )
    (pts,) = _points(fig)
    got = pts.get_facecolors()
    for k, g in enumerate(df["grp"]):
        np.testing.assert_allclose(got[k][:3], to_rgba(PALETTE[GRPS.index(g)])[:3])
    legends = [a for a in axes["key"].get_children() if hasattr(a, "get_texts")]
    assert [t.get_text() for t in legends[0].get_texts()] == GRPS


def test_the_export_sizes_each_row_by_its_level_and_names_the_levels() -> None:
    c = CASES["sizeLevels"]
    assert _post(c["request"]).status_code == 200
    fig = Figure(figsize=(6, 4))
    FigureCanvasAgg(fig)
    axes = draw_marginal(
        fig, c["route"]["x"], c["route"]["y"], bins=BINS, size_by=c["route"]["size"],
        size_label="grp", size_levels=GRPS,
    )
    (pts,) = _points(fig)
    np.testing.assert_allclose(pts.get_sizes(), np.asarray(c["geometry"]["diameters"]) ** 2)
    legends = [a for a in axes["key"].get_children() if hasattr(a, "get_texts")]
    assert [t.get_text() for t in legends[0].get_texts()] == GRPS


# -- facet panels: one colour per level across the grid ------------------------------------------


@pytest.mark.parametrize("case", ["facetSplit", "facetColor"])
def test_a_level_has_the_same_id_in_every_panel_even_where_a_level_is_absent(case: str) -> None:
    df = frame(FIX["table"])
    panels = CASES[case]["panels"]
    for p, (site, sub) in zip(panels, df.groupby("site", sort=False), strict=True):
        assert p["label"] == site
        enc = p["route"]
        ids = np.asarray(enc.get("group", enc.get("color")))
        np.testing.assert_array_equal(ids, [GRPS.index(g) for g in sub["grp"]])  # groupby
        assert enc.get("group_labels", enc.get("color_levels")) == GRPS  # the whole grid's levels
    south = panels[1]["route"]
    assert 1 not in south.get("group", south.get("color"))  # B is absent from that panel...
    key = panels[1]["geometry"]["key"]
    assert (key.get("groups") or key["color_levels"])["ids"] == [0, 2]  # ...and C is still colour 2


@pytest.mark.parametrize("case", ["facetSplit", "facetColor"])
def test_every_panel_scatter_uses_one_colour_per_level(case: str) -> None:
    req = CASES[case]["request"]
    fig = Figure(figsize=(8, 4))
    FigureCanvasAgg(fig)
    outer = fig.add_gridspec(1, 2)
    for i, f in enumerate(req["facets"]):
        o = f["marginal"]
        draw_marginal(
            fig, f["data"][0], f["data"][1], bins=BINS, group=o.get("group"),
            group_labels=o.get("group_labels"), color_by=o.get("color"),
            color_levels=o.get("color_levels"), color_label=o.get("color_label", ""),
            group_colors=PALETTE, parent=outer[0, i],
        )
    painted: dict[str, set[tuple[float, ...]]] = {g: set() for g in GRPS}
    df = frame(FIX["table"])
    for pts, (_, sub) in zip(_points(fig), df.groupby("site", sort=False), strict=True):
        for rgba, g in zip(pts.get_facecolors(), sub["grp"], strict=True):
            painted[g].add(tuple(np.round(rgba[:3], 4)))
    for k, g in enumerate(GRPS):
        assert painted[g] == {tuple(np.round(to_rgba(PALETTE[k])[:3], 4))}, g


@pytest.mark.parametrize("case", ["facetSplit", "facetColor"])
def test_the_route_renders_the_faceted_marginal(case: str) -> None:
    assert _post(CASES[case]["request"]).status_code == 200


def test_ridgeline_panels_keep_a_levels_colour_and_the_route_draws_them() -> None:
    req = CASES["ridgeFacets"]["request"]
    assert [f["color_levels"] for f in req["facets"]] == [[0, 1, 2], [0, 2]]
    r = _post(req)
    assert r.status_code == 200, r.text
    # the SVG fill of each ridge, in drawing order: panel 1's second ridge is level C (palette 2)
    pat = r'id="ridge-fill-(\d+)">\s*<path[^>]*?style="[^"]*?fill: (#[0-9a-f]{6})'
    fills = re.findall(pat, r.text)
    colours = [c for _, c in fills]
    assert colours[:3] == PALETTE[:3]  # north: A, B, C
    assert colours[3:] == [PALETTE[0], PALETTE[2]]  # south: A, C (never B's colour)


def test_ridgeline_panels_match_the_pandas_groupby() -> None:
    df = frame(FIX["table"])
    panels = CASES["ridgeFacets"]["panels"]
    for p, (_, sub) in zip(panels, df.groupby("site", sort=False), strict=True):
        present = [g for g in GRPS if g in set(sub["grp"])]
        want = [[float(v) for v in sub[sub["grp"] == g]["moment"]] for g in present]
        _close(p["groups"], want)


# -- the ridgeline's row names fit the figure -----------------------------------------------------


@pytest.mark.parametrize(
    "labels",
    [
        ["grp = ctl", "grp = low", "grp = high"],
        ["a very long group name indeed", "short", "x" * 40],
    ],
)
def test_every_ridgeline_row_name_lies_inside_the_figure(labels: list[str]) -> None:
    rng = np.random.default_rng(3)
    data = [list(rng.normal(k, 1.0, 40)) for k in range(3)]
    fig = Figure(figsize=(6, 3.5))
    canvas = FigureCanvasAgg(fig)
    ax = fig.subplots()
    draw_ridgeline(ax, data, labels)
    fig.tight_layout()
    canvas.draw()
    box = fig.bbox
    names = ax.get_yticklabels()
    assert [t.get_text() for t in names] == labels
    for t in names:
        e = t.get_window_extent(canvas.get_renderer())
        assert e.x0 >= box.x0 - 0.5 and e.x1 <= box.x1 + 0.5, t.get_text()
        assert e.y0 >= box.y0 - 0.5 and e.y1 <= box.y1 + 0.5, t.get_text()


if __name__ == "__main__":
    if "--write" in sys.argv:
        FIXTURE.write_text(
            json.dumps(json.loads(json.dumps(build_fixture())), indent=1) + "\n", encoding="utf-8"
        )
        print("wrote", FIXTURE)
