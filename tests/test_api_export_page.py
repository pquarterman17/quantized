"""Integration tests for POST /api/export/figure-page (TestClient).

The composer's layout/label logic is unit-tested in test_calc_figure_page;
here we prove the transport: panel payloads (the same shape /api/export/figure
takes) resolve through the shared series helper, vector-first default, panel
labels land in the exported SVG text, invalid specs map to 422 (never 500),
and the rich-text guard reaches panel titles.
"""

from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)


def _dataset(scale: float = 1.0) -> dict[str, Any]:
    return {
        "time": [10.0, 10.02, 10.04, 10.06],
        "values": [[100.0 * scale], [120.0 * scale], [95.0 * scale], [110.0 * scale]],
        "labels": ["Intensity"],
        "units": ["cps"],
        "metadata": {"x_column_name": "2Theta", "x_column_unit": "deg"},
    }


def _page_2x2(**extra: Any) -> dict[str, Any]:
    panels = [
        {"figure": {"dataset": _dataset(1.0 + i)}, "row": i // 2, "col": i % 2}
        for i in range(4)
    ]
    return {"rows": 2, "cols": 2, "panels": panels, **extra}


def test_page_2x2_svg_download_with_panel_labels() -> None:
    resp = client.post("/api/export/figure-page", json=_page_2x2(fmt="svg"))
    assert resp.status_code == 200
    assert resp.headers["content-type"] == "image/svg+xml"
    assert b"<svg" in resp.content[:400]
    svg = resp.content.decode("utf-8", "ignore")
    for lbl in ("(a)", "(b)", "(c)", "(d)"):
        assert lbl in svg


def test_page_default_is_vector_pdf() -> None:
    # Vector-first: omitting fmt must yield a PDF, never raster.
    resp = client.post("/api/export/figure-page", json=_page_2x2())
    assert resp.status_code == 200
    assert resp.headers["content-type"] == "application/pdf"
    assert resp.content[:5] == b"%PDF-"
    assert resp.headers["content-disposition"].endswith('filename="figure_page.pdf"')


def test_page_panel_reciprocal_x_scale_renders() -> None:
    # MAIN #12: a panel's x_scale flows through _figure_series -> PagePanel
    # -> draw_series_axes, the same shared chokepoint the single-figure route
    # uses -- reciprocal support "for free" on the page composer.
    page = _page_2x2(fmt="png")
    page["panels"][0]["figure"]["x_scale"] = "reciprocal"
    resp = client.post("/api/export/figure-page", json=page)
    assert resp.status_code == 200
    assert resp.content[:8] == b"\x89PNG\r\n\x1a\n"


def test_page_png_preview_render() -> None:
    # The composer UI's preview path: PNG at a low DPI.
    resp = client.post("/api/export/figure-page", json=_page_2x2(fmt="png", dpi=72))
    assert resp.status_code == 200
    assert resp.content[:8] == b"\x89PNG\r\n\x1a\n"


def test_page_empty_grid_is_422() -> None:
    resp = client.post(
        "/api/export/figure-page", json={"rows": 2, "cols": 2, "panels": []}
    )
    assert resp.status_code == 422
    assert "panel" in resp.json()["detail"]


def test_page_overlapping_spans_is_422() -> None:
    body = {
        "rows": 1,
        "cols": 2,
        "panels": [
            {"figure": {"dataset": _dataset()}, "row": 0, "col": 0, "col_span": 2},
            {"figure": {"dataset": _dataset()}, "row": 0, "col": 1},
        ],
    }
    resp = client.post("/api/export/figure-page", json=body)
    assert resp.status_code == 422
    assert "overlap" in resp.json()["detail"]


def test_page_out_of_bounds_panel_is_422() -> None:
    body = {
        "rows": 1,
        "cols": 1,
        "panels": [{"figure": {"dataset": _dataset()}, "row": 0, "col": 3}],
    }
    resp = client.post("/api/export/figure-page", json=body)
    assert resp.status_code == 422


def test_page_bad_format_is_422() -> None:
    resp = client.post("/api/export/figure-page", json=_page_2x2(fmt="bmp"))
    assert resp.status_code == 422


def test_page_panel_x_breaks_override_is_422() -> None:
    body = {
        "rows": 1,
        "cols": 1,
        "panels": [
            {
                "figure": {
                    "dataset": _dataset(),
                    "overrides": {"x_breaks": [[10.01, 10.03]]},
                },
                "row": 0,
                "col": 0,
            }
        ],
    }
    resp = client.post("/api/export/figure-page", json=body)
    assert resp.status_code == 422
    assert "x_breaks" in resp.json()["detail"]


def test_page_rich_text_panel_title_renders() -> None:
    # GOTO #5 through the page route: a valid mathtext panel title renders
    # (output differs from the literal-text version) and never errors.
    def body(title: str) -> dict[str, Any]:
        return {
            "rows": 1,
            "cols": 1,
            "fmt": "svg",
            "panels": [
                {"figure": {"dataset": _dataset()}, "row": 0, "col": 0, "title": title}
            ],
        }

    plain = client.post("/api/export/figure-page", json=body("mu0 H"))
    rich = client.post("/api/export/figure-page", json=body(r"$\mu_0 H$"))
    assert plain.status_code == 200 and rich.status_code == 200
    assert rich.content != plain.content


def test_page_panel_title_override_beats_figure_title() -> None:
    body = {
        "rows": 1,
        "cols": 1,
        "fmt": "svg",
        "panels": [
            {
                "figure": {"dataset": _dataset(), "title": "inner title"},
                "row": 0,
                "col": 0,
                "title": "override title",
            }
        ],
    }
    resp = client.post("/api/export/figure-page", json=body)
    assert resp.status_code == 200
    svg = resp.content.decode("utf-8", "ignore")
    assert "override title" in svg
    assert "inner title" not in svg


def _page_rects(rects: list[tuple[float, float, float, float]], **extra: Any) -> dict[str, Any]:
    panels = [
        {"figure": {"dataset": _dataset(1.0 + i)}, "row": 0, "col": 0, "page_rect": list(r)}
        for i, r in enumerate(rects)
    ]
    return {"rows": 1, "cols": 1, "panels": panels, **extra}


def test_page_rect_free_placement_renders() -> None:
    resp = client.post(
        "/api/export/figure-page",
        json=_page_rects([(0.05, 0.05, 0.4, 0.4), (0.55, 0.55, 0.4, 0.4)], fmt="svg"),
    )
    assert resp.status_code == 200
    assert b"<svg" in resp.content[:400]


def test_page_rect_mixed_with_no_rect_renders_a_mixed_page() -> None:
    # One panel pinned, one in its grid cell: a MIXED page (docs: figure page pinning), not an error
    body = _page_rects([(0.1, 0.1, 0.4, 0.4)], fmt="svg")
    body["panels"].append({"figure": {"dataset": _dataset()}, "row": 0, "col": 0})
    resp = client.post("/api/export/figure-page", json=body)
    assert resp.status_code == 200
    assert b"<svg" in resp.content[:400]


def test_page_rect_out_of_bounds_is_422() -> None:
    resp = client.post("/api/export/figure-page", json=_page_rects([(0.8, 0.1, 0.5, 0.4)]))
    assert resp.status_code == 422
    assert "page_rect" in resp.json()["detail"]


def test_page_filename_is_sanitized() -> None:
    resp = client.post(
        "/api/export/figure-page",
        json=_page_2x2(fmt="svg", filename="../fig 1?<>"),
    )
    assert resp.status_code == 200
    cd = resp.headers["content-disposition"]
    assert ".." not in cd and "<" not in cd
    assert cd.endswith('.svg"')


# ── F3.5 layout controls (gap / link / align / resize mode) ────────────────


def test_page_layout_fields_render() -> None:
    resp = client.post(
        "/api/export/figure-page",
        json=_page_2x2(
            fmt="png", dpi=72, row_gap=0.3, col_gap=0.3,
            link_x=True, link_y=True, align_labels=True, resize_mode="tight",
        ),
    )
    assert resp.status_code == 200
    assert resp.content[:8] == b"\x89PNG\r\n\x1a\n"


def test_page_unknown_resize_mode_is_422() -> None:
    resp = client.post(
        "/api/export/figure-page", json=_page_2x2(resize_mode="auto")
    )
    assert resp.status_code == 422
    assert "resize_mode" in resp.json()["detail"]


def test_page_out_of_range_gap_is_422() -> None:
    resp = client.post("/api/export/figure-page", json=_page_2x2(row_gap=-1.0))
    assert resp.status_code == 422
    assert "row_gap" in resp.json()["detail"]


def test_page_omitted_layout_fields_default_to_todays_rendering() -> None:
    # Byte-identical proof at the route level, mirroring
    # test_calc_figure_page.py's calc-level version.
    omitted = client.post("/api/export/figure-page", json=_page_2x2(fmt="png", dpi=72))
    explicit = client.post(
        "/api/export/figure-page",
        json=_page_2x2(
            fmt="png", dpi=72, row_gap=None, col_gap=None,
            link_x=False, link_y=False, align_labels=False, resize_mode="constrained",
        ),
    )
    assert omitted.status_code == 200 and explicit.status_code == 200
    assert omitted.content == explicit.content


def test_page_panel_keeps_the_top_axis_step_digits_and_colour() -> None:
    """A multi-panel page draws a panel's top X axis with its own colour (second-x)."""
    top = {"kind": "linear", "factor": 10, "step": 100, "digits": 0, "color": "#cc0000"}
    body = _page_2x2(fmt="svg")
    body["panels"][0]["figure"]["x_fmt"] = {"mode": "auto", "digits": 2, "top": top}
    resp = client.post("/api/export/figure-page", json=body)
    assert resp.status_code == 200
    assert b"#cc0000" in resp.content
    plain = client.post("/api/export/figure-page", json=_page_2x2(fmt="svg"))
    assert b"#cc0000" not in plain.content


_DS = {"time": [0, 1], "values": [[1], [2]], "labels": ["s"], "units": [""], "metadata": {}}
_OVER = [[0.1, 0.1, 0.6, 0.6], [0.5, 0.5, 0.4, 0.4]]
_INSET = [[0.1, 0.1, 0.6, 0.6], [0.4, 0.4, 0.2, 0.2]]
_SIDE = [[0.05, 0.1, 0.4, 0.8], [0.5, 0.1, 0.4, 0.8]]


def _rect_page(rects: list[list[float]]) -> dict:
    panels = [{"figure": {"dataset": _DS}, "row": 0, "col": 0, "page_rect": r} for r in rects]
    return {"rows": 1, "cols": 1, "fmt": "png", "panels": panels}


def test_layer_standing_partly_over_another_is_drawn() -> None:
    r = client.post("/api/export/figure-page", json=_rect_page(_OVER))
    assert r.status_code == 200, r.text
    assert r.content.startswith(bytes([0x89]) + b"PNG")


def test_nested_inset_and_side_by_side_layers_export() -> None:
    for rects in (_INSET, _SIDE):
        r = client.post("/api/export/figure-page", json=_rect_page(rects))
        assert r.status_code == 200, r.text
