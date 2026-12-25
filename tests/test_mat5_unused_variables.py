"""A MATLAB v5 variable the importer never uses is not handed to scipy."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest
from scipy.io import savemat

from quantized.io import _mat5_bounded
from quantized.io._hdf5_walk import Budget
from quantized.io.matlab_mat import read_mat_books


def _cell(n: int) -> np.ndarray:
    out = np.empty((1, n), dtype=object)
    out[:] = [1.0] * n
    return out


@pytest.mark.parametrize("compress", [False, True])
def test_unused_variables_are_named_and_never_walked(
    tmp_path: Path, compress: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    records = np.zeros((3, 2), dtype=[("a", "O")])
    records["a"] = 1.0
    path = tmp_path / "a.mat"
    savemat(
        path,
        {"c": _cell(500), "s": records, "t": "text", "y": np.arange(5.0)},
        do_compression=compress,
    )
    walked: list[int] = []
    real = _mat5_bounded._check_matrix
    monkeypatch.setattr(
        _mat5_bounded, "_check_matrix", lambda e, *a: (walked.append(len(e)), real(e, *a))[1]
    )
    (book,) = read_mat_books(path)
    assert len(walked) == 1  # only y
    assert book.labels == ("y",)
    assert book.metadata["notes"] == [
        "'c' is not imported: MATLAB class 'cell'.",
        "'s' is not imported: a cell or struct array.",
        "'t' is not imported: MATLAB class 'char'.",
    ]
    stream, _ = _mat5_bounded.bounded_mat5(path, Budget())
    assert len(stream.getvalue()) < 256


def test_a_1_by_1_struct_is_still_read(tmp_path: Path) -> None:
    path = tmp_path / "a.mat"
    savemat(path, {"fit": {"a": np.arange(4.0)}})
    assert read_mat_books(path)[0].labels == ("a",)


def test_a_second_variable_of_the_same_name_is_the_one_loaded(tmp_path: Path) -> None:
    """Dropping, not just skipping the check: scipy never sees the first."""
    first, second = tmp_path / "1.mat", tmp_path / "2.mat"
    savemat(first, {"y": _cell(3)})
    savemat(second, {"y": np.arange(5.0)})
    both = tmp_path / "both.mat"
    both.write_bytes(first.read_bytes() + second.read_bytes()[128:])
    assert read_mat_books(both)[0].values.shape == (5, 1)


def test_the_notes_for_unused_variables_are_bounded(tmp_path: Path) -> None:
    path = tmp_path / "a.mat"
    savemat(path, {**{f"c{i}": _cell(1) for i in range(40)}, "y": np.arange(3.0)})
    notes = read_mat_books(path)[0].metadata["notes"]
    assert len(notes) == 21
    assert notes[-1] == "... and more variables not imported."
