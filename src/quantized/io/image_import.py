"""Image import (``.png``, ``.tif``/``.tiff``, ``.jpg``/``.jpeg``) as a 2-D map.

An image is a grid of intensities, so it lands in the shared map DataStruct
(``io/_array_books.py``): one row per pixel with ``X`` (column), ``Y`` and
``Intensity`` channels, ``metadata.is2D`` and ``map_shape = [height, width]``.
The Map tab, cuts and heatmap export read it like any other map.

**Axes.** ``X`` is the pixel column (0 at the left). ``Y`` is the pixel row
counted UPWARD from the bottom edge (``Y = height - 1 - row``), so the heatmap,
whose y axis grows upward, shows the picture the right way up. The flip is
recorded (``metadata.y_axis = "bottom-up"``); it changes coordinates only, never
a pixel value.

**Intensity.** Greyscale images give their stored values exactly: 8-bit as
0-255, 16-bit TIFF (``I;16`` and its big-endian form) as 0-65535, 32-bit
integer / float TIFF as stored. Nothing is rescaled.

**Colour.** A colour image has no single intensity, so the conversion is explicit
and recorded (``metadata.image_conversion``). By default it is converted to
luminance with the ITU-R BT.601 weights Pillow's own greyscale conversion uses,
``L = 0.299 R + 0.587 G + 0.114 B``, computed in floating point from the 8-bit
channels (not rounded back to an integer). Pass ``channel="R"``/``"G"``/``"B"``
(or ``"A"`` for an alpha channel) to take that one channel unchanged.
Palette images are expanded to RGB first, except that a palette whose used entries
are all grey (R = G = B, as microscope TIFFs store them) is a greyscale image: it
gives its exact grey levels.

**Orientation.** An EXIF orientation (a phone JPEG stored sideways) is applied,
so the map shows the picture as a viewer does; the value is recorded as
``metadata.exif_orientation`` and named in ``image_conversion``.

**Safety.** The pixel count is read from the header and checked BEFORE any pixel
is decoded (``MAX_MAP_POINTS``, 2048 x 2048). Multi-page TIFFs give each page as
its own book, within the same budget in total.

Pure layer. Pillow (HPND) is imported lazily.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct
from quantized.heavy_import import heavy_imports
from quantized.io._array_books import MAX_BOOKS, MAX_MAP_POINTS, grid_map_datastruct
from quantized.io.image_import_luma import LUMA
from quantized.io.image_picture import PICTURE_MAX_PIXELS, is_grey_mode, picture_book

__all__ = ["CHANNELS", "import_image", "read_image_books"]

CHANNELS = ("luminance", "R", "G", "B", "A")

# ITU-R BT.601, the weights Pillow's own convert("L") applies.
_LUMA = LUMA
_CHANNEL_INDEX = {"R": 0, "G": 1, "B": 2, "A": 3}
# Pillow modes that are already a single intensity plane.
_GREY_MODES = {"1", "L", "I", "F", "I;16", "I;16L", "I;16B", "I;16N"}


def _pillow() -> Any:
    with heavy_imports("PIL", "PIL.Image"):
        from PIL import Image  # noqa: PLC0415
    return Image


def _size_error(w: int, h: int, limit: int) -> ValueError:
    if limit == PICTURE_MAX_PIXELS:
        return ValueError(
            f"image is {w} x {h} = {w * h:,} pixels; the limit is {limit:,} "
            "(50 megapixels). Crop or downscale it first"
        )
    return ValueError(
        f"image is {w} x {h} = {w * h:,} pixels; the limit is {limit:,} "
        "(2048 x 2048). Crop or downscale it first"
    )


def _open(path: Path, limit: int = MAX_MAP_POINTS) -> Any:
    """Open ``path`` and check its size from the header against ``limit``. Nothing is decoded."""
    image_mod = _pillow()
    try:
        # Pillow's own bomb guard warns past ~89 Mpx and raises past twice that;
        # both are ValueError-shaped here via the except below.
        im = image_mod.open(path)
    except (image_mod.UnidentifiedImageError, image_mod.DecompressionBombError, OSError) as exc:
        raise ValueError(f"not a readable image ({type(exc).__name__}): {path.name}") from exc
    w, h = im.size
    if w * h > limit:
        im.close()
        raise _size_error(w, h, limit)
    return im


def _grey_palette(im: Any) -> Any:
    """A palette frame that shows only greys, as its exact greyscale frame; any
    other frame as it is. Entries no pixel uses do not matter; transparency does
    (the picture path flattens it)."""
    if im.mode != "P" or "transparency" in im.info:
        return im
    rgb = im.convert("RGB")
    arr = np.asarray(rgb)
    if not (np.array_equal(arr[..., 0], arr[..., 1]) and np.array_equal(arr[..., 1], arr[..., 2])):
        return im
    grey = rgb.getchannel("R")
    grey.format = im.format
    grey.info = dict(im.info)
    return grey


def _intensity(im: Any, channel: str) -> tuple[NDArray[np.float64], str]:
    """``(2-D float64 plane, how it was obtained)`` for the current frame."""
    if channel not in CHANNELS:
        raise ValueError(f"unknown channel {channel!r}; choose one of {', '.join(CHANNELS)}")
    mode = im.mode
    if mode in _GREY_MODES:
        if channel not in ("luminance",):
            raise ValueError(f"a {mode} image has a single intensity plane; no channel {channel!r}")
        return np.asarray(im, dtype=float), f"{mode} greyscale, values as stored"
    if mode in ("LA", "La"):
        arr = np.asarray(im.convert("LA"), dtype=float)
        if channel == "A":
            return arr[..., 1], "alpha channel"
        if channel != "luminance":
            raise ValueError(f"a greyscale+alpha image has no channel {channel!r}")
        return arr[..., 0], "greyscale channel (alpha ignored)"
    if mode == "P":
        im = im.convert("RGBA" if "transparency" in im.info else "RGB")
        mode = im.mode
    if mode in ("RGB", "RGBA", "CMYK", "YCbCr", "LAB", "HSV", "RGBa", "PA"):
        if mode not in ("RGB", "RGBA"):
            im = im.convert("RGBA" if mode in ("RGBa", "PA") else "RGB")
            mode = im.mode
        arr = np.asarray(im, dtype=float)
        if channel == "luminance":
            return (
                np.asarray(arr[..., :3] @ _LUMA, dtype=float),
                "luminance 0.299 R + 0.587 G + 0.114 B (ITU-R BT.601) from colour; alpha ignored",
            )
        if channel == "A":
            if mode != "RGBA":
                raise ValueError("this colour image has no alpha channel")
            return arr[..., 3], "alpha channel"
        return arr[..., _CHANNEL_INDEX[channel]], f"{channel} channel of colour image, as stored"
    raise ValueError(f"unsupported image mode {mode!r}")


def _upright(im: Any) -> tuple[Any, int]:
    """``(image, EXIF orientation)``: the frame turned/flipped the way a viewer
    shows it. A phone JPEG stored sideways with Orientation=6 would otherwise
    import rotated against what the user sees (``ImageOps.exif_transpose``;
    1 = already upright)."""
    with heavy_imports("PIL", "PIL.ImageOps"):
        from PIL import ImageOps  # noqa: PLC0415
    try:
        orientation = int(im.getexif().get(0x0112, 1))
    except (TypeError, ValueError, OSError, SyntaxError):
        return im, 1
    if orientation in (2, 3, 4, 5, 6, 7, 8):
        return ImageOps.exif_transpose(im), orientation
    return im, 1


def _frame_book(im: Any, path: Path, channel: str, page: int | None) -> DataStruct:
    im, orientation = _upright(im)
    stored_mode = str(im.mode)
    if channel == "luminance":
        im = _grey_palette(im)
    z, how = _intensity(im, channel)
    if stored_mode == "P" and im.mode == "L":
        how = "grey palette image, its exact grey levels"
    if orientation != 1:
        how += f"; turned upright by its EXIF orientation ({orientation})"
    h, w = z.shape
    meta: dict[str, Any] = {
        "source": str(path),
        "parser_name": "import_image",
        "image_mode": stored_mode,
        "image_format": str(im.format or ""),
        "image_conversion": how,
        "image_size": [int(w), int(h)],
        "y_axis": "bottom-up",
    }
    if orientation != 1:
        meta["exif_orientation"] = orientation
    if page is not None:
        meta["image_page"] = page
        meta["sheet_name"] = f"page {page + 1}"
    return grid_map_datastruct(
        z[::-1, :],  # row 0 of the file is the TOP of the picture: draw it upright
        np.arange(w, dtype=float),
        np.arange(h, dtype=float),
        x_label="X",
        x_unit="px",
        y_label="Y",
        y_unit="px",
        metadata=meta,
    )


def _picture_frame(im: Any, path: Path) -> DataStruct:
    """A single-frame colour (or oversize grey) image as a true-colour picture.

    See ``io/image_picture``."""
    w, h = im.size
    upright, orientation = _upright(im)
    note = f"turned upright by its EXIF orientation ({orientation})" if orientation != 1 else None
    meta: dict[str, Any] = {
        "source": str(path),
        "parser_name": "import_image",
        "image_mode": str(im.mode),
        "image_format": str(im.format or ""),
        "image_size": [int(w), int(h)],
        "y_axis": "bottom-up",
    }
    if orientation != 1:
        meta["exif_orientation"] = orientation
    return picture_book(upright, meta, orientation_note=note)


def read_image_books(path: str | Path, *, channel: str | None = None) -> list[DataStruct]:
    """Every frame of ``path`` as a map book (one for a single-frame image).

    A single-frame COLOUR image, or a grey one above the map limit, comes as a true-colour picture
    (``io/image_picture``, up to 50 megapixels) unless ``channel`` asks for one channel as a
    grey map."""
    p = Path(path)
    im = _open(p, PICTURE_MAX_PIXELS)
    try:
        n_frames = int(getattr(im, "n_frames", 1))
        w0, h0 = im.size
        one_page = n_frames == 1 and channel is None
        fits = w0 * h0 <= MAX_MAP_POINTS
        if one_page and not (
            fits and (is_grey_mode(im.mode) or _grey_palette(im).mode == "L")
        ):
            return [_picture_frame(im, p)]
        if w0 * h0 > MAX_MAP_POINTS:  # a stack of pages, or one channel asked for: a grey map
            raise _size_error(w0, h0, MAX_MAP_POINTS)
        channel = channel or "luminance"
        budget = MAX_MAP_POINTS
        books: list[DataStruct] = []
        for k in range(min(n_frames, MAX_BOOKS)):
            im.seek(k)
            w, h = im.size
            if budget - w * h < 0:
                break
            budget -= w * h
            books.append(_frame_book(im, p, channel, k if n_frames > 1 else None))
        skipped = n_frames - len(books)
    except (OSError, TypeError, SyntaxError) as exc:
        # Pillow decodes lazily: a cut-off file passes open() and fails here, as
        # OSError ("image file is truncated"), or TypeError / SyntaxError from a
        # damaged TIFF directory.
        raise ValueError(f"damaged or truncated image ({exc}): {p.name}") from exc
    finally:
        im.close()
    if skipped:
        note = (
            f"{skipped} further page(s) not imported "
            f"(limit: {MAX_BOOKS} pages and {MAX_MAP_POINTS:,} pixels in total)."
        )
        first = books[0]
        books[0] = DataStruct.create(
            first.time,
            first.values,
            labels=first.labels,
            units=first.units,
            metadata={**first.metadata, "notes": [note]},
        )
    return books


def import_image(filepath: str | Path, *, channel: str | None = None) -> DataStruct:
    """Import ``.png`` / ``.tif`` / ``.tiff`` / ``.jpg`` as a 2-D map (first page
    of a multi-page TIFF). ``channel`` picks ``"luminance"`` (default, for
    colour), ``"R"``, ``"G"``, ``"B"`` or ``"A"``; see the module docstring."""
    return read_image_books(filepath, channel=channel)[0]
