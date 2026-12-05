"""Brackets placed by hand (``frontend/src/lib/sigHand.ts``): the export draws the laid-out
brackets the canvas side computes (``tests/fixtures/wire/sig_hand.json``, which
``statHandLayout.test.ts`` loads too), each with its own tip length and look."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import pytest

matplotlib.use("Agg")

from matplotlib.figure import Figure  # noqa: E402

from quantized.calc import figure_stat_comparisons as fc  # noqa: E402
from quantized.routes.export_statplots_marks import ComparisonMarks  # noqa: E402

FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "sig_hand.json").read_text(encoding="utf-8")
)
POS = [0.0, 1.0, 2.0, 3.0]


def _marks(case: dict[str, Any]) -> dict[str, Any]:
    return {
        "note": "",
        "brackets": case["brackets"],
        "letters": [],
        "tick": 0.232,
        "top": case["top"],
    }


@pytest.mark.parametrize("case", FIX["cases"], ids=lambda c: c["name"][:24])
def test_the_figure_draws_each_bracket_with_its_own_tip_and_look(case: dict[str, Any]) -> None:
    fig = Figure()
    ax = fig.subplots()
    ax.set_ylim(0, 4)
    fc.draw_comparisons(ax, _marks(case), POS)
    lines = [a for a in ax.lines if a.get_gid() == "significance-bracket"]
    texts = [t for t in ax.texts if t.get_gid() == "significance-label"]
    assert [t.get_text() for t in texts] == [b["label"] for b in case["brackets"]]
    for line, b in zip(lines, case["brackets"], strict=True):
        ys = list(line.get_ydata())
        assert ys[1] == pytest.approx(b["y"])
        assert ys[0] == pytest.approx(b["y"] - b.get("tick", 0.232))
        look = b.get("look")
        assert line.get_linewidth() == (look["line_width"] if look else 1.0)
        assert line.get_color() == (look["color"] if look else "black")
    for t, b in zip(texts, case["brackets"], strict=True):
        look = b.get("look")
        assert t.get_fontsize() == (look["size"] if look else t.get_fontsize())
        assert t.get_color() == (look["color"] if look else "black")
    assert ax.get_ylim()[1] == pytest.approx(case["top"])


def test_the_route_model_takes_a_hand_bracket_and_refuses_a_wrong_look() -> None:
    m = ComparisonMarks(**_marks(FIX["cases"][1]))  # type: ignore[arg-type]
    assert m.brackets[1].hand == "h2"
    assert m.brackets[1].look is not None and m.brackets[1].look.color == "#aa0000"
    bad = {"a": 0, "b": 1, "y": 1.0, "label": "*", "look": {"color": "red"}}
    with pytest.raises(ValueError):
        ComparisonMarks(note="", brackets=[bad])  # type: ignore[arg-type]


@pytest.mark.parametrize(
    ("path", "body"),
    [
        (
            "/api/export/statplot-figure",
            {"kind": "box", "data": [[1, 2, 3], [4, 5, 6], [9, 10, 11]], "labels": ["a", "b", "c"]},
        ),
        (
            "/api/export/categorical-figure",
            {
                "groups": ["a", "b", "c"],
                "series": ["y"],
                "values": [[1.0], [2.0], [3.0]],
                "errors": [[0.1], [0.1], [0.1]],
            },
        ),
    ],
    ids=["statplot", "bar"],
)
def test_the_export_route_draws_a_hand_bracket(path: str, body: dict[str, Any]) -> None:
    from fastapi.testclient import TestClient

    from quantized.app import app

    client = TestClient(app)
    auto = {"a": 0, "b": 2, "y": 12.0, "label": "**"}
    hand = {
        "a": 0,
        "b": 1,
        "y": 13.0,
        "label": "ns",
        "hand": "h1",
        "tick": 0.5,
        "look": {"family": None, "size": 9, "bold": True, "color": "#aa0000", "line_width": 3},
    }

    def svg(brackets: list[dict[str, Any]]) -> str:
        marks = {"note": "", "brackets": brackets, "letters": [], "tick": 0.2, "top": 14.0}
        r = client.post(path, json={**body, "fmt": "svg", "comparisons": marks})
        assert r.status_code == 200, r.text
        return r.text

    plain, with_hand = svg([auto]), svg([auto, hand])
    assert "#aa0000" not in plain
    assert "#aa0000" in with_hand
    assert "stroke-width: 3" in with_hand


@pytest.mark.parametrize("case", FIX["cases"], ids=lambda c: c["name"][:24])
def test_in_the_drawn_figure_no_label_meets_a_line_or_a_tip(case: dict[str, Any]) -> None:
    """The figure re-places nothing: drawn as posted, no label's box is crossed by any bracket's
    line or end tip (the owner's text rule), whichever bracket stands above which."""
    fig = Figure(figsize=(6.4, 4.0))
    ax = fig.subplots()
    ax.set_xlim(-0.5, 3.5)
    ax.set_ylim(0, case["top"])
    fc.draw_comparisons(ax, _marks(case), POS)
    fig.canvas.draw()
    texts = [t for t in ax.texts if t.get_gid() == "significance-label"]
    lines = [a for a in ax.lines if a.get_gid() == "significance-bracket"]
    assert len(texts) == len(lines) == len(case["brackets"])
    for i, t in enumerate(texts):
        box = t.get_window_extent()
        for j, line in enumerate(lines):
            if i == j:
                continue
            pts = ax.transData.transform(list(zip(line.get_xdata(), line.get_ydata(), strict=True)))
            for (x0, y0), (x1, y1) in zip(pts[:-1], pts[1:], strict=True):
                crosses = max(min(x0, x1), box.x0) <= min(max(x0, x1), box.x1) and max(
                    min(y0, y1), box.y0
                ) <= min(max(y0, y1), box.y1)
                assert not crosses, (t.get_text(), case["brackets"][j]["label"])
