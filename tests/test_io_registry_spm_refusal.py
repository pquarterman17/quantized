"""Scanning-probe files Quantized does not read are refused in plain words."""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.registry import import_auto


def _refusal(path: Path) -> str:
    with pytest.raises(ValueError) as info:
        import_auto(path)
    return str(info.value)


@pytest.mark.parametrize("ext", [".gwy", ".gsf", ".sxm", ".top", ".mdt"])
def test_known_spm_formats_say_what_they_are(tmp_path: Path, ext: str) -> None:
    path = tmp_path / f"scan{ext}"
    path.write_bytes(b"\x00" * 64)
    msg = _refusal(path)
    assert "no parser registered" not in msg
    assert "does not read this format yet" in msg and "FermiViewer" in msg


@pytest.mark.parametrize("ext", [".3ds", ".gsi", ".axz", ".msa"])
def test_a_file_without_its_formats_header_says_so(tmp_path: Path, ext: str) -> None:
    path = tmp_path / f"scan{ext}"
    path.write_bytes(b"\x00" * 64)
    msg = _refusal(path)
    assert "no parser registered" not in msg and "its header is missing" in msg


@pytest.mark.parametrize("ext", [".dm3", ".dm4", ".bcf", ".emd", ".hspy", ".ser", ".mrc", ".rpl"])
def test_microscope_files_point_to_fermiviewer(tmp_path: Path, ext: str) -> None:
    path = tmp_path / f"map{ext}"
    path.write_bytes(b"\x00" * 64)
    msg = _refusal(path)
    assert "no parser registered" not in msg and "FermiViewer" in msg


def test_an_archive_says_to_unpack_it(tmp_path: Path) -> None:
    path = tmp_path / "data.zip"
    path.write_bytes(b"PK\x03\x04" + b"\x00" * 64)
    assert "Unpack it first" in _refusal(path)


def test_the_electrochemistry_nanoscope_header_is_known(tmp_path: Path) -> None:
    path = tmp_path / "scan.003"
    path.write_bytes(b"\\*EC File list\r\n\\Version: 0x09400202\r\n" + b"\x00" * 64)
    assert "scan images" in _refusal(path)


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
