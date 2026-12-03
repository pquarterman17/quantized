"""The export draws the colour legend where the client decided (``legend_loc`` / ``legend_at`` /
``legend_rows``, ``tests/fixtures/wire/stat_legend_place.json``): in Origin's place, in a corner, or
outside the plot above the ``n=`` captions, and in every case clear of the stars, brackets and boxes
the fixture holds (the estimate the client judges on is conservative for the real legend)."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import matplotlib
import pytest
from fastapi.testclient import TestClient

matplotlib.use("Agg")

from quantized.app import create_app  # noqa: E402
from quantized.calc.figure_stat_page_marks import (  # noqa: E402
    draw_page_marks,
    legend_rows,
    outside_legend_pad,
)

WIRE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_legend_place.json").read_text(
        encoding="utf-8"
    )
)
CASES = WIRE["cases"]


def _marks(case: dict[str, Any]) -> dict[str, Any]:
    e = case["expect"]
    marks: dict[str, Any] = {
        "legend": legend_rows(case["labels"], None),
        "legend_loc": e["loc"],
        "stars": case["stars"],
        "brackets": [{k: b[k] for k in ("x1", "y1", "x2", "y2", "bar")} for b in case["brackets"]],
    }
    if "at" in e:
        marks["legend_at"] = e["at"]
    if "rows" in e:
        marks["legend_rows"] = e["rows"]
    return marks


def _figure(case: dict[str, Any]) -> tuple[Any, Any, list[Any]]:
    """The page's axes with its boxes drawn (patches) and the marks, the figure laid out."""
    import matplotlib.pyplot as plt
    from matplotlib.patches import Rectangle

    fig = plt.figure(figsize=(6.4, 4.2))
    ax = fig.add_axes((0.1, 0.1, 0.85, 0.7))
    n = case["slots"]
    ax.set_xlim(0.5, n + 0.5)
    ax.set_ylim(*WIRE["domain"])
    solids: list[Any] = []
    for k, (lo, q1, q3, hi) in enumerate(case["boxes"], start=1):
        solids.append(ax.add_patch(Rectangle((k - 0.3, q1), 0.6, q3 - q1)))
        solids.append(ax.add_patch(Rectangle((k - 0.01, lo), 0.02, hi - lo)))
    draw_page_marks(ax, n, _marks(case))
    fig.canvas.draw()
    return fig, ax, solids


def _overlap(a: Any, b: Any) -> bool:
    return bool(a.x0 < b.x1 and a.x1 > b.x0 and a.y0 < b.y1 and a.y1 > b.y0)


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_legend_covers_no_star_bracket_or_box(case: dict[str, Any]) -> None:
    fig, ax, solids = _figure(case)
    leg = ax.get_legend()
    box = leg.get_window_extent()
    things = [t.get_window_extent() for t in ax.texts]
    things += [ln.get_window_extent() for ln in ax.lines if ln.get_gid() == "page-bracket"]
    if case["expect"]["loc"] != "outside":  # outside, the boxes are not under it by construction
        things += [s.get_window_extent() for s in solids]
    assert not [t for t in things if _overlap(box, t)]


def test_origins_place_is_the_boxs_top_left_at_the_data_point() -> None:
    case = CASES[0]
    _, ax, _ = _figure(case)
    box = ax.get_legend().get_window_extent()
    px, py = ax.transData.transform((case["expect"]["at"]["x"], case["expect"]["at"]["y"]))
    assert (box.x0, box.y1) == (pytest.approx(px, abs=1.0), pytest.approx(py, abs=1.0))


@pytest.mark.parametrize("name", ["a star under every corner puts the legend outside, in one row",
                                  "long entries that do not fit one row take two"])
def test_an_outside_legend_stands_above_the_axes_in_the_asked_rows(name: str) -> None:
    case = next(c for c in CASES if c["name"] == name)
    _, ax, _ = _figure(case)
    leg = ax.get_legend()
    box, axes = leg.get_window_extent(), ax.get_window_extent()
    assert box.y0 > axes.y1 and box.x0 == pytest.approx(axes.x0, abs=1.0)
    rows = case["expect"]["rows"]
    assert leg._ncols == math.ceil(len(case["labels"]) / rows)


def test_a_title_rises_over_an_outside_legend_and_only_then() -> None:
    outside = {"legend": legend_rows(["a"], None), "legend_loc": "outside", "legend_rows": 2}
    assert outside_legend_pad(outside) is not None
    one = outside_legend_pad({**outside, "legend_rows": 1}) or 0
    assert (outside_legend_pad(outside) or 0) > one
    assert outside_legend_pad({**outside, "legend_loc": "upper left"}) is None
    assert outside_legend_pad(None) is None


@pytest.mark.parametrize(
    "marks",
    [
        {"legend": [("a", "C0")], "legend_loc": "at"},
        {"legend": [("a", "C0")], "legend_loc": "at", "legend_at": {"x": float("nan"), "y": 1.0}},
        {"legend": [("a", "C0")], "legend_loc": "outside", "legend_rows": 3},
    ],
)
def test_a_placement_it_cannot_honour_is_refused_not_moved(marks: dict[str, Any]) -> None:
    import matplotlib.pyplot as plt

    ax = plt.figure().add_axes((0.1, 0.1, 0.8, 0.8))
    with pytest.raises(ValueError):
        draw_page_marks(ax, 3, marks)


def test_the_export_request_takes_the_placement_and_checks_it() -> None:
    client = TestClient(create_app())

    def post(**extra: Any) -> Any:
        body = {"kind": "box", "data": [[1.0, 2.0, 3.0], [2.0, 3.0, 4.0]], "labels": ["a", "b"],
                "fmt": "svg", "color_legend": ["x", "y"], "y_domain": [0, 10], **extra}
        return client.post("/api/export/statplot-figure", json=body)

    r = post(legend_loc="outside", legend_rows=2, title="T")
    assert r.status_code == 200, r.text
    assert post(legend_loc="at", legend_at={"x": 1.0, "y": 9.0}).status_code == 200
    assert post(legend_loc="at").status_code == 422
    assert post(legend_loc="outside", legend_rows=3).status_code == 422
