"""Audit regressions for the Bruker OPUS parser."""

from __future__ import annotations

from pathlib import Path

import pytest
from numpy.testing import assert_allclose

from quantized.io.opus import import_opus
from test_io_opus import _OpusBuilder


def _opus(tmp_path: Path, params: list[tuple[str, object]], y: list[float]) -> Path:
    b = _OpusBuilder()
    b.add_params(31, 0, params)
    b.add_series(15, 0, y)
    path = tmp_path / "a.opus"
    path.write_bytes(b.build())
    return path


_AXIS: list[tuple[str, object]] = [("FXV", 4000.0), ("LXV", 1000.0), ("DXU", "WN")]


def test_opus_truncated_data_block_raises(tmp_path: Path) -> None:
    path = _opus(tmp_path, [("NPT", 4), *_AXIS], [1.0, 2.0, 3.0, 4.0])
    path.write_bytes(path.read_bytes()[:-8])
    with pytest.raises(ValueError, match="truncated"):
        import_opus(path)


def test_opus_block_shorter_than_npt_raises(tmp_path: Path) -> None:
    path = _opus(tmp_path, [("NPT", 9), *_AXIS], [1.0, 2.0, 3.0, 4.0])
    with pytest.raises(ValueError, match="NPT"):
        import_opus(path)


def test_opus_applies_y_scaling_factor(tmp_path: Path) -> None:
    ds = import_opus(_opus(tmp_path, [("NPT", 2), ("CSF", 2.5), *_AXIS], [1.0, 2.0]))
    assert_allclose(ds.values[:, 0], [2.5, 5.0])


def test_opus_without_x_range_is_not_called_wavenumber(tmp_path: Path) -> None:
    ds = import_opus(_opus(tmp_path, [("NPT", 3)], [1.0, 2.0, 3.0]))
    assert ds.metadata["x_column_name"] == "Data points"
    assert ds.metadata["x_column_unit"] == ""
    assert_allclose(ds.time, [0, 1, 2])
