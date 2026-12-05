"""The automatic text of date ticks agrees with the screen (``calc/date_tick_text.py``).

``tests/fixtures/wire/date_tick_text.json`` is written by the screen's vitest
(``frontend/src/lib/dateLabelFit.test.ts``). Synthetic data only.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from quantized.calc.date_tick_text import date_tick_texts

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "date_tick_text.json").read_text("utf8")
)


@pytest.mark.parametrize("case", FIXTURE, ids=lambda c: c["name"])
def test_text_matches_the_screen(case: dict[str, Any]) -> None:
    assert date_tick_texts(case["ticks"], case["mode"]) == case["texts"]
