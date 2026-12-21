"""Word read-back of the "Add to report" sheets of the XRD and magnetometry windows.

``frontend/src/components/workshops/windowreport/windowReportSources.test.ts`` builds each
window's sheet (Scherrer, Williamson-Hall, Pawley, film thickness, hysteresis, Curie-Weiss,
transition) from that window's own result and pins it in ``tests/fixtures/window_reports``.
Here each pinned sheet goes through ``/api/report/export`` as .docx and is read back with
python-docx: every number with its error and unit, every setting, warning and note sentence
must be in the file, and a figure block must embed its picture.
"""

from __future__ import annotations

import io
import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.io.report_blocks import format_value_error

docx = pytest.importorskip("docx")

FIXTURES = Path(__file__).parent / "fixtures" / "window_reports"
KINDS = sorted(p.stem for p in FIXTURES.glob("*.json"))
_TINY_PNG_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8"
    "z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg=="
)
client = TestClient(app)


def _export(sheet: dict[str, Any]) -> Any:
    resp = client.post(
        "/api/report/export", json={"report": sheet, "format": "docx", "filename": "w"}
    )
    assert resp.status_code == 200, resp.text
    return docx.Document(io.BytesIO(resp.content))


def test_every_window_kind_has_a_fixture() -> None:
    assert KINDS == [
        "curie_weiss", "fft_thickness", "hysteresis", "pawley", "scherrer", "transition",
        "williamson_hall",
    ]


@pytest.mark.parametrize("kind", KINDS)
def test_sheet_reads_back_from_word(kind: str) -> None:
    sheet = json.loads((FIXTURES / f"{kind}.json").read_text(encoding="utf-8"))
    sheet["sections"].append({"title": "Figure", "blocks": [
        {"type": "figure", "name": "fig", "image": {"mime": "image/png", "data": _TINY_PNG_B64}}]})
    doc = _export(sheet)
    paragraphs = [p.text for p in doc.paragraphs]
    rows = ["\t".join(c.text for c in r.cells) for t in doc.tables for r in t.rows]
    assert any(sheet["title"] in p for p in paragraphs)
    for sec in sheet["sections"]:
        for block in sec["blocks"]:
            if block["type"] == "text":
                assert block["text"] in paragraphs, block["text"]
            elif block["type"] == "params":
                for p in block["params"]:
                    value = format_value_error(p["value"], p.get("error"))
                    cells = [p["name"], value, p.get("unit", "")]
                    assert any(all(c in r for c in cells if c) for r in rows), cells
            elif block["type"] == "table":
                for r in block["rows"]:
                    assert any(str(r[0]) in row for row in rows), r
    assert len(doc.inline_shapes) == 1  # the figure picture


def test_values_match_the_window_numbers() -> None:
    """The window numbers, spot-checked in the Word table (value ± error, unit)."""
    f = format_value_error
    expect = {
        "curie_weiss": [f(-12.3, 0.9), f(0.375, 0.004), "cm³·K/mol"],
        "fft_thickness": [f(41.2, 0.8), f(41.0, 1.1)],
        "transition": [f(119.7, 2.3)],
        "scherrer": [f(165.71), f(16.571)],
        "hysteresis": [f(120.5), "Oe·emu"],
    }
    for kind, texts in expect.items():
        sheet = json.loads((FIXTURES / f"{kind}.json").read_text(encoding="utf-8"))
        doc = _export(sheet)
        cells = [c.text for t in doc.tables for r in t.rows for c in r.cells]
        for text in texts:
            assert text in cells, (kind, text, cells)
