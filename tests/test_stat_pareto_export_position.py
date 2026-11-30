"""The Pareto cut-off drawn by the REAL export route, read back from the SVG (#1357 follow-up).

``test_stat_pareto_cutoff`` checks the crossing's maths against pandas and that the export draws
a reference; this reads WHERE the route drew it. The category axis is mapped from the bars (bar
``i`` is centred on x = i), the right axis from the axes box (0 % at the bottom, 100 % at the
top), and the dashed lines must sit at pandas' first crossing of the level on the cumulative
polyline (vertices at ``-0.5, 0.5, ... n - 0.5`` with a leading 0 %), at 80 % and at 50 %. The
right axis title must sit to the right of the plot, rotated.
"""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET
from typing import Any

import numpy as np
import pandas as pd
import pytest

from test_stat_pareto_cutoff import FIX, client

LABELS = ["a"] * 42 + ["b"] * 27 + ["c"] * 15 + ["d"] * 9 + ["e"] * 4


def _nums(d: str) -> list[tuple[float, float]]:
    vals = [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", d)]
    return list(zip(vals[0::2], vals[1::2], strict=True))


def _paths(root: ET.Element, gid: str) -> list[list[tuple[float, float]]]:
    return [
        _nums(p.get("d") or "")
        for e in root.iter()
        if e.get("id") == gid
        for p in e.iter()
        if p.tag.endswith("path")
    ][:1]


def _export(percent: float, title: str = "Cumulative Frequency") -> ET.Element:
    req: dict[str, Any] = {**FIX["specimen_80"]["request"]}
    req["labels"], req["data"] = LABELS, []
    req["dist3"] = {**req["dist3"], "cutoff": percent, "right_label": title}
    r = client.post("/api/export/statplot-figure", json=req)
    assert r.status_code == 200, r.text
    return ET.fromstring(r.text)


@pytest.mark.parametrize("percent", [80.0, 50.0])
def test_the_dashed_lines_sit_at_pandas_first_crossing(percent: float) -> None:
    root = _export(percent)
    counts = pd.Series(LABELS).value_counts(sort=True)
    cum = (counts.cumsum() / counts.sum() * 100.0).to_numpy()
    k = int((cum >= percent).argmax())  # pandas: the first category at or past the level
    xs = np.arange(len(cum) + 1) - 0.5
    ys = np.concatenate([[0.0], cum])
    x_cross = float(np.interp(percent, ys, xs))
    assert xs[k] < x_cross <= xs[k + 1]  # inside the segment that reaches the level

    centres = [np.mean([p[0] for p in _paths(root, f"pareto-bar-{i}")[0]]) for i in range(len(cum))]
    px_per_cat = (centres[-1] - centres[0]) / (len(cum) - 1)
    box = _paths(root, "patch_2")[0]  # the axes box: 0 % at its bottom, 100 % at its top
    bottom, top = max(p[1] for p in box), min(p[1] for p in box)
    px = lambda x: centres[0] + px_per_cat * x  # noqa: E731
    py = lambda pct: bottom + (top - bottom) * pct / 100.0  # noqa: E731

    (h0, h1) = _paths(root, "pareto-cutoff-horizontal")[0]
    (v0, v1) = _paths(root, "pareto-cutoff-vertical")[0]
    assert h0[1] == pytest.approx(py(percent), abs=1e-3) and h1[1] == pytest.approx(h0[1])
    assert h1[0] == pytest.approx(max(p[0] for p in box), abs=1e-3)  # from the right axis ...
    assert h0[0] == pytest.approx(px(x_cross), abs=1e-3)  # ... to the cumulative line
    assert v0[0] == pytest.approx(px(x_cross), abs=1e-3) == pytest.approx(v1[0], abs=1e-3)
    assert v0[1] == pytest.approx(py(percent), abs=1e-3)  # then down ...
    assert v1[1] == pytest.approx(bottom, abs=1e-3)  # ... to the category axis


def test_the_right_axis_title_is_right_of_the_plot_and_rotated() -> None:
    root = _export(80.0, "Cumulative Frequency")
    box = _paths(root, "patch_2")[0]
    right = max(p[0] for p in box)
    hits = [t for t in root.iter() if t.tag.endswith("text") and t.text == "Cumulative Frequency"]
    assert len(hits) == 1
    t = hits[0]
    assert float(t.get("x") or 0) > right
    assert "rotate(-90" in (t.get("transform") or "")
    mid = (max(p[1] for p in box) + min(p[1] for p in box)) / 2
    assert float(t.get("y") or 0) == pytest.approx(mid, abs=1.0)  # centred on the axis


def test_the_default_right_title_is_cumulative_percent() -> None:
    req: dict[str, Any] = {**FIX["specimen_80"]["request"]}
    req["dist3"] = {k: v for k, v in req["dist3"].items() if k != "right_label"}
    r = client.post("/api/export/statplot-figure", json=req)
    texts = [t.text for t in ET.fromstring(r.text).iter() if t.text]
    assert "Cumulative %" in texts and "Cumulative Frequency" not in texts
