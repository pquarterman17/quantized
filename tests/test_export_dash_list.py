"""The dash list (plan item 55, C4): screen == export, the BACKEND half.

``frontend/src/lib/dashListFixture.test.ts`` records in ``dash_list.json`` the table of Origin's
kinds in points, the validation of a custom list, and per style the request the app sends and the
dash the canvas strokes with. Here the Python twin must hold the same table and validation, and the
exported line must carry the same lengths in points (``dashed`` / ``dotted``, which predate the
list, keep matplotlib's own ``--`` and ``:``).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_dash import (
    DASH_PATTERN,
    LEGACY_KINDS,
    ORIGIN_DASH,
    dash_linestyle,
    dash_pattern,
    even_dash,
    origin_dash_list,
    valid_dash_list,
)

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "dash_list.json"
DOC = json.loads(FIXTURE.read_text("utf-8"))
CASES = DOC["cases"]


def test_the_table_is_the_canvas_table() -> None:
    assert {k: list(v) for k, v in DASH_PATTERN.items()} == DOC["pattern"]
    assert set(DOC["kinds"]) == {"solid", "custom", *ORIGIN_DASH}


def test_origins_lengths_are_the_canvas_lengths_at_every_width() -> None:
    assert set(DOC["origin"]) == set(ORIGIN_DASH)
    for kind, by_width in DOC["origin"].items():
        for width, want in by_width.items():
            assert origin_dash_list(kind, float(width)) == pytest.approx(want, abs=1e-9), (
                kind,
                width,
            )


@pytest.mark.parametrize("row", DOC["lists"], ids=[str(r["list"]) for r in DOC["lists"]])
def test_validation_matches_the_canvas(row: dict[str, Any]) -> None:
    assert valid_dash_list(row["list"]) is row["valid"]
    if row["valid"]:
        assert even_dash(row["list"]) == row["even"]
        assert dash_pattern("custom", row["list"]) == row["even"]
    else:
        assert dash_pattern("custom", row["list"]) is None


def _line(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real_save = matplotlib.figure.Figure.savefig

    def save(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real_save(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", save)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    lines = kept[-1].axes[0].get_lines()
    (line,) = [ln for ln in lines if not str(ln.get_label()).startswith("_")]
    return line


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_export_draws_the_canvas_dash(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    line = _line(monkeypatch, case["request"])
    spec = case["request"]["series_styles"][0]
    want = case["canvas"]["dash"]
    kind = spec.get("line")
    if kind in ("dashed", "dotted") and spec.get("dash") == "origin":
        _offset, dashes = line._dash_pattern  # Origin's lengths: absolute points, like a newer kind
        assert list(dashes) == pytest.approx(want, rel=1e-9) and want not in ([8, 4], [2, 4])
    elif kind == "dashed":
        assert line.get_linestyle() == "--" and want == [8, 4]  # matplotlib's own, as before
    elif kind == "dotted":
        assert line.get_linestyle() == ":" and want == [2, 4]
    elif want is None:
        assert line.get_linestyle() == "-"
    else:  # absolute points: matplotlib scales the stored dashes by the width
        _offset, dashes = line._dash_pattern
        assert list(dashes) == pytest.approx(want, rel=1e-9)


def test_legacy_kinds_and_a_bad_list_leave_the_linestyle_alone() -> None:
    for kind in LEGACY_KINDS:
        assert dash_linestyle({"line": kind}, 1.5) is None
    assert dash_linestyle({"line": "custom"}, 1.5) is None
    assert dash_linestyle({"line": "custom", "dash": [0, 1]}, 1.5) is None
    assert dash_linestyle({"line": "wavy"}, 1.5) is None
    offset, dashes = dash_linestyle({"line": "dashdot"}, 2.0) or (0, ())
    assert offset == 0 and list(dashes) == pytest.approx(
        [6.6, 2.6, 1.75, 2.6]
    )  # Origin's 2 pt lengths / 2


def test_a_page_scaled_line_scales_its_dashes_with_it() -> None:
    ax = matplotlib.figure.Figure().subplots()
    style = dash_linestyle({"line": "shortdash"}, 2.0)
    (line,) = ax.plot([0, 1], [0, 1], linewidth=2.0, linestyle=style)
    line.set_linewidth(4.0)  # figure_page_stat scales widths by k
    assert list(line._dash_pattern[1]) == pytest.approx(
        [11.0, 8.4]
    )  # Origin's 2 pt lengths, scaled by 2


def test_the_origin_marker_is_for_dashed_and_dotted_only() -> None:
    at2 = dash_linestyle({"line": "dashed", "dash": "origin"}, 2.0)
    assert at2 is not None and list(at2[1]) == pytest.approx(
        [5.6, 5.15]
    )  # Origin's 11.2 / 10.3 over 2
    dot = dash_linestyle({"line": "dotted", "dash": "origin"}, 4.0)
    assert dot is not None and list(dot[1]) == pytest.approx([1.7, 4.5])
    wide = dash_linestyle(
        {"line": "dashed", "dash": "origin"}, 10.0
    )  # no 50 pt limit: not a custom list
    assert wide is not None and list(wide[1]) == pytest.approx([5.425, 4.975])
    assert (
        dash_linestyle({"line": "dashed", "dash": [3, 1]}, 2.0) is None
    )  # a list belongs to custom
    assert dash_linestyle({"line": "dashed", "dash": "Origin"}, 2.0) is None
    assert dash_linestyle({"line": "solid", "dash": "origin"}, 2.0) is None
    assert dash_linestyle({"line": "custom", "dash": "origin"}, 2.0) is None
    plain = dash_linestyle({"line": "dashdot", "dash": "origin"}, 2.0)
    assert plain == dash_linestyle({"line": "dashdot"}, 2.0)
    assert dash_pattern("dashed", "origin", 2.0) == [11.2, 10.3]
    assert dash_pattern("dashed", None, 2.0) == [8.0, 4.0]
    assert valid_dash_list("origin") is False
