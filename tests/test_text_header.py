"""An all-text CSV: the first row is the header when it differs in kind from the
rows below, and stays data when that is ambiguous (owner decision 2026-12-17).
Direct import and the wizard's guess must agree."""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io._text_header import first_row_is_text_header, text_x_note
from quantized.io.delimited import import_csv
from quantized.io.import_preview import guess_settings


def _write(tmp_path: Path, text: str) -> Path:
    p = tmp_path / "t.txt"  # all-text: a .csv would be refused (UX-011)
    p.write_text(text, encoding="utf-8")
    return p


HEADERED = "name,country,code\nBob,UK,A12\nAnn,US,B34\nCy,FR,C56\n"
AMBIGUOUS = ["x1,y1\nx2,y2\nx3,y3\n", "Alice,Bob\nCarol,Dave\nEve,Fay\n"]


def test_word_row_above_code_rows_is_the_header(tmp_path: Path) -> None:
    ds = import_csv(_write(tmp_path, HEADERED))
    assert list(ds.labels) == ["name", "country", "code"]
    assert len(ds.time) == 3  # the header row is not a data row


@pytest.mark.parametrize("text", AMBIGUOUS)
def test_ambiguous_all_text_stays_data(tmp_path: Path, text: str) -> None:
    ds = import_csv(_write(tmp_path, text))
    assert list(ds.labels)[0].startswith("Col")
    assert len(ds.time) == text.count("\n")  # every row kept as data


def test_wizard_agrees_with_direct_import(tmp_path: Path) -> None:
    g = guess_settings(HEADERED)
    assert (g.header_line, g.data_start_line) == (0, 1)
    assert list(g.column_names) == ["name", "country", "code"]
    for text in AMBIGUOUS:
        a = guess_settings(text)
        assert a.header_line is None and a.data_start_line == 0


def test_helper_fails_closed_on_ragged_and_short() -> None:
    assert not first_row_is_text_header([["a", "b"], ["C1"], ["D2", "E3"]], 3)
    assert not first_row_is_text_header([["name"], ["Bob"]], 2)  # one row below is not enough


def test_text_x_note_says_the_column_is_the_x_axis() -> None:
    note = text_x_note("group")
    assert "used as the X axis" in note and "'group'" in note
    assert "numbered 1..N for the X axis" not in note
