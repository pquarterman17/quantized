"""The spreadsheet guard against the table it shares with the frontend."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from quantized.csv_safe import neutralize_formula

_TABLE = json.loads(
    (Path(__file__).parent / "fixtures" / "csv_formula_guard.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("text", _TABLE["unchanged"])
def test_numbers_and_plain_text_are_unchanged(text: str) -> None:
    assert neutralize_formula(text) == text


@pytest.mark.parametrize("text", _TABLE["guarded"])
def test_a_would_be_formula_is_guarded(text: str) -> None:
    assert neutralize_formula(text) == "'" + text
