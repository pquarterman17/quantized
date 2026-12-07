"""Cell looks in the Excel export (io/table_looks.py): the wire fixture the frontend also reads,
the default export staying byte-identical, row/cell/column precedence, and the sidecar slicer."""

from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.io.table_export import ExportColumn, ExportSheet, format_xlsx
from quantized.io.table_looks import ExportLook, ExportLooks, ink_for, resolve_look
from quantized.row_sidecars import CELL_LOOKS_KEY, drop_row_sidecars, slice_row_sidecars

openpyxl = pytest.importorskip("openpyxl")

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "cell_looks.json").read_text("utf-8")
)
client = TestClient(app)


def _sheet(looks: dict | None) -> dict:
    cells = [1.0, 2.0, 3.0]
    cols = [{"name": n, "kind": "number", "cells": cells} for n in ("X", "A", "B")]
    return {"name": "s", "columns": cols, **({"looks": looks} if looks else {})}


def _xlsx(looks: dict | None) -> bytes:
    body = {"sheets": [_sheet(looks)], "fmt": "xlsx", "header": False, "filename": "t"}
    r = client.post("/api/export/worksheet", json=body)
    assert r.status_code == 200, r.text
    return r.content


def _rgb(color: object) -> str | None:
    rgb = getattr(color, "rgb", None)
    return f"#{rgb[-6:].lower()}" if isinstance(rgb, str) else None


def test_wire_fixture_every_exported_cell_shows_what_the_grid_shows() -> None:
    ws = openpyxl.load_workbook(io.BytesIO(_xlsx(FIXTURE["wire"]))).active
    for want in FIXTURE["shown"]:
        cell = ws.cell(
            row=want["row"] + 1, column=want["col"] + 1
        )  # no header rows: data starts at row 1
        assert (_rgb(cell.fill.start_color) if cell.fill.fill_type == "solid" else None) == want[
            "fill"
        ], want
        assert _rgb(cell.font.color) == want["font"], want
        assert bool(cell.font.bold) == want["bold"], want
        assert cell.alignment.horizontal == want["align"], want


def test_resolution_is_cell_over_row_over_column_field_by_field() -> None:
    looks = ExportLooks(
        cols={0: ExportLook(fill="#fff3b0", italic=True)},
        rows={1: ExportLook(fill="#d6e4ff", align="center")},
        cells={(1, 0): ExportLook(bold=True, fill="#e5484d")},
    )
    assert resolve_look(looks, 0, 0) == ExportLook(fill="#fff3b0", italic=True)
    assert resolve_look(looks, 1, 1) == ExportLook(fill="#d6e4ff", align="center")
    assert resolve_look(looks, 1, 0) == ExportLook(
        fill="#e5484d", bold=True, italic=True, align="center"
    )
    assert resolve_look(looks, 2, 1) is None


def test_ink_is_dark_on_light_and_light_on_dark() -> None:
    assert ink_for("#fff3b0") == "#111111"
    assert ink_for("#3e63dd") == "#ffffff"


def _parts(xlsx: bytes) -> dict[str, bytes]:
    """Every part but the core properties: those and the zip headers hold the clock."""
    with zipfile.ZipFile(io.BytesIO(xlsx)) as z:
        return {n: z.read(n) for n in z.namelist() if n != "docProps/core.xml"}


def test_a_sheet_without_looks_exports_exactly_as_before() -> None:
    plain = [ExportColumn("A", "", "number", [1.0, 2.0])]
    a = format_xlsx([ExportSheet("s", plain)])
    b = format_xlsx([ExportSheet("s", plain, looks=None)])
    c = format_xlsx([ExportSheet("s", plain, looks=ExportLooks())])
    assert _parts(a) == _parts(b) == _parts(c)


def test_a_look_outside_the_table_is_refused() -> None:
    bad = {"cols": [{"col": 9, "look": {"fill": "#ffffff"}}], "rows": [], "cells": []}
    r = client.post("/api/export/worksheet", json={"sheets": [_sheet(bad)], "fmt": "xlsx"})
    assert r.status_code == 422
    raw = {"cols": [{"col": 0, "look": {"fill": "red"}}], "rows": [], "cells": []}
    assert (
        client.post(
            "/api/export/worksheet", json={"sheets": [_sheet(raw)], "fmt": "xlsx"}
        ).status_code
        == 422
    )


def test_the_row_slicer_carries_looks_with_their_rows_and_keeps_column_looks() -> None:
    meta = {
        CELL_LOOKS_KEY: {
            "0": {"*": {"bold": True}, "2": {"fill": "red"}},
            "-3": {"1": {"italic": True}},
            "1": "junk",
        }
    }
    out = slice_row_sidecars(meta, [2, 1, 2, -1])
    assert out[CELL_LOOKS_KEY] == {
        "0": {"*": {"bold": True}, "0": {"fill": "red"}, "2": {"fill": "red"}},
        "-3": {"1": {"italic": True}},
    }
    assert CELL_LOOKS_KEY not in drop_row_sidecars(meta)
