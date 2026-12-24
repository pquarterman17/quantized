"""Files that used to open as a useless table are refused with their reason."""

from __future__ import annotations

from pathlib import Path

import h5py
import numpy as np
import pytest

from quantized.io.registry import import_auto, import_auto_sheets


def _text(tmp_path: Path, text: str) -> Path:
    path = tmp_path / "note.txt"
    path.write_text(text, encoding="utf-8")
    return path


@pytest.mark.parametrize(
    "text",
    [
        "tip made of tungsten\n\nlong preparation with many steps, then\nfeedback\nclean surface\n",
        "This folder has two small sets\n\nset1: data 01-08: stopped in the first sweep\n"
        "   sweep = 1\n   frames valid = 0, frames broken = 1\n"
        "set2: data 09-16: stopped in the second sweep\n   sweep = 2\n"
        "   frames valid = 1, frames broken = 1\n"
        "set3: data 17-24: stopped after the first sweep\n   sweep = 1\n"
        "   frames valid = 1, frames broken = 0\n",
    ],
)
def test_prose_is_not_a_table(tmp_path: Path, text: str) -> None:
    with pytest.raises(ValueError, match="reads as plain text, not as a table"):
        import_auto(_text(tmp_path, text))


@pytest.mark.parametrize(
    "text",
    [
        "Sample Group\nA one\nB two\nC one\nD two\n",  # aligned words are a table
        "x y\n1 2\n2 3 extra words here\n3 4\n",  # numbers with a stray remark
        "only\nwords\nin\none\ncolumn\n",
    ],
)
def test_word_tables_and_annotated_numbers_still_import(tmp_path: Path, text: str) -> None:
    assert import_auto(_text(tmp_path, text)).values.shape[0] >= 3


def test_a_pifm_scan_header_is_named(tmp_path: Path) -> None:
    text = "\n;ANFATEC Parameterfile\n\nVersion : 1.12\nxPixel : 128\nBias, max : 0,5\n"
    with pytest.raises(ValueError, match=r"header of a PiFM scan.*\.int files"):
        import_auto(_text(tmp_path, text))


def _hyperspy(path: Path, shape: tuple[int, ...]) -> Path:
    with h5py.File(path, "w") as h:
        h.attrs["file_format"] = "HyperSpy"
        exp = h.create_group("Experiments/scan")
        exp["data"] = np.arange(float(np.prod(shape))).reshape(shape)
        exp["metadata/General/_tuple_time"] = np.array([10, 20, 30])
        exp["original_metadata/numbers"] = np.array([1.0, 2.0])
    return path


def test_hyperspy_settings_are_not_imported_as_data(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="/Experiments/scan/data is 4-D"):
        import_auto(_hyperspy(tmp_path / "a.hdf5", (2, 2, 3, 3)))
    books = import_auto_sheets(_hyperspy(tmp_path / "b.hdf5", (6,)))
    assert [b.labels for b in books] == [("data",)]


def test_a_metadata_group_of_another_program_is_still_read(tmp_path: Path) -> None:
    path = tmp_path / "c.h5"
    with h5py.File(path, "w") as h:
        h["Experiments/scan/metadata/temperature"] = np.array([1.0, 2.0])
    assert import_auto(path).labels == ("temperature",)
