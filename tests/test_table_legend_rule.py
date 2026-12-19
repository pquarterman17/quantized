"""The results-table / legend fallback rule: the export's constants are the shared fixture's.

The screen's half is ``frontend/src/lib/tableLegendRule.test.ts``; both read
``tests/fixtures/wire/table_legend_rule.json``.
"""

from __future__ import annotations

import json
from pathlib import Path

from quantized.calc import figure_table_legend as rule
from quantized.calc.figure_table_fit import MIN_PT

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "table_legend_rule.json"


def test_the_export_applies_the_shared_rule() -> None:
    shared = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert list(rule._SCALES) == shared["scales"]
    assert list(rule._COLUMNS) == shared["columns"]
    assert shared["legendFloorPt"] == MIN_PT
    assert [round(s / MIN_PT, 6) for s in rule._TABLE_SMALLER] == shared["tableTextRatios"]
    assert [loc for loc, _ in shared["spots"]] == list(rule._LOCS)


def test_the_overlap_message_is_the_shared_one() -> None:
    shared = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert rule.COVERS == shared["coversMessage"]
