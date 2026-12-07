"""Plan item 54 -- the axis line, tick look, opposite side and grid look, the BACKEND half.

``frontend/src/lib/axisLinesFixture.test.ts`` records the validator's cases, what the canvas
draws for each (in points) and the export request for a real view in ``axis_lines.json``. Here
``clean_lines`` must agree with the canvas validator, and a real matplotlib draw -- through the
real route for the request -- must show the same points.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")

import matplotlib.figure  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from matplotlib.colors import to_hex  # noqa: E402

from quantized.app import app  # noqa: E402
from quantized.calc.axis_extras import apply_axis_extras  # noqa: E402
from quantized.calc.axis_lines import clean_lines, line_shown, without_opposite  # noqa: E402
from quantized.calc.axis_style import apply_axis_style  # noqa: E402
from quantized.routes.export_figures_schema import TickFormatSpec  # noqa: E402

client = TestClient(app)
FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "axis_lines.json").read_text(encoding="utf-8")
)


def _axes(fmt: dict[str, Any]) -> Any:
    fig, ax = plt.subplots()
    ax.plot([0, 9], [0, 9])
    apply_axis_extras(ax, fmt, None)
    apply_axis_style(ax, "x", fmt, side="bottom")
    return ax


def _fmt(case: dict[str, Any]) -> dict[str, Any]:
    fmt: dict[str, Any] = {"mode": "auto", "digits": 2, "lines": case["lines"]}
    if case["ticks"]:
        fmt["ticks"] = case["ticks"]
    if case["minor"]:
        fmt["minor"] = case["minor"]
    return fmt


def _direction(tick: dict[str, Any]) -> str:
    if tick["inPt"] and tick["outPt"]:
        return "inout"
    return "in" if tick["inPt"] else "out"


@pytest.mark.parametrize("case", FIXTURE["cases"], ids=lambda c: json.dumps(c["lines"])[:60])
def test_clean_lines_agrees_with_the_canvas(case: dict[str, Any]) -> None:
    assert clean_lines(case["lines"]) == case["clean"]
    spec = TickFormatSpec(lines=case["lines"])  # an invalid piece is dropped, never a 422
    assert (spec.lines is None) == (case["clean"] is None)


@pytest.mark.parametrize("case", FIXTURE["cases"], ids=lambda c: json.dumps(c["lines"])[:60])
def test_matplotlib_draws_what_the_canvas_draws(case: dict[str, Any]) -> None:
    canvas = case["canvas"]
    ax = _axes(_fmt(case))
    spine = ax.spines["bottom"]
    if canvas is None:  # nothing valid: the axis is as it was
        assert spine.get_visible() and ax.xaxis._major_tick_kw.get("size") is None
        return
    clean = case["clean"]
    if canvas["show"] is not None:
        assert spine.get_visible() is canvas["show"]
    if "width" in (clean.get("line") or {}):
        assert spine.get_linewidth() == pytest.approx(canvas["lineWidthPt"])
    if canvas["color"]:
        assert to_hex(spine.get_edgecolor()) == canvas["color"]
    major = ax.xaxis._major_tick_kw
    if not canvas["major"]["on"]:
        assert major["size"] == 0
    elif "length" in (clean.get("major") or {}):
        assert major["size"] == pytest.approx(canvas["major"]["outPt"] + canvas["major"]["inPt"])
        assert major["tickdir"] == {"in": "in", "out": "out", "inout": "inout"}[
            _direction(canvas["major"])
        ]
    if "width" in (clean.get("major") or {}):
        assert major["width"] == pytest.approx(canvas["major"]["widthPt"])
    minor = ax.xaxis._minor_tick_kw
    if case["minor"] and "length" in (clean.get("minor") or {}):
        assert minor["size"] == pytest.approx(canvas["minor"]["outPt"] + canvas["minor"]["inPt"])
    if case["minor"] and "width" in (clean.get("minor") or {}):
        assert minor["width"] == pytest.approx(canvas["minor"]["widthPt"])


def test_a_line_width_or_colour_shows_the_line_like_the_canvas() -> None:
    assert line_shown({"width": 2}) is True
    assert line_shown({"show": False, "width": 2}) is False
    assert line_shown({}) is None
    assert line_shown(None) is None


def test_an_untouched_axis_is_as_it_was() -> None:
    plain = {"mode": "auto", "digits": 2, "minor": 3}
    for lines in (None, {}, {"line": {"width": -1}}, "x"):
        a, b = _axes(plain), _axes({**plain, "lines": lines})
        assert a.xaxis._major_tick_kw == b.xaxis._major_tick_kw
        assert a.xaxis._minor_tick_kw == b.xaxis._minor_tick_kw
        assert a.spines["bottom"].get_linewidth() == b.spines["bottom"].get_linewidth()
        assert a.spines["top"].get_visible() == b.spines["top"].get_visible()


def test_a_crossing_axis_keeps_its_own_look() -> None:
    ax = _axes({"mode": "auto", "digits": 2, "cross": 1.0, "lines": {"line": {"width": 4}}})
    assert ax.spines["bottom"].get_linewidth() != 4


def test_the_opposite_side_is_not_drawn_where_it_is_taken() -> None:
    fmt = {"mode": "auto", "digits": 2, "lines": {"opposite": {"line": True, "ticks": True}}}
    top = {"kind": "reciprocal"}
    ax = _axes({**fmt, "top": top})
    assert ax.xaxis._major_tick_kw.get("tick2On") is not True
    assert without_opposite(fmt)["lines"] == {}  # type: ignore[index]
    assert without_opposite({"mode": "auto"}) == {"mode": "auto", "_side_taken": True}
    assert without_opposite(None) is None


def test_the_export_draws_the_canvas_axes(monkeypatch: pytest.MonkeyPatch) -> None:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=FIXTURE["request"])
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    ax = kept[-1].axes[0]
    xl = FIXTURE["request"]["x_fmt"]["lines"]
    assert ax.spines["bottom"].get_linewidth() == pytest.approx(xl["line"]["width"])
    assert to_hex(ax.spines["bottom"].get_edgecolor()) == xl["line"]["color"]
    assert ax.spines["top"].get_visible()
    # the opposite line takes the axis' own look
    assert to_hex(ax.spines["top"].get_edgecolor()) == xl["line"]["color"]
    assert ax.xaxis._major_tick_kw["tick2On"] is True
    assert ax.xaxis._major_tick_kw["label2On"] is True
    assert ax.xaxis._major_tick_kw["size"] == pytest.approx(xl["major"]["length"])
    assert ax.xaxis._minor_tick_kw["tickdir"] == "in"
    yl = FIXTURE["request"]["y_fmt"]["lines"]
    assert ax.spines["left"].get_linewidth() == pytest.approx(yl["line"]["width"])
    assert ax.yaxis._major_tick_kw["tick2On"] is True
    assert ax.yaxis._major_tick_kw["size"] == pytest.approx(yl["major"]["length"])
    g = FIXTURE["grid"]
    major = ax.xaxis.get_gridlines()[0]
    assert major.get_linewidth() == pytest.approx(g["canvas"]["major"]["widthPt"])
    assert to_hex(major.get_color()) == g["canvas"]["major"]["stroke"]
    minor = ax.xaxis.get_gridlines()
    minor_lines = [ln for ln in ax.xaxis.get_minorticklines()]  # noqa: C416
    assert minor_lines  # minor ticks exist for the minor count
    mgrid = [t.gridline for t in ax.xaxis.get_minor_ticks()]
    assert mgrid and minor
    assert mgrid[0].get_linewidth() == pytest.approx(g["grid"]["minorWidth"])
    assert to_hex(mgrid[0].get_color()) == g["grid"]["minorColor"]
    # dash-dot at the line's own width, as the shared dash list (``calc.figure_dash``)
    on_off = mgrid[0]._dash_pattern[1]
    assert tuple(on_off) == pytest.approx((6.6, 2, 2, 2.1))  # 0.5 pt: the floor, the 1 pt set


def _axes_for(idx: int, fmt: dict[str, Any]) -> Any:
    fig, ax = plt.subplots()
    ax.plot([0, 10], [0, 10])
    apply_axis_extras(ax, fmt, fmt) if idx == 0 else apply_axis_extras(ax, None, fmt)
    if idx == 0:
        apply_axis_style(ax, "x", fmt, side="bottom")
    else:
        apply_axis_style(ax, "y", fmt, side="left")
    return ax


@pytest.mark.parametrize("case", FIXTURE["labels"], ids=lambda c: json.dumps(c["lines"])[:60])
def test_tick_labels_agree_with_the_canvas(case: dict[str, Any]) -> None:
    assert clean_lines(case["lines"]) == case["clean"]
    plan = case["plan"]
    fmt: dict[str, Any] = {"mode": "auto", "digits": 2, "lines": case["lines"]}
    if case["rotate"]:
        fmt["rotate"] = case["rotate"]
    if plan and plan["special"]:
        fmt["custom"] = {"at": [0.0, 5.0, 10.0]}
    ax = _axes_for(case["idx"], fmt)
    axis = ax.xaxis if case["idx"] == 0 else ax.yaxis
    kw = axis._major_tick_kw
    if plan is None:  # the canvas has nothing to draw itself: matplotlib is as it was
        assert "labelcolor" not in kw and kw.get("label1On", True) is True
        return
    assert kw.get("label1On", True) is plan["show"]
    if plan["color"]:
        assert kw["labelcolor"] == plan["color"]
    if plan["family"]:
        assert kw["labelfontfamily"][0].startswith(plan["family"].split()[0])
    if plan["bold"]:
        assert axis.get_major_ticks()[0].label1.get_fontweight() == "bold"
    if plan["rotate"]:
        assert kw["labelrotation"] == pytest.approx(plan["rotate"])
    for sp in plan["special"]:
        locs = list(axis.get_majorticklocs())
        tick = axis.get_major_ticks(len(locs))[locs.index(sp["at"])]
        if sp.get("color"):
            assert to_hex(tick.label1.get_color()) == sp["color"]
            assert to_hex(tick.tick1line.get_color()) == sp["color"]
        if sp.get("length") is not None:
            assert tick.tick1line.get_markersize() == pytest.approx(sp["length"])
        if sp.get("grid") is not None:
            assert tick.gridline.get_visible()
            g = sp["grid"]
            if g.get("color"):
                assert to_hex(tick.gridline.get_color()) == g["color"]
            if g.get("width"):
                assert tick.gridline.get_linewidth() == pytest.approx(g["width"])


def test_the_export_draws_labels_and_special_ticks(monkeypatch: pytest.MonkeyPatch) -> None:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=FIXTURE["request"])
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    ax = kept[-1].axes[0]
    xl = FIXTURE["request"]["x_fmt"]["lines"]
    assert ax.xaxis._major_tick_kw["labelcolor"] == xl["labels"]["color"]
    sp = xl["special"][0]
    locs = list(ax.xaxis.get_majorticklocs())
    tick = ax.xaxis.get_major_ticks(len(locs))[locs.index(sp["at"])]
    assert to_hex(tick.tick1line.get_color()) == sp["color"]
    assert tick.tick1line.get_markersize() == pytest.approx(sp["length"])
    assert tick.gridline.get_visible()
    assert to_hex(tick.gridline.get_color()) == sp["grid"]["color"]
    assert ax.yaxis._major_tick_kw["labelrotation"] == FIXTURE["request"]["y_fmt"]["rotate"]
    ylabels = FIXTURE["request"]["y_fmt"]["lines"]["labels"]
    assert ax.yaxis._major_tick_kw["labelcolor"] == ylabels["color"]
