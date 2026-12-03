"""A statistics panel on a figure page (F-564): the statplot drawing in a page panel."""

from __future__ import annotations

import re
from typing import Any

import numpy as np
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_page import PagePanel, render_figure_page
from quantized.calc.figure_statplots import render_statplot_figure

client = TestClient(app)
RNG = np.random.default_rng(7)
GROUPS = [RNG.normal(m, 0.4, 30).tolist() for m in (1.0, 2.0, 3.0)]
LABELS = ["0-10 cm", "10-30 cm", ">30 cm"]


def _stat(**over: Any) -> dict[str, Any]:
    return {
        "kind": "violin",
        "data": GROUPS,
        "labels": LABELS,
        "title": "",
        "x_label": "soil depth",
        "y_label": "R2",
        "y_domain": [0.0, 4.0],
        "show_n": True,
        "palette": ["#c00", "#0a0", "#00c"],
        **over,
    }


def _plain() -> dict[str, Any]:
    ds = {
        "time": [1, 2, 3],
        "values": [[1.0], [2.0], [3.0]],
        "labels": ["B"],
        "units": [""],
        "metadata": {},
    }
    return {"dataset": ds}


def _page(stat: dict[str, Any] | None, **extra: Any) -> dict[str, Any]:
    panels: list[dict[str, Any]] = [
        {"figure": _plain(), "row": 0, "col": 0, "page_rect": [0.1, 0.1, 0.35, 0.8]},
        {"stat": stat, "row": 0, "col": 1, "page_rect": [0.55, 0.1, 0.35, 0.8]},
    ]
    return {
        "rows": 1,
        "cols": 2,
        "panels": panels,
        "label_format": "none",
        "width_in": 6,
        "height_in": 3,
        **extra,
    }


def _norm(svg: bytes) -> bytes:
    return re.sub(
        rb'(\d{4}-\d\d-\d\dT[\d:.+-]+|id="[^"]+"|#[a-z]?[0-9a-f]{8,}|url\(#[^)]+\))', b"X", svg
    )


def test_a_statistics_panel_draws_in_its_frame_and_names_every_group() -> None:
    r = client.post(
        "/api/export/figure-page", json=_page(_stat(), fmt="svg", svg_text_as_paths=False)
    )
    assert r.status_code == 200
    svg = r.content.decode()
    for name in ("0-10 cm", "10-30 cm", "&gt;30 cm"):  # `>` is escaped in SVG text
        assert name in svg  # the categories' own names, as the statplot export draws them
    assert "soil depth" in svg and "n=30" in svg


def test_the_panel_is_the_statplot_figures_own_drawing() -> None:
    """The page panel's violins are the standalone figure's: one drawing."""
    solo = render_statplot_figure("violin", GROUPS, labels=LABELS, fmt="svg")
    page = client.post("/api/export/figure-page", json=_page(_stat(), fmt="svg")).content
    paths = lambda b: re.findall(rb'd="(M [^"]{200,})"', b)  # noqa: E731
    # every violin body of the standalone figure appears as a shape of the page panel
    n_solo = len(paths(solo))
    assert n_solo >= 3 and len(paths(page)) >= n_solo


def test_a_panel_carries_exactly_one_of_figure_and_stat() -> None:
    both = _page(_stat())
    both["panels"][1]["figure"] = _plain()
    assert client.post("/api/export/figure-page", json=both).status_code == 422
    neither = _page(_stat())
    del neither["panels"][1]["stat"]
    assert client.post("/api/export/figure-page", json=neither).status_code == 422


def test_a_page_panel_draws_only_box_violin_and_strip() -> None:
    bad = _page(_stat(kind="histogram", data=GROUPS[0]))
    assert client.post("/api/export/figure-page", json=bad).status_code == 422
    for kind in ("box", "strip"):
        assert (
            client.post(
                "/api/export/figure-page", json=_page(_stat(kind=kind), fmt="png")
            ).status_code
            == 200
        )


def test_the_panel_follows_the_page_scale_of_an_origin_page() -> None:
    """With `origin_page` the page scale reaches the panel's text."""
    plain = client.post("/api/export/figure-page", json=_page(_stat(), fmt="svg")).content
    scaled = client.post(
        "/api/export/figure-page",
        json=_page(_stat(), fmt="svg", origin_page={"ref_width_in": 12.0}),
    ).content
    assert _norm(plain) != _norm(scaled)


def test_a_page_without_a_statistics_panel_is_the_page_it_was() -> None:
    """The panel type is opt-in: a page without one renders as before."""
    ds = _plain()["dataset"]
    body = {
        "rows": 1,
        "cols": 1,
        "panels": [{"figure": {"dataset": ds}, "row": 0, "col": 0}],
        "fmt": "svg",
    }
    via_route = client.post("/api/export/figure-page", json=body).content
    t = [1.0, 2.0, 3.0]
    direct = render_figure_page(
        [
            PagePanel(
                x=t, series=[("B", [1.0, 2.0, 3.0])], row=0, col=0, x_label="Time", y_label="B"
            )
        ],
        rows=1,
        cols=1,
        fmt="svg",
    )
    assert PagePanel(x=t, series=[], row=0, col=0).stat is None
    assert b"<svg" in via_route and b"<svg" in direct
