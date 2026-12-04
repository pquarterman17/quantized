"""The arithmetic that keeps a legend after the first off the legends before it (export half).

Boxes in, offsets out, from the table ``frontend/src/lib/legendClear.test.ts`` reads too. The
renderer half: a further legend that the request places over the first one is drawn clear of it.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_legend_clear import clear_offsets

client = TestClient(app)
WIRE = Path(__file__).parent / "fixtures" / "wire"
CASES = json.loads((WIRE / "legend_clear.json").read_text(encoding="utf-8"))["cases"]
BASE = json.loads((WIRE / "legend_more.json").read_text(encoding="utf-8"))["cases"][1]["request"]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_table(case: dict[str, Any]) -> None:
    got = clear_offsets([tuple(b) for b in case["boxes"]], tuple(case["frame"]), case["gap"])
    assert [list(g) for g in got] == case["expect"]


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
    return kept[0]


def _extents(fig: Any) -> list[Any]:
    ax = fig.axes[0]
    renderer = fig.canvas.get_renderer()
    legends = [ax.get_legend(), *[a for a in ax.artists if getattr(a, "_qz_more_legend", False)]]
    return [lg.get_window_extent(renderer) for lg in legends if lg is not None]


def test_a_further_legend_placed_over_the_first_is_drawn_clear_of_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # the first legend sits in the upper right; the second is asked for the same corner
    body = {
        **BASE,
        "text_fonts": {"legend": {"more": [{"at": [0.7, 0.02], "rows": [0, 1, 2]}]}},
        "overrides": {"legend": {"show": True, "loc": "upper right"}},
    }
    fig = _figure(monkeypatch, body)
    first, second = _extents(fig)
    assert not first.overlaps(second)


def test_a_plot_with_one_legend_is_not_touched(monkeypatch: pytest.MonkeyPatch) -> None:
    plain = {k: v for k, v in BASE.items() if k != "text_fonts"}
    assert len(_extents(_figure(monkeypatch, plain))) == 1


def test_two_legends_that_do_not_meet_keep_their_own_places(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    body = {
        **BASE,
        "text_fonts": {"legend": {"more": [{"at": [0.05, 0.6], "rows": [1]}]}},
        "overrides": {"legend": {"show": True, "loc": "upper right"}},
    }
    fig = _figure(monkeypatch, body)
    ax = fig.axes[0]
    second = next(a for a in ax.artists if getattr(a, "_qz_more_legend", False))
    box = second.get_window_extent(fig.canvas.get_renderer())
    frame = ax.get_window_extent(fig.canvas.get_renderer())
    # drawn where it was asked, plus the legend's own border padding (about half a font size)
    assert box.x0 - (frame.x0 + 0.05 * frame.width) == pytest.approx(0.0, abs=10.0)
