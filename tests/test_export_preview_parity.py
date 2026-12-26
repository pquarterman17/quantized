"""The Publication preview renders exactly what Export writes (publication-
figures audit #4).

``/api/export/figure-hitmap`` used to hand-copy the export's renderer
arguments and missed ``error_spans``, ``width_in``/``height_in`` and
``transparent``: the preview showed the preset size with no error bars on an
opaque canvas beside an export at the page size with them. Both routes now
build their arguments in ONE function (``_flat_render_kwargs``); here the
preview's PNG must be the export's PNG pixel for pixel, at the same size.
"""

from __future__ import annotations

import base64
import io
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.legend import Legend
from PIL import Image

from quantized.app import app

client = TestClient(app)

DPI = 80


def _request(**extra: Any) -> dict[str, Any]:
    return {
        "dataset": {
            "time": [0.0, 1.0, 2.0, 3.0, 4.0],
            "values": [[1.0], [3.0], [2.0], [4.0], [3.5]],
            "labels": ["Signal"],
            "units": ["V"],
            "metadata": {},
        },
        "title": "Parity",
        "dpi": DPI,
        "width_in": 3.2,
        "height_in": 2.4,
        "transparent": True,
        "error_spans": [{"y": {"plus": [0.5] * 5, "minus": [0.3] * 5}}],
        "overrides": {"page_pad": {"left": 0.05, "right": 0.05, "top": 0.05, "bottom": 0.05}},
        **extra,
    }


def _pixels(png: bytes) -> np.ndarray:
    return np.asarray(Image.open(io.BytesIO(png)).convert("RGBA"))


def _preview(body: dict[str, Any]) -> dict[str, Any]:
    r = client.post("/api/export/figure-hitmap", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def _export(body: dict[str, Any]) -> bytes:
    r = client.post("/api/export/figure", json={**body, "fmt": "png"})
    assert r.status_code == 200, r.text
    return r.content


def test_preview_is_the_export_pixel_for_pixel() -> None:
    body = _request()
    hit = _preview(body)
    preview = _pixels(base64.b64decode(hit["image"]))
    export = _pixels(_export(body))
    assert (hit["width"], hit["height"]) == (round(3.2 * DPI), round(2.4 * DPI))
    assert preview.shape == export.shape
    assert np.array_equal(preview, export)


@pytest.mark.parametrize(
    "field",
    [
        {"error_spans": None},
        {"transparent": False},
        {"width_in": None, "height_in": None},
    ],
    ids=["error_spans", "transparent", "page size"],
)
def test_each_once_dropped_field_reaches_the_preview(field: dict[str, Any]) -> None:
    """Changing the field changes the preview, as it changes the export."""
    with_field = _pixels(base64.b64decode(_preview(_request())["image"]))
    without = _pixels(base64.b64decode(_preview(_request(**field))["image"]))
    assert with_field.shape != without.shape or not np.array_equal(with_field, without)


def test_transparent_preview_has_a_transparent_canvas() -> None:
    corner = _pixels(base64.b64decode(_preview(_request())["image"]))[0, 0]
    assert corner[3] == 0


# --- the preview is drawn from the figure the file is written from (app trial of 0.62.0) ---------
#
# The preview drew its figure once, to measure the click targets, before ``savefig_bytes`` fitted
# it to the page: a legend put by hand came out with other line breaks, width and text size than in
# the file, and the targets lay where the objects had stood before the fit.

X = np.linspace(-50.0, 50.0, 120)
LONG = ["Moment after field cooling, sample A on SrTiO3 substrate (emu)",
        "Moment after zero field cooling, sample B reference (emu)"]


def _legend(left: float, top: float, wide: float, high: float, **more: Any) -> dict[str, Any]:
    pin = [float(left + wide / 2 > 0.5), float(top + high / 2 > 0.5)]
    return {"show": True, "loc": "axes", "anchor": [left, top], "pin": pin, "columns": 1,
            "point": [left + pin[0] * wide, top + pin[1] * high], "size": [wide, high], **more}


def _curves(names: list[str], page: tuple[float, float], **extra: Any) -> dict[str, Any]:
    return {
        "dataset": {
            "time": X.tolist(),
            "values": np.column_stack([1e-3 * np.tanh(X / (12 + 6 * i))
                                       for i in range(len(names))]).tolist(),
            "labels": names, "units": [""] * len(names), "metadata": {},
        },
        "dpi": DPI, "width_in": page[0], "height_in": page[1], **extra,
    }


CASES: dict[str, dict[str, Any]] = {
    "moved into the plot": {"legend": _legend(0.35, 0.45, 0.3, 0.35)},
    "narrowed": {"legend": _legend(0.05, 0.1, 0.28, 0.4, width=0.28)},
    "beside the frame": {"legend": _legend(1.02, 0.3, 0.4, 0.3)},
    "in a corner": {"legend": {"show": True, "loc": "upper left"}},
    "automatic": {"legend": {"show": True}},
}


@pytest.mark.parametrize("page", [(6.0, 4.0), (3.5, 3.5), (7.0, 9.0)])
@pytest.mark.parametrize("case", list(CASES))
def test_a_legend_in_the_preview_is_the_file_s(case: str, page: tuple[float, float]) -> None:
    body = _curves(LONG, page, title="A long title that needs two lines on a small page, or less",
                   overrides=CASES[case])
    preview = _pixels(base64.b64decode(_preview(body)["image"]))
    assert np.array_equal(preview, _pixels(_export(body)))


@pytest.mark.parametrize("case", ["moved into the plot", "narrowed", "automatic"])
def test_the_legend_s_click_target_is_where_the_file_has_it(
    case: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    written: list[tuple[float, ...]] = []
    real = Legend.draw

    def draw(self: Legend, renderer: Any) -> None:
        real(self, renderer)
        box, high = self.get_window_extent(renderer), self.figure.bbox.height
        written.append((box.x0, high - box.y1, box.x1, high - box.y0))

    draw._supports_rasterization = True  # type: ignore[attr-defined]
    body = _curves(LONG, (3.5, 3.5), overrides=CASES[case])
    with monkeypatch.context() as patched:
        patched.setattr(Legend, "draw", draw)
        _export(body)
    target = next(e for e in _preview(body)["elements"] if e["id"] == "legend")
    assert [target[k] for k in ("x0", "y0", "x1", "y1")] == pytest.approx(written[-1], abs=0.6)


def test_a_faceted_preview_is_the_file() -> None:
    body = _curves(LONG, (5.0, 3.0), title="Facets")
    body["facets"] = [
        {"label": f"level {i}", "x": X.tolist(),
         "series": [{"label": n, "y": (1e-3 * (i + 1) * np.tanh(X / 15)).tolist()} for n in LONG]}
        for i in range(2)
    ]
    preview = _preview(body)
    assert len(preview["panels"]) == 2
    assert np.array_equal(_pixels(base64.b64decode(preview["image"])), _pixels(_export(body)))
