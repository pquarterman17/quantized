"""US thousands-grouped numbers in tab/semicolon/whitespace text (fail closed)."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.io._us_grouped import ungroup_us_columns
from quantized.io.delimited import import_csv


def _read(tmp_path, text: str):
    p = tmp_path / "d.txt"
    p.write_text(text, encoding="utf-8")
    return import_csv(p)


@pytest.mark.parametrize("delim", ["\t", ";"])
def test_fraction_proves_grouping(tmp_path, delim):
    rows = ["x{d}y", "1{d}1,000.5", "2{d}12,345", "3{d}2,500.25", "4{d}7"]
    ds = _read(tmp_path, "\n".join(r.format(d=delim) for r in rows) + "\n")
    assert ds.values[:, 0].tolist() == [1000.5, 12345.0, 2500.25, 7.0]
    assert any("thousands" in n for n in ds.metadata["notes"])


def test_multiple_groups_prove_grouping(tmp_path):
    ds = _read(tmp_path, "x\ty\n1\t1,234,567\n2\t12,345\n3\t5\n")
    assert ds.values[:, 0].tolist() == [1234567.0, 12345.0, 5.0]


def test_point_decimal_beside_bare_grouped_stays_ambiguous(tmp_path):
    ds = _read(tmp_path, "x\ty\n1\t1,000\n2\t2.5\n3\t3,000\n")
    assert not any("thousands separators; read" in n for n in ds.metadata.get("notes", []))


def test_bare_thousands_in_semicolon_file_stays_ambiguous(tmp_path):
    with pytest.raises(ValueError, match="decimal or a thousands"):
        _read(tmp_path, "x;y\n1;1,000\n2;2,500\n3;3,000\n")


def test_decimal_comma_cell_keeps_old_reading(tmp_path):
    ds = _read(tmp_path, "x;y\n1;0,5\n2;1,000.5\n3;2\n")
    # one decimal-comma cell in the column: not converted as US grouping
    assert not any("thousands separators; read" in n for n in ds.metadata.get("notes", []))


def test_column_with_text_not_converted():
    matrix = np.array([[np.nan], [np.nan]])
    tokens = [["1,000.5"], ["abc"]]
    assert ungroup_us_columns(["y"], matrix, tokens) == []
    assert np.isnan(matrix).all()


def test_leading_zero_group_is_not_a_number():
    matrix = np.array([[np.nan], [np.nan]])
    tokens = [["01,234.5"], ["1,000.5"]]
    assert ungroup_us_columns(["y"], matrix, tokens) == []


def test_comma_delimited_unquoted_untouched(tmp_path):
    # comma delimiter: "1,000.5" is two cells, this module is never entered
    ds = _read(tmp_path, "x,y,z\n1,2,3\n4,5,6\n")
    assert ds.values.shape == (2, 2)


# A headerless paste ties one comma and one tab per line, and the comma used to win the
# vote: "1,000.5" split into 1 | 000.5 and the table imported as silently wrong numbers.
def _paste(text: str):
    from quantized.io.import_preview import guess_settings, parse_import

    return parse_import(text, guess_settings(text))


@pytest.mark.parametrize("delim", ["\t", ";"])
def test_headerless_grouped_paste_keeps_its_tab_or_semicolon(delim):
    ds = _paste(f"1,000.5{delim}7\n2,500.25{delim}8\n3,100.5{delim}9\n")
    assert ds.values[:, 0].tolist() == [7.0, 8.0, 9.0]
    assert ds.time.tolist() == [1000.5, 2500.25, 3100.5]


def test_headerless_bare_grouped_paste_refuses_instead_of_guessing():
    with pytest.raises(ValueError, match="decimal or a thousands"):
        _paste("1,000\t1,000\n2,000\t2,500\n")



def test_formatted_sheet_cells_are_read_with_their_wrappers(tmp_path):
    """``$1,000.5``, ``1,000.5%``, ``(1,234.5)`` and a Unicode minus: one meaning each."""
    rows = [
        "x\tcash\tshare\tnet",
        "1\t$1,000.5\t1,000.5%\t(1,234.5)",
        "2\t$2,500.25\t50%\t\u22122,000.5",
        "3\t$7\t2%\t3.5",
    ]
    ds = _read(tmp_path, "\n".join(rows) + "\n")
    assert ds.values[:, 0].tolist() == [1000.5, 2500.25, 7.0]
    assert ds.values[:, 1].tolist() == [10.005, 0.5, 0.02]  # a percent is a fraction
    assert ds.values[:, 2].tolist() == [-1234.5, -2000.5, 3.5]


def test_percent_beside_a_bare_number_and_mixed_currencies_stay_closed():
    matrix = np.array([[np.nan], [np.nan], [np.nan]])
    assert ungroup_us_columns(["p"], matrix.copy(), [["1,000.5%"], ["12%"], ["7"]]) == []
    assert ungroup_us_columns(["c"], matrix.copy(), [["$1,000.5"], ["\u20ac2,500.25"], ["3"]]) == []
    assert ungroup_us_columns(["s"], matrix.copy(), [["1,000.5"], ["--5"], ["3"]]) == []
