"""The look of the boxes of an exported box plot (plan item 53, part A): the glyph pinned to the
canvas's by a shared fixture, a plot nobody touched byte-identical, the spacing and the route."""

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
from quantized.calc.figure_box_glyph import box_glyph  # noqa: E402
from quantized.calc.figure_stat_positions import positions_or_slots  # noqa: E402

WIRE = Path(__file__).parent / "fixtures" / "wire"
GLYPHS = json.loads((WIRE / "box_glyph.json").read_text(encoding="utf-8"))["cases"]
URL = "/api/export/statplot-figure"


def _look(**kw: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "style": "box",
        "fill": "#3366cc",
        "fill_alpha": 0.28,
        "edge": "#3366cc",
        "edge_width": 1.25,
        "median": "#3366cc",
        "median_width": 2.0,
        "whisker": "#3366cc",
        "whisker_width": 1.25,
        "whisker_dash": None,
        "cap": 50.0,
        "width": 0.6,
        "outliers": None,
        "mean": None,
        "median_mark": None,
        "percentiles": [],
    }
    return {**base, **kw}


def _groups(n: int = 3) -> list[list[float]]:
    rng = np.random.default_rng(7)
    return [list(rng.normal(5 + i, 1.5, 30)) + [20.0 + i] for i in range(n)]


def _render(monkeypatch: pytest.MonkeyPatch, **kw: Any) -> tuple[bytes, Any]:
    seen: dict[str, Any] = {}
    real = fs.savefig_bytes

    def spy(fig: Any, *a: Any, **k: Any) -> bytes:
        seen["fig"] = fig
        return real(fig, *a, **k)

    monkeypatch.setattr(fs, "savefig_bytes", spy)
    marks = {"points": "outliers", "jitter_width": 0.7, "summary": "none", "error_bars": "ci95"}
    png = fs.render_statplot_figure(
        "box", _groups(), labels=list("abc"), fmt="png", marks=marks, **kw
    )
    return png, seen["fig"].axes[0]


@pytest.mark.parametrize("case", GLYPHS)
def test_the_glyph_is_the_canvas_glyph(case: dict[str, Any]) -> None:
    s = case["stat"]
    got = box_glyph(s, case["cx"], case["hw"], case["style"], case["cap"])
    want = case["glyph"]
    assert (got["body"] is None) == (want["body"] is None)
    pairs = [(got["body"] or [], want["body"] or [])]
    for k in ("ibeam", "whiskers", "caps"):
        pairs += list(zip(got[k], want[k], strict=True))
    pairs.append((got["median"], want["median"]))
    for a, b in pairs:
        assert np.allclose(np.asarray(a, dtype=float), np.asarray(b, dtype=float), atol=1e-8)


def test_a_plot_without_a_look_is_byte_identical(monkeypatch: pytest.MonkeyPatch) -> None:
    plain, _ = _render(monkeypatch)
    assert _render(monkeypatch, box_layout=None)[0] == plain
    assert _render(monkeypatch, box_layout={"looks": [None, None, None], "span": None})[0] == plain


def test_a_looked_box_is_redrawn_and_its_neighbours_are_not(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, plain = _render(monkeypatch)
    n_plain = len(plain.lines)
    looks = [
        None,
        _look(
            style="notched",
            outliers={"shape": "hexagon", "size": 6.0, "fill": "#ff0000", "edge": "#ff0000"},
        ),
        None,
    ]
    _, ax = _render(monkeypatch, box_layout={"looks": looks, "span": None})
    notch = [p for p in ax.patches if len(p.get_xy()) == 11]  # 10 vertices, closed
    assert len(notch) == 1
    assert len(ax.lines) != n_plain  # the middle box's lines were replaced
    # the outlier symbol sits on the box's own centre line
    marks = [
        ln
        for ln in ax.lines
        if ln.get_marker() not in (None, "", "None", " ")
        and ln.get_linestyle() == "None"
        and ln.get_markersize() == 6.0
    ]
    assert marks
    assert all(float(ln.get_xdata()[0]) == pytest.approx(2.0) for ln in marks)


def test_a_wider_axis_keeps_the_boxes_where_the_client_put_them(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    xs = [1.0, 2.6, 4.2]
    looks = [_look(width=0.3), None, _look(style="diamond", width=0.9)]
    _, ax = _render(monkeypatch, x_positions=xs, box_layout={"looks": looks, "span": 4.5})
    assert ax.get_xlim() == pytest.approx((0.5, 5.0))
    assert [float(t) for t in ax.get_xticks()] == pytest.approx(xs)
    last = [p for p in ax.patches if abs(np.asarray(p.get_xy())[:, 0].mean() - 4.2) < 0.05]
    assert len(last) == 1
    xy = np.asarray(last[0].get_xy())
    assert (xy[:, 0].max() - xy[:, 0].min()) == pytest.approx(0.9)
    assert (xy[:, 0].max() + xy[:, 0].min()) / 2 == pytest.approx(4.2)


def test_percentile_symbols_sit_on_the_value(monkeypatch: pytest.MonkeyPatch) -> None:
    mark = {"shape": "cross", "size": 6.0, "fill": None, "edge": "#000000"}
    looks = [_look(percentiles=[{**mark, "p": "max"}, {**mark, "p": 50}]), None, None]
    _, ax = _render(monkeypatch, box_layout={"looks": looks, "span": None})
    ys = sorted(float(ln.get_ydata()[0]) for ln in ax.lines if ln.get_marker() == "x")
    g = np.asarray(_groups()[0])
    assert ys == pytest.approx(sorted([float(g.max()), float(np.median(g))]))


def test_positions_may_use_the_wider_axis_but_not_leave_it() -> None:
    assert positions_or_slots([1.0, 4.4], 2, 4.0) == [1.0, 4.4]
    with pytest.raises(ValueError):
        positions_or_slots([1.0, 4.6], 2, 4.0)
    with pytest.raises(ValueError):
        positions_or_slots([1.0, 2.6], 2)  # the old limit stands without a span


def test_the_route_refuses_a_wrong_look_and_draws_a_right_one() -> None:
    client = TestClient(create_app())
    body = {"kind": "box", "data": _groups(), "labels": list("abc"), "fmt": "svg"}
    good = {"looks": [_look(), None, None], "span": None}
    ok = client.post(URL, json={**body, "box_layout": good})
    assert ok.status_code == 200, ok.text
    for bad in (
        {"looks": [_look(style="round"), None, None]},
        {"looks": [_look(fill="red"), None, None]},
        {"looks": [_look(width=0.0), None, None]},
        {
            "looks": [
                _look(
                    percentiles=[
                        {"p": 1, "shape": "blob", "size": 5, "fill": None, "edge": "#000000"}
                    ]
                ),
                None,
                None,
            ]
        },
        {"looks": [], "span": -1.0},
    ):
        assert client.post(URL, json={**body, "box_layout": bad}).status_code == 422
    assert (
        client.post(URL, json={**body, "box_layout": {"looks": [_look()]}}).status_code == 422
    )  # one entry per box


def _points(**kw: Any) -> dict[str, Any]:
    base = {
        "where": "over",
        "jitter": 1.0,
        "size": 5.0,
        "shape": "square",
        "fill": "#ff0000",
        "edge": "#ff0000",
        "opacity": 0.4,
    }
    return {**base, **kw}


def _scatter_x(ax: Any, size: float) -> list[float]:
    return [
        float(x)
        for ln in ax.lines
        if ln.get_markersize() == size and ln.get_linestyle() == "None"
        for x in ln.get_xdata()
    ]


def test_points_follow_a_box_the_user_made_wider(monkeypatch: pytest.MonkeyPatch) -> None:
    marks = {"points": "all", "jitter_width": 1.0, "summary": "none", "error_bars": "ci95"}
    kw: dict[str, Any] = {"labels": list("abc"), "fmt": "png", "marks": marks}
    seen: dict[str, Any] = {}
    real = fs.savefig_bytes
    monkeypatch.setattr(
        fs, "savefig_bytes", lambda fig, *a, **k: seen.setdefault("fig", fig) and real(fig, *a, **k)
    )
    widths = {}
    for w in (0.3, 0.9):
        seen.clear()
        fs.render_statplot_figure(
            "box", _groups(), box_layout={"looks": [_look(width=w), None, None]}, **kw
        )
        ax = seen["fig"].axes[0]
        xs = [float(x) for x in ax.collections[0].get_offsets()[:, 0]]  # the first box's points
        widths[w] = max(abs(x - 1.0) for x in xs)
    assert widths[0.9] > 2 * widths[0.3]  # the first box's points spread over ITS half width


@pytest.mark.parametrize("where", ["left", "right"])
def test_points_stand_beside_the_box_in_their_own_symbol(
    monkeypatch: pytest.MonkeyPatch, where: str
) -> None:
    marks = {"points": "all", "jitter_width": 0.5, "summary": "none", "error_bars": "ci95"}
    looks = [_look(width=0.5, points=_points(where=where)), None, None]
    seen: dict[str, Any] = {}
    real = fs.savefig_bytes
    monkeypatch.setattr(
        fs, "savefig_bytes", lambda fig, *a, **k: seen.setdefault("fig", fig) and real(fig, *a, **k)
    )
    fs.render_statplot_figure(
        "box",
        _groups(),
        labels=list("abc"),
        fmt="png",
        marks=marks,
        box_layout={"looks": looks, "span": None},
    )
    ax = seen["fig"].axes[0]
    xs = _scatter_x(ax, 5.0)
    assert len(xs) == len(
        _groups()[0]
    )  # every point of the first box, in the look's own marker line
    side = 1.0 if where == "right" else -1.0
    assert all(side * (x - 1.0) > 1.5 * 0.25 - 0.35 * 0.25 - 1e-9 for x in xs)
    line = next(
        ln for ln in ax.lines if ln.get_markersize() == 5.0 and ln.get_linestyle() == "None"
    )
    assert line.get_alpha() == pytest.approx(0.4)


def test_a_point_is_placed_as_the_canvas_places_it() -> None:
    from quantized.calc.figure_box_look import point_x

    cases = json.loads((WIRE / "box_points.json").read_text(encoding="utf-8"))["cases"]
    assert len(cases) == 45
    for c in cases:
        got = point_x(c["where"], c["unit"], 0.0, c["hw"], c["jitter"])
        assert got == pytest.approx(c["offset"], abs=1e-9)
