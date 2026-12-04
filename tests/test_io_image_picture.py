"""Colour pictures (io.image_picture, plan item 58 S73): true colour kept, upright, bounded, and
safe to open.

Orientation is judged by PIXELS (a red top-left corner stays top-left), colour by the stored PNG
decoded back,
size by the header BEFORE any pixel is decoded, and the stored copy by its bytes."""

from __future__ import annotations

import base64
import io
import struct
import zlib
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from PIL import Image

from quantized.io import image_import
from quantized.io.image_picture import PICTURE_MAX_BYTES, decode_picture_png
from quantized.io.registry import import_auto


def _pic(ds: Any) -> dict[str, Any]:
    block = ds.metadata["picture"]
    assert isinstance(block, dict)
    return block


def _pixels(ds: Any) -> np.ndarray:
    return decode_picture_png(_pic(ds)["png"])


def _corners(path: Path, mode: str = "RGB", size: tuple[int, int] = (8, 6)) -> Path:
    """A picture with a red top-left corner pixel, a blue bottom-right one, and green elsewhere."""
    w, h = size
    arr = np.zeros((h, w, 3), dtype=np.uint8)
    arr[..., 1] = 120
    arr[0, 0] = (255, 0, 0)
    arr[-1, -1] = (0, 0, 255)
    Image.fromarray(arr, "RGB").convert(mode).save(path)
    return path


def test_a_colour_image_opens_as_a_picture_with_its_true_colours(tmp_path: Path) -> None:
    ds = import_auto(_corners(tmp_path / "c.png"))
    pic = _pic(ds)
    assert (pic["width"], pic["height"], pic["shownWidth"], pic["shownHeight"]) == (8, 6, 8, 6)
    px = _pixels(ds)
    assert px.shape == (6, 8, 3)
    assert tuple(px[0, 0]) == (255, 0, 0)
    assert tuple(px[-1, -1]) == (0, 0, 255)
    assert tuple(px[3, 4]) == (0, 120, 0)  # a colour, not a luminance
    assert pic["x"] == [0.0, 8.0] and pic["y"] == [0.0, 6.0]
    assert ds.metadata["is2D"] is True and ds.metadata["map_shape"] == [2, 2]  # the placeholder map


def test_the_top_row_of_the_file_is_the_top_row_of_the_stored_picture(tmp_path: Path) -> None:
    ds = import_auto(_corners(tmp_path / "c.png"))
    px = _pixels(ds)
    # row 0 of the array is the TOP: the screen paints it first, the export draws it with
    # origin="upper"
    assert tuple(px[0, 0]) == (255, 0, 0) and tuple(px[0, -1]) == (0, 120, 0)
    assert tuple(px[-1, 0]) == (0, 120, 0) and tuple(px[-1, -1]) == (0, 0, 255)


def test_a_grey_image_within_the_limit_stays_an_exact_matrix(tmp_path: Path) -> None:
    p = tmp_path / "g.tif"
    Image.fromarray((np.arange(24, dtype=np.uint16) * 2500 + 7).reshape(4, 6)).save(p)
    ds = import_auto(p)
    assert "picture" not in ds.metadata
    assert ds.metadata["map_shape"] == [4, 6] and ds.values[:, 2].max() > 255


def test_a_colour_channel_asked_for_is_still_a_grey_map(tmp_path: Path) -> None:
    ds = image_import.import_image(_corners(tmp_path / "c.png"), channel="R")
    assert "picture" not in ds.metadata
    assert ds.values[:, 2].max() == 255.0


def test_alpha_is_flattened_onto_white_and_said(tmp_path: Path) -> None:
    arr = np.zeros((2, 3, 4), dtype=np.uint8)
    arr[..., :3] = (200, 0, 0)
    arr[0, :, 3] = 255  # opaque top row
    arr[1, :, 3] = 0  # transparent bottom row
    arr[1, 0, 3] = 128  # half
    p = tmp_path / "a.png"
    Image.fromarray(arr, "RGBA").save(p)
    ds = import_auto(p)
    px = _pixels(ds)
    assert tuple(px[0, 0]) == (200, 0, 0)
    assert tuple(px[1, 2]) == (255, 255, 255)
    assert abs(int(px[1, 0, 1]) - 127) <= 1  # half red over white: green channel half way
    assert any("transparency flattened onto white" in n for n in _pic(ds)["notes"])


def test_palette_with_transparency_and_greyscale_with_alpha_are_flattened(tmp_path: Path) -> None:
    pal = Image.new("P", (3, 2))
    pal.putpalette([0, 0, 0, 255, 0, 0] + [0] * 762)
    pal.putdata([0, 1, 1, 1, 1, 1])
    pal.info["transparency"] = 0
    pp = tmp_path / "p.png"
    pal.save(pp, transparency=0)
    px = _pixels(import_auto(pp))
    assert tuple(px[0, 0]) == (255, 255, 255) and tuple(px[0, 1]) == (255, 0, 0)
    la = tmp_path / "la.png"
    Image.fromarray(np.array([[[10, 255], [10, 0]]], dtype=np.uint8), "LA").save(la)
    assert (
        image_import.import_image(la, channel="luminance").values[:, 2].tolist()
    )  # the matrix path still reads it
    # LA is a GREY mode: a grey picture within the limit stays a matrix, with its alpha ignored
    assert "picture" not in import_auto(la).metadata


def test_cmyk_jpeg_is_converted_to_rgb_and_said(tmp_path: Path) -> None:
    p = tmp_path / "k.jpg"
    Image.new("CMYK", (8, 8), (0, 255, 255, 0)).save(p)
    ds = import_auto(p)
    assert any("CMYK" in n for n in _pic(ds)["notes"])
    assert _pixels(ds)[0, 0, 0] > 200  # red-ish


def test_exif_orientation_is_applied_before_the_picture_is_stored(tmp_path: Path) -> None:
    img = Image.fromarray((np.zeros((4, 8, 3)) + (0, 120, 0)).astype(np.uint8), "RGB")
    px = np.asarray(img).copy()
    px[0, 0] = (255, 0, 0)
    img = Image.fromarray(px, "RGB")
    exif = Image.Exif()
    exif[0x0112] = 6  # rotate 90 clockwise to view: a 8 x 4 file shows as 4 x 8
    p = tmp_path / "o.png"
    img.save(p, exif=exif)
    ds = import_auto(p)
    pic = _pic(ds)
    assert (pic["width"], pic["height"]) == (
        4,
        8,
    )  # the picture AS VIEWED: the file's 8 x 4, turned
    stored = _pixels(ds)
    assert stored.shape[:2] == (8, 4)
    assert any("EXIF orientation (6)" in n for n in pic["notes"])
    assert stored[0, -1, 0] > 200  # file top-left, turned 90 degrees clockwise, is the top-RIGHT


def test_a_big_picture_is_reduced_and_the_reduction_is_named(tmp_path: Path) -> None:
    arr = (np.add.outer(np.arange(3000), np.arange(4500)) % 251).astype(np.uint8)
    p = tmp_path / "big.png"
    Image.fromarray(np.dstack([arr, arr[::-1], arr]), "RGB").save(p)
    ds = import_auto(p)
    pic = _pic(ds)
    assert (pic["width"], pic["height"]) == (4500, 3000)
    assert max(pic["shownWidth"], pic["shownHeight"]) == 2048
    assert pic["x"] == [0.0, 4500.0]  # the limits stay in ORIGINAL pixels
    assert any("reduced from 4500 x 3000" in n for n in pic["notes"])
    assert _pixels(ds).shape[:2] == (pic["shownHeight"], pic["shownWidth"])


def test_the_stored_copy_never_exceeds_its_byte_budget(tmp_path: Path) -> None:
    rng = np.random.default_rng(1)
    p = tmp_path / "noise.png"
    Image.fromarray(rng.integers(0, 256, (1536, 2048, 3), dtype=np.uint8), "RGB").save(
        p
    )  # ~9 MB of PNG noise
    ds = import_auto(p)
    pic = _pic(ds)
    assert len(base64.b64decode(pic["png"])) <= PICTURE_MAX_BYTES
    assert pic["shownWidth"] < 2048
    assert any("stay under" in n for n in pic["notes"])


def test_a_grey_picture_above_the_matrix_limit_is_stretched_and_said(tmp_path: Path) -> None:
    p = tmp_path / "g16.tif"
    Image.fromarray(
        (np.arange(3000 * 2000, dtype=np.uint32) % 60001).astype(np.uint16).reshape(2000, 3000)
    ).save(p)
    ds = import_auto(p)
    assert any("stretched" in n for n in _pic(ds)["notes"])
    pic = _pic(ds)
    assert (pic["shownHeight"], pic["shownWidth"]) == (
        1365,
        2048,
    )  # reduced: the long side is at most 2048
    assert any("reduced from 3000 x 2000" in n for n in pic["notes"])


def test_a_rgb_tiff_with_16_bits_per_channel_is_reduced_to_8_bits_and_said(tmp_path: Path) -> None:
    # a minimal little-endian TIFF: 1 x 1, 3 samples of 16 bits, RGB photometric, uncompressed
    pixel = struct.pack("<HHH", 65535, 0, 0)
    entries = [
        (256, 3, 1, 1),
        (257, 3, 1, 1),
        (258, 3, 3, 0),
        (259, 3, 1, 1),
        (262, 3, 1, 2),
        (273, 4, 1, 0),
        (277, 3, 1, 3),
        (278, 3, 1, 1),
        (279, 4, 1, len(pixel)),
    ]
    n = len(entries)
    ifd_off = 8
    bits_off = ifd_off + 2 + n * 12 + 4
    data_off = bits_off + 6
    ifd = struct.pack("<H", n)
    for tag, typ, cnt, val in entries:
        if tag == 258:
            val = bits_off
        if tag == 273:
            val = data_off
        ifd += (
            struct.pack("<HHII", tag, typ, cnt, val)
            if typ == 4
            else struct.pack("<HHIHH", tag, typ, cnt, val, 0)
        )
    ifd += struct.pack("<I", 0)
    blob = b"II*\x00" + struct.pack("<I", ifd_off) + ifd + struct.pack("<HHH", 16, 16, 16) + pixel
    p = tmp_path / "rgb16.tif"
    p.write_bytes(blob)
    ds = import_auto(p)
    assert tuple(_pixels(ds)[0, 0]) == (255, 0, 0)
    assert any("16 bits per channel reduced to 8" in n for n in _pic(ds)["notes"])


def _png_with_size(width: int, height: int) -> bytes:
    """A PNG whose IHDR claims width x height but holds one tiny row: the header lies, the file is
    small."""
    buf = io.BytesIO()
    Image.new("RGB", (1, 1)).save(buf, format="PNG")
    raw = bytearray(buf.getvalue())
    ihdr_at = raw.index(b"IHDR")
    raw[ihdr_at + 4 : ihdr_at + 12] = struct.pack(">II", width, height)
    crc = zlib.crc32(bytes(raw[ihdr_at : ihdr_at + 17])) & 0xFFFFFFFF
    raw[ihdr_at + 17 : ihdr_at + 21] = struct.pack(">I", crc)
    return bytes(raw)


def test_decoding_a_stored_picture_checks_everything_before_a_pixel_is_decoded(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    lying = base64.b64encode(
        _png_with_size(9000, 9000)
    ).decode()  # 81 Mpx claimed: built BEFORE decoding is forbidden
    absurd = base64.b64encode(
        _png_with_size(40000, 40000)
    ).decode()  # beyond Pillow's own bomb limit: refused too

    def _no_decode(*_a: object, **_k: object) -> None:
        raise AssertionError("pixels were decoded before the size check")

    monkeypatch.setattr("PIL.ImageFile.ImageFile.load", _no_decode)
    monkeypatch.setattr("PIL.Image.Image.load", _no_decode)
    with pytest.raises(ValueError, match="at most 50,000,000 pixels"):
        decode_picture_png(lying)
    with pytest.raises(ValueError, match="not a readable PNG"):
        decode_picture_png(absurd)
    with pytest.raises(ValueError, match="not valid base64"):
        decode_picture_png("%%%not base64%%%")
    with pytest.raises(ValueError, match="not a PNG"):
        decode_picture_png(base64.b64encode(b"GIF89a" + b"0" * 40).decode())
    with pytest.raises(ValueError, match="larger than"):
        decode_picture_png("A" * (13 * 1024 * 1024 * 4 // 3), max_bytes=12 * 1024 * 1024)


def test_only_8_bit_rgb_is_a_stored_picture() -> None:
    buf = io.BytesIO()
    Image.new("RGBA", (2, 2)).save(buf, format="PNG")
    with pytest.raises(ValueError, match="8-bit RGB"):
        decode_picture_png(base64.b64encode(buf.getvalue()).decode())
