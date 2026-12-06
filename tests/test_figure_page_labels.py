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
from quantized.calc.figure_page_labels import clear_page_label, page_label_xy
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
    got = clear_page_label(k["rect"], c["x"], c["y"], k["w"], k["h"], k["band"], k["gap"])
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
