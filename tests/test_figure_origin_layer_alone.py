"""One layer of an Origin page of several, exported on its own (``origin_page.alone``, F-1650).

The app shows such a layer filling its window at the app's own sizes. The export used the layer's
frame on the WHOLE Origin page: a plot of a twentieth of the page in one corner, with text of a
full figure printed over it (SOP_meas Graph14, Graph62 and Graph65). Measured here through the
route the app posts to: the axes' share of the figure, Origin's marker and line sizes at three
widths, the text sizes, and that the whole page (no ``alone``) is drawn as before.
"""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_origin_page import parse_origin_figure, prepare
from quantized.calc.figure_styles import figure_style

client = TestClient(app)

#: The page of SOP_meas Graph14 and the frame of its first layer, as the app sends them.
PAGE_IN = 6.89
FRAME = [0.7175, 0.0503, 0.9461, 0.2947]
TEXT = {"x_title": 6.0, "y_title": 6.0, "tick": 6.0}
DATASET = {
    "time": [0.0, 1.0, 2.0, 3.0, 4.0],
    "values": [[48.0], [45.0], [43.0], [42.0], [43.0]],
    "labels": ["State of Power"],
    "units": ["W"],
    "metadata": {},
}
STYLES = [
    {
        "color": "#08306b",
        "width": 0.5,
        "marker": True,
        "marker_size": 3.75,
        "origin_sized": ["width", "marker_size"],
    }
]


def _hitmap(page: dict[str, Any], **size: float) -> dict[str, Any]:
    body = {
        "dataset": DATASET,
        "y_keys": [0],
        "dpi": 100,
        "x_label": "History before measurement (C-rate)",
        "y_label": "State of Power (W)",
        "series_styles": STYLES,
        "origin_page": page,
        **size,
    }
    resp = client.post("/api/export/figure-hitmap", json=body)
    assert resp.status_code == 200, resp.text
    out: dict[str, Any] = resp.json()
    return out


def _axes_share(m: dict[str, Any]) -> float:
    ax = m["axes"]
    share: float = (ax["x1"] - ax["x0"]) * (ax["y1"] - ax["y0"]) / (m["width"] * m["height"])
    return share


def _box(m: dict[str, Any], ident: str) -> dict[str, float]:
    box: dict[str, float] = next(e for e in m["elements"] if e["id"] == ident)
    return box


def test_the_whole_page_keeps_the_layers_frame_on_the_page() -> None:
    whole = {"ref_width_in": PAGE_IN, "text": TEXT, "frame": FRAME}
    m = _hitmap(whole, width_in=PAGE_IN, height_in=4.835)
    # the frame is 0.2286 x 0.2444 of the page: 5.6 % of it, in the top right corner
    assert _axes_share(m) == pytest.approx(0.2286 * 0.2444, rel=0.02)
    assert m["axes"]["x0"] / m["width"] == pytest.approx(FRAME[0], abs=0.005)


def test_a_layer_alone_fills_the_figure_at_the_presets_size() -> None:
    alone = {"ref_width_in": PAGE_IN, "text": TEXT, "frame": FRAME, "alone": True}
    m = _hitmap(alone)
    # no size sent: the preset's 6 x 4 in at 100 dpi
    assert (m["width"], m["height"]) == (600, 400)
    assert _axes_share(m) > 0.6  # 12 times the 5.6 % of the frame on the page
    # the titles are outside the axes and on the figure: nothing printed over the plot
    ax, xl, yl = m["axes"], _box(m, "xlabel"), _box(m, "ylabel")
    assert xl["y0"] >= ax["y1"] and xl["y1"] <= m["height"]
    assert yl["x1"] <= ax["x0"] and yl["x0"] >= 0


@pytest.mark.parametrize("width", [3.5, 6.0, 10.0])
def test_a_layer_alone_draws_origins_sizes_as_stated_at_any_width(width: float) -> None:
    st = figure_style("default")
    og = parse_origin_figure({"ref_width_in": PAGE_IN, "text": TEXT, "frame": FRAME, "alone": True})
    assert og and og.alone and og.frame is None
    pg = prepare(og, st, {}, STYLES, width)
    assert pg.f == 1.0
    assert pg.styles and pg.styles[0]
    assert pg.styles[0]["marker_size"] == pytest.approx(3.75)
    assert pg.styles[0]["width"] == pytest.approx(0.5)
    assert "margins" not in pg.ov
    # text is the fixed size the screen uses: Origin's title over Origin's ticks, at the preset's
    assert pg.ov["axis_titles"]["x"]["size"] == pytest.approx(st.font_size * 6.0 / 6.0)


@pytest.mark.parametrize("width", [3.5, 6.0, 10.0])
def test_the_whole_page_still_scales_by_the_width(width: float) -> None:
    og = parse_origin_figure({"ref_width_in": PAGE_IN, "text": TEXT, "frame": FRAME})
    assert og and not og.alone
    pg = prepare(og, figure_style("default"), {}, STYLES, width)
    assert pg.f == pytest.approx(width / PAGE_IN)
    assert pg.styles and pg.styles[0]
    assert pg.styles[0]["marker_size"] == pytest.approx(3.75 * width / PAGE_IN)
    assert pg.ov["margins"]["left"] == pytest.approx(FRAME[0])


def test_alone_is_a_strict_flag() -> None:
    # only the literal True of the wire: a truthy stray value does not drop the page's frame
    og = parse_origin_figure({"ref_width_in": PAGE_IN, "frame": FRAME, "alone": "yes"})
    assert og and not og.alone and og.frame is not None
    resp = client.post(
        "/api/export/figure-hitmap",
        json={"dataset": DATASET, "origin_page": {"ref_width_in": PAGE_IN, "alone": "maybe"}},
    )
    assert resp.status_code == 422
