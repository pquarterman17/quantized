"""Scanning-probe files Quantized does not read are refused in plain words."""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.registry import import_auto


def _refusal(path: Path) -> str:
    with pytest.raises(ValueError) as info:
        import_auto(path)
    return str(info.value)


@pytest.mark.parametrize("ext", [".nid", ".gwy", ".gsf", ".sxm", ".3ds", ".axz", ".top", ".gsi"])
def test_known_spm_formats_say_what_they_are(tmp_path: Path, ext: str) -> None:
    path = tmp_path / f"scan{ext}"
    path.write_bytes(b"\x00" * 64)
    msg = _refusal(path)
    assert "no parser registered" not in msg
    assert "does not read this format yet" in msg and "FermiViewer" in msg


@pytest.mark.parametrize("name", ["image.spm", "image.001", "image.000"])
def test_nanoscope_image_is_refused_as_an_image(tmp_path: Path, name: str) -> None:
    path = tmp_path / name
    path.write_bytes(b"\\*File list\r\n\\Version: 0x09200200\r\n" + b"\x00" * 64)
    msg = _refusal(path)
    assert "no parser registered" not in msg
    assert "scan images" in msg and "FermiViewer" in msg


def test_unrelated_numbered_file_keeps_the_generic_refusal(tmp_path: Path) -> None:
    path = tmp_path / "data.001"
    path.write_bytes(b"hello")
    assert "no parser registered" in _refusal(path)
