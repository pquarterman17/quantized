"""A frame of its own on a single plot, and title looks on the top X axis, a grid and a polar plot.

The BACKEND half of the screen == export check. The frontend pins what each draws on the canvas
(``frameTitlesFixture.test.ts``); here the same requests go to the real route and matplotlib is read
back: the frame is a rectangle round the plot area in the asked colour and width (points), the top X
title wears its colour and angle, a grid's one shared title per axis wears the X / Y look, and the
polar plot's title and caption wear theirs.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient
from matplotlib.colors import to_hex
from matplotlib.patches import Rectangle

from quantized.app import app
from quantized.calc.figure_facets import render_facets_figure
from quantized.calc.figure_frame import validate_frame

client = TestClient(app)
WIRE = Path(__file__).parent / "fixtures" / "wire"


def _post(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1]


def _flat(**extra: Any) -> dict[str, Any]:
    case = json.loads((WIRE / "title_look.json").read_text(encoding="utf-8"))["cases"][0]
    body: dict[str, Any] = {k: v for k, v in case["request"].items() if k != "axis_label_styles"}
    body["overrides"] = {**body["overrides"], **extra.pop("overrides", {})}
    return {**body, **extra}


def _frames(ax: Any) -> list[Rectangle]:
    return [
        p for p in ax.patches if isinstance(p, Rectangle) and p.get_width() == p.get_height() == 1
    ]


def test_a_frame_override_draws_one_rectangle_in_its_colour_and_width(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fig = _post(monkeypatch, _flat(overrides={"frame": {"color": "#1f3a93", "width_pt": 2.5}}))
    (frame,) = _frames(fig.axes[0])
    assert to_hex(frame.get_edgecolor()) == "#1f3a93"
    assert frame.get_linewidth() == pytest.approx(2.5)
    assert frame.get_fill() is False and not frame.get_clip_on()


def test_a_frame_without_a_colour_is_black_and_no_frame_draws_nothing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    (frame,) = _frames(_post(monkeypatch, _flat(overrides={"frame": {"width_pt": 1}})).axes[0])
    assert to_hex(frame.get_edgecolor()) == "#000000"
    assert _frames(_post(monkeypatch, _flat()).axes[0]) == []


@pytest.mark.parametrize(
    "bad",
    [{"width_pt": 0}, {"width_pt": 13}, {"width_pt": "2"}, {"width_pt": 1, "color": "red"}, 3],
)
def test_a_malformed_frame_is_refused(bad: Any) -> None:
    with pytest.raises(ValueError):
        validate_frame(bad)


def test_the_top_x_title_wears_its_colour_and_angle(monkeypatch: pytest.MonkeyPatch) -> None:
    body = _flat(
        x_fmt={"mode": "auto", "top": {"kind": "linear", "factor": 2, "title": "Energy (eV)"}},
        axis_label_styles={"top": {"color": "#aa00aa", "rotation": 20, "bold": True}},
    )
    fig = _post(monkeypatch, body)
    (sec,) = [a for a in fig.axes[0].child_axes if a.get_xlabel() == "Energy (eV)"]
    label = sec.xaxis.label
    assert to_hex(label.get_color()) == "#aa00aa"
    assert label.get_rotation() == pytest.approx(20)
    assert label.get_fontweight() == "bold"


def test_a_top_title_without_a_look_keeps_the_axis_colour(monkeypatch: pytest.MonkeyPatch) -> None:
    body = _flat(
        x_fmt={
            "mode": "auto",
            "top": {"kind": "linear", "factor": 2, "title": "E", "color": "#00aa77"},
        }
    )
    fig = _post(monkeypatch, body)
    (sec,) = [a for a in fig.axes[0].child_axes if a.get_xlabel() == "E"]
    assert sec.xaxis.label.get_rotation() == pytest.approx(0)


def _panels() -> list[dict[str, Any]]:
    x = [0.0, 1.0, 2.0]
    return [
        {"label": "A", "x": x, "series": [{"label": "s", "y": [1.0, 2.0, 3.0]}]},
        {"label": "B", "x": x, "series": [{"label": "s", "y": [3.0, 2.0, 1.0]}]},
    ]


def test_a_grid_titles_wear_the_x_and_y_look(monkeypatch: pytest.MonkeyPatch) -> None:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    looks = {
        "x": {"color": "#cc0000", "family": "DejaVu Serif", "bold": True},
        "y": {"color": "#0044cc", "hidden": False, "rotation": 90, "italic": True},
    }
    render_facets_figure(
        _panels(),
        x_label="Field (T)",
        y_label="Moment",
        fmt="png",
        overrides={"axis_titles": looks},
    )
    fig = kept[-1]
    x, y = fig._supxlabel, fig._supylabel
    assert (to_hex(x.get_color()), x.get_fontweight(), x.get_fontfamily()[0]) == (
        "#cc0000",
        "bold",
        "DejaVu Serif",
    )
    assert to_hex(y.get_color()) == "#0044cc" and y.get_fontstyle() == "italic"


def test_a_hidden_grid_title_is_not_drawn(monkeypatch: pytest.MonkeyPatch) -> None:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig
    monkeypatch.setattr(
        matplotlib.figure.Figure,
        "savefig",
        lambda self, *a, **kw: (kept.append(self), real(self, *a, **kw))[1],
    )
    render_facets_figure(
        _panels(),
        x_label="Field",
        y_label="M",
        fmt="png",
        overrides={"axis_titles": {"x": {"hidden": True}}},
    )
    assert kept[-1]._supxlabel.get_text() == "" and kept[-1]._supylabel.get_text() == "M"


def test_the_polar_title_and_caption_wear_their_look(monkeypatch: pytest.MonkeyPatch) -> None:
    case = json.loads((WIRE / "polar_figure.json").read_text(encoding="utf-8"))["cases"][0]
    polar = {**case["request"]["polar"], "legend": {"show": False}}
    body = {
        **case["request"],
        "polar": polar,
        "title": "Anisotropy",
        "x_label": "Angle (deg)",
        "text_fonts": {"title": {"color": "#118833", "bold": True, "size": 15}},
        "axis_label_styles": {"x": {"color": "#aa3300", "italic": True}},
    }
    ax = _post(monkeypatch, body).axes[0]
    assert ax.get_title() == "Anisotropy"
    assert to_hex(ax.title.get_color()) == "#118833" and ax.title.get_fontweight() == "bold"
    assert ax.title.get_fontsize() == pytest.approx(15)
    assert (
        to_hex(ax.xaxis.label.get_color()) == "#aa3300"
        and ax.xaxis.label.get_fontstyle() == "italic"
    )
