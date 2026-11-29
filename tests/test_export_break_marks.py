"""Colour-by and size-by on an axis break -- canvas <-> export parity, BACKEND half.

``frontend/src/components/Stage/MultiPanelStage.breakMarks.test.tsx`` draws the real break
panels and builds the Stage's export request, and pins both as
``tests/fixtures/wire/break_marks.json``. This file renders each request and reads every
panel's scatter points back out of the figure: the x, the marker diameter and the fill of each
point must be the screen's (the fill is checked against matplotlib's viridis at the screen's
own z, lo and hi -- an independent computation), panel by panel, over ONE scale for the whole
row. The colour range and the size range are those of the whole analysis view, not of a panel.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.colors import to_hex

from quantized.app import app

client = TestClient(app)
CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "break_marks.json").read_text("utf-8")
)["cases"]
SERIES_COLOR = "#336699"


def _figure(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json={**body, "fmt": "svg"})
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1]


def _panels(fig: Any) -> list[list[dict[str, Any]]]:
    out = []
    for ax in fig.axes:
        if not ax.lines:  # the colourbar's axes
            continue
        pts: list[dict[str, Any]] = []
        for coll in ax.collections:
            sizes, faces = coll.get_sizes(), coll.get_facecolor()
            for j, (x, _y) in enumerate(coll.get_offsets()):
                if not np.isfinite(x):  # the colour-by legend entry's off-plot proxy points
                    continue
                s = sizes[j if len(sizes) > 1 else 0]
                pts.append({
                    "x": float(x),
                    "diam": float(np.sqrt(s)),
                    "fill": to_hex(faces[j if len(faces) > 1 else 0]),
                })
        out.append(sorted(pts, key=lambda p: p["x"]))
    return out


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_each_panel_draws_the_screens_points(
    case: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    fig = _figure(monkeypatch, case["request"])
    panels = _panels(fig)
    screen = case["screen"]["panels"]
    assert len(panels) == len(screen) == 2
    cmap = matplotlib.colormaps["viridis"]
    for got, want in zip(panels, screen, strict=True):
        assert [p["x"] for p in got] == pytest.approx(want["x"])
        if want["diam"] is not None:
            assert [p["diam"] for p in got] == pytest.approx(want["diam"])
        if want["z"] is None:
            assert {p["fill"] for p in got} == {SERIES_COLOR}
            continue
        lo, hi = want["lo"], want["hi"]
        expect = [to_hex(cmap((z - lo) / (hi - lo))) for z in want["z"]]
        assert [p["fill"] for p in got] == expect


def test_one_colourbar_spans_the_whole_row(monkeypatch: pytest.MonkeyPatch) -> None:
    case = next(c for c in CASES if "colour-by only" in c["name"])
    fig = _figure(monkeypatch, case["request"])
    bars = [a for a in fig.axes if not a.lines]
    assert len(bars) == 1
    assert (bars[0].get_ylim()[0], bars[0].get_ylim()[1]) == pytest.approx((0.0, 110.0))


def test_a_colour_by_series_draws_no_line_and_a_size_by_series_keeps_its(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    by_name = {c["name"]: c for c in CASES}
    colour = _figure(monkeypatch, by_name["colour-by only"]["request"])
    size = _figure(monkeypatch, by_name["size-by only"]["request"])
    assert all(ln.get_linestyle() == "None" for a in colour.axes for ln in a.lines)
    assert any(ln.get_linestyle() == "-" for a in size.axes for ln in a.lines)


def test_without_the_arrays_the_panels_draw_plain(monkeypatch: pytest.MonkeyPatch) -> None:
    body = json.loads(json.dumps(CASES[0]["request"]))
    for style in body["series_styles"]:
        style.pop("color_by", None)
        style.pop("size_by", None)
    assert all(not p for p in _panels(_figure(monkeypatch, body)))


def test_row_states_ride_on_top_of_the_scale(monkeypatch: pytest.MonkeyPatch) -> None:
    body = json.loads(json.dumps(CASES[0]["request"]))
    n = len(body["dataset"]["time"])
    body["series_styles"][0]["row_colors"] = ["#ff0000"] + [None] * (n - 1)
    body["series_styles"][0]["row_markers"] = [None] * n
    first = _panels(_figure(monkeypatch, body))[0]
    assert first[0]["fill"] == "#ff0000"  # row 0 takes its own colour
    plain = _panels(_figure(monkeypatch, CASES[0]["request"]))[0]
    # the rest keep the scale
    assert [p["fill"] for p in first[1:]] == [p["fill"] for p in plain[1:]]


def test_a_greyed_excluded_row_is_drawn_on_its_own_panel(monkeypatch: pytest.MonkeyPatch) -> None:
    """The grey build appends the excluded rows as a ghost channel (``lib/excludedRowsExport``);
    the break renderer cuts it by x like any series, so row 3 (y = 7) lands on the left panel."""
    xs = [0, 1, 2, 4, 5, 106, 107, 3]  # kept rows, then the excluded row last
    nan = None
    body = {
        "dataset": {
            "time": xs,
            "values": [[1, nan], [3, nan], [5, nan], [9, nan], [11, nan], [13, nan], [15, nan],
                       [nan, 7]],
            "labels": ["y", "y (excluded)"], "units": ["", ""], "metadata": {},
        },
        "y_keys": [0, 1],
        "series_styles": [None, {"color": "#9a9a9a", "line": "none", "width": 0, "marker": True}],
        "overrides": {"x_breaks": [[5, 105]]},
    }
    fig = _figure(monkeypatch, body)
    left, right = [a for a in fig.axes if a.lines]
    ghost = left.lines[1]
    drawn = [(float(x), float(y)) for x, y in zip(*ghost.get_data(), strict=True) if np.isfinite(y)]
    assert drawn == [(3.0, 7.0)]
    assert all(not np.isfinite(y) for y in right.lines[1].get_ydata())


GREY = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "break_marks.json").read_text("utf-8")
)["grey"]


def _finite(xs: Any, ys: Any) -> list[tuple[float, float]]:
    pairs = zip(xs, ys, strict=True)
    return sorted((float(x), float(y)) for x, y in pairs if y is not None and np.isfinite(y))


@pytest.mark.parametrize("case", GREY, ids=[c["name"] for c in GREY])
def test_a_segment_excluded_whole_is_a_panel_on_both_sides(
    case: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    """The screen and the export panel the FULL rows' x, so a segment whose every row is
    excluded is a panel holding only its companion points, on both sides."""
    fig = _figure(monkeypatch, case["request"])
    axes = [a for a in fig.axes if a.lines]
    screen = case["screen"]["panels"]
    assert len(axes) == len(screen) == 3
    for ax, want in zip(axes, screen, strict=True):
        kept, ghost = ax.lines[0], ax.lines[1]
        assert _finite(*kept.get_data()) == _finite(want["x"], want["kept"])
        assert _finite(*ghost.get_data()) == _finite(want["x"], want["ghost"] or [None] * 3)


def _legend(fig: Any) -> Any:
    legends = [a.get_legend() for a in fig.axes if a.get_legend()]
    assert len(legends) == 1
    return legends[0]


def test_a_colour_by_series_has_the_flat_plots_scatter_legend_handle(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The flat export's legend entry for a colour-by series is its colour-mapped scatter;
    the break export gives the same kind of handle (colours spanning the scale), once, and keeps
    the series' own invisible line out of the legend."""
    from matplotlib.collections import PathCollection

    named = next(c for c in CASES if "colour-by only" in c["name"])
    request = json.loads(json.dumps(named["request"]))
    request["y_keys"] = [0, 2]
    request["series_styles"] = [request["series_styles"][0], None]
    request["overrides"].pop("legend")  # the default legend (a typed one is not drawn on a break)
    label = request["dataset"]["labels"][0]
    brk = _legend(_figure(monkeypatch, request))
    flat_overrides = {k: v for k, v in request["overrides"].items() if k != "x_breaks"}
    flat = _legend(_figure(monkeypatch, {**request, "overrides": flat_overrides}))
    names = [t.get_text() for t in brk.get_texts()]
    assert names.count(label) == 1
    assert sorted(names) == sorted(t.get_text() for t in flat.get_texts())
    handle = brk.legend_handles[names.index(label)]
    assert isinstance(handle, PathCollection)
    flat_handle = flat.legend_handles[[t.get_text() for t in flat.get_texts()].index(label)]
    assert type(handle) is type(flat_handle)
    cmap = matplotlib.colormaps["viridis"]
    got = [to_hex(c) for c in handle.get_facecolor()]
    assert got[0] == to_hex(cmap(0.0)) and got[-1] == to_hex(cmap(1.0))
