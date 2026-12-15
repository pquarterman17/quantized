"""A binary file renamed ``.csv`` is refused with a clear error, not imported as garbage cells.

Random bytes used to import as a 63-point dataset: ``decode_text`` fell back to latin-1, which
maps every byte, so the delimited reader tokenised noise. NUL bytes or a high share of control
bytes mark binary content; BOM-marked UTF-16 (whose NULs are legitimate), ESC colour codes, a DOS
Ctrl-Z and 8-bit text stay readable.
"""

from __future__ import annotations

import random
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.io.base import decode_text, looks_binary
from quantized.io.registry import import_auto

client = TestClient(app)


def _noise(n: int, seed: int = 7) -> bytes:
    return random.Random(seed).randbytes(n)


@pytest.mark.parametrize("n", [64, 300, 4096, 20000])
@pytest.mark.parametrize("seed", range(5))
def test_random_bytes_csv_is_refused(tmp_path: Path, n: int, seed: int) -> None:
    f = tmp_path / "noise.csv"
    f.write_bytes(_noise(n, seed))
    with pytest.raises(ValueError, match="binary"):
        import_auto(f)


def test_nul_free_control_noise_is_refused() -> None:
    assert looks_binary(bytes([1, 2, 3, 4, 5, 6, 7, 8] * 50) + b"a,b\n1,2\n")


def test_text_encodings_stay_readable() -> None:
    assert not looks_binary(b"t,V\n1,2\n2,3\n")
    assert not looks_binary("t,Moment (µemu)\n1,2\n".encode("latin-1"))
    assert not looks_binary("t,Moment (µemu)\n1,2\n".encode())
    assert not looks_binary(b"t,V\n1,2\n\x1a")  # DOS end of file
    assert not looks_binary(b"\x1b[0mt,V\n1,2\n")  # colour code left by a logger
    assert decode_text("t,V\n1,2\n".encode("utf-16")).startswith("t,V")
    assert decode_text("t,V\n1,2\n".encode("utf-16-le")).startswith("t,V")


def test_upload_route_answers_422_with_the_message() -> None:
    files = {"file": ("noise.csv", _noise(2000), "text/csv")}
    resp = client.post("/api/parsers/upload", files=files)
    assert resp.status_code == 422
    assert "binary" in resp.text
