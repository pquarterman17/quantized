"""Thin route: a worksheet table -> CSV / TSV / Excel / PDF download (audit #8).

``POST /api/export/worksheet`` takes the sheets the frontend laid out
(``lib/worksheetTable.ts``: the worksheet's own column order, chosen rows,
date X and text columns already resolved) and returns the file. All layout
lives in ``io.table_export``; this only validates and serializes.
"""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

from quantized.csv_safe import with_excel_bom
from quantized.io.table_export import (
    ExportColumn,
    ExportFormula,
    ExportLabelRow,
    ExportNote,
    ExportSheet,
    format_delimited,
    format_xlsx,
)
from quantized.io.table_looks import ExportLook, ExportLooks
from quantized.io.table_pdf import format_pdf
from quantized.routes._errors import CALC_ERRORS
from quantized.routes._export_common import _attachment_named
from quantized.routes._offloop import OffloopJSONRoute

router = APIRouter(prefix="/api/export", tags=["export"], route_class=OffloopJSONRoute)

_PDF = "application/pdf"
_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


class TableColumn(BaseModel):
    """One column: Long Name, unit, kind (``number``/``text``/``datetime``/``time``)
    and one cell per row (numbers, strings, or null for a blank)."""

    name: str
    unit: str = ""
    kind: Literal["number", "text", "datetime", "time"] = "number"
    #: A ``datetime`` / ``time`` column's pattern (closed lists: ``io/table_export_time.py``).
    pattern: str = ""
    cells: list[float | str | None]
    #: The Comments cell; a Comments header row is written when any column has one.
    comment: str = ""


class TableNote(BaseModel):
    """A cell note: 0-based data row and column of the exported table, and its text."""

    row: int
    col: int
    text: str


class TableFormula(BaseModel):
    """A cell formula: 0-based data row and column of the exported table, and an Excel
    formula whose references number the data rows from 1."""

    row: int
    col: int
    text: str


class TableLook(BaseModel):
    """One cell look: ``#rrggbb`` colours (the frontend owns the palette), closed alignments."""

    fill: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    bold: bool = False
    italic: bool = False
    align: Literal["left", "center", "right"] | None = None


class TableColLook(BaseModel):
    col: int = Field(ge=0)
    look: TableLook


class TableRowLook(BaseModel):
    row: int = Field(ge=0)
    look: TableLook


class TableCellLook(BaseModel):
    row: int = Field(ge=0)
    col: int = Field(ge=0)
    look: TableLook


class TableLooks(BaseModel):
    """Looks of one sheet, 0-based exported data row and column numbers (a column is ONE record)."""

    cols: list[TableColLook] = Field(default_factory=list)
    rows: list[TableRowLook] = Field(default_factory=list)
    cells: list[TableCellLook] = Field(default_factory=list)
    #: Merged blocks, 0-based exported data coordinates:
    #: ``[first_row, first_col, last_row, last_col]``.
    merges: list[tuple[int, int, int, int]] = Field(default_factory=list)


class TableLabelRow(BaseModel):
    """One more header row under the Comments row: a caption and one text cell per column."""

    name: str
    cells: list[str]


class TableSheet(BaseModel):
    name: str = "Sheet1"
    columns: list[TableColumn] = Field(min_length=1)
    #: Written as Excel comments; CSV and TSV cannot carry them.
    notes: list[TableNote] = Field(default_factory=list)
    #: Written as Excel formulas where Excel computes the same thing; others write values.
    formulas: list[TableFormula] = Field(default_factory=list)
    #: Fill, font colour, bold, italic, alignment; written by Excel only (``io/table_looks.py``).
    looks: TableLooks | None = None
    #: Further header rows (user parameters) under the Comments row; empty = the usual header.
    label_rows: list[TableLabelRow] = Field(default_factory=list)


class WorksheetExportRequest(BaseModel):
    """``fmt`` csv/tsv write the FIRST sheet; xlsx writes every sheet as a
    tab and pdf every sheet as printed pages (io/table_pdf.py). ``header``: write the
    Long Name (and Units) rows."""

    sheets: list[TableSheet] = Field(min_length=1)
    fmt: Literal["csv", "tsv", "xlsx", "pdf"] = "csv"
    header: bool = True
    filename: str = "worksheet"


def _look(m: TableLook) -> ExportLook:
    return ExportLook(m.fill, m.color, m.bold, m.italic, m.align)


def _looks(m: TableLooks) -> ExportLooks:
    return ExportLooks(
        {c.col: _look(c.look) for c in m.cols},
        {r.row: _look(r.look) for r in m.rows},
        {(c.row, c.col): _look(c.look) for c in m.cells},
        list(m.merges),
    )


def _sheet(s: TableSheet) -> ExportSheet:
    return ExportSheet(
        s.name,
        [ExportColumn(c.name, c.unit, c.kind, c.cells, c.comment, c.pattern) for c in s.columns],
        notes=[ExportNote(n.row, n.col, n.text) for n in s.notes],
        formulas=[ExportFormula(x.row, x.col, x.text) for x in s.formulas],
        looks=_looks(s.looks) if s.looks else None,
        label_rows=[ExportLabelRow(r.name, r.cells) for r in s.label_rows],
    )


@router.post("/worksheet")
def export_worksheet(req: WorksheetExportRequest) -> Response:
    """Worksheet (or a selection of it) -> CSV, TSV, Excel or PDF, as a download."""
    try:
        if req.fmt == "xlsx":
            payload = format_xlsx([_sheet(s) for s in req.sheets], header=req.header)
            return Response(
                payload, media_type=_XLSX, headers=_attachment_named(req.filename, ".xlsx")
            )
        if req.fmt == "pdf":
            return Response(
                format_pdf([_sheet(s) for s in req.sheets], header=req.header),
                media_type=_PDF,
                headers=_attachment_named(req.filename, ".pdf"),
            )
        delim = "," if req.fmt == "csv" else "\t"
        text = format_delimited(_sheet(req.sheets[0]), delim, header=req.header)
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    media = "text/csv" if req.fmt == "csv" else "text/tab-separated-values"
    ext = f".{req.fmt}"
    return Response(
        with_excel_bom(text), media_type=media, headers=_attachment_named(req.filename, ext)
    )
