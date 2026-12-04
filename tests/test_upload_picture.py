"""A colour picture through the REAL upload route (the only way a browser file reaches the
server): the picture block comes back in the dataset's metadata, upright, with its colours, and a
picture past 50
megapixels is refused with a 422 and the reason."""

from __future__ import annotations

import base64
import io

import numpy as np
from fastapi.testclient import TestClient
from PIL import Image

from quantized.app import app
from quantized.io.image_picture import decode_picture_png

client = TestClient(app)


def _png_bytes(arr: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(arr, "RGB").save(buf, format="PNG")
    return buf.getvalue()


def test_a_colour_png_uploads_as_a_picture() -> None:
    arr = np.zeros((30, 40, 3), dtype=np.uint8)
    arr[...] = (0, 120, 0)
    arr[:5, :5] = (255, 0, 0)
    files = {"file": ("shot.png", _png_bytes(arr), "image/png")}
    r = client.post("/api/parsers/upload", files=files)
    assert r.status_code == 200, r.text
    meta = r.json()["metadata"]
    pic = meta["picture"]
    assert (pic["width"], pic["height"]) == (40, 30)
    px = decode_picture_png(pic["png"])
    assert tuple(px[0, 0]) == (255, 0, 0) and tuple(px[-1, -1]) == (0, 120, 0)
    assert meta["is2D"] is True and meta["map_shape"] == [2, 2]
    assert meta["map_only"] == "picture"  # the Plot view offers the map instead of an empty frame
    assert base64.b64decode(pic["png"])[:4] == b"\x89PNG"


def test_a_picture_over_50_megapixels_is_refused_before_it_is_decoded() -> None:
    buf = io.BytesIO()
    Image.new("RGB", (8000, 7000)).save(buf, format="PNG")  # 56 Mpx of zeros: small on disk
    r = client.post("/api/parsers/upload", files={"file": ("big.png", buf.getvalue(), "image/png")})
    assert r.status_code == 422
    assert "50,000,000" in r.text and "50 megapixels" in r.text
