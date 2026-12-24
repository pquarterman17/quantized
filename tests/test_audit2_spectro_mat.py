"""Audit regressions for the MATLAB MAT parser."""

from __future__ import annotations

import io
import struct
import zlib
from pathlib import Path

import numpy as np
import pytest
from scipy.io import savemat

from quantized.io.matlab_mat import read_mat_books


def _mat(compress: bool) -> bytes:
    buf = io.BytesIO()
    savemat(buf, {"a": np.arange(5.0)}, do_compression=compress)
    return buf.getvalue()


def test_mat_cut_inside_an_element_tag_raises(tmp_path: Path) -> None:
    second = _mat(False)[128:]
    path = tmp_path / "a.mat"
    path.write_bytes(_mat(False) + second[:5])
    with pytest.raises(ValueError, match="truncated"):
        read_mat_books(path)


def test_mat_cut_compressed_stream_is_not_read(tmp_path: Path) -> None:
    good = _mat(True)
    element = zlib.decompress(good[136:])
    cut = zlib.compress(element)[:-12]
    path = tmp_path / "a.mat"
    path.write_bytes(good[:128] + struct.pack("<II", 15, len(cut)) + cut)
    with pytest.raises(ValueError, match="compressed"):
        read_mat_books(path)


@pytest.mark.parametrize("compress", [False, True])
@pytest.mark.parametrize("tail", [b"\n", b"\r\n", b"\x1a"])
def test_mat_stray_trailing_bytes_are_a_note(tmp_path: Path, compress: bool, tail: bytes) -> None:
    path = tmp_path / "a.mat"
    savemat(path, {"t": np.arange(3.0), "v": np.arange(3.0) * 2},
            do_compression=compress)
    path.write_bytes(path.read_bytes() + tail)
    ds = read_mat_books(path)[0]
    np.testing.assert_allclose(ds.values[:, -1], [0, 2, 4])
    assert any("after the last variable" in n for n in ds.metadata["notes"])


@pytest.mark.parametrize("cut", [1, 3])
def test_mat_cut_in_the_first_bytes_of_a_tag_raises(tmp_path: Path, cut: int) -> None:
    path = tmp_path / "a.mat"
    path.write_bytes(_mat(False) + _mat(False)[128 : 128 + cut])
    with pytest.raises(ValueError, match="truncated"):
        read_mat_books(path)
