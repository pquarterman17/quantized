"""The ternary scatter and maps refuse and report rows as the line plot does."""

from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app

client = TestClient(create_app())
URL = "/api/export/ternary-figure"
ROWS = [[0.2, 0.3, 0.2], [0.5, 0.2, 0.1], [0.1, 0.1, 0.5]]  # sums 0.7, 0.8, 0.7


def test_an_all_negative_row_is_refused_not_flipped_positive() -> None:
    res = client.post(URL, json={"data": [[-0.5, -0.3, -0.2]], "fmt": "svg"})
    assert res.status_code == 422
    assert "non-negative" in res.text


@pytest.mark.parametrize("kind", ["scatter", "contour", "heatmap"])
def test_rows_that_sum_to_neither_1_nor_100_are_reported(kind: str) -> None:
    body = {"data": ROWS, "values": [1, 2, 3], "kind": kind, "fmt": "svg"}
    notes = json.loads(client.post(URL, json=body).headers["X-Figure-Warnings"])
    assert any("did not sum to 1 or 100" in n for n in notes)


def test_percent_rows_carry_no_note() -> None:
    res = client.post(URL, json={"data": [[20, 30, 50]], "fmt": "svg"})
    assert res.status_code == 200
    assert "X-Figure-Warnings" not in res.headers


def test_the_scatter_colour_bar_names_the_column_it_shows() -> None:
    body = {"data": ROWS, "values": [1, 2, 3], "z_label": "Tc (K)", "fmt": "svg"}
    svg = client.post(URL, json=body).text
    assert ">Tc (K)</text>" in svg and ">Value</text>" not in svg
