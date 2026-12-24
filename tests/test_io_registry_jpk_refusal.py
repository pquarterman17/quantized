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


@pytest.mark.parametrize("ext", [".jpk", ".jpk-qi-image"])
@pytest.mark.parametrize("magic", [b"MM\x00*", b"II*\x00"])
def test_a_jpk_scan_image_is_not_called_a_force_map(tmp_path: Path, ext: str, magic: bytes) -> None:
    path = tmp_path / f"scan{ext}"
    path.write_bytes(magic + b"\x00" * 64)
    with pytest.raises(ValueError) as info:
        import_auto(path)
    msg = str(info.value)
    assert "JPK scan image" in msg and "FermiViewer" in msg and "force-map" not in msg
