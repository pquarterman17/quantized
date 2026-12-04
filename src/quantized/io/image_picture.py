"""A colour picture as a dataset: the true colours kept, bounded, and safe to open (plan item 58,
S73).

A colour image has no single intensity, so the grey map ``io/image_import`` builds throws its
colours
away. This module keeps them. The result is a small placeholder map (2 x 2 blank cells, so
every map code path still has a grid) whose ``metadata["picture"]`` block carries the picture
itself:

``png``
    the DISPLAY COPY, base64 of an 8-bit RGB PNG (lossless, so the screen and the export decode the
    same
    values). Its top row is the picture's top row: the screen paints it upright and the export
    draws it
    with ``origin="upper"``.
``width`` / ``height``
    the ORIGINAL size in pixels; ``shownWidth`` / ``shownHeight`` the stored copy's.
``x`` / ``y``
    the value at the LEFT and RIGHT edge, and at the BOTTOM and TOP edge (default: the pixel edges,
    ``[0, width]`` and ``[0, height]``, Y counted upward as the grey image maps do).
``notes``
    what was done to the pixels (reduced, transparency flattened, EXIF turned, 16-bit stretched),
    in words.

**Safety.** The pixel count is read from the header and checked BEFORE any pixel is decoded
(``PICTURE_MAX_PIXELS``, 50 megapixels). The stored copy is at most ``DISPLAY_MAX`` pixels on its
long
side and ``PICTURE_MAX_BYTES`` encoded, so a project file grows by a known amount, never silently
by the
size of a camera original: whatever was reduced is named in ``notes``. Nothing here takes a path
from a
browser; the file arrives through the existing upload route.

**Alpha** is flattened onto white (recorded). **16-bit and float greys** (only reached above the
grey
matrix limit) are stretched from their minimum and maximum to 8 bits (recorded; a grey picture
within
the limit stays an exact matrix, never a picture). A 16-bit-per-channel RGB TIFF is not readable by
Pillow and is refused by the image reader with its usual message.

Pure layer. Pillow (HPND) is imported lazily.
"""

from __future__ import annotations

import base64
import binascii
import io
from collections.abc import Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct
from quantized.heavy_import import heavy_imports
from quantized.io._array_books import grid_map_datastruct
from quantized.io.image_import_luma import LUMA

__all__ = [
    "DISPLAY_MAX",
    "PICTURE_MAX_BYTES",
    "PICTURE_MAX_PIXELS",
    "decode_picture_png",
    "picture_book",
    "picture_grey_book",
    "picture_block",
]

PICTURE_MAX_PIXELS = 50_000_000
DISPLAY_MAX = 2048
PICTURE_MAX_BYTES = 6 * 1024 * 1024
_MIN_SIDE = 64

_GREY_MODES = {"1", "L", "I", "F", "I;16", "I;16L", "I;16B", "I;16N", "LA", "La"}


def _image() -> Any:
    with heavy_imports("PIL", "PIL.Image"):
        from PIL import Image  # noqa: PLC0415
    return Image


def is_grey_mode(mode: str) -> bool:
    """True for a single-intensity Pillow mode (alpha-bearing greys included)."""
    return mode in _GREY_MODES


def _rgb8(im: Any, notes: list[str]) -> Any:
    """The decoded frame as 8-bit RGB, with what was done to it appended to ``notes``."""
    image_mod = _image()
    mode = im.mode
    if mode in ("I", "F", "I;16", "I;16L", "I;16B", "I;16N"):
        arr = np.asarray(im, dtype=float)
        lo, hi = float(np.nanmin(arr)), float(np.nanmax(arr))
        scale = 255.0 / (hi - lo) if hi > lo else 0.0
        grey = np.clip((arr - lo) * scale, 0, 255).astype(np.uint8)
        notes.append(f"{mode} greyscale stretched from {lo:g}..{hi:g} to 8 bits for display")
        return image_mod.fromarray(grey, "L").convert("RGB")
    if mode == "1":
        return im.convert("L").convert("RGB")
    has_alpha = mode in ("RGBA", "LA", "La", "RGBa", "PA") or (
        mode == "P" and "transparency" in im.info
    )
    if has_alpha:
        rgba = im.convert("RGBA")
        white = image_mod.new("RGBA", rgba.size, (255, 255, 255, 255))
        notes.append("transparency flattened onto white")
        return image_mod.alpha_composite(white, rgba).convert("RGB")
    if any(
        ";16" in str(t[3][0] if isinstance(t[3], tuple) else t[3]) for t in getattr(im, "tile", [])
    ):
        notes.append("16 bits per channel reduced to 8 for display")
    if mode not in ("RGB", "L"):
        notes.append(f"{mode} image converted to RGB")
    return im.convert("RGB")


def _encode(rgb: Any) -> bytes:
    buf = io.BytesIO()
    rgb.save(buf, format="PNG")
    return buf.getvalue()


def picture_block(im: Any, *, orientation_note: str | None = None) -> dict[str, Any]:
    """The ``metadata["picture"]`` block of the (already header-checked) image ``im``."""
    image_mod = _image()
    width, height = im.size
    notes: list[str] = [orientation_note] if orientation_note else []
    long_side = max(width, height)
    if long_side > DISPLAY_MAX and getattr(im, "format", None) == "JPEG":
        # let the JPEG decoder do a scaled decode: far cheaper than the whole frame for a camera
        # original
        im.draft(
            "RGB",
            (max(1, width * DISPLAY_MAX // long_side), max(1, height * DISPLAY_MAX // long_side)),
        )
    rgb = _rgb8(im, notes)
    shown_w, shown_h = rgb.size
    if long_side > DISPLAY_MAX:
        k = DISPLAY_MAX / long_side
        shown_w, shown_h = max(1, round(width * k)), max(1, round(height * k))
        rgb = rgb.resize((shown_w, shown_h), image_mod.LANCZOS)
        notes.append(
            f"stored at {shown_w} x {shown_h} px (reduced from {width} x {height}) "
            "to keep the project small"
        )
    data = _encode(rgb)
    while len(data) > PICTURE_MAX_BYTES and min(shown_w, shown_h) > _MIN_SIDE:
        shown_w, shown_h = max(1, int(shown_w * 0.8)), max(1, int(shown_h * 0.8))
        rgb = rgb.resize((shown_w, shown_h), image_mod.LANCZOS)
        data = _encode(rgb)
        notes = [n for n in notes if not n.startswith("stored at")]
        notes.append(
            f"stored at {shown_w} x {shown_h} px (reduced from {width} x {height}) "
            f"to stay under {PICTURE_MAX_BYTES // (1024 * 1024)} MB"
        )
    if len(data) > PICTURE_MAX_BYTES:
        raise ValueError(
            f"the picture does not fit in {PICTURE_MAX_BYTES // (1024 * 1024)} MB "
            f"even when reduced to {shown_w} x {shown_h} px"
        )
    return {
        "v": 1,
        "png": base64.b64encode(data).decode("ascii"),
        "width": int(width),
        "height": int(height),
        "shownWidth": int(shown_w),
        "shownHeight": int(shown_h),
        "mode": str(im.mode),
        "notes": notes,
        "x": [0.0, float(width)],
        "y": [0.0, float(height)],
    }


def picture_book(
    im: Any, meta: dict[str, Any], *, orientation_note: str | None = None
) -> DataStruct:
    """A picture as a dataset: a 2 x 2 placeholder map carrying the picture block and ``meta``."""
    block = picture_block(im, orientation_note=orientation_note)
    w, h = float(block["width"]), float(block["height"])
    return grid_map_datastruct(
        np.full((2, 2), np.nan),  # blank: an older reader shows an empty map, never a made-up one
        np.array([0.0, w]),
        np.array([0.0, h]),
        x_label="X",
        x_unit="px",
        y_label="Y",
        y_unit="px",
        metadata={
            **meta,
            "picture": block,
            "map_only": "picture",
            "image_conversion": "true-colour picture; the map beneath is a 2 x 2 placeholder",
        },
    )


def decode_picture_png(text: str, *, max_bytes: int = 12 * 1024 * 1024) -> NDArray[np.uint8]:
    """The ``(height, width, 3)`` uint8 array of a picture block's base64 PNG, from UNTRUSTED text.

    Size is checked in layers, all before any pixel is decoded: the text length, the PNG's own
    header
    (signature, then width x height against ``PICTURE_MAX_PIXELS`` via Pillow's lazy ``open``), and
    the
    mode (8-bit RGB only: anything else is not a stored picture). Raises ``ValueError`` with the
    reason."""
    if len(text) > max_bytes * 4 // 3 + 8:
        raise ValueError(f"the picture is larger than {max_bytes // (1024 * 1024)} MB")
    try:
        raw = base64.b64decode(text, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("the picture is not valid base64") from exc
    if len(raw) > max_bytes:
        raise ValueError(f"the picture is larger than {max_bytes // (1024 * 1024)} MB")
    if not raw.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError("the picture is not a PNG")
    image_mod = _image()
    try:
        im = image_mod.open(io.BytesIO(raw))
        w, h = im.size
        if w * h > PICTURE_MAX_PIXELS or im.mode != "RGB":
            im.close()
            raise ValueError(
                f"a stored picture is 8-bit RGB of at most {PICTURE_MAX_PIXELS:,} pixels; "
                f"this one is {w} x {h} {im.mode}"
            )
        arr = np.asarray(im, dtype=np.uint8)
        im.close()
    except (
        image_mod.UnidentifiedImageError,
        image_mod.DecompressionBombError,
        OSError,
        SyntaxError,
    ) as exc:
        raise ValueError(f"the picture is not a readable PNG ({type(exc).__name__})") from exc
    return arr


def picture_grey_book(
    png: str, x: Sequence[float] | None = None, y: Sequence[float] | None = None
) -> DataStruct:
    """The grey matrix of a stored picture.

    It is what ``image_import.import_image(path, channel="luminance")`` gives for the same pixels:
    the same luminance expression (so the same values to the bit for an 8-bit RGB PNG), the same
    ``X``/``Y``/``Intensity`` labels, ``px`` units and bottom-up rows. The axes are calibrated by
    the picture's limits: pixel ``i`` sits at ``x[0] + i * (x[1] - x[0]) / width``, which is ``i``
    itself
    for the default limits. The STORED copy is converted: a reduced picture gives a matrix of the
    reduced size (its pixel index counts original pixels through the limits)."""
    arr = decode_picture_png(png)
    h, w = arr.shape[:2]
    x0, x1 = (0.0, float(w)) if x is None else (float(x[0]), float(x[1]))
    y0, y1 = (0.0, float(h)) if y is None else (float(y[0]), float(y[1]))
    z = np.asarray(arr.astype(float)[..., :3] @ LUMA, dtype=float)
    return grid_map_datastruct(
        z[::-1, :],
        x0 + np.arange(w, dtype=float) * (x1 - x0) / w,
        y0 + np.arange(h, dtype=float) * (y1 - y0) / h,
        x_label="X",
        x_unit="px",
        y_label="Y",
        y_unit="px",
        metadata={
            "parser_name": "picture_grey_book",
            "image_conversion": (
                "luminance 0.299 R + 0.587 G + 0.114 B (ITU-R BT.601) from colour; alpha ignored"
            ),
            "y_axis": "bottom-up",
        },
    )
