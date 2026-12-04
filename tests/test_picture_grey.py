"""The grey matrix of a picture is exactly what the old default (a colour image opened as a grey map) gave.

Compared bit for bit against ``import_image(path, channel="luminance")`` for an 8-bit RGB PNG: the same
values, the same axes, labels and units; with calibrated limits only the axes move."""

from __future__ import annotations

import base64
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient
from PIL import Image

from quantized.app import app
from quantized.io import image_import
from quantized.io.image_picture import picture_grey_book
from quantized.io.registry import import_auto

client = TestClient(app)


def _rgb(tmp_path: Path, w: int = 37, h: int = 23) -> Path:
    rng = np.random.default_rng(7)
    p = tmp_path / "c.png"
    Image.fromarray(rng.integers(0, 256, (h, w, 3), dtype=np.uint8), "RGB").save(p)
    return p


def test_same_values_axes_labels_and_units_as_the_old_default_to_the_bit(tmp_path: Path) -> None:
    p = _rgb(tmp_path)
    old = image_import.import_image(p, channel="luminance")
    pic = import_auto(p).metadata["picture"]
    new = picture_grey_book(pic["png"])
    assert np.array_equal(new.values, old.values)  # X, Y and the luminance: bitwise
    assert new.labels == old.labels == ("X", "Y", "Intensity")
    assert new.units == old.units
    assert new.metadata["map_shape"] == old.metadata["map_shape"]
    assert new.metadata["y_axis"] == old.metadata["y_axis"] == "bottom-up"
    assert new.metadata["image_conversion"] == old.metadata["image_conversion"]


def test_the_route_returns_the_same_numbers(tmp_path: Path) -> None:
    p = _rgb(tmp_path)
    old = image_import.import_image(p, channel="luminance")
    png = import_auto(p).metadata["picture"]["png"]
    r = client.post("/api/map-ops/picture-grey", json={"png": png})
    assert r.status_code == 200, r.text
    assert np.array_equal(np.asarray(r.json()["values"], dtype=float), old.values)


def test_limits_move_only_the_axes(tmp_path: Path) -> None:
    p = _rgb(tmp_path, 8, 4)
    old = image_import.import_image(p, channel="luminance")
    png = import_auto(p).metadata["picture"]["png"]
    new = picture_grey_book(png, [0, 80], [10, 50])
    assert np.array_equal(new.values[:, 2], old.values[:, 2])
    assert new.values[:8, 0].tolist() == [10.0 * i for i in range(8)]  # 80 over 8 pixels
    assert new.values[::8, 1].tolist() == [10 + 10.0 * j for j in range(4)]  # 40 over 4 rows


def test_refuses_what_is_not_a_stored_picture() -> None:
    for png in ("%%%", base64.b64encode(b"GIF89a....").decode()):
        assert client.post("/api/map-ops/picture-grey", json={"png": png}).status_code == 422
