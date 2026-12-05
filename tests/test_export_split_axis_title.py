"""A split figure (Color / Symbol encoding, group column) titles its Y axis as the screen does.

The canvas titles the axis from the plotted channels. The export used to leave it blank on the
encoded and the group-column path, on /figure and on a figure-page panel alike. Both legs read
``tests/fixtures/wire/split_axis_title.json``.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from quantized.routes.export_figures import FigureRequest, _figure_series

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "split_axis_title.json").read_text("utf-8")
)
CASES = FIXTURE["cases"]


def _request(case: dict[str, Any], **extra: Any) -> dict[str, Any]:
    body = {k: v for k, v in case.items() if k not in ("name", "title")}
    return {"dataset": FIXTURE["dataset"], "x_key": None, **body, **extra}


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_split_figure_titles_its_y_axis_from_the_channels(case: dict[str, Any]) -> None:
    assert _figure_series(FigureRequest(**_request(case))).y_label == case["title"]


@pytest.mark.parametrize("case", CASES[:2] + CASES[3:4], ids=lambda c: c["name"])
def test_a_typed_title_still_wins_and_a_hidden_one_stays_hidden(case: dict[str, Any]) -> None:
    typed = _figure_series(FigureRequest(**_request(case, y_label="Hall resistance"))).y_label
    assert typed == "Hall resistance"
    assert _figure_series(FigureRequest(**_request(case, y_label=" "))).y_label == " "


@pytest.mark.parametrize("case", CASES[:2] + CASES[3:4], ids=lambda c: c["name"])
def test_an_untitled_panel_of_a_figure_page_draws_the_same_title(
    case: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    import matplotlib.figure
    from fastapi.testclient import TestClient

    from quantized.app import app

    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    body = {
        "rows": 1, "cols": 1, "fmt": "svg", "filename": "page", "label_format": "none",
        "panels": [{"row": 0, "col": 0, "figure": _request(case)}],
    }
    r = TestClient(app).post("/api/export/figure-page", json=body)
    assert r.status_code == 200, r.text
    assert kept[-1].axes[0].get_ylabel() == case["title"]  # axes[0] is the plot, not its colour bar
