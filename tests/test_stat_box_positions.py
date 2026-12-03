"""The export draws an Origin page's boxes at the client's positions (F-428)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import pytest
from fastapi.testclient import TestClient

matplotlib.use("Agg")

from quantized.app import create_app  # noqa: E402
from quantized.calc import figure_statplots as fs  # noqa: E402
from quantized.calc.figure_stat_positions import positions_or_slots  # noqa: E402

WIRE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_box_positions.json").read_text(
        encoding="utf-8"
    )
)
CASES = [c for c in WIRE["cases"] if c["positions"] is not None]


def _groups(n: int) -> list[list[float]]:
    return [[1.0 + i, 2.0 + i, 3.0 + i, 4.0 + i, 9.0 + i] for i in range(n)]


def _render(kind: str, xs: list[float] | None, monkeypatch: pytest.MonkeyPatch, **kw: Any) -> Any:
    seen: dict[str, Any] = {}
    real = fs.savefig_bytes

    def spy(fig: Any, *a: Any, **k: Any) -> bytes:
        seen["fig"] = fig
        return real(fig, *a, **k)

    monkeypatch.setattr(fs, "savefig_bytes", spy)
    n = len(xs) if xs else 4
    fs.render_statplot_figure(
        kind, _groups(n), labels=[str(i) for i in range(n)], fmt="png", x_positions=xs, **kw
    )
    return seen["fig"].axes[0]


@pytest.mark.parametrize("case", CASES)
def test_boxes_are_drawn_at_the_fixtures_positions(
    case: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    ax = _render("box", case["positions"], monkeypatch)
    assert ax.get_xlim() == pytest.approx((0.5, len(case["positions"]) + 0.5))
    tick_x = [float(t) for t in ax.get_xticks()]
    assert tick_x == pytest.approx(case["positions"])


def test_the_box_centres_are_the_positions(monkeypatch: pytest.MonkeyPatch) -> None:
    xs = [1.2, 2.0, 2.8, 4.2]
    ax = _render("box", xs, monkeypatch, marks={"points": "none", "jitter_width": 0.5})
    # a box's median line spans its width, centred on its position
    centres = sorted(
        float(sum(line.get_xdata()) / 2)
        for line in ax.lines
        if len(line.get_xdata()) == 2 and line.get_ydata()[0] == line.get_ydata()[1]
        and abs(line.get_xdata()[1] - line.get_xdata()[0] - 0.6) < 1e-6
    )
    assert centres == pytest.approx(xs, abs=1e-6)


@pytest.mark.parametrize("kind", ["violin", "strip"])
def test_violin_and_strip_follow_the_positions(kind: str, monkeypatch: pytest.MonkeyPatch) -> None:
    xs = [1.1, 1.9, 3.1, 3.9]
    ax = _render(kind, xs, monkeypatch, marks={"points": "all", "jitter_width": 0.0})
    assert [float(t) for t in ax.get_xticks()] == pytest.approx(xs)


def test_without_positions_the_slots_are_one_to_n() -> None:
    assert positions_or_slots(None, 3) == [1.0, 2.0, 3.0]


@pytest.mark.parametrize(
    "xs",
    [
        [1.0, 2.0], [1.0, 1.0, 3.0], [3.0, 2.0, 1.0], [0.4, 2.0, 3.0], [1.0, 2.0, 3.6],
        [1.0, float("nan"), 3.0],
    ],
)
def test_bad_positions_are_refused_never_moved(xs: list[float]) -> None:
    with pytest.raises(ValueError):
        positions_or_slots(xs, 3)


def test_the_route_refuses_bad_positions_and_draws_good_ones() -> None:
    client = TestClient(create_app())
    body = {"kind": "box", "data": _groups(3), "labels": list("abc"), "fmt": "svg"}
    url = "/api/export/statplot-figure"
    assert client.post(url, json={**body, "x_positions": [1.0, 2.0]}).status_code == 422
    ok = client.post(url, json={**body, "x_positions": [0.9, 2.0, 3.1]})
    assert ok.status_code == 200, ok.text
