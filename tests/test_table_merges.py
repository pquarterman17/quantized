"""Merged cells in the Excel export (io/table_looks.py ``apply_merges``): the wire fixture the
frontend also reads, a sheet without merges staying byte-identical, bounds, and the slicer."""

from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.row_sidecars import CELL_MERGES_KEY, drop_row_sidecars, slice_row_sidecars

openpyxl = pytest.importorskip("openpyxl")

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "cell_merges.json").read_text("utf-8")
)
client = TestClient(app)


def _xlsx(looks: dict | None, kind: str = "number") -> bytes:
    cells = [1.0, 2.0, 3.0, 4.0]
    cols = [{"name": n, "kind": kind, "cells": cells} for n in ("X", "A", "B")]
    sheet = {"name": "s", "columns": cols, **({"looks": looks} if looks else {})}
    body = {"sheets": [sheet], "fmt": "xlsx", "header": False, "filename": "t"}
    r = client.post("/api/export/worksheet", json=body)
    assert r.status_code == 200, r.text
    return r.content


def test_wire_fixture_merges_the_ranges_the_fixture_names() -> None:
    ws = openpyxl.load_workbook(io.BytesIO(_xlsx(FIXTURE["wire"]))).active
    assert sorted(str(r) for r in ws.merged_cells.ranges) == FIXTURE["ranges"]
    assert ws["B2"].value == 2.0  # Excel keeps the first cell's value


def test_merges_in_a_date_column_do_not_break_the_export() -> None:
    assert _xlsx({"merges": [[0, 0, 1, 0]]}, kind="datetime")


def test_a_sheet_without_merges_is_byte_identical() -> None:
    def sheet_xml(data: bytes) -> bytes:  # the file's own timestamp is not part of the comparison
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            return z.read("xl/worksheets/sheet1.xml")

    assert sheet_xml(_xlsx({"cols": [], "rows": [], "cells": [], "merges": []})) == sheet_xml(
        _xlsx(None)
    )


@pytest.mark.parametrize("merge", [[0, 0, 0, 0], [0, 0, 9, 0], [0, 0, 1, 5], [2, 0, 1, 0]])
def test_a_block_outside_the_table_or_of_one_cell_is_refused(merge: list[int]) -> None:
    body = {
        "sheets": [
            {
                "name": "s",
                "columns": [{"name": "X", "kind": "number", "cells": [1.0, 2.0]}],
                "looks": {"merges": [merge]},
            }
        ],
        "fmt": "xlsx",
    }
    assert client.post("/api/export/worksheet", json=body).status_code in (400, 422)


def test_the_rows_slicer_carries_a_block_with_its_rows_and_exports_never_hold_it() -> None:
    meta = {CELL_MERGES_KEY: {"0": {"1": "m1", "2": "m1"}}}
    assert slice_row_sidecars(meta, [2, 1, 0])[CELL_MERGES_KEY] == {"0": {"0": "m1", "1": "m1"}}
    assert CELL_MERGES_KEY not in drop_row_sidecars(meta)


def test_without_merged_ranges_every_value_is_in_the_file() -> None:
    ws = openpyxl.load_workbook(io.BytesIO(_xlsx(None))).active
    assert not ws.merged_cells.ranges
    assert [[c.value for c in row] for row in ws.iter_rows()] == [
        [v] * 3 for v in (1.0, 2.0, 3.0, 4.0)
    ]
