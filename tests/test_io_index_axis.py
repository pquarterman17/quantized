"""An EDAX line-scan CSV plots against its Distance (nm), not its point counter."""

from __future__ import annotations

from pathlib import Path

import numpy as np

from quantized.io.delimited import import_csv

_HEAD = "LScanVer, 2101\nPoints, 4\nPoint, Distance (nm), C  K, Fe K, Image\n"


def _write(tmp_path: Path, rows: str, head: str = _HEAD) -> Path:
    path = tmp_path / "line.csv"
    path.write_text(head + rows, encoding="utf-8")
    return path


def test_distance_is_x_and_the_elements_are_the_curves(tmp_path: Path) -> None:
    rows = "1, 0.0, 5, 1, 1735\n2, 212.0, 7, 2, 1694\n3, 424.0, 9, 3, 1709\n"
    ds = import_csv(_write(tmp_path, rows))
    np.testing.assert_allclose(ds.time, [0.0, 212.0, 424.0])
    assert ds.metadata["x_column_name"] == "Distance"
    assert ds.metadata["x_column_unit"] == "nm"
    assert ds.labels == ("C  K", "Fe K", "Image")  # the counter is no curve
    np.testing.assert_allclose(ds.values[:, 0], [5, 7, 9])


def test_a_counter_beside_a_non_distance_stays_the_axis(tmp_path: Path) -> None:
    head = "Point, Sample, A, B\n"
    ds = import_csv(_write(tmp_path, "1, 10, 5, 1\n2, 20, 7, 2\n3, 30, 9, 3\n", head))
    np.testing.assert_allclose(ds.time, [1.0, 2.0, 3.0])


def test_a_counter_that_is_not_1_to_n_stays_the_axis(tmp_path: Path) -> None:
    ds = import_csv(_write(tmp_path, "1, 0.0, 5, 1, 9\n3, 212.0, 7, 2, 9\n4, 424.0, 9, 3, 9\n"))
    np.testing.assert_allclose(ds.time, [1.0, 3.0, 4.0])
