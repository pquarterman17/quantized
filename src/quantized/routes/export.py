"""Thin export routes: DataStruct -> downloadable file (data formats).

Wraps data exporters: ``io.xrd_csv`` (pure in-memory text), ``io.hdf5``
(writes a binary file; staged in temp dir), and ``io.origin`` (LabTalk scripts
for Origin). No formatting logic here — writers own it. Figure rendering is
in ``routes.export_figures``. Filenames are sanitized before the
Content-Disposition header. A CSV carries a UTF-8 BOM when it holds non-ASCII
text (``csv_safe.with_excel_bom``) so Excel on Windows reads Å/⁻¹/µ.
"""

from __future__ import annotations

import re
import tempfile
import zipfile
from dataclasses import replace
from datetime import UTC, datetime
from io import BytesIO
from pathlib import Path
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel

from quantized.csv_safe import with_excel_bom
from quantized.datastruct import DataStruct
from quantized.io.consolidated import consolidate_csv
from quantized.io.hdf5 import write_hdf5
from quantized.io.origin import (
    OGS_BOM,
    GraphSpec,
    format_origin_project_script,
    format_origin_script,
    text_column_sidecar,
)
from quantized.io.origin_com import com_available, send_to_origin
from quantized.io.origin_project.writer import opj_bytes
from quantized.io.origin_project.writer_dates import dated_columns
from quantized.io.origin_project.writer_matrix import matrix_fallbacks
from quantized.io.xrd_csv import format_xrd_csv
from quantized.routes._errors import CALC_ERRORS, CALC_ERRORS_IO
from quantized.routes._export_common import _attachment, _attachment_named, _safe_name
from quantized.routes._offloop import OffloopJSONRoute

router = APIRouter(prefix="/api/export", tags=["export"], route_class=OffloopJSONRoute)


class XrdCsvRequest(BaseModel):
    dataset: dict[str, Any]
    fmt: str = "standard"
    intensity: str = "both"
    include_metadata: bool = True
    filename: str = "export.csv"


class Hdf5Request(BaseModel):
    dataset: dict[str, Any]
    corrected: dict[str, Any] | None = None
    corrections: dict[str, float] | None = None
    filename: str = "export.h5"


@router.post("/xrd-csv")
def export_xrd_csv(req: XrdCsvRequest) -> Response:
    """XRD data -> CSV (standard) or Origin ASCII text, as a file download."""
    try:
        ds = DataStruct.from_dict(req.dataset)
        text = format_xrd_csv(
            ds,
            fmt=req.fmt,
            intensity=req.intensity,
            include_metadata=req.include_metadata,
        )
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return Response(
        content=with_excel_bom(text),
        media_type="text/csv",
        headers=_attachment(_safe_name(req.filename, ".csv")),
    )


@router.post("/hdf5")
def export_hdf5(req: Hdf5Request) -> Response:
    """DataStruct (+ optional corrected/corrections) -> self-describing HDF5."""
    try:
        ds = DataStruct.from_dict(req.dataset)
        corr = DataStruct.from_dict(req.corrected) if req.corrected else None
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "export.h5"
            write_hdf5(ds, out, corr_data=corr, corrections=req.corrections)
            payload = out.read_bytes()
    except ImportError as exc:  # h5py absent (declared runtime dep, but be safe)
        raise HTTPException(
            status_code=501, detail="HDF5 export requires h5py"
        ) from exc
    except CALC_ERRORS_IO as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return Response(
        content=payload,
        media_type="application/x-hdf5",
        headers=_attachment(_safe_name(req.filename, ".h5")),
    )


class OriginGraphSpec(BaseModel):
    """Current plot-state snapshot for the ``.ogs`` GRAPH block (item 26) —
    wire model for ``io.origin.GraphSpec``. Indices are 0-based value-channel
    positions (same as ``PlotState``): ``y_keys=None`` means "all channels"."""

    y_keys: list[int] | None = None
    x_key: int | None = None
    x_log: bool = False
    y_log: bool = False
    # A null side is auto for that side (a half-open limit; io.origin._lim_lines).
    x_lim: tuple[float | None, float | None] | None = None
    y_lim: tuple[float | None, float | None] | None = None
    y2_keys: list[int] = []
    x_reversed: bool = False


class OriginRequest(BaseModel):
    dataset: dict[str, Any]
    filename: str = "export"
    log_x: bool = False
    log_y: bool = False
    make_graph: bool = True
    graph: OriginGraphSpec | None = None


class ConsolidatedItem(BaseModel):
    dataset: dict[str, Any]
    name: str = ""


class OpjItem(ConsolidatedItem):
    # Library workbook the dataset is a worksheet of: items sharing a
    # non-empty ``group`` are written as the sheets of ONE Origin workbook
    # named ``book`` (writer.opj_bytes ``groups``).
    group: str = ""
    book: str = ""
    # The workbook's long name (the Library name) when it differs from the short ``book``.
    book_long: str = ""


class OpjRequest(BaseModel):
    datasets: list[OpjItem]
    filename: str = "project"
    # Opt-in: write imported matrix books as Origin matrices (writer_matrix).
    # Off by default until the matrix window has been loaded in real Origin.
    matrices_as_matrix: bool = False


class OriginComRequest(BaseModel):
    datasets: list[ConsolidatedItem]


class ConsolidatedRequest(BaseModel):
    datasets: list[ConsolidatedItem]
    fmt: str = "standard"
    filename: str = "consolidated.csv"


@router.post("/origin")
def export_origin(req: OriginRequest) -> Response:
    """DataStruct -> a ZIP of an Origin LabTalk ``.ogs`` script + its CSV."""
    stem = _safe_name(req.filename, "")
    csv_name = f"{stem}_data.csv"
    created = datetime.now(UTC).strftime("%Y-%m-%d %H:%M:%S")
    graph_spec = None
    if req.graph is not None:
        g = req.graph
        graph_spec = GraphSpec(
            y_keys=tuple(g.y_keys) if g.y_keys is not None else None,
            x_key=g.x_key,
            x_log=g.x_log,
            y_log=g.y_log,
            x_lim=g.x_lim,
            y_lim=g.y_lim,
            y2_keys=tuple(g.y2_keys),
            x_reversed=g.x_reversed,
        )
    try:
        ds = DataStruct.from_dict(req.dataset)
        csv_text, ogs_text = format_origin_script(
            ds,
            csv_name=csv_name,
            book_name=stem,
            sheet_name=stem,
            log_x=req.log_x,
            log_y=req.log_y,
            make_graph=req.make_graph,
            created=created,
            graph=graph_spec,
        )
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    buf = BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(f"{stem}.ogs", OGS_BOM + ogs_text)
        zf.writestr(csv_name, with_excel_bom(csv_text))
    return Response(
        content=buf.getvalue(),
        media_type="application/zip",
        headers=_attachment_named(req.filename, ".zip"),
    )


@router.post("/consolidated")
def export_consolidated(req: ConsolidatedRequest) -> Response:
    """Multiple datasets -> one role-based CSV (per-dataset Q + value blocks)."""
    try:
        items = [(DataStruct.from_dict(it.dataset), it.name) for it in req.datasets]
        text = consolidate_csv(items, fmt=req.fmt)
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return Response(
        content=with_excel_bom(text),
        media_type="text/csv",
        headers=_attachment(_safe_name(req.filename, ".csv")),
    )


def _dropped_text_columns(books: list[DataStruct], names: list[str]) -> str:
    """``"Book: col, col; Book2: col"`` for the text columns the ``.opj`` writer
    cannot carry (empty when none), capped so the header stays small."""
    parts: list[str] = []
    for ds, name in zip(books, names, strict=True):
        cols = list(text_column_sidecar(dict(ds.metadata)))
        if cols:
            label = name or str(ds.metadata.get("origin_book", "") or "book")
            parts.append(f"{label}: {', '.join(cols)}")
    return "; ".join(parts)[:1500]


@router.post("/opj")
def export_opj(req: OpjRequest) -> Response:
    """DataStructs -> a native Origin ``.opj`` project (readable by ANY Origin
    version — Origin ≥2023 dropped writing .opj but still opens it)."""
    try:
        books = []
        for item in req.datasets:
            ds = DataStruct.from_dict(item.dataset)
            if item.group and item.book:
                # A sheet of a Library workbook: the workbook names the Origin
                # book; the reader's "(<sheet name>)" title suffix is dropped.
                meta = dict(ds.metadata)
                later_sheet = "@" in str(meta.get("origin_book", ""))
                meta["origin_book"] = item.book
                long_name = item.book_long or str(meta.get("origin_book_long", "") or item.book)
                tab = str(meta.get("origin_sheet_name", "") or "")
                if tab and later_sheet:
                    long_name = long_name.removesuffix(f" ({tab})")
                meta["origin_book_long"] = re.sub(r" \(sheet \d+\)$", "", long_name)
                ds = replace(ds, metadata=meta)
            elif item.name and "origin_book" not in ds.metadata:
                meta = dict(ds.metadata)
                meta["origin_book"] = item.name
                # `replace`, not a hand-listed `DataStruct(...)`: the manual
                # form named five of the six fields and so silently dropped
                # `cat_levels`, exporting a categorical column's level table
                # into oblivion on every named-workbook .opj export. It would
                # drop the next field added too. This is the pattern
                # io/technique.py and io/origin_project/__init__.py already use.
                ds = replace(ds, metadata=meta)
            books.append(ds)
        dropped = _dropped_text_columns(books, [it.name for it in req.datasets])
        groups = [item.group for item in req.datasets]
        as_matrix = req.matrices_as_matrix
        payload = opj_bytes(books, groups, matrices=as_matrix)
        fallbacks = matrix_fallbacks(books, groups, matrices=as_matrix)
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    # ASCII fallback + RFC 5987 filename* so "Ångström θ.opj" keeps its name.
    headers = _attachment_named(req.filename, ".opj")
    # Matrix books written as X/Y/Z worksheet columns instead of a matrix
    # (complex, edited, or a sheet of a shared workbook): the client says so.
    headers["X-Opj-Matrix-Fallback"] = str(fallbacks)
    # The .opj writer has no text-column format: name what it left out
    # (percent-encoded; ASCII passes through unchanged).
    if dropped:
        headers["X-Opj-Dropped-Text-Columns"] = quote(dropped, safe=" :,;")
    # Date and time columns are written as Origin day numbers, without Origin's Date format:
    # say which (io/origin_project/writer_dates.py).
    dated = "; ".join(
        f"{it.name or b.metadata.get('origin_book', 'book')}: {', '.join(cols)}"
        for it, b in zip(req.datasets, books, strict=True)
        if (cols := dated_columns(b))
    )[:1500]
    if dated:
        headers["X-Opj-Date-Columns"] = quote(dated, safe=" :,;")
    return Response(content=payload, media_type="application/octet-stream", headers=headers)


@router.post("/origin-project")
def export_origin_project(req: OpjRequest) -> Response:
    """DataStructs -> a ZIP holding one LabTalk ``.ogs`` + one CSV per book."""
    created = datetime.now(UTC).strftime("%Y-%m-%d %H:%M:%S")
    try:
        items = [(DataStruct.from_dict(i.dataset), i.name) for i in req.datasets]
        csvs, ogs_text = format_origin_project_script(items, created=created)
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    stem = _safe_name(req.filename, "")
    buf = BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(f"{stem}.ogs", OGS_BOM + ogs_text)
        for csv_name, csv_text in csvs:
            zf.writestr(csv_name, with_excel_bom(csv_text))
    return Response(
        content=buf.getvalue(),
        media_type="application/zip",
        headers=_attachment_named(req.filename, ".zip"),
    )


@router.get("/origin-com/status")
def origin_com_status() -> dict[str, bool]:
    """Whether COM "Send to Origin" (item 25) is usable right now: Windows +
    pywin32 + ``QZ_ORIGIN_COM=1`` + (unverified here) a running OriginPro
    instance. The UI uses this to show/hide the action; everywhere it is
    False, use ``/origin`` or ``/origin-project`` instead."""
    return {"available": com_available()}


@router.post("/origin-com")
def export_origin_com(req: OriginComRequest) -> dict[str, Any]:
    """DataStructs -> new workbooks in a RUNNING Origin instance via COM
    (item 25, Windows-only optional). 409 when COM is unavailable or Origin
    rejects the push — use ``/origin`` or ``/origin-project`` instead."""
    if not req.datasets:
        raise HTTPException(status_code=422, detail="datasets must be non-empty")
    if not com_available():
        raise HTTPException(
            status_code=409,
            detail=(
                "Origin COM is unavailable on this machine (needs Windows, "
                "pywin32, QZ_ORIGIN_COM=1, and a running OriginPro instance). "
                "Use POST /api/export/origin or /api/export/origin-project instead."
            ),
        )
    try:
        items = [DataStruct.from_dict(i.dataset) for i in req.datasets]
        book_names = [i.name for i in req.datasets]
        result = send_to_origin(items, book_names=book_names)
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return result
