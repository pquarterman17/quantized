"""Colour, size, font and underline runs inside a legend row's text: screen == export (backend).

``frontend/src/lib/legendRichFixture.test.tsx`` pins, per case, the request the live Stage export
sends (``text_fonts.legend.row_rich``) beside ``drawn``, the runs the canvas draws in each row.
matplotlib must draw the same runs: the row keeps its plain text, undrawn, and an overlay draws
the runs (``calc.figure_legend_rich``). A source that is not the row's text is ignored.
"""

from __future__ import annotations

import copy
import io
import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_legend_look import validate_legend_look

client = TestClient(app)

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "legend_rich.json"
CASES = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]


def _figure(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> tuple[Any, bytes]:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[0], r.content


def _overlays(fig: Any) -> list[Any]:
    return [a for a in fig.artists if type(a).__name__ == "_LegendRunsOverlay"]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_runs_are_the_canvas_runs(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    fig, _ = _figure(monkeypatch, case["request"])
    legend = fig.axes[0].get_legend()
    drawn_rows = case["drawn"]
    assert [t.get_text() for t in legend.get_texts()] == [r["text"] for r in drawn_rows]
    by_text = {o._anchor.get_text(): o for o in _overlays(fig)}
    assert len(by_text) == len(_overlays(fig))
    for text, row in zip(legend.get_texts(), drawn_rows, strict=True):
        overlay = by_text.get(text.get_text())
        if row["runs"] is None:
            assert overlay is None
            assert text.get_alpha() in (None, 1.0)
            continue
        assert overlay is not None
        got = [
            (r.text, r.st.get("color"), r.st.get("pt"), r.st.get("family"), bool(r.st.get("u")))
            for r in overlay._runs
        ]
        want = [(r["text"], r["color"], r["pt"], r["family"], r["u"]) for r in row["runs"]]
        assert got == want
        assert text.get_alpha() == 0.0  # the plain text is kept for the layout, undrawn


def test_the_runs_are_drawn_in_their_colour(monkeypatch: pytest.MonkeyPatch) -> None:
    from PIL import Image

    case = copy.deepcopy(CASES[1])
    case["request"]["fmt"] = "png"
    _, rich = _figure(monkeypatch, case["request"])
    plain = copy.deepcopy(case)
    del plain["request"]["text_fonts"]
    _, flat = _figure(monkeypatch, plain["request"])

    def red(blob: bytes) -> int:
        a = np.asarray(Image.open(io.BytesIO(blob)).convert("RGB")).astype(int)
        return int(((np.abs(a[..., 0] - 204) < 40) & (a[..., 1] < 70) & (a[..., 2] < 70)).sum())

    assert red(rich) > 10
    assert red(flat) == 0


def test_a_plain_legend_is_exactly_what_it_was(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, _ = _figure(monkeypatch, CASES[0]["request"])
    assert not _overlays(fig)


def test_a_malformed_row_rich_is_refused() -> None:
    validate_legend_look({"row_rich": {"0": "<u>a</u>"}})
    for bad in ({"x": "<u>a</u>"}, {"0": 5}, {"0": "x" * 601}, [1]):
        with pytest.raises(ValueError):
            validate_legend_look({"row_rich": bad})


def test_a_legend_built_and_replaced_by_the_layout_draws_no_runs(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A second axis builds its legend again: the first one's rows draw no stray runs."""
    body = copy.deepcopy(CASES[1]["request"])
    body["y2_keys"] = [1]
    fig, _ = _figure(monkeypatch, body)
    live = [
        o
        for o in _overlays(fig)
        if o.legend is not None
        and o.legend.axes is not None
        and o.legend in o.legend.axes.get_children()
    ]
    assert len(live) == 1
    assert live[0]._anchor.get_text() == "Fe film"
