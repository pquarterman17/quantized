"""The top X axis' own range, log ticks and own-X curves (item 54): the export half.

``tests/fixtures/wire/axis_top_own.json`` is read by this file and by
``frontend/src/lib/axisTopOwn.test.ts``: the log top axis picks the SAME tick positions and
labels on the screen and in the export.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from quantized.calc.axis_top import top_ticks
from quantized.calc.axis_top_log import log_label, log_ranked

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "axis_top_own.json"
CASES = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_log_top_axis_ticks_match_the_wire_fixture(case: dict[str, Any]) -> None:
    got = top_ticks(case["top"], *case["range"])
    assert [t[2] for t in got] == [t["label"] for t in case["ticks"]]
    assert [round(t[0], 9) for t in got] == pytest.approx([t["pos"] for t in case["ticks"]])


def test_log_labels_are_plain_then_exponent() -> None:
    values = (1, 2.5, 100000, 1e6, 2.5e-6, 0.0001, 0.00001)
    want = ["1", "2.5", "100000", "1e6", "2.5e-6", "0.0001", "1e-5"]
    assert [log_label(v) for v in values] == want


def test_the_log_flag_survives_the_export_request() -> None:
    """``top.log`` is a field of the request schema: without it the export drew linear ticks."""
    from quantized.routes.export_figures_schema import TopAxisSpec

    spec = TopAxisSpec(kind="expr", expr="10^(x/10)", log=True).model_dump()
    labels = [t[2] for t in top_ticks(spec, 0, 40)]
    assert labels == ["1", "10", "100", "1000", "10000"]


def test_log_candidates_widen_by_rank() -> None:
    assert sorted(log_ranked(1, 100, 1)) == [1, 10, 100]
    assert sorted(log_ranked(1, 100, 2)) == [1, 2, 5, 10, 20, 50, 100]
    assert log_ranked(0, 100, 3) == {}
