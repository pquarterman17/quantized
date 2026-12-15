"""An entirely blank column is left out of the dataset; the import note says which."""

from __future__ import annotations

from pathlib import Path

from quantized.io.delimited import import_csv


def _notes(tmp_path: Path, text: str) -> tuple[tuple[str, ...], list[str]]:
    f = tmp_path / "d.csv"
    f.write_text(text, encoding="utf-8")
    d = import_csv(f)
    return d.labels, list(d.metadata.get("notes", []))


def test_trailing_delimiter_column_is_named(tmp_path: Path) -> None:
    labels, notes = _notes(tmp_path, "t,V,\n1,2,\n2,3,\n3,4,\n")
    assert labels == ("V",)
    assert "1 empty column skipped: column 3." in notes


def test_named_trailing_blank_column_uses_its_header(tmp_path: Path) -> None:
    _, notes = _notes(tmp_path, "t,V,Comment\n1,2,\n2,3,\n3,4,\n")
    assert "1 empty column skipped: Comment." in notes


def test_a_blank_middle_column_and_several_are_counted(tmp_path: Path) -> None:
    labels, notes = _notes(tmp_path, "t,gap,V,\n1,,2,\n2,,3,\n3,,4,\n")
    assert labels == ("V",)
    assert "2 empty columns skipped: gap, column 4." in notes


def test_no_blank_column_no_note(tmp_path: Path) -> None:
    _, notes = _notes(tmp_path, "t,V\n1,2\n2,3\n3,4\n")
    assert not any("empty column" in n for n in notes)
