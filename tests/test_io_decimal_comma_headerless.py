"""Headerless tab/space decimal-comma files (audit 2026-12-26, B1).

The comma used to win the delimiter vote, so ``0,5<TAB>1,25`` imported as
x = 0, 1, 2 with one column 25, 25, 75.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from quantized.io.registry import import_auto


def _write(tmp_path: Path, text: str, name: str = "eu.txt") -> Path:
    path = tmp_path / name
    path.write_text(text, encoding="utf-8")
    return path


@pytest.mark.parametrize("sep", ["\t", " ", "   "])
def test_headerless_decimal_comma_reads_the_written_numbers(tmp_path: Path, sep: str) -> None:
    text = f"0,5{sep}1,25\n1,5{sep}2,25\n2,5{sep}3,75\n"
    ds = import_auto(_write(tmp_path, text))
    np.testing.assert_array_equal(ds.time, [0.5, 1.5, 2.5])
    np.testing.assert_array_equal(ds.values[:, 0], [1.25, 2.25, 3.75])


def test_integer_column_beside_a_decimal_comma_column(tmp_path: Path) -> None:
    ds = import_auto(_write(tmp_path, "100\t0,0012\n200\t0,0015\n300\t0,0021\n"))
    np.testing.assert_array_equal(ds.time, [100, 200, 300])
    np.testing.assert_array_equal(ds.values[:, 0], [0.0012, 0.0015, 0.0021])


def test_header_holding_commas_over_tab_decimal_commas(tmp_path: Path) -> None:
    ds = import_auto(_write(tmp_path, "T, K\tR, Ohm\n0,5\t1,25\n1,5\t2,25\n"))
    np.testing.assert_array_equal(ds.time, [0.5, 1.5])
    np.testing.assert_array_equal(ds.values[:, 0], [1.25, 2.25])


def test_missing_cell_in_one_row_still_reads_decimal_commas(tmp_path: Path) -> None:
    ds = import_auto(_write(tmp_path, "0,5\t1,25\n1,5\n2,5\t3,75\n"))
    np.testing.assert_array_equal(ds.time, [0.5, 1.5, 2.5])
    np.testing.assert_array_equal(ds.values[[0, 2], 0], [1.25, 3.75])
    assert np.isnan(ds.values[1, 0])


@pytest.mark.parametrize("sep", ["\t", " "])
def test_three_digit_groups_only_fail_closed(tmp_path: Path, sep: str) -> None:
    text = f"1,500{sep}2,300\n2,500{sep}3,100\n3,500{sep}4,200\n"
    with pytest.raises(ValueError, match="eu.txt.*thousands.*Import with options"):
        import_auto(_write(tmp_path, text))


def test_us_grouped_space_columns_are_thousands(tmp_path: Path) -> None:
    ds = import_auto(_write(tmp_path, "1,000.5 2,000.5\n3,000.5 4,000.5\n"))
    np.testing.assert_array_equal(ds.time, [1000.5, 3000.5])
    np.testing.assert_array_equal(ds.values[:, 0], [2000.5, 4000.5])


@pytest.mark.parametrize(
    "text",
    ["1,2\n3,4\n", "1,2\t\n3,4\t\n", "1, 2\n3, 4\n", "1,\t2\n3,\t4\n", "1,2,3\n4,5,6\n"],
)
def test_comma_files_stay_comma_files(tmp_path: Path, text: str) -> None:
    ds = import_auto(_write(tmp_path, text))
    assert ds.metadata["delimiter"] == ","
    assert ds.time[0] == 1.0 and ds.values[0, 0] == 2.0
