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
