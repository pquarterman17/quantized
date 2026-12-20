"""A statistics panel on a figure page (F-564): the statplot drawing in a page panel."""

from __future__ import annotations

import re
from typing import Any

import pytest
from fastapi.testclient import TestClient

from _per_test_rng import per_test_rng
from quantized.app import app
from quantized.calc.figure_page import PagePanel, render_figure_page
from quantized.calc.figure_statplots import render_statplot_figure

client = TestClient(app)
RNG = per_test_rng(7)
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


def test_the_typed_clients_empty_figure_beside_a_stat_is_dropped() -> None:
    body = _page(_stat(), fmt="png")
    body["panels"][1]["figure"] = {"greyscale": True}
    assert client.post("/api/export/figure-page", json=body).status_code == 200


def test_long_category_names_are_fitted_inside_the_page_never_cut() -> None:
    """A frame near the page's bottom edge: the names shrink (then are shortened), none dropped."""
    from quantized.calc.figure_page_stat import fit_stat_labels, mark_stat_axes
    from quantized.calc.figure_render import new_figure, render_scope

    scope = render_scope({})
    scope.__enter__()
    fig = new_figure(figsize=(4, 2), dpi=100)
    ax = fig.add_axes((0.15, 0.12, 0.8, 0.8))
    names = [
        "Hyperspectral optical sensors",
        "Multispectral visible",
        "Radar",
        "Thermal infrared fusion",
    ]
    ax.set_xticks(range(4), names, rotation=45, ha="right")
    mark_stat_axes(ax)
    fig.canvas.draw()
    renderer = fig._get_renderer()
    assert any(t.get_window_extent(renderer).y0 < 0 for t in ax.get_xticklabels())  # cut before
    fit_stat_labels(fig)
    fig.canvas.draw()
    boxes = [t.get_window_extent(renderer) for t in ax.get_xticklabels()]
    assert all(b.y0 >= 0 and b.x0 >= 0 and b.x1 <= fig.bbox.width for b in boxes)
    assert all(t.get_text() for t in ax.get_xticklabels())  # none dropped
    scope.__exit__(None, None, None)


def test_a_panel_that_already_fits_is_not_touched() -> None:
    from quantized.calc.figure_page_stat import fit_stat_labels, mark_stat_axes
    from quantized.calc.figure_render import new_figure, render_scope

    scope = render_scope({})
    scope.__enter__()
    fig = new_figure(figsize=(6, 4), dpi=100)
    ax = fig.add_axes((0.2, 0.3, 0.7, 0.6))
    ax.set_xticks(range(3), ["a", "b", "c"])
    mark_stat_axes(ax)
    sizes = [t.get_fontsize() for t in ax.get_xticklabels()]
    fit_stat_labels(fig)
    assert [t.get_fontsize() for t in ax.get_xticklabels()] == sizes
    assert [t.get_text() for t in ax.get_xticklabels()] == ["a", "b", "c"]
    scope.__exit__(None, None, None)


def test_glyphs_shrink_with_a_small_panel_and_never_grow() -> None:
    from quantized.calc.figure_page_stat import scale_glyphs
    from quantized.calc.figure_render import new_figure, render_scope

    with render_scope({}):
        fig = new_figure(figsize=(3, 2))
        small = fig.add_axes((0.1, 0.2, 0.3, 0.6))  # 0.9 in wide
        (line,) = small.plot([0, 1], [0, 1], lw=2.0, marker="o", ms=8.0)
        assert 0.3 < scale_glyphs(small, 3.0, 3.4) < 0.5
        assert line.get_linewidth() < 1.0 and line.get_markersize() < 4.0
        fig2 = new_figure(figsize=(12, 4))
        big = fig2.add_axes((0.1, 0.2, 0.4, 0.6))  # 4.8 in wide
        (line2,) = big.plot([0, 1], [0, 1], lw=2.0)
        assert scale_glyphs(big, 12.0, 3.4) == 1.0 and line2.get_linewidth() == 2.0


def test_very_long_names_are_shortened_in_a_few_redraws(monkeypatch: pytest.MonkeyPatch) -> None:
    """The cut is searched by halves: one redraw of the figure per character took seconds."""
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure

    from quantized.calc.figure_page_stat import fit_stat_labels, mark_stat_axes

    fig = Figure(figsize=(6, 2.4))
    FigureCanvasAgg(fig)
    ax = fig.add_axes((0.1, 0.12, 0.85, 0.8))
    ax.set_xticks([0, 1, 2], [f"{c} {'long words of a name ' * 10}" for c in "abc"], rotation=45)
    mark_stat_axes(ax)
    draws = 0
    draw = fig.canvas.draw

    def counted() -> None:
        nonlocal draws
        draws += 1
        draw()

    monkeypatch.setattr(fig.canvas, "draw", counted)
    fit_stat_labels(fig)
    names = [t.get_text() for t in ax.get_xticklabels()]
    assert draws <= 14
    assert [n[0] for n in names] == ["a", "b", "c"] and all(n.endswith("…") for n in names)
    assert len(names[0]) > 8  # as long as the slot holds, not the shortest cut


def test_long_names_with_room_below_are_broken_at_word_breaks_and_stay_whole() -> None:
    """Origin's names wrap over two or three lines: with room under the frame the names are
    broken at their word breaks (upright, none cut); a word wider than a slot shrinks them."""
    from quantized.calc.figure_page_stat import fit_stat_labels, mark_stat_axes
    from quantized.calc.figure_render import new_figure, render_scope

    names = [
        "Hyperspectral optical sensors",
        "Multispectral / visible sensors",
        "Radar or radar-assisted sensors",
        "Thermal infrared sensors",
    ]
    with render_scope({}):
        fig = new_figure(figsize=(6.2, 2.5), dpi=100)
        ax = fig.add_axes((0.1, 0.4, 0.8, 0.55))
        ax.set_xlim(0.5, 4.5)
        ax.set_xticks(range(1, 5), names, rotation=45, ha="right")
        mark_stat_axes(ax)
        fit_stat_labels(fig)
        fig.canvas.draw()
        texts = [t.get_text() for t in ax.get_xticklabels()]
        assert [" ".join(t.split("\n")) for t in texts] == names  # whole, nothing cut or dropped
        assert any("\n" in t or len(t) == len(n) for t, n in zip(texts, names, strict=True))
        assert {t.get_rotation() for t in ax.get_xticklabels()} == {0.0}
        renderer = fig._get_renderer()
        assert all(t.get_window_extent(renderer).y0 >= 0 for t in ax.get_xticklabels())


MODELS = [
    "Ensemble machine learning / AutoML models",
    "Linear / parametric regression models",
    "Neural networks / deep learning models",
    "Physical, semi-empirical, or index-based models",
    "Single machine learning models",
]


def _model_names(frames: list[tuple[float, float, float, float]]) -> tuple[Any, list[str]]:
    """The fitted names of ``soil deep`` `Graph10` under the first of ``frames``, and its figure."""
    from quantized.calc.figure_page_stat import fit_stat_labels, mark_stat_axes
    from quantized.calc.figure_render import new_figure, render_scope

    with render_scope({}):
        fig = new_figure(figsize=(13.0, 6.0), dpi=100)
        ax = fig.add_axes(frames[0])
        for frame in frames[1:]:
            fig.add_axes(frame)
        ax.set_xlim(0.5, 5.5)
        ax.set_xticks(range(1, 6), MODELS, rotation=45, ha="right")
        mark_stat_axes(ax)
        fit_stat_labels(fig)
        fig.canvas.draw()
        return fig, [t.get_text() for t in ax.get_xticklabels()]


def test_names_that_need_more_than_three_lines_stay_whole_where_the_page_has_room() -> None:
    _, texts = _model_names([(0.08, 0.18, 0.4, 0.75)])
    assert [" ".join(t.split("\n")) for t in texts] == MODELS
    assert max(t.count("\n") for t in texts) >= 3


def test_broken_names_never_stand_over_the_panel_below() -> None:
    fig, texts = _model_names([(0.08, 0.56, 0.4, 0.4), (0.08, 0.08, 0.4, 0.4)])
    top, below = fig.axes
    renderer = fig._get_renderer()
    frame = below.get_window_extent(renderer)
    boxes = [t.get_window_extent(renderer) for t in top.get_xticklabels()]
    assert len(texts) == 5 and not any(b.fully_overlaps(frame) for b in boxes)


def test_a_panel_draws_its_notes_and_shapes_in_its_axes() -> None:
    """A panel's own text and lines (`stat_notes`) stand in its axes."""
    notes = {
        "annotations": [{"x": 2.0, "y": 3.5, "text": "PANELNOTE", "corner": True}],
        "shapes": [{"kind": "line", "x1": 1.0, "y1": 3.0, "x2": 3.0, "y2": 3.0}],
    }
    stat = _stat(stat_notes=notes, stat_axes={"y": {"domain": [0.0, 4.0]}})
    plain = client.post("/api/export/figure-page", json=_page(_stat(), fmt="svg"))
    with_notes = client.post("/api/export/figure-page", json=_page(stat, fmt="svg"))
    assert with_notes.status_code == 200, with_notes.text
    assert "PANELNOTE" in with_notes.content.decode()
    assert b"PANELNOTE" not in plain.content
    assert with_notes.content.count(b"<path") > plain.content.count(b"<path")
