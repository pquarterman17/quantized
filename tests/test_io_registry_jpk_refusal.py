"""JPK force-map files are refused in plain words that name the format."""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.registry import import_auto


@pytest.mark.parametrize("ext", [".jpk", ".jpk-qi-image", ".jpk-force", ".jpk-qi-data"])
def test_jpk_files_name_the_format_and_the_way_forward(tmp_path: Path, ext: str) -> None:
    path = tmp_path / f"map{ext}"
    path.write_bytes(b"PK\x03\x04" + b"\x00" * 64)
    with pytest.raises(ValueError) as info:
        import_auto(path)
    msg = str(info.value)
    assert "no parser registered" not in msg
    assert "JPK" in msg and "does not read this format yet" in msg
