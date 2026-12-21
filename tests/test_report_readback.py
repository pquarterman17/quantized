"""Reports read back from the exported Word file, not from the sheet.

What leaves the app must say what the window says: the region a quick fit ran
on, the integrated axes' units, every cell of a result table (also when two
columns share a heading), and the quality line of a peak fit (R-squared, the
fitted background, the warning).
"""

from __future__ import annotations

import io
from typing import Any

import pytest
from fastapi.testclient import TestClient

from quantized.app import app

docx = pytest.importorskip("docx")
client = TestClient(app)


def _emit(body: dict[str, Any]) -> dict[str, Any]:
    resp = client.post("/api/report/emit", json=body)
    assert resp.status_code == 200, resp.text
    report: dict[str, Any] = resp.json()["report"]
    return report


def _docx_lines(report: dict[str, Any]) -> list[str]:
    resp = client.post("/api/report/export", json={"report": report, "format": "docx"})
    assert resp.status_code == 200, resp.text
    doc = docx.Document(io.BytesIO(resp.content))
    lines = [p.text for p in doc.paragraphs if p.text.strip()]
    for table in doc.tables:
        lines += [" | ".join(cell.text for cell in row.cells) for row in table.rows]
    return lines


_INTEGRATE = {
    "peaks": [{"region": [30.5, 31.5], "area": 72.55918089309993, "area_pct": 100.0,
               "centroid": 31.39, "height": 418.29, "position": 31.37, "fwhm": 0.1517}],
    "total_area": 72.55918089309993,
    "baseline": "linear",
}


def test_region_caption_reaches_the_document_for_every_kind() -> None:
    fit = {"params": [2.0, 1.0], "errors": [0.1, 0.2], "R2": 0.99}
    for body in (
        {"kind": "curve_fit", "result": fit, "param_names": ["a", "b"]},
        {"kind": "integrate", "result": _INTEGRATE},
    ):
        lines = _docx_lines(_emit({**body, "caption": "region 30.5–31.5"}))
        assert "region 30.5–31.5" in lines, body["kind"]


def test_integration_total_is_rounded_and_carries_its_units() -> None:
    result = {**_INTEGRATE, "xUnit": "deg", "yUnit": "cps"}
    lines = _docx_lines(_emit({"kind": "integrate", "result": result}))
    assert "Total net area: 72.5592 deg·cps" in lines
    assert any("Area (deg·cps)" in ln and "Centroid (deg)" in ln for ln in lines)
    assert not any("72.55918089" in ln for ln in lines)


def test_table_with_repeated_headings_keeps_every_cell() -> None:
    columns = ["Group", "Mean", "Mean", ""]
    rows = [["A", 1.5, 2.5, "x"], ["B", 3.5, 4.5, "y"]]
    lines = _docx_lines(_emit({"kind": "stats_table", "columns": columns, "rows": rows,
                               "title": "Groups"}))
    assert "A | 1.5 | 2.5 | x" in lines
    assert "B | 3.5 | 4.5 | y" in lines


def _classic(**over: Any) -> dict[str, Any]:
    peak = {"model": "Lorentzian", "center": 31.39, "fwhm": 0.12, "height": 419.4,
            "area": 80.1, "eta": None, "status": "fitted(global)"}
    return {"peaks": [peak], "R2": 0.543, "rmse": 16.77, "nPeaks": 1, "model": "Lorentzian",
            "bgDegree": 1, "bgAuto": True, "converged": True, **over}


def test_peak_fit_report_carries_r_squared_background_and_warning() -> None:
    result = _classic(verdict="Poor fit (RMSE over 3x noise)")
    lines = _docx_lines(_emit({"kind": "multipeak_fit", "result": result}))
    assert "R² | 0.543" in lines
    assert "Background: polynomial of degree 1 (chosen from the data)" in lines
    assert "Warning: Poor fit (RMSE over 3x noise)" in lines


def test_unconverged_peak_fit_says_so_without_a_verdict() -> None:
    lines = _docx_lines(_emit({"kind": "multipeak_fit", "result": _classic(converged=False)}))
    assert any(ln.startswith("Warning: the fit did not converge") for ln in lines)


def test_batch_integration_names_the_shift_unit_and_why_a_spectrum_failed() -> None:
    result = {
        "regions": [[40.0, 60.0]], "aligned": True, "n_failed": 1,
        "results": [{"label": "a", "shift_samples": 2},
                    {"label": "b", "shift_samples": 0, "error": "no points in the region"}],
        "area_matrix": [[10.5], [None]],
    }
    lines = _docx_lines(_emit({"kind": "batch_integrate", "result": result}))
    assert any(ln.startswith("Spectrum | Shift (samples) | 40") for ln in lines)
    assert "Spectrum b: no points in the region" in lines
