"""The CI error bar's confidence level (``frontend/src/lib/statMarks.ts``) reaches the statistics
export: the route takes ``ci_level``, 95 and none draw the same figure, a wrong level is refused."""

from __future__ import annotations

import re
from typing import Any

import pytest
from fastapi.testclient import TestClient

from quantized.app import app

BODY: dict[str, Any] = {
    "kind": "box", "fmt": "svg", "labels": ["a", "b"],
    "data": [[2, 4, 4, 4, 5, 5, 7, 9], [1, 3, 4, 6, 8, 9, 11, 13]],
    "summary": "mean", "error_bars": "ci95",
}


def _svg(client: TestClient, **extra: Any) -> str:
    r = client.post("/api/export/statplot-figure", json={**BODY, **extra})
    assert r.status_code == 200, r.text
    return re.sub(r"<dc:date>[^<]*</dc:date>|[mp][0-9a-f]{10}", "", r.text)


def test_the_level_changes_the_whisker_and_95_is_the_default() -> None:
    client = TestClient(app)
    plain = _svg(client)
    assert _svg(client, ci_level=95) == plain
    assert _svg(client, ci_level=90) != plain
    assert _svg(client, ci_level=99) != _svg(client, ci_level=90)


@pytest.mark.parametrize("bad", [50, 100, 120, 0])
def test_a_wrong_level_is_refused(bad: float) -> None:
    client = TestClient(app)
    r = client.post("/api/export/statplot-figure", json={**BODY, "ci_level": bad})
    assert r.status_code == 422
