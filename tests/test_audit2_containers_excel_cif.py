"""Audit 2 regressions: Excel cell types and CIF structure selection."""

import datetime as dt
import zipfile
from pathlib import Path

import numpy as np
import openpyxl
import pytest

from quantized.io.cif import import_cif
from quantized.io.excel import import_excel, import_grid
from quantized.io.excel_xls import _cell


def _xlsx(path: Path, rows: list[list[object]]) -> Path:
    book = openpyxl.Workbook()
    for row in rows:
        book.active.append(row)
    book.save(path)
    return path


@pytest.mark.parametrize(
    ("cells", "seconds"),
    [
        ([dt.time(10, 0), dt.time(10, 0, 1)], [36000, 36001]),
        ([dt.timedelta(seconds=60), dt.timedelta(seconds=90)], [60, 90]),
    ],
)
def test_time_cells_are_seconds(tmp_path: Path, cells: list, seconds: list) -> None:
    ds = import_excel(_xlsx(tmp_path / "a.xlsx", [["Time", "V"], [cells[0], 1], [cells[1], 2]]))
    np.testing.assert_allclose(ds.time, seconds)
    assert (ds.metadata["x_column_name"], ds.metadata["x_column_unit"]) == ("Time", "s")


def test_text_first_column_is_kept_beside_an_index(tmp_path: Path) -> None:
    ds = import_excel(_xlsx(tmp_path / "a.xlsx", [["Sample", "V"], ["abc", 1], ["def", 2]]))
    np.testing.assert_array_equal(ds.time, [1, 2])
    assert ds.labels == ("V",)
    assert ds.metadata["text_columns"] == {"Sample": ["abc", "def"]}


def test_formulas_without_results_are_reported(tmp_path: Path) -> None:
    rows = [["x", "y", "z"], [1, 2, "=A2+B2"], [2, 3, "=A3+B3"]]
    ds = import_excel(_xlsx(tmp_path / "a.xlsx", rows))
    assert "2 formula cell(s)" in ds.metadata["notes"][-1]
    with pytest.raises(ValueError, match="formula cell"):
        import_excel(_xlsx(tmp_path / "b.xlsx", [["x", "y"], ["=1", "=2"]]))


def test_xls_time_of_day_is_a_time() -> None:
    class Book:
        datemode = 0

    class Cell:
        ctype, value = 3, 0.5

    assert _cell(Book(), Cell()) == dt.time(12, 0)


_ATOMS = (
    "loop_\n_atom_site_label\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\n"
)


def test_cif_takes_one_block_with_its_own_atoms(tmp_path: Path) -> None:
    path = tmp_path / "a.cif"
    path.write_text(
        f"\ufeffdata_one\n_cell_length_a 3.0\n{_ATOMS}C1' 0 0 0 # primed\n"
        f"data_two\n_cell_length_a 9.0\n{_ATOMS}B1 .5 .5 .5\n",
        encoding="utf-8",
    )
    out = import_cif(path)
    assert (out["blockName"], out["cellParams"]["a"]) == ("one", 3.0)
    assert [s["label"] for s in out["atomSites"]] == ["C1'"]


def test_cif_latin1_aniso_loop_and_truncation(tmp_path: Path) -> None:
    path = tmp_path / "a.cif"
    path.write_bytes(
        "data_x\n_publ_author_name 'Müller'\nloop_\n_atom_site_aniso_label\nA1\n"
        f"{_ATOMS}A1 .1 .2 .3\n".encode("latin-1")
    )
    assert import_cif(path)["atomSites"][0]["x"] == 0.1
    path.write_text(f"data_x\n{_ATOMS}A1 .1 .2 .3\nA2 .4\n", encoding="utf-8")
    with pytest.raises(ValueError, match="truncated"):
        import_cif(path)


def test_a_time_column_keeps_numbers_typed_as_text(tmp_path: Path) -> None:
    rows = [["Clock", "Field", "Moment"],
            [dt.time(10, 0), "100.0", "0.001"], [dt.time(10, 1), "200.0", "0.002"]]
    path = _xlsx(tmp_path / "a.xlsx", rows)
    ds = import_excel(path)
    assert ds.labels == ("Field", "Moment")
    np.testing.assert_allclose(ds.values, [[100, 0.001], [200, 0.002]])
    by_field = import_excel(path, time_column="Field")
    assert by_field.labels == ("Clock", "Moment")
    np.testing.assert_allclose(by_field.time, [100, 200])


def _assert_elapsed(ds) -> None:  # type: ignore[no-untyped-def]
    np.testing.assert_allclose(ds.time, np.arange(9) * 21600.0)
    assert ds.metadata["x_column_unit"] == "s"
    assert "time_is_datetime" not in ds.metadata


def test_xls_elapsed_time_past_a_day_is_one_column(tmp_path: Path) -> None:
    class Book:
        datemode = 0

    class Cell:
        ctype = 3

        def __init__(self, value: float) -> None:
            self.value = value

    grid: list[list[object]] = [["Elapsed", "V"]]
    grid += [[_cell(Book(), Cell(i * 0.25)), i] for i in range(9)]
    _assert_elapsed(import_grid(tmp_path / "a.xls", "S", grid))


def test_xlsx_elapsed_time_past_a_day_is_one_column(tmp_path: Path) -> None:
    book = openpyxl.Workbook()
    book.active.append(["Elapsed", "V"])
    for i in range(9):
        book.active.append([i * 0.25, i])
        book.active.cell(i + 2, 1).number_format = "h:mm:ss"
    book.save(tmp_path / "a.xlsx")
    _assert_elapsed(import_excel(tmp_path / "a.xlsx"))


def test_real_dates_stay_dates(tmp_path: Path) -> None:
    rows = [["When", "V"], [dt.datetime(2026, 1, 1, 12), 1], [dt.datetime(2026, 1, 2), 2]]
    assert import_excel(_xlsx(tmp_path / "a.xlsx", rows)).metadata["time_is_datetime"]


def _patch_sheet(path: Path, old: str, new: str) -> Path:
    with zipfile.ZipFile(path) as zf:
        parts = {name: zf.read(name) for name in zf.namelist()}
    sheet = "xl/worksheets/sheet1.xml"
    assert old.encode() in parts[sheet]
    parts[sheet] = parts[sheet].replace(old.encode(), new.encode())
    with zipfile.ZipFile(path, "w") as zf:
        for name, data in parts.items():
            zf.writestr(name, data)
    return path


@pytest.mark.parametrize("result", ["<v></v>", "<v/>", "<v />"])
def test_a_saved_empty_string_result_is_not_a_lost_formula(tmp_path: Path, result: str) -> None:
    rows = [["x", "flag", "y"], [1, '=IF(A2>100,"big","")', 5], [2, '=IF(A3>100,"big","")', 6]]
    path = _xlsx(tmp_path / "a.xlsx", rows)
    for row in (2, 3):  # what Excel saves for an empty-string result
        _patch_sheet(
            path,
            f'<c r="B{row}"><f>IF(A{row}&gt;100,"big","")</f><v></v></c>',
            f'<c r="B{row}" t="str"><f>IF(A{row}&gt;100,"big","")</f>{result}</c>',
        )
    assert "notes" not in import_excel(path).metadata


def test_cif_quote_closes_only_before_white_space(tmp_path: Path) -> None:
    path = tmp_path / "a.cif"
    path.write_text(
        "data_global\n_chemical_formula_sum 'O3 Sr Ti'\n"
        "loop_\n_publ_author_name\n_publ_author_footnote\n"
        "'O'Neill, H. St.C.' ?\n'Smith, J.' ?\n"
        f"data_I\n_cell_length_a 3.905\n{_ATOMS}Sr 0 0 0\nTi .5 .5 .5\nO .5 .5 0\n"
    )
    out = import_cif(path)
    assert out["loops"] and len(out["atomSites"]) == 3
    assert (out["formula"], out["cellParams"]["a"]) == ("O3 Sr Ti", 3.905)
    assert "notes" not in out


def test_cif_damaged_unused_loop_is_a_note(tmp_path: Path) -> None:
    path = tmp_path / "a.cif"
    path.write_text(
        f"data_x\n_cell_length_a 3\n{_ATOMS}A1 .1 .2 .3\n"
        "loop_\n_refln_index_h\n_refln_index_k\n1 0\n2\n"
    )
    out = import_cif(path)
    assert [s["label"] for s in out["atomSites"]] == ["A1"]
    assert "_refln_index_h" in out["notes"][0]
