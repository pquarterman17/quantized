"""The connect line and the curve beside the box of an exported box plot (plan item 53, S19, S20):
the geometry pinned to the canvas's by the shared fixture ``box_connect.json``, the drawing in the
figure, and the route's 422s."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import numpy as np
import pytest
from fastapi.testclient import TestClient

matplotlib.use("Agg")

from quantized.app import create_app  # noqa: E402
from quantized.calc import figure_statplots as fs  # noqa: E402
from quantized.calc.figure_box_connect import (  # noqa: E402
    curve_profile,
    line_paths,
    row_paths,
    row_x,
)

FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "box_connect.json").read_text(encoding="utf-8")
)
URL = "/api/export/statplot-figure"


def test_the_curve_is_the_canvas_curve() -> None:
    for c in FIX["curves"]:
        got = curve_profile(np.array(c["values"]), c["kind"])
        if c["x"] is None:
            assert got is None
            continue
        assert got is not None
        assert got[0] == pytest.approx(c["x"], abs=1e-9)
        assert got[1] == pytest.approx(c["h"], abs=1e-9)
        assert max(got[1]) == pytest.approx(1.0)


def test_the_lines_are_the_canvas_lines() -> None:
    for c in FIX["lines"]:
        ys = [float("nan") if y is None else y for y in c["ys"]]
        got = [[list(p) for p in path] for path in line_paths(c["breaks"], ys)]
        assert got == c["paths"]
    for c in FIX["rows"]:
        rows = [[tuple(p) for p in g] for g in c["rows"]]
        paths = row_paths(c["breaks"], rows)
        assert [[list(p) for p in path] for path in paths] == c["paths"]
        xs = [[row_x(c["at"], c["ticks"][q[0]], q[0], q[2]) for q in path] for path in paths]
        for got, want in zip(xs, c["xs"], strict=True):  # each line ends on the drawn point
            assert got == pytest.approx(want, abs=1e-9)


def _groups() -> list[list[float]]:
    rng = np.random.default_rng(3)
    base = rng.normal(5.0, 1.0, 12)
    return [list(base + k) for k in (0.0, 1.0, 2.5, 3.0)]


def _render(monkeypatch: pytest.MonkeyPatch, **kw: Any) -> tuple[bytes, Any]:
    seen: dict[str, Any] = {}
    real = fs.savefig_bytes

    def spy(fig: Any, *a: Any, **k: Any) -> bytes:
        seen["fig"] = fig
        return real(fig, *a, **k)

    monkeypatch.setattr(fs, "savefig_bytes", spy)
    marks = {"points": "none", "jitter_width": 0.7, "summary": "none", "error_bars": "ci95"}
    png = fs.render_statplot_figure(
        "box", _groups(), labels=list("abcd"), fmt="png", marks=marks,
        point_row_indices=[list(range(12))] * 4, **kw,
    )
    return png, seen["fig"].axes[0]


def _connect(what: str = "mean", **kw: Any) -> dict[str, Any]:
    return {
        "what": what, "p": 90.0, "color": None, "width": 1.5, "dash": None,
        "breaks": [True, False, False, False], **kw,
    }


def _line_ys(ax: Any) -> list[list[float]]:
    return [list(map(float, ln.get_ydata())) for ln in ax.lines if ln.get_zorder() == 5.0]


def test_a_plot_without_connect_or_curve_is_byte_identical(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    plain, _ = _render(monkeypatch)
    assert _render(monkeypatch, box_layout={"looks": [], "curves": [None] * 4})[0] == plain
    assert _render(monkeypatch, box_layout={"looks": [], "connect": None})[0] == plain


@pytest.mark.parametrize("what", ["mean", "median", "percentile", "points"])
def test_the_connect_line_joins_what_it_names(monkeypatch: pytest.MonkeyPatch, what: str) -> None:
    _, ax = _render(monkeypatch, box_layout={"looks": [], "connect": _connect(what)})
    lines = _line_ys(ax)
    if what == "points":
        assert len(lines) == 12 and all(len(y) == 4 for y in lines)
        assert lines[0] == pytest.approx([g[0] for g in _groups()])
    else:
        assert len(lines) == 1 and len(lines[0]) == 4
    if what == "median":
        assert lines[0] == pytest.approx([float(np.median(g)) for g in _groups()])
    if what == "percentile":
        assert lines[0] == pytest.approx([float(np.percentile(g, 90)) for g in _groups()])


def test_a_break_ends_the_line_and_it_replaces_the_connect_means_line(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    layout = {"looks": [], "connect": _connect("mean", breaks=[True, False, True, False])}
    _, ax = _render(monkeypatch, box_layout=layout, show_connect_means=True)
    assert [len(y) for y in _line_ys(ax)] == [2, 2]  # two lines of two boxes, and no dashed one


def test_the_colour_width_and_dash_of_the_line(monkeypatch: pytest.MonkeyPatch) -> None:
    conn = _connect("median", color="#cc3300", width=3.0, dash=[6.0, 3.0])
    layout = {"looks": [], "connect": conn}
    _, ax = _render(monkeypatch, box_layout=layout)
    (ln,) = [x for x in ax.lines if x.get_zorder() == 5.0]
    assert ln.get_color() == "#cc3300" and ln.get_linewidth() == 3.0
    assert ln.get_linestyle() == "--" or ln.is_dashed()


def _curve(**kw: Any) -> dict[str, Any]:
    return {
        "kind": "kernel", "color": "#336699", "fill": "#336699", "fill_alpha": 0.25,
        "width": 1.25, "half": 0.3, **kw,
    }


def test_a_curve_stands_to_the_right_of_its_box(monkeypatch: pytest.MonkeyPatch) -> None:
    curves = [_curve(), None, _curve(kind="normal", half=0.2), None]
    _, ax = _render(monkeypatch, box_layout={"looks": [], "curves": curves})
    outlines = [ln for ln in ax.lines if ln.get_zorder() == 1.5]
    assert len(outlines) == 2
    xs0 = np.asarray(outlines[0].get_xdata(), dtype=float)
    assert xs0.min() >= 1.3  # never over the box
    base = [p for p in ax.patches if p.get_zorder() == 1.5]
    # the baseline is the box's right edge
    assert base[0].get_xy()[:, 0].min() == pytest.approx(1.3, abs=1e-9)
    assert xs0.max() == pytest.approx(1.3 + 1.2 * 0.3, abs=1e-9)  # the peak
    assert base[1].get_xy()[:, 0].min() == pytest.approx(3.2, abs=1e-9)
    assert ax.get_xlim() == pytest.approx((0.5, 4.5))


def test_the_route_refuses_a_wrong_connect_or_curve_and_draws_a_right_one() -> None:
    client = TestClient(create_app())
    body = {"kind": "box", "data": _groups(), "labels": list("abcd"), "fmt": "png"}
    good = {"looks": [], "connect": _connect("mean"), "curves": [_curve(), None, None, None]}
    assert client.post(URL, json={**body, "box_layout": good}).status_code == 200
    bad: list[dict[str, Any]] = [
        {"connect": _connect("area")},
        {"connect": _connect("mean", width=0.0)},
        {"connect": _connect("mean", color="red")},
        {"connect": _connect("percentile", p=101.0)},
        {"curves": [_curve(kind="spline")]},
        {"curves": [_curve(fill="blue")]},
        {"curves": [_curve(half=0.0)]},
    ]
    for layout in bad:
        assert client.post(URL, json={**body, "box_layout": layout}).status_code == 422


def _at(where: str = "right", jitter: float = 0.5) -> dict[str, Any]:
    return {"half": [0.3] * 4, "where": [where] * 4, "jitter": [jitter] * 4, "labels": list("abcd")}


def test_a_line_of_points_ends_on_the_drawn_points(monkeypatch: pytest.MonkeyPatch) -> None:
    from quantized.calc.figure_box_look import point_x
    from quantized.calc.statplots import deterministic_jitter

    wire = _connect("points", at=_at())
    _, ax = _render(monkeypatch, box_layout={"looks": [], "connect": wire})
    first = [ln for ln in ax.lines if ln.get_zorder() == 5.0][0]
    want = [
        point_x("right", deterministic_jitter(0, "abcd"[k]), k + 1.0, 0.3, 0.5) for k in range(4)
    ]
    assert [float(x) for x in first.get_xdata()] == pytest.approx(want)
    assert all(x > k + 1.3 for k, x in enumerate(first.get_xdata()))  # in the column beside the box
    _, ax = _render(monkeypatch, box_layout={"looks": [], "connect": _connect("points")})
    centred = [ln for ln in ax.lines if ln.get_zorder() == 5.0][0]
    # points hidden: the centre
    assert [float(x) for x in centred.get_xdata()] == [1.0, 2.0, 3.0, 4.0]


def test_the_route_refuses_a_placement_that_is_not_parallel() -> None:
    client = TestClient(create_app())
    body = {"kind": "box", "data": _groups(), "labels": list("abcd"), "fmt": "png"}
    ok = {"looks": [], "connect": _connect("points", at=_at())}
    assert client.post(URL, json={**body, "box_layout": ok}).status_code == 200
    short = {**_at(), "jitter": [0.5]}
    for at in (short, {**_at(), "where": ["above"] * 4}):
        layout = {"looks": [], "connect": _connect("points", at=at)}
        assert client.post(URL, json={**body, "box_layout": layout}).status_code == 422
