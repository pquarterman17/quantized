"""Plan item 51 / #1298 -- the Select rows box on a panel that draws a y2 overlay.

A box drawn in a spatial panel carries its edges on BOTH value axes (``y`` primary, ``y2``
secondary). A row is selected when its X is in the band and the point of ANY shown series is
inside the box on THAT series' own axis (``frontend/src/lib/plotPointMask.rowsInBox``).
``tests/fixtures/wire/box_select_y2.json`` holds pandas' answer (``QZ_WRITE_FIXTURES=1``
rewrites it); ``MultiPanelStage.spatialBoxY2.test.tsx`` drives real pointer events on a real
panel with a y2 overlay and compares.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "box_select_y2.json"
EDGE_MARGIN = 0.25
Y2_PER_Y = 10.0  # the panel's y2 axis spans 0..1000 over the same plot height as y's 0..100


def _fresh() -> dict[str, Any]:
    i = np.arange(40)
    df = pd.DataFrame(
        {
            "x": i * 1.0,
            "primary": ((i * 29) % 19) * 5.0 + 1.5,
            "secondary": ((i * 31) % 17) * 60.0 + 25.0,
        }
    )
    box = {"x": [4.5, 21.5], "y": [18.0, 60.0]}
    box["y2"] = [box["y"][0] * Y2_PER_Y, box["y"][1] * Y2_PER_Y]
    for col, edges in (("x", box["x"]), ("primary", box["y"]), ("secondary", box["y2"])):
        margin = EDGE_MARGIN * (Y2_PER_Y if col == "secondary" else 1)
        assert min(float((df[col] - e).abs().min()) for e in edges) > margin
    in_x = df["x"].between(*box["x"])
    in_primary = df["primary"].between(*box["y"])
    in_secondary = df["secondary"].between(*box["y2"])
    return {
        "x": df["x"].tolist(),
        "primary": df["primary"].tolist(),
        "secondary": df["secondary"].tolist(),
        "box": box,
        "rows": df.index[in_x & (in_primary | in_secondary)].tolist(),
        "primary_only_rows": df.index[in_x & in_primary].tolist(),
        "secondary_only_rows": df.index[in_x & in_secondary].tolist(),
    }


def test_the_fixture_is_what_pandas_computes() -> None:
    fresh = _fresh()
    if os.environ.get("QZ_WRITE_FIXTURES") == "1":
        FIXTURE.write_text(json.dumps(fresh, indent=2) + "\n", encoding="utf-8")
    assert json.loads(FIXTURE.read_text(encoding="utf-8")) == json.loads(json.dumps(fresh))


def test_the_y2_series_adds_rows_the_primary_axis_alone_misses() -> None:
    f = _fresh()
    # rows only the y2 overlay reaches, and rows only the primary axis reaches
    assert set(f["secondary_only_rows"]) - set(f["primary_only_rows"])
    assert set(f["primary_only_rows"]) - set(f["secondary_only_rows"])
    assert f["rows"] == sorted(set(f["primary_only_rows"]) | set(f["secondary_only_rows"]))
