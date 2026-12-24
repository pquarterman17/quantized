"""The spreadsheet guard against the table it shares with the frontend."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from quantized.csv_safe import neutralize_formula, safe_comment_line, with_excel_bom
from quantized.io.table_export import ExportColumn, ExportSheet, format_delimited

_TABLE = json.loads(
    (Path(__file__).parent / "fixtures" / "csv_formula_guard.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("text", _TABLE["unchanged"])
def test_numbers_and_plain_text_are_unchanged(text: str) -> None:
    assert neutralize_formula(text) == text


@pytest.mark.parametrize("text", _TABLE["guarded"])
def test_a_would_be_formula_is_guarded(text: str) -> None:
    assert neutralize_formula(text) == "'" + text


@pytest.mark.parametrize("lead", ["\ufeff", "\u200b", " \t", "\u00a0"])
def test_a_first_cell_stays_text_behind_the_byte_order_mark(lead: str) -> None:
    """A spreadsheet consumes the file's mark, then reads cell A1."""
    column = ExportColumn(name=f"{lead}=1+1", unit="", kind="number", cells=[1.0])
    text = with_excel_bom(format_delimited(ExportSheet(name="s", columns=[column]), ","))
    assert text.lstrip("\ufeff").startswith(("'", '"\''))


def test_a_quoted_segment_behind_ignorables_is_guarded() -> None:
    assert safe_comment_line('# a,\ufeff"=1') == '# a,\'\ufeff"=1'
    assert safe_comment_line('# a,"plain"') == '# a,"plain"'
