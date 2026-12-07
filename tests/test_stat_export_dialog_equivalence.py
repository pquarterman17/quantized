"""The Statistics stage's Export button now opens File > Export and sends its ``style`` and ``dpi``.

The inline button posted neither field. The dialog always sends them (default style, 300 DPI
unless the user changes it), so this pins what that does to the FILE for both stat routes:
vector formats ignore the DPI and the default style is the route's own default, so they are
byte-identical to the old request; a PNG at the route's own default resolution (200) is
byte-identical too, and the dialog's 300 DPI default just draws more pixels.
"""

from __future__ import annotations

import re
import struct

import pytest
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)

STATPLOT = "/api/export/statplot-figure"
CATEGORICAL = "/api/export/categorical-figure"
BOX = {
    "kind": "box",
    "data": [[1.0, 2.0, 2.5, 3.0, 4.0], [2.0, 3.0, 3.5, 5.0, 6.0]],
    "labels": ["A", "B"],
}
BAR = {"groups": ["Low", "High"], "series": ["A", "B"], "values": [[10.0, 20.0], [15.0, 25.0]]}
BODIES = [(STATPLOT, BOX), (CATEGORICAL, BAR)]


def _post(route: str, body: dict[str, object], **extra: object) -> bytes:
    resp = client.post(route, json={**body, **extra})
    assert resp.status_code == 200, resp.text
    return resp.content


def _normal(blob: bytes) -> bytes:
    """Drop what differs between two renders of the SAME request: a PDF's creation stamp and id, an
    SVG's date and the hashed ids matplotlib salts its clip paths with."""
    blob = re.sub(rb"/(CreationDate|ModDate)\s*\([^)]*\)", b"", blob)
    blob = re.sub(rb"/ID\s*\[[^\]]*\]", b"", blob)
    blob = re.sub(rb"<dc:date>[^<]*</dc:date>", b"", blob)
    return re.sub(rb"[0-9a-f]{10}", b"ID", blob)


def _png_size(png: bytes) -> tuple[int, int]:
    return struct.unpack(">II", png[16:24])  # type: ignore[return-value]


@pytest.mark.parametrize(("route", "body"), BODIES)
@pytest.mark.parametrize("fmt", ["pdf", "svg"])
def test_vector_export_through_the_dialog_is_byte_identical(
    route: str, body: dict[str, object], fmt: str
) -> None:
    old = _post(route, body, fmt=fmt)
    dialog = _post(route, body, fmt=fmt, style="default", dpi=300)
    assert _normal(dialog) == _normal(old)


@pytest.mark.parametrize(("route", "body"), BODIES)
def test_png_at_the_routes_default_resolution_is_byte_identical(
    route: str, body: dict[str, object]
) -> None:
    old = _post(route, body, fmt="png")
    same = _post(route, body, fmt="png", style="default", dpi=200)
    assert same == old
    wide = _post(route, body, fmt="png", style="default", dpi=300)
    assert _png_size(wide)[0] > _png_size(old)[0]  # the dialog's 300 DPI default is simply larger
