"""Item 20: the split histogram and the half / split violin keep ONE colour per level across a facet
grid, as the marginal and the ridgeline do (``test_stat_color_levels``).

The plot has three "group by" levels (A, B, C) and three "then by" levels (x, y, z). Panel ``S1``
holds all three groups (and the nest levels x, y); panel ``S2`` has no A (and the nest levels y, z).
Coloured by position inside the panel, B would be the first colour in ``S2``; coloured by its level
in the whole plot it is the second in both. The levels the screen sends (``color_levels``) are
checked here against an independent index into the level lists, and the colours the export DRAWS
are read back from the SVG: each series' fill is the palette entry of its level, in every panel.

The shared wire fixture ``tests/fixtures/wire/stat_facet_levels.json`` pins the request the Stat
Stage posts (``Stage/statFacetLevels.test.ts`` drives the real hook on the same table). Regenerate
with ``python tests/test_stat_facet_levels.py --write``.
"""

from __future__ import annotations

import json
import re
import sys
import xml.etree.ElementTree as ET
from collections.abc import Callable
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.statplots import histogram_multi
from quantized.calc.statplots_ridgeline import ridgeline_series

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "stat_facet_levels.json"
PALETTE = ["#e41a1c", "#377eb8", "#4daf4a", "#984ea3"]
LABELS = ["site", "grp", "sub", "value"]
SITES, GRPS, SUBS = ["S1", "S2"], ["A", "B", "C"], ["x", "y", "z"]
LEVELS = {"site": SITES, "grp": GRPS, "sub": SUBS}
# (groups present, nest levels present) per site: S2 has no A, and no x.
PRESENT = {0: ([0, 1, 2], [0, 1]), 1: ([1, 2], [1, 2])}
Build = Callable[[dict[str, Any], int], dict[str, Any]]


def make_table() -> dict[str, Any]:
    """5 rows per (site, grp, sub) cell present, every cell's values distinct."""
    rows: list[list[float]] = []
    for site, (grps, subs) in PRESENT.items():
        for g in grps:
            for u in subs:
                for k in range(5):
                    n = len(rows)
                    v = 1 + g + 0.6 * u + ((n * 3) % 7) * 0.35 + k * 0.2
                    rows.append([site, g, u, round(v, 3)])
    return {"labels": LABELS, "rows": rows, "cat_levels": LEVELS}


def _col(t: dict[str, Any], name: str) -> np.ndarray:
    return np.asarray([r[LABELS.index(name)] for r in t["rows"]], dtype=float)


def cell(t: dict[str, Any], site: int, **where: int) -> list[float]:
    m = _col(t, "site") == site
    for name, code in where.items():
        m &= _col(t, name) == code
    return [float(v) for v in _col(t, "value")[m]]


def requests(t: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """The facet requests the Stat Stage posts, built from the table and the level lists alone."""

    def hist(t: dict[str, Any], s: int) -> dict[str, Any]:
        gs = PRESENT[s][0]
        return {"data": [cell(t, s, grp=g) for g in gs], "labels": [f"grp = {GRPS[g]}" for g in gs],
                "dist3": None, "color_levels": list(gs)}

    def half(t: dict[str, Any], s: int) -> dict[str, Any]:
        gs = PRESENT[s][0]
        names = [f"grp = {GRPS[g]}" for g in gs]
        return {"data": [cell(t, s, grp=g) for g in gs], "labels": names, "dist3": {
            "type": "sideviolin", "style": "half", "slots": list(range(len(gs))),
            "sides": ["left"] * len(gs), "slot_labels": names, "levels": [], "bw": "scott"},
            "color_levels": list(gs)}

    def split(t: dict[str, Any], s: int) -> dict[str, Any]:
        gs, us = PRESENT[s]
        names = [f"grp = {GRPS[g]}" for g in gs]
        return {
            "data": [cell(t, s, grp=g, sub=u) for g in gs for u in us],
            "labels": [f"grp = {GRPS[g]} / sub = {SUBS[u]}" for g in gs for u in us],
            "dist3": {
                "type": "sideviolin", "style": "split",
                "slots": [i for i in range(len(gs)) for _ in us],
                "sides": ["left", "right"] * len(gs), "slot_labels": names,
                "levels": [f"sub = {SUBS[u]}" for u in us], "bw": "scott"},
            "color_levels": list(us),  # a split colours by SIDE: its two nest levels
        }

    def req(kind: str, build: Build, **top: Any) -> dict[str, Any]:
        facets = [{"label": SITES[s], "kind": kind, **build(t, s)} for s in range(2)]
        return {"kind": kind, "data": facets[0]["data"], "labels": facets[0]["labels"],
                "fmt": "svg", "facets": facets, **top}

    return {
        "facetHistLevels": req("histogram", hist, bins="sturges", x_label="value", y_label="count",
                               filename="histogram_grp = A_grp = B_grp = C_faceted"),
        "facetHalfLevels": req("sideviolin", half, y_label="value",
                               filename="half_violin_value_faceted"),
        "facetSplitLevels": req("sideviolin", split, y_label="value",
                                filename="split_violin_value_faceted"),
    }


def _panel_calc(kind: str, f: dict[str, Any], bins: Any) -> dict[str, Any]:
    if kind == "sideviolin":
        return {"response": ridgeline_series(f["data"], n_points=32)}
    return {"response": histogram_multi(f["data"], bins=bins)}


def build_fixture() -> dict[str, Any]:
    t = make_table()
    cases: dict[str, Any] = {}
    for name, req in requests(t).items():
        cases[name] = {
            "request": req,
            "panels": [{"label": f["label"], **_panel_calc(req["kind"], f, req.get("bins"))}
                       for f in req["facets"]],
        }
    return {
        "_comment": "Item 20: one colour per level across facet panels for the split histogram and "
                    "the half / split violin. Python half: tests/test_stat_facet_levels.py; "
                    "frontend half: Stage/statFacetLevels.test.ts.",
        "table": t, "cases": cases,
    }


def _jsonable(x: Any) -> Any:
    return json.loads(json.dumps(x))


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


def _fill(text: str, gid: str) -> list[str]:
    """The fill colour of every artist whose id is ``gid`` (one per panel that draws it)."""
    out: list[str] = []
    for e in ET.fromstring(text).iter():
        if e.get("id") != gid:
            continue
        style = " ".join([e.get("style") or "", *(c.get("style") or "" for c in e.iter())])
        m = re.search(r"fill:\s*(#[0-9a-fA-F]{6})", style)
        out.append(m.group(1).lower() if m else "")
    return out


def test_fixture_equals_the_calc() -> None:
    _close(_jsonable(build_fixture()), FIX)


def test_levels_are_the_whole_plots_not_the_panels() -> None:
    """Independent of the builder: a level's index is its place in the level list."""
    c = CASES
    hist = [f["color_levels"] for f in c["facetHistLevels"]["request"]["facets"]]
    assert hist == [[0, 1, 2], [1, 2]]  # B and C keep their colours where A is absent
    half = [f["color_levels"] for f in c["facetHalfLevels"]["request"]["facets"]]
    assert half == hist
    split = c["facetSplitLevels"]["request"]["facets"]
    assert [f["color_levels"] for f in split] == [[0, 1], [1, 2]]
    for f in split:  # the two sides ARE the panel's nest levels, in the whole plot's order
        assert [SUBS.index(s.split(" = ")[1]) for s in f["dist3"]["levels"]] == f["color_levels"]
    for k in ("facetHistLevels", "facetHalfLevels"):
        for f in c[k]["request"]["facets"]:
            assert [GRPS.index(s.split(" = ")[1]) for s in f["labels"]] == f["color_levels"]


def test_histogram_bars_are_drawn_in_the_palette_entry_of_their_level() -> None:
    r = _post(CASES["facetHistLevels"]["request"])
    assert r.status_code == 200, r.text
    # series k of a panel is that panel's k-th group: S1 draws A B C, S2 draws B C
    expect = {"hist-bar-0": {PALETTE[0], PALETTE[1]}, "hist-bar-1": {PALETTE[1], PALETTE[2]},
              "hist-bar-2": {PALETTE[2]}}
    for gid, colours in expect.items():
        assert set(_fill(r.text, gid)) == colours, gid


def test_half_violin_fills_are_the_palette_entry_of_their_level() -> None:
    r = _post(CASES["facetHalfLevels"]["request"])
    assert r.status_code == 200, r.text
    expect = {"sv-fill-0": {PALETTE[0], PALETTE[1]}, "sv-fill-1": {PALETTE[1], PALETTE[2]},
              "sv-fill-2": {PALETTE[2]}}
    for gid, colours in expect.items():
        assert set(_fill(r.text, gid)) == colours, gid


def test_split_violin_sides_are_coloured_by_their_nest_level() -> None:
    r = _post(CASES["facetSplitLevels"]["request"])
    assert r.status_code == 200, r.text
    # violin 0 / 1 is the left / right side of the first slot: x, y in S1 and y, z in S2
    assert set(_fill(r.text, "sv-fill-0")) == {PALETTE[0], PALETTE[1]}
    assert set(_fill(r.text, "sv-fill-1")) == {PALETTE[1], PALETTE[2]}


def test_a_position_coloured_panel_would_differ() -> None:
    """The guard the other tests lean on: with no levels the S2 panel's B takes the first colour."""
    req = CASES["facetHistLevels"]["request"]
    facets = [{k: v for k, v in f.items() if k != "color_levels"} for f in req["facets"]]
    fills = _fill(_post({**req, "facets": facets}).text, "hist-bar-0")
    assert set(fills) == {PALETTE[0]}


if __name__ == "__main__":
    if "--write" in sys.argv:
        out = json.dumps(_jsonable(build_fixture()), indent=1)
        FIXTURE.write_text(out + "\n", encoding="utf-8")
        print("wrote", FIXTURE)
