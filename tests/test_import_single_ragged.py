"""A one-column file imports as Y against the row number; ragged rows import with a warning."""

from __future__ import annotations

from quantized.io.delimited import import_csv


def test_single_numeric_column_imports_with_row_index_x(tmp_path):
    p = tmp_path / "one.txt"
    p.write_text("1\n2\n3\n4\n5\n")
    d = import_csv(p)
    assert d.values.shape == (5, 1)
    assert list(d.time) == [1, 2, 3, 4, 5]
    assert d.metadata["x_column_name"] == "Sample Index"
    assert any("single column" in n for n in d.metadata["notes"])


def test_single_column_with_header_keeps_its_name(tmp_path):
    p = tmp_path / "one.csv"
    p.write_text("Tc (K)\n9.2\n8.8\n7.1\n")
    d = import_csv(p)
    assert d.labels == ("Tc",)
    assert d.metadata["x_column_unit"] == ""


def test_two_columns_are_unchanged(tmp_path):
    p = tmp_path / "two.csv"
    p.write_text("x,y\n1,2\n2,4\n")
    d = import_csv(p)
    assert d.metadata["x_column_name"] == "x"
    assert not any("single column" in n for n in d.metadata.get("notes", []))


def test_ragged_rows_warn_with_the_width_range(tmp_path):
    p = tmp_path / "r.csv"
    p.write_text("a,b,c\n1,2,3\n4,5,6\n7,8\n9,10,11,12\n")
    d = import_csv(p)
    assert "Rows have 2 to 4 fields; short rows padded." in d.metadata["notes"]


def test_even_rows_do_not_warn(tmp_path):
    p = tmp_path / "e.csv"
    p.write_text("a,b\n1,2\n3,4\n")
    assert not any("Rows have" in n for n in import_csv(p).metadata.get("notes", []))
