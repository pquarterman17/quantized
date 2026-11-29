"""Plotted values inside an elided stretch (item 51, stat-brk2, pass 17 U3).

A value strictly between a break's ends is drawn in the break's gap, not to scale. One predicate
(``calc.axis_break_cut``) finds those values and one note names them; the figure carries it as a
footnote. The expected counts in ``tests/fixtures/wire/stat_value_cut.json`` are counted by hand
from the data, not by the code under test:

* lollipop, break 8 to 15, group means 10, 12, 3 and SD whiskers 9-11, 11-13, 2-4: the dots 10
  and 12 and the whisker ends 9, 11, 11, 13 lie inside (6); group C's 3, 2 and 4 do not.
* paired, break 8 to 16: the "after" points 10, 12 and 14 and the "after" mean 15.25 lie inside
  (4). The "before" points (1, 2, 3, 20), its mean 6.5, and both 95 % CIs (-7.9 to 20.9 and
  4.6 to 25.9) do not.
* half violin, break 8 to 15, group G = 5, 9, 10, 11, 20: its median 10, mean 11 and the rain
  points 9, 10 and 11 lie inside (5); group H = 1 to 5 has nothing inside.

The frontend half (``lib/axisBreakCut.test.ts``, ``Stage/statCutNote.test.ts``) reads the same file.
"""

from __future__ import annotations

import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

from quantized.app import app
from quantized.calc.axis_break_cut import cut_note, values_in_cut
from quantized.calc.figure_dist3 import draw_dist3_panel, draw_sideviolin
from quantized.calc.statplots_breaks import geometry_values

client = TestClient(app)
_FILE = Path(__file__).parent / "fixtures" / "wire" / "stat_value_cut.json"
FIXTURE = json.loads(_FILE.read_text(encoding="utf-8"))
CASES: dict[str, Any] = FIXTURE["cases"]
URL = "/api/export/statplot-figure"
NAMES = list(CASES)


def _panel(req: dict[str, Any]) -> str | None:
    fig = Figure(figsize=(6, 4))
    FigureCanvasAgg(fig)
    ax = fig.subplots()
    return draw_dist3_panel(ax, req["kind"], req["data"], req["labels"], req["dist3"], None, 1.0)


@pytest.mark.parametrize("row", FIXTURE["predicate"])
def test_the_predicate_counts_values_strictly_inside_a_break(row: dict[str, Any]) -> None:
    values = [math.nan if v is None else v for v in row["values"]]
    assert len(values_in_cut(values, row["breaks"])) == row["count"]
    assert (cut_note(values, row["breaks"]) is None) == (row["count"] == 0)


def test_the_note_reads_singular_and_plural() -> None:
    one = cut_note([10.0], [[8, 15]])
    assert one is not None and one.startswith("1 plotted value lies inside an elided stretch")
    two = cut_note([10.0, 11.0], [[8, 15]])
    assert two is not None and two.startswith("2 plotted values lie inside an elided stretch")
    assert cut_note([1.0], [[8, 15]]) is None


@pytest.mark.parametrize("name", NAMES)
def test_the_panel_returns_the_note_the_fixture_names(name: str) -> None:
    case = CASES[name]
    assert _panel(case["request"]) == case["note"]


@pytest.mark.parametrize("name", NAMES)
def test_the_panel_without_breaks_has_no_note(name: str) -> None:
    req = CASES[name]["request"]
    plain = {k: v for k, v in req["dist3"].items() if k != "breaks"}
    assert _panel({**req, "dist3": plain}) is None


@pytest.mark.parametrize("name", NAMES)
def test_a_break_clear_of_every_value_has_no_note(name: str) -> None:
    req = CASES[name]["request"]
    far = {**req["dist3"], "breaks": [[100.0, 200.0]]}
    assert _panel({**req, "dist3": far}) is None


@pytest.mark.parametrize("name", NAMES)
def test_the_export_footnote_carries_the_note(name: str) -> None:
    case = CASES[name]
    r = client.post(URL, json={**case["request"], "fmt": "svg", "filename": "cut"})
    assert r.status_code == 200, r.text
    texts = ["".join(t.itertext()) for t in ET.fromstring(r.text).iter() if t.tag.endswith("text")]
    assert case["note"] in texts
    plain = {k: v for k, v in case["request"]["dist3"].items() if k != "breaks"}
    r2 = client.post(URL, json={**case["request"], "dist3": plain, "fmt": "svg", "filename": "cut"})
    assert r2.status_code == 200
    assert "elided stretch" not in r2.text


def test_the_halves_of_the_geometry_the_note_reads() -> None:
    """The violin's values are the median mark, the mean marker and the rain points only."""
    req = CASES["halfCut"]["request"]
    fig = Figure()
    FigureCanvasAgg(fig)
    geo = draw_sideviolin(fig.subplots(), req["data"], req["dist3"])
    vals = sorted(v for v in geometry_values("sideviolin", geo) if 8 < v < 15)
    assert vals == pytest.approx([9.0, 10.0, 10.0, 11.0, 11.0])
