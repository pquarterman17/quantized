"""The title look (family, colour, angle, "Show title", the plot title's alignment and offset) --
screen == export, the BACKEND half.

``frontend/src/lib/titleLookFixture.test.ts`` pins, per case, how each title is drawn on the canvas
beside the exact request the live Stage export sends. matplotlib must draw each title the same way
(``calc.figure_axis_titles`` / ``calc.figure_text_fonts``): the face, the colour, the angle (degrees
counter-clockwise), no text and the room back for a hidden title, and for the plot title the
alignment over the axes and the dragged offset (px read as points).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient
from matplotlib.colors import to_hex

from quantized.app import app

client = TestClient(app)

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "title_look.json"
CASES = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]


def _figure(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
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


def _titles(fig: Any) -> dict[str, Any]:
    out = {"x": fig.axes[0].xaxis.label, "y": fig.axes[0].yaxis.label}
    if len(fig.axes) > 1:
        out["y2"] = fig.axes[1].yaxis.label
    return out


def _check_runs(fig: Any, case: dict[str, Any]) -> None:
    """A title with spans: the plain title is kept for the layout, undrawn; an overlay draws the
    runs."""
    want = case.get("runs")
    xlabel = fig.axes[0].xaxis.label
    overlays = [a for a in fig.artists if type(a).__name__ == "RunsOverlay" and a._anchor is xlabel]
    if not want:
        assert not overlays
        return
    assert len(overlays) == 1
    runs = overlays[0]._runs
    got = [(r.text, r.st.get("color"), r.st.get("pt"), bool(r.st.get("u"))) for r in runs]
    # the " " between the runs is a run of the title's own look
    text = "".join(t for t, *_ in got)
    assert text == "".join(w["text"] for w in want)
    assert fig.axes[0].xaxis.label.get_alpha() == 0.0
    for (_, color, pt, u), w in zip(
        [g for g in got if g[0].strip()], [w for w in want if w["text"].strip()], strict=True
    ):
        assert color == w["color"] and bool(u) is w["u"]
        assert pt == w["pt"]


def _check_title_runs(fig: Any, case: dict[str, Any]) -> None:
    """The plot title with spans: the plain title is kept for the layout, undrawn; an overlay
    draws the runs (a RunsOverlay on the title artist)."""
    want = case.get("title_runs")
    head = fig.axes[0].title
    overlays = [a for a in fig.artists if type(a).__name__ == "RunsOverlay" and a._anchor is head]
    if not want:
        assert not overlays
        return
    assert len(overlays) == 1
    got = [(r.text, r.st.get("color"), bool(r.st.get("u"))) for r in overlays[0]._runs]
    assert got == [(w["text"], w["color"], w["u"]) for w in want]
    assert fig.axes[0].title.get_alpha() == 0.0


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_each_title_is_drawn_as_the_canvas_draws_it(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    body = case["request"]
    fig = _figure(monkeypatch, body)
    fig.canvas.draw()
    titles = _titles(fig)
    for axis, want in case["drawn"].items():
        label = titles[axis]
        if want["hidden"]:
            assert label.get_text() == "", axis
            continue
        assert label.get_text() != "", axis
        if want["family"]:
            assert label.get_fontfamily()[0] == want["family"], axis
        if want["color"]:
            assert to_hex(label.get_color()) == want["color"], axis
        if body["axis_label_styles"][axis].get("rotation") is not None:
            assert round(label.get_rotation()) % 360 == want["rot"], axis
    _check_runs(fig, case)
    _check_title_runs(fig, case)
    want_title = case["plot_title"]
    if want_title:
        title = fig.axes[0].title
        if want_title["family"]:
            assert title.get_fontfamily()[0] == want_title["family"]
        if want_title["color"]:
            assert to_hex(title.get_color()) == want_title["color"]
        if not any(want_title["offset"]) and want_title["align"] == "center":
            return
        assert title.get_horizontalalignment() == want_title["align"]
        edge = {"left": 0.0, "right": 1.0, "center": 0.5}[want_title["align"]]
        assert title.get_position()[0] == edge
        # The dragged offset: the same request without it sits `offset` points from this one.
        home_body = json.loads(json.dumps(body))
        home_body["text_fonts"]["title"].pop("offset")
        home = _figure(monkeypatch, home_body)
        home.canvas.draw()
        r1, r2 = fig.canvas.get_renderer(), home.canvas.get_renderer()
        a, b = title.get_window_extent(r1), home.axes[0].title.get_window_extent(r2)
        ax1, ax2 = fig.axes[0].get_window_extent(r1), home.axes[0].get_window_extent(r2)
        k = 72.0 / fig.dpi
        dx, dy = want_title["offset"]
        # Measured against its own axes: the layout makes room for the moved box, so the figure
        # edge cannot pass for a move.
        got = ((a.x0 - ax1.x0) * k - (b.x0 - ax2.x0) * k, (a.y0 - ax1.y1) * k - (b.y0 - ax2.y1) * k)
        assert got == pytest.approx((dx, -dy), abs=0.05)


def test_a_hidden_title_gives_its_room_to_the_plot(monkeypatch: pytest.MonkeyPatch) -> None:
    hidden = next(c for c in CASES if c["name"].startswith("Show title off"))["request"]
    shown = json.loads(json.dumps(hidden))
    for key in ("axis_label_styles", "x_label", "y_label"):
        shown.pop(key, None)
    a = _figure(monkeypatch, hidden).axes[0].get_position()
    b = _figure(monkeypatch, shown).axes[0].get_position()
    assert a.width > b.width and a.height > b.height


def test_a_malformed_look_is_refused() -> None:
    body = next(c for c in CASES if c["name"].startswith("a turned"))["request"]
    for bad in ({"color": "red"}, {"rotation": 4000}, {"family": "a;b/../x"}):
        r = client.post("/api/export/figure", json={**body, "axis_label_styles": {"x": bad}})
        assert r.status_code == 422, bad


@pytest.mark.parametrize("case", [c for c in CASES if c["drawn"]], ids=lambda c: c["name"])
def test_a_page_panel_draws_the_same_titles(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    panel = {"figure": case["request"], "row": 0, "col": 0}
    page = {"rows": 1, "cols": 1, "panels": [panel], "fmt": "svg"}
    r = client.post("/api/export/figure-page", json=page)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    titles = _titles(kept[-1])
    for axis, want in case["drawn"].items():
        label = titles[axis]
        assert (label.get_text() == "") is want["hidden"], axis
        if want["family"]:
            assert label.get_fontfamily()[0] == want["family"], axis
        if want["color"]:
            assert to_hex(label.get_color()) == want["color"], axis


def test_the_runs_are_drawn_in_their_own_colour() -> None:
    """Pixels: the run set to red puts red ink in the figure; a title with no runs has none."""
    import io

    import numpy as np
    from PIL import Image

    case = next(c for c in CASES if c["name"].startswith("an X title with a red run"))
    body = {**case["request"], "fmt": "png", "dpi": 100}
    plain = {**body, "axis_label_styles": {"x": {"hidden": False}}}
    rich = client.post("/api/export/figure", json=body)
    flat = client.post("/api/export/figure", json=plain)
    assert rich.status_code == 200 and flat.status_code == 200
    a = np.asarray(Image.open(io.BytesIO(rich.content)).convert("RGB")).astype(int)
    b = np.asarray(Image.open(io.BytesIO(flat.content)).convert("RGB")).astype(int)
    red = (np.abs(a[..., 0] - 204) < 40) & (a[..., 1] < 60) & (a[..., 2] < 60)
    assert red.sum() > 20  # the "Field" run is drawn in #cc0000
    assert not ((np.abs(b[..., 0] - 204) < 40) & (b[..., 1] < 60) & (b[..., 2] < 60)).any()
    assert a.shape == b.shape
