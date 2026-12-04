"""The span markup, the BACKEND half: ``calc.rich_spans`` parses every source of the shared fixture
(``tests/fixtures/wire/rich_spans.json``, written by
``frontend/src/lib/richSpansFixture.test.ts``) to the runs the screen's
parser makes."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from quantized.calc.rich_spans import parse_spans, strip_spans

CASES = json.loads((Path(__file__).parent / "fixtures" / "wire" /
"rich_spans.json").read_text(encoding="utf-8"))["cases"]


@pytest.mark.parametrize("case", CASES, ids=[c["source"] for c in CASES])
def test_the_parser_agrees_with_the_screens(case: dict[str, object]) -> None:
    runs = parse_spans(str(case["source"]))
    got = None if runs is None else [{"text": r.text, "st": r.st} for r in runs]
    assert got == case["runs"]
    assert strip_spans(str(case["source"])) == case["strip"]
