"""Origin page labels on the exported page (F-368), against the screen's wire case."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app
from quantized.calc import figure_page as fp
from quantized.calc.figure import style_rc
from quantized.calc.figure_page_label_numbers import clear_of_numbers, tick_number_boxes
from quantized.calc.figure_page_labels import (
    clear_labels_of_titles,
    clear_page_label,
    page_label_xy,
)
from quantized.calc.figure_render import render_scope
from quantized.calc.figure_styles import figure_style

F = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "page_labels.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("c", F["cases"], ids=lambda c: c["name"])
def test_the_position_function_is_the_wire_case(c: dict[str, Any]) -> None:
    assert page_label_xy(c["rect"], c["u"], c["v"]) == pytest.approx((c["x"], c["y"]))


@pytest.mark.parametrize("c", F["cases"], ids=lambda c: c["name"])
def test_screen_and_export_put_a_label_at_the_same_offset_in_frame_fractions(
    c: dict[str, Any],
) -> None:
    sx, sy = page_label_xy(F["agree"]["screen_px"], c["u"], c["v"])
    left, top, width, height = F["agree"]["screen_px"]
    ex, ey = page_label_xy(F["agree"]["export_rect"], c["u"], c["v"])
    el, et, ew, eh = F["agree"]["export_rect"]
    assert ((sx - left) / width, (sy - top) / height) == pytest.approx((c["u"], c["v"]))
    assert ((ex - el) / ew, (ey - et) / eh) == pytest.approx((c["u"], c["v"]))


@pytest.mark.parametrize("c", F["clear"]["cases"], ids=lambda c: c["name"])
def test_a_label_on_the_frame_edge_or_the_tick_numbers_stands_over_the_frame(
    c: dict[str, Any],
) -> None:
    k = F["clear"]
    box = (c["x"], c["y"], k["w"], k["h"])
    got = clear_page_label(k["rect"], *box, k["band"], k["gap"], c.get("avoid", []))
    assert got == pytest.approx((c["to_x"], c["to_y"]))


def _panel(rect: tuple[float, float, float, float], labels: list[dict[str, Any]] | None) -> Any:
    x = np.linspace(0, 1, 5)
    return fp.PagePanel(x=x, series=[("s", x)], row=0, col=0, page_rect=rect, page_labels=labels)


def _built(panels: list[Any]) -> Any:
    st = figure_style("default")
    with render_scope(style_rc(st, {})):
        fig = fp._build_page_figure(
            panels,
            free_placement=True,
            w=6.0,
            h=4.0,
            rows=1,
            cols=1,
            st=st,
            label_format="none",
            label_pos="nw",
        )
        fig.canvas.draw()
        return fig


def _label_texts(fig: Any) -> list[Any]:
    return [t for t in fig.texts if t.get_gid() == "page_label"]


@pytest.mark.parametrize("c", F["cases"], ids=lambda c: c["name"])
def test_the_exported_label_sits_where_the_function_says(c: dict[str, Any]) -> None:
    rect = (0.2, 0.15, 0.6, 0.6)
    fig = _built([_panel(rect, [{"text": "(a)", "u": c["u"], "v": c["v"]}])])
    (t,) = _label_texts(fig)
    x, y = page_label_xy(rect, c["u"], c["v"])
    px, py = t.get_position()
    assert px == pytest.approx(x)
    moved = py != pytest.approx(1 - y)  # on the frame's edge or tick numbers: over the frame
    if moved:
        assert t.get_window_extent().y0 / fig.bbox.height >= 1 - rect[1] - 1e-9
    assert (t.get_va(), t.get_ha()) == ("top", "left")
    assert t.get_text() == "(a)"


def test_the_label_follows_its_own_panel_when_the_frame_moves() -> None:
    a = _built([_panel((0.1, 0.1, 0.3, 0.3), [{"text": "(a)", "u": -0.1, "v": -0.3}])])
    b = _built([_panel((0.5, 0.4, 0.4, 0.5), [{"text": "(a)", "u": -0.1, "v": -0.3}])])
    (ta,), (tb,) = _label_texts(a), _label_texts(b)
    assert ta.get_position() == pytest.approx((0.1 - 0.03, 1 - (0.1 - 0.09)))
    assert tb.get_position() == pytest.approx((0.5 - 0.04, 1 - (0.4 - 0.15)))


def test_a_panel_without_labels_draws_none() -> None:
    assert _label_texts(_built([_panel((0.1, 0.1, 0.5, 0.5), None)])) == []


def test_a_blank_or_non_finite_label_is_not_drawn() -> None:
    labels = [{"text": "  ", "u": 0, "v": 0}, {"text": "x", "u": float("nan"), "v": 0}]
    assert _label_texts(_built([_panel((0.1, 0.1, 0.5, 0.5), labels)])) == []


def _body(labels: list[dict[str, Any]]) -> dict[str, Any]:
    x = [10.0, 10.02, 10.04, 10.06]
    data = {
        "time": x,
        "values": [[100.0], [120.0], [95.0], [110.0]],
        "labels": ["I"],
        "units": ["c"],
    }
    fig = {"dataset": data}
    return {
        "rows": 1,
        "cols": 1,
        "fmt": "svg",
        "panels": [
            {
                "figure": fig,
                "row": 0,
                "col": 0,
                "page_rect": [0.2, 0.2, 0.6, 0.6],
                "page_labels": labels,
            }
        ],
    }


def test_the_route_accepts_page_labels_and_draws_them_in_the_svg() -> None:
    client = TestClient(create_app())
    r = client.post("/api/export/figure-page", json=_body([{"text": "(q)", "u": -0.1, "v": -0.1}]))
    assert r.status_code == 200, r.text
    assert 'id="page_label' in r.text


def test_the_route_rejects_a_label_without_a_position() -> None:
    client = TestClient(create_app())
    assert client.post("/api/export/figure-page", json=_body([{"text": "(q)"}])).status_code == 422


def _two_panels(label_u: float, label_v: float) -> Any:
    """A tall left panel with a long Y title, and a right panel whose label lies far left."""
    x = np.linspace(0, 1, 5)
    left = fp.PagePanel(
        x=x,
        series=[("s", x)],
        row=0,
        col=0,
        page_rect=(0.12, 0.2, 0.3, 0.6),
        y_label="a long axis title for the left panel",
    )
    right = fp.PagePanel(
        x=x,
        series=[("s", x)],
        row=0,
        col=1,
        page_rect=(0.62, 0.2, 0.3, 0.6),
        page_labels=[{"text": "(c)", "u": label_u, "v": label_v}],
    )
    return _built([left, right])


def _extent(fig: Any, artist: Any) -> tuple[float, float, float, float]:
    b = artist.get_window_extent(fig.canvas.get_renderer())
    return b.x0, b.y0, b.x1, b.y1


def _touch(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> bool:
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def test_a_label_over_a_neighbouring_panels_axis_title_stands_over_its_own_frame() -> None:
    # the right panel's label corner x = 0.62 - 1.87 * 0.3 = 0.06: where the LEFT panel's Y title is
    fig = _two_panels(-1.87, 0.3)
    (lab,) = _label_texts(fig)
    title = fig.axes[0].yaxis.label
    with render_scope():  # as the export measures (unhinted)
        fig.axes[0].yaxis.get_tightbbox(fig.canvas.get_renderer())
        assert _touch(_extent(fig, lab), _extent(fig, title))  # drawn before the pass: on the title
        before = lab.get_position()
        clear_labels_of_titles(fig)
        after = lab.get_position()
        # Standing over its own frame is the point; the exact x is not. With the export's unhinted
        # text (the screen's widths) the tick numbers sit ~9 px differently and the pass also
        # steps left of them: x may move by a tick-number clearance (under 0.02 of the page).
        assert after[0] == pytest.approx(before[0], abs=0.02)
        assert after[1] > before[1]  # up, over its own frame
        assert not _touch(_extent(fig, lab), _extent(fig, title))


def test_a_label_clear_of_every_title_does_not_move() -> None:
    fig = _two_panels(-0.02, -0.15)
    (lab,) = _label_texts(fig)
    before = lab.get_position()
    clear_labels_of_titles(fig)
    assert lab.get_position() == pytest.approx(before)


def _close_panels(gap: float) -> Any:
    x = np.linspace(0, 1, 5)
    title = "RMSE (cm3/cm3) of the left panel"
    left = fp.PagePanel(x=x, series=[("s", x)], row=0, col=0, page_rect=(0.05, 0.2, 0.3, 0.6))
    right = fp.PagePanel(
        x=x, series=[("s", x)], row=0, col=1, page_rect=(0.35 + gap, 0.2, 0.3, 0.6), y_label=title
    )
    return _built([left, right])


def test_a_y_title_that_would_cross_the_neighbouring_frame_is_shortened_or_dropped() -> None:
    from quantized.calc.figure_page_title_clear import keep_y_titles_off_frames

    fig = _close_panels(0.01)  # 1% of the page between the frames: no room for numbers and a title
    title = fig.axes[1].yaxis.label
    full = title.get_text()
    keep_y_titles_off_frames(fig)
    assert (not title.get_visible()) or title.get_text() != full
    if title.get_visible():
        r = fig.canvas.get_renderer()
        box = title.get_window_extent(r)
        assert box.x0 >= fig.axes[0].bbox.x1 - 1e-6


def test_a_y_title_with_room_is_not_touched() -> None:
    from quantized.calc.figure_page_title_clear import keep_y_titles_off_frames

    fig = _close_panels(0.2)
    title = fig.axes[1].yaxis.label
    before = (title.get_text(), title.get_visible())
    keep_y_titles_off_frames(fig)
    assert (title.get_text(), title.get_visible()) == before


@pytest.mark.parametrize("c", F["numbers"]["cases"], ids=lambda c: c["name"])
def test_a_label_clears_the_tick_numbers_of_every_panel_the_wire_cases(c: dict[str, Any]) -> None:
    k = F["numbers"]
    got = clear_of_numbers(
        c["x"], c["y"], k["w"], k["h"], k["gap"], c["numbers"], c.get("avoid", [])
    )
    assert got == pytest.approx((c["to_x"], c["to_y"]))


def _box_touch(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> bool:
    return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]


def _neighbour_numbers_fig(u: float, v: float) -> Any:
    """Two panels side by side; the LEFT panel label sits at (u, v) of its frame: far right, over
    RIGHT panel's tick numbers."""
    x = np.linspace(0, 1, 5)
    left = fp.PagePanel(
        x=x,
        series=[("s", x)],
        row=0,
        col=0,
        page_rect=(0.12, 0.2, 0.3, 0.6),
        page_labels=[{"text": "(a)", "u": u, "v": v}],
    )
    right = fp.PagePanel(x=x, series=[("s", x)], row=0, col=1, page_rect=(0.55, 0.2, 0.3, 0.6))
    return _built([left, right])


def _label_box(fig: Any, lab: Any) -> tuple[float, float, float, float]:
    fig_w, fig_h = (float(v) for v in fig.get_size_inches())
    b = lab.get_window_extent(fig.canvas.get_renderer())
    return (
        b.x0 / fig.dpi / fig_w,
        1.0 - b.y1 / fig.dpi / fig_h,
        b.width / fig.dpi / fig_w,
        b.height / fig.dpi / fig_h,
    )


@pytest.mark.parametrize("v", [0.45, 0.6, 0.85])
def test_a_label_over_a_neighbouring_panels_tick_numbers_is_measured_clear_of_them(
    v: float,
) -> None:
    # u = 1.25: the corner x = 0.12 + 1.25 * 0.3 = 0.495, inside the right panel's numbers
    fig = _neighbour_numbers_fig(1.25, v)
    (lab,) = _label_texts(fig)
    renderer = fig.canvas.get_renderer()
    numbers = tick_number_boxes(fig, renderer)
    assert any(
        _box_touch(_label_box(fig, lab), n) for n in numbers
    )  # as drawn before the pass: on a number
    clear_labels_of_titles(fig)
    box = _label_box(fig, lab)
    assert not any(_box_touch(box, n) for n in tick_number_boxes(fig, renderer)), box


def test_a_grid_page_keeps_the_y_title_of_every_column_under_constrained_layout() -> None:
    """The title pass measured the layout before the engine had placed the frames, so on a plain
    two-column grid it saw column 1's title "cross" column 0 and dropped it (found by exporting a
    1x2 page of different datasets: only the first panel had a Y title)."""
    x = np.linspace(0, 1, 5)
    panels = [
        fp.PagePanel(x=x, series=[("s", x)], row=0, col=c, y_label=f"quantity {c} (unit)")
        for c in (0, 1)
    ]
    svg = fp.render_figure_page(
        panels, rows=1, cols=2, fmt="svg", dpi=100, svg_text_as_paths=False
    ).decode()
    assert "quantity 0 (unit)" in svg
    assert "quantity 1 (unit)" in svg
