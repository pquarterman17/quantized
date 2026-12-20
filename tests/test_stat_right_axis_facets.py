"""A right-hand Y axis on every panel of a faceted box / violin grid (ledger F-985).

The column-to-axis assignment (``on``) is per column and the same in every panel; each panel is
the flat figure's drawing (``calc.figure_stat_right_axis``): its right groups mapped onto its own
left span, plus a twin axis whose ticks read the true values. The span is the panel's own unless the
request typed one (then every panel carries it), as the left axis of a grid does. A right tick
label or title must never reach a neighbouring panel: the text boxes are measured here on the real
figure, after the layout.
"""

from __future__ import annotations

from typing import Any

import matplotlib
import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.transforms import Bbox

import quantized.calc.figure_facets as facets_mod
from _per_test_rng import per_test_rng
from quantized.app import app
from quantized.calc.figure_facets import render_stat_facets_figure

matplotlib.use("Agg")
client = TestClient(app)
STAT = "/api/export/statplot-figure"
_RNG = per_test_rng(11)


def _panel(label: str, centre: float, right: dict[str, Any] | None) -> dict[str, Any]:
    data = [
        _RNG.normal(0.03, 0.005, 30).tolist(),
        _RNG.normal(centre, 0.06, 30).tolist(),
        _RNG.normal(centre + 0.1, 0.05, 30).tolist(),
    ]
    return {
        "label": label, "kind": "box", "data": data, "labels": ["a", "b", "c"],
        "y_domain": [0.0, 0.06], "right": right,
    }


def _right(lim: list[float], step: float | None = 0.1) -> dict[str, Any]:
    return {"on": [False, True, True], "lim": lim, "title": "Right axis title", "step": step}


def _capture(panels: list[dict[str, Any]], monkeypatch: pytest.MonkeyPatch) -> Any:
    """The figure ``render_stat_facets_figure`` laid out, caught just before it is saved."""
    got: dict[str, Any] = {}
    real = facets_mod.savefig_bytes

    def spy(fig: Any, *a: Any, **k: Any) -> bytes:
        got["fig"] = fig
        return real(fig, *a, **k)

    monkeypatch.setattr(facets_mod, "savefig_bytes", spy)
    render_stat_facets_figure(panels, default_kind="box", fmt="png", dpi=70, title="Grid")
    return got["fig"]


def _panels_with_twin(fig: Any) -> list[tuple[Any, Any]]:
    mains = [a for a in fig.axes if a.get_visible() and a.get_subplotspec() is not None]
    out = []
    for ax in mains:
        twins = [t for t in mains if t is not ax and t.get_subplotspec() == ax.get_subplotspec()]
        out.append((ax, twins[0] if twins else None))
    return out


def test_every_panel_gets_a_twin_with_its_own_span(monkeypatch: pytest.MonkeyPatch) -> None:
    spans = [[0.2, 0.7], [0.3, 0.9], [0.25, 0.8], [0.1, 0.6]]
    panels = [_panel(f"p{i}", 0.4, _right(s)) for i, s in enumerate(spans)]
    fig = _capture(panels, monkeypatch)
    twins = [t for _, t in _panels_with_twin(fig) if t is not None]
    lims = sorted(
        tuple(np.round(a.get_ylim(), 6))
        for a in fig.axes
        if a.yaxis.get_label_position() == "right"
    )
    assert lims == sorted((s[0], s[1]) for s in spans)
    assert len(twins) >= 1
    for a in fig.axes:
        if a.yaxis.get_label_position() == "right":
            assert a.get_ylabel() == "Right axis title"


def test_a_panel_without_a_right_axis_is_the_plain_panel(monkeypatch: pytest.MonkeyPatch) -> None:
    plain = [_panel("p0", 0.4, None), _panel("p1", 0.4, None)]
    fig = _capture(plain, monkeypatch)
    assert not any(a.yaxis.get_label_position() == "right" for a in fig.axes)


def test_right_text_never_reaches_a_neighbouring_panel(monkeypatch: pytest.MonkeyPatch) -> None:
    panels = [_panel(f"panel {i}", 0.4, _right([-0.1, 0.9])) for i in range(4)]
    fig = _capture(panels, monkeypatch)
    fig.canvas.draw()
    rend = fig.canvas.get_renderer()
    right_axes = [a for a in fig.axes if a.yaxis.get_label_position() == "right"]
    assert len(right_axes) == 4
    mains = [a for a in fig.axes if a not in right_axes and a.get_visible()]
    # every right axis' full text box (ticks, numbers, title) against every OTHER panel's axes box
    for tw in right_axes:
        text = tw.get_tightbbox(rend)
        own = next(m for m in mains if m.get_subplotspec() == tw.get_subplotspec())
        for other in mains:
            if other is own:
                continue
            box: Bbox = other.get_window_extent(rend)
            assert not text.overlaps(box), "a right label or title reaches a neighbouring panel"
        # and the figure's own edge
        fb = fig.bbox
        assert text.x1 <= fb.x1 + 1 and text.x0 >= fb.x0 - 1


def test_the_left_axes_keep_their_own_span(monkeypatch: pytest.MonkeyPatch) -> None:
    fig = _capture([_panel("p0", 0.4, _right([0.2, 0.7])), _panel("p1", 0.4, None)], monkeypatch)
    mains = [a for a in fig.axes if a.get_visible() and a.yaxis.get_label_position() != "right"]
    for ax in mains:
        assert tuple(np.round(ax.get_ylim(), 6)) == (0.0, 0.06)


def _body(**more: object) -> dict[str, Any]:
    panels = [_panel("lo", 0.35, _right([0.2, 0.7])), _panel("hi", 0.45, _right([0.2, 0.7]))]
    return {
        "kind": "box", "data": panels[0]["data"], "labels": ["a", "b", "c"], "fmt": "png",
        "dpi": 60, "facets": panels, **more,
    }


def test_the_route_draws_the_facet_right_axes_and_a_plain_grid_is_unchanged() -> None:
    import copy

    body = _body()
    right = client.post(STAT, json=body)
    assert right.status_code == 200
    plain_body, no_key = copy.deepcopy(body), copy.deepcopy(body)
    for f in plain_body["facets"]:
        f["right"] = None
    for f in no_key["facets"]:
        del f["right"]
    plain = client.post(STAT, json=plain_body)
    assert plain.status_code == 200 and plain.content == client.post(STAT, json=no_key).content
    assert right.content != plain.content


def test_the_route_422s_a_bad_facet_right_axis() -> None:
    bad = _body()
    bad["facets"][1]["right"]["on"] = [True, False]  # not one flag per group
    assert client.post(STAT, json=bad).status_code == 422
    span = _body()
    span["facets"][0]["right"]["lim"] = [0.7, 0.2]
    assert client.post(STAT, json=span).status_code == 422
    nodomain = _body()
    nodomain["facets"][0]["y_domain"] = None
    assert client.post(STAT, json=nodomain).status_code == 422
