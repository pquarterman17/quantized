"""The look of the significance brackets, stars and letters (``frontend/src/lib/sigLook.ts``): the
export's text and line settings, pinned by ``tests/fixtures/wire/sig_look.json`` which the canvas
side loads too, and the figure drawn with them."""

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
    (Path(__file__).parent / "fixtures" / "wire" / "sig_look.json").read_text(encoding="utf-8")
)
MARKS: dict[str, Any] = {
    "note": "n",
    "brackets": [{"a": 0, "b": 1, "y": 5.0, "label": "**"}],
    "letters": [{"slot": 0, "y": 5.0, "text": "a"}],
    "tick": 0.2,
    "top": 6.0,
}


@pytest.mark.parametrize(
    "case", FIX["export"], ids=lambda c: "plain" if c["look"] is None else "looked"
)
def test_the_export_settings_are_the_fixtures(case: dict[str, Any]) -> None:
    out = fc._look({**MARKS, "look": case["look"]})
    assert out["text"] == case["text"]
    assert out["line"] == case["line"]


def test_the_drawn_figure_follows_the_look() -> None:
    fig = Figure()
    ax = fig.subplots()
    ax.set_ylim(0, 4)
    look = FIX["export"][1]["look"]
    fc.draw_comparisons(ax, {**MARKS, "look": look}, [0.0, 1.0])
    line = next(a for a in ax.lines if a.get_gid() == "significance-bracket")
    assert line.get_linewidth() == 2.0
    assert line.get_color() == "#aa0000"
    texts = [t for t in ax.texts if t.get_gid() in ("significance-label", "significance-letter")]
    assert len(texts) == 2
    assert all(
        t.get_fontsize() == 9.0 and t.get_fontweight() == "bold" and t.get_color() == "#aa0000"
        for t in texts
    )


def test_an_untouched_payload_draws_as_before() -> None:
    fig = Figure()
    ax = fig.subplots()
    fc.draw_comparisons(ax, MARKS, [0.0, 1.0])
    line = next(a for a in ax.lines if a.get_gid() == "significance-bracket")
    assert (line.get_linewidth(), line.get_color()) == (1.0, "black")
    assert all(t.get_color() == "black" for t in ax.texts)


def test_the_route_model_refuses_a_wrong_look() -> None:
    ComparisonMarks(note="n", look={"size": 9, "color": "#aa0000", "line_width": 2})  # type: ignore[arg-type]
    for bad in ({"size": 0}, {"color": "red"}, {"line_width": 11}):
        with pytest.raises(ValueError):
            ComparisonMarks(note="n", look=bad)  # type: ignore[arg-type]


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
def test_the_export_route_reaches_the_look(path: str, body: dict[str, Any]) -> None:
    from fastapi.testclient import TestClient

    from quantized.app import app

    client = TestClient(app)
    marks = {**MARKS, "brackets": [{"a": 0, "b": 2, "y": 12.0, "label": "**"}], "letters": []}

    def svg(extra: dict[str, Any]) -> str:
        r = client.post(path, json={**body, "fmt": "svg", "comparisons": {**marks, **extra}})
        assert r.status_code == 200, r.text
        return r.text

    plain, looked = svg({}), svg({"look": {"color": "#aa0000", "line_width": 3, "bold": True}})
    assert "#aa0000" not in plain
    assert "#aa0000" in looked
    assert "stroke-width: 3" in looked
