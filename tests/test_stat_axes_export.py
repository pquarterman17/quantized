"""The page's axis settings on a statistics figure (plan item 53: P35, P48, S28).

The request carries the canvas's own axis object as ``stat_axes`` (``fixtures/wire/stat_axes.json``;
the screen and the request half is ``lib/statAxisView.test.ts`` and
``components/Stage/statAxes.wiring.test.tsx``). Every flat kind applies it; a request with none is
byte-identical to what it always was.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import matplotlib
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_stat_axes import apply_stat_axes

matplotlib.use("Agg")
client = TestClient(app)
WIRE = Path(__file__).parent / "fixtures" / "wire"
FIX = json.loads((WIRE / "stat_axes.json").read_text(encoding="utf-8"))
VIEW = FIX["view"]
G1, G2 = [1.0, 2.0, 3.5, 4.0, 5.5], [2.0, 3.0, 4.5, 6.0, 7.5]
STAT, CAT = "/api/export/statplot-figure", "/api/export/categorical-figure"
REQUESTS = {
    "box": (STAT, {"kind": "box", "data": [G1, G2], "labels": ["a", "b"]}),
    "violin": (STAT, {"kind": "violin", "data": [G1, G2], "labels": ["a", "b"]}),
    "histogram": (STAT, {"kind": "histogram", "data": [G1, G2], "labels": ["u", "v"], "bins": 4}),
    "bar": (CAT, {"groups": ["a", "b"], "series": ["m1"], "values": [[1.0], [3.0]]}),
}


def _texts(svg: str) -> list[str]:
    return re.findall(r"<text\b[^>]*>([^<]*)</text>", svg)


@pytest.mark.parametrize("kind", list(REQUESTS))
def test_typed_titles_and_prefixed_ticks_reach_the_figure(kind: str) -> None:
    route, body = REQUESTS[kind]
    req = {**body, "fmt": "svg", "x_label": "g", "y_label": "v", "stat_axes": VIEW}
    res = client.post(route, json=req)
    assert res.status_code == 200, res.text
    texts = _texts(res.text)
    # both typed titles replace the plot's own names
    assert "Group name" in texts and "Signal (a.u.)" in texts, texts
    assert any(t.startswith("$") for t in texts), texts  # the typed prefix is on the value axis


@pytest.mark.parametrize("kind", list(REQUESTS))
def test_no_axis_settings_is_byte_identical(kind: str) -> None:
    route, body = REQUESTS[kind]
    plain = client.post(route, json={**body, "fmt": "png", "dpi": 60})
    explicit = client.post(route, json={**body, "fmt": "png", "dpi": 60, "stat_axes": None})
    assert plain.status_code == explicit.status_code == 200
    assert plain.content == explicit.content
    typed = client.post(route, json={**body, "fmt": "png", "dpi": 60, "stat_axes": VIEW})
    assert typed.content != plain.content


def _fig(frame: bool = True):  # type: ignore[no-untyped-def]
    from matplotlib.figure import Figure

    fig = Figure()
    ax = fig.subplots()
    ax.plot([0, 1, 2], [1, 5, 9])
    ax.set_xlabel("x")
    ax.set_ylabel("y")
    return fig, ax


def test_range_step_reversal_and_frame_land_on_the_axes() -> None:
    fig, ax = _fig()
    apply_stat_axes(fig, VIEW)
    assert ax.get_ylim() == (0.0, 12.0)
    assert [float(t) for t in ax.get_yticks() if 0 <= t <= 12] == [0.0, 4.0, 8.0, 12.0]
    assert ax.get_ylabel() == "Signal (a.u.)" and ax.get_xlabel() == "Group name"
    assert ax.yaxis.label.get_fontweight() == "bold"
    assert not ax.spines["top"].get_visible() and not ax.spines["right"].get_visible()
    assert ax.yaxis.get_ticklabels()[0].get_fontsize() == pytest.approx(12.0)  # 16 px -> 12 pt
    fig2, ax2 = _fig()
    apply_stat_axes(fig2, {"y": {"lim": [None, 20], "reversed": True}})
    assert ax2.get_ylim()[0] == 20.0 < ax2.get_ylim()[1] + 20.0  # reversed: the typed top first


@pytest.mark.parametrize(
    "frame,visible",
    [
        (["left"], {"left"}),  # an imported page that draws the left axis only (F-1260)
        (["bottom", "left"], {"bottom", "left"}),
        (["top", "right"], {"top", "right"}),
        (False, {"bottom", "left"}),  # the page's axis box off
    ],
)
def test_the_frame_is_drawn_on_the_sides_the_page_names(frame: object, visible: set[str]) -> None:
    fig, ax = _fig()
    apply_stat_axes(fig, {"frame": frame})
    assert {s for s in ("bottom", "top", "left", "right") if ax.spines[s].get_visible()} == visible


def test_no_frame_key_and_an_empty_list_keep_the_full_box() -> None:
    for spec in ({}, {"frame": None}, {"frame": []}):
        fig, ax = _fig()
        apply_stat_axes(fig, spec)
        assert all(ax.spines[s].get_visible() for s in ("bottom", "top", "left", "right"))


def test_a_frame_with_an_unknown_side_is_a_422() -> None:
    route, body = REQUESTS["box"]
    res = client.post(route, json={**body, "stat_axes": {"frame": ["middle"]}})
    assert res.status_code == 422


def test_a_range_that_crosses_itself_is_not_drawn() -> None:
    fig, ax = _fig()
    before = ax.get_ylim()
    apply_stat_axes(fig, {"y": {"lim": [10, 2]}})
    assert ax.get_ylim() == before


def test_empty_or_absent_changes_nothing() -> None:
    fig, ax = _fig()
    before = (ax.get_xlim(), ax.get_ylim(), ax.get_ylabel())
    apply_stat_axes(fig, None)
    apply_stat_axes(fig, {})
    assert (ax.get_xlim(), ax.get_ylim(), ax.get_ylabel()) == before


def test_a_malformed_axis_object_is_a_422() -> None:
    route, body = REQUESTS["box"]
    res = client.post(route, json={**body, "stat_axes": {"y": {"step": -1}}})
    assert res.status_code == 422


def test_a_lone_axes_takes_a_typed_title_the_plot_drew_none_for() -> None:
    from matplotlib.figure import Figure

    fig = Figure()
    ax = fig.subplots()
    ax.plot([0, 1], [0, 1])  # a half violin's group axis has no title of its own
    apply_stat_axes(fig, {"x": {"title": "Condition"}})
    assert ax.get_xlabel() == "Condition"


DASHES = ["solid", "dash", "dot", "dashdot", "dashdotdot", "shortdash", "shortdot", "shortdashdot"]


@pytest.mark.parametrize("dash", DASHES)
def test_every_grid_dash_kind_the_popup_offers_is_accepted(dash: str) -> None:
    route, body = REQUESTS["box"]
    grid = {"major": True, "minor": False, "dash": dash}
    view = {"y": {"lim": [0, 9], "grid": grid}}
    res = client.post(route, json={**body, "fmt": "png", "dpi": 40, "stat_axes": view})
    assert res.status_code == 200, res.text


def test_the_canvas_own_domain_and_major_ticks_reach_the_axes() -> None:
    """With no typed step the figure ticks where the screen does (`resolved` in the fixture)."""
    res = FIX["resolved"]
    fig, ax = _fig()
    apply_stat_axes(fig, {"y": {"lim": res["yLim"], **res["y"]}})
    assert ax.get_ylim() == tuple(res["y"]["domain"])
    assert [float(t) for t in ax.get_yticks() if 0 <= t <= 16] == res["y"]["ticks"]
    fig2, ax2 = _fig()
    # a typed step wins over the positions
    apply_stat_axes(fig2, {"y": {"lim": res["yLim"], "step": 4, **res["y"]}})
    assert [float(t) for t in ax2.get_yticks() if 0 <= t <= 16] == [0.0, 4.0, 8.0, 12.0, 16.0]


@pytest.mark.parametrize("kind", ["box", "bar"])
def test_a_title_the_page_proves_hidden_is_not_drawn(kind: str) -> None:
    route, body = REQUESTS[kind]
    req = {**body, "fmt": "svg", "x_label": "group-caption", "y_label": "v"}
    assert "group-caption" in _texts(client.post(route, json=req).text)
    hidden = client.post(route, json={**req, "stat_axes": {"x": {"blank": True}}})
    assert hidden.status_code == 200, hidden.text
    assert "group-caption" not in _texts(hidden.text)

