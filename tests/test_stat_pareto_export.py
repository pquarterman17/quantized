"""Pareto export (pass 25): the colours the request carries, the refusal that names the field, the
text value column, and the table laid out clear of the category labels and the x title."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_dist3 import draw_dist3_panel

client = TestClient(app)
FIX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_pareto.json").read_text(encoding="utf-8")
)["cases"]


def _req(case: str = "sum", **dist3: Any) -> dict[str, Any]:
    req = json.loads(json.dumps(FIX[case]["request"]))
    req["dist3"].update(dist3)
    return req


def _post(req: dict[str, Any]) -> Any:
    return client.post("/api/export/statplot-figure", json=req)


def test_the_hex_colours_the_builder_sends_are_accepted() -> None:
    r = _post(_req(bar_color="#8b5cf6", line_color="#ef4444"))
    assert r.status_code == 200, r.text


@pytest.mark.parametrize("field", ["bar_color", "line_color"])
def test_a_css_colour_is_a_422_that_names_the_field(field: str) -> None:
    r = _post(_req(**{field: "oklch(0.7 0.15 300)"}))
    assert r.status_code == 422
    detail = r.json()["detail"]
    assert field in detail and "oklch" in detail and "facecolor" not in detail


def test_a_text_value_column_is_refused_with_the_reason() -> None:
    r = _post(_req(value_categorical=True, value_label="defect"))
    assert r.status_code == 422
    assert "numeric column" in r.json()["detail"] and "defect" in r.json()["detail"]
    assert _post(_req("count", value_categorical=True)).status_code == 200


def test_the_table_is_under_the_axis_and_the_x_title_under_the_table() -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    req = _req(table=True)
    fig, ax = plt.subplots()
    draw_dist3_panel(ax, "pareto", req["data"], req["labels"], req["dist3"], None, 1.0)
    ax.set_xlabel("defect")
    fig.tight_layout()
    fig.canvas.draw()
    table = next(c for c in ax.get_children() if c.get_gid() == "pareto-table")
    rend = fig.canvas.get_renderer()
    box = table.get_window_extent(rend)
    title = ax.xaxis.label.get_window_extent(rend)
    axes_bottom = ax.get_window_extent(rend).y0
    plt.close(fig)
    assert box.y1 <= axes_bottom + 1  # the table starts at the axis: its header row is the names
    assert title.y1 <= box.y0 + 1  # and the x title is clear of every table row
    assert title.y0 > 0  # inside the figure


@pytest.mark.parametrize("name", ["Cost $x^$ now", "Cost $m$ and $n$", "n" * 400])
def test_the_table_row_name_is_plain_text_at_any_length(name: str) -> None:
    """Bug hunt 31: the table's first row (the summed column's name) is sanitised like the
    categories, so a ``$`` never reaches mathtext; and a name past 120 characters still exports."""
    r = _post(_req(table=True, value_label=name))
    assert r.status_code == 200, r.text[:200]


def test_the_value_label_is_still_bounded() -> None:
    """The cases above go through the validated field: a name past the bound is refused."""
    assert _post(_req(table=True, value_label="n" * 1001)).status_code == 422
