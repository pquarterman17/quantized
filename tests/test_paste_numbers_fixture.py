"""The client's US-grouped pattern and the importer's are one definition.

``frontend/src/lib/pasteNumber.ts`` (worksheet paste) carries a TypeScript copy of
``quantized.io._grouped_number.GROUPED``. Both are pinned case by case to the
same fixture (the frontend half is ``pasteNumber.test.ts``), so neither can drift.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from quantized.io._grouped_number import is_us_grouped

FIXTURE = Path(__file__).parent / "fixtures" / "paste_numbers" / "us_grouped.json"
CASES = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]


@pytest.mark.parametrize("case", CASES, ids=[c["text"] or "<blank>" for c in CASES])
def test_us_grouped_matches_fixture(case: dict[str, object]) -> None:
    assert is_us_grouped(str(case["text"])) is case["grouped"]
