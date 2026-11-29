"""Plan item 31 -- the Select rows box on the panels of a page drawn from their own sheets.

``frontend/src/lib/spatialBoxRows.ts`` names, for a box drawn in one panel, the rows of THAT panel's
own worksheet: its own window applied, its excluded rows left out.
``tests/fixtures/wire/box_select_spatial.json`` holds numpy's answer (``QZ_WRITE_FIXTURES=1``
rewrites it); ``MultiPanelStage.spatialBox.test.tsx`` drives real pointer events on the real page.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import numpy as np

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "box_select_spatial.json"
EDGE_MARGIN = 0.25


def _rows(x: np.ndarray, y: np.ndarray, box: dict[str, list[float]], keep: np.ndarray) -> list[int]:
    for v, edges in ((x, box["x"]), (y, box["y"])):
        assert min(float(np.abs(v - e).min()) for e in edges) > EDGE_MARGIN
    hit = (x >= box["x"][0]) & (x <= box["x"][1]) & (y >= box["y"][0]) & (y <= box["y"][1]) & keep
    return np.flatnonzero(hit).tolist()


def _fresh() -> dict[str, Any]:
    i = np.arange(40)
    xa, ya = i * 1.0, ((i * 29) % 19) * 5.0 + 1.5
    xb, yb = i * 1.0, ((i * 31) % 17) * 6.0 + 2.5
    excluded = [14]
    window = {"from": 10, "to": 29}
    in_window = (i >= window["from"]) & (i <= window["to"])
    box_a = {"x": [4.5, 21.5], "y": [18.0, 60.0]}
    box_b = {"x": [8.5, 26.5], "y": [20.0, 70.0]}
    keep_b = in_window & ~np.isin(i, excluded)
    return {
        "a": {
            "x": xa.tolist(), "y": ya.tolist(), "box": box_a,
            "rows": _rows(xa, ya, box_a, np.ones(40, bool)),
        },
        "b": {
            "x": xb.tolist(), "y": yb.tolist(), "excluded": excluded, "window": window,
            "box": box_b,
            "rows": _rows(xb, yb, box_b, keep_b),
            "unwindowed_rows": _rows(xb, yb, box_b, ~np.isin(i, excluded)),
        },
    }


def test_the_fixture_is_what_numpy_computes() -> None:
    fresh = _fresh()
    if os.environ.get("QZ_WRITE_FIXTURES") == "1":
        FIXTURE.write_text(json.dumps(fresh, indent=2) + "\n", encoding="utf-8")
    assert json.loads(FIXTURE.read_text(encoding="utf-8")) == json.loads(json.dumps(fresh))


def test_the_window_and_the_exclusion_each_change_the_answer() -> None:
    f = _fresh()
    assert 3 <= len(f["a"]["rows"]) < 20
    assert 3 <= len(f["b"]["rows"]) < len(f["b"]["unwindowed_rows"])
    assert 14 not in f["b"]["rows"] and 14 not in f["b"]["unwindowed_rows"]
    assert all(10 <= r <= 29 for r in f["b"]["rows"])
