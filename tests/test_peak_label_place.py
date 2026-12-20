"""The export's peak-label placement gives what the screen's does (shared cases)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from quantized.calc.peak_label_place import InkIndex, Peak, Scene, place_set

CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "peak_labels.json").read_text(encoding="utf-8")
)["cases"]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_export_places_labels_as_the_screen_does(case: dict[str, Any]) -> None:
    ink = InkIndex([p[0] for p in case["ink"]], [p[1] for p in case["ink"]])
    legend = tuple(case["legend"]) if case["legend"] else None
    scene = Scene(frame=tuple(case["frame"]), ink=ink, legend=legend)  # type: ignore[arg-type]
    peaks = [Peak(*p) for p in case["peaks"]]
    how, placed = place_set(peaks, scene)
    want = case["expect"]
    assert how == want["orientation"]
    assert len(placed) == len(want["placed"])
    for got, exp in zip(placed, want["placed"], strict=True):
        if exp is None:
            assert got is None
            continue
        assert got is not None
        assert got.box == pytest.approx(exp["box"], abs=1e-4)
        assert (got.dx, got.dy, got.rot) == pytest.approx(
            (exp["dx"], exp["dy"], exp["rot"]), abs=1e-4
        )
        if exp["leader"] is None:
            assert got.leader is None
        else:
            flat = [v for q in got.leader for v in q]
            assert flat == pytest.approx([v for q in exp["leader"] for v in q], abs=1e-4)
