"""Thin route: Origin graph templates (``.otp``/``.otpu``) -> a
``GraphTemplate`` JSON (gap-ecosystem plan item 5, decode-plan #21).

Template files carry no worksheet data (see
``io/origin_project/templates.py``'s module docstring), so this is a
SEPARATE import surface from the dataset importers in ``routes/parsers.py``
-- ``.otp``/``.otpu`` are deliberately never registered in ``io/registry.py``
(the single-registry rule governs DATA parsers; a template is a style
preset, not a DataStruct).

Two ways in, mirroring ``routes/parsers.py``'s ``/import``+``/upload`` split:
``GET`` reads a path the server can already see (desktop / CLI use, the same
containment guard as ``parsers.py``'s ``/import``); ``POST /upload`` takes
the file's bytes from the browser (file-picker / drag-drop). The frontend
wrapper (``api.ts`` client method + an "Import Origin template..." UI
hook-in) is explicitly OUT of scope for this item -- booked separately.
"""

from __future__ import annotations

import os
import tempfile
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool

from quantized.data_roots import allowed_data_prefixes, is_refused_network_path
from quantized.io.origin_project.templates import read_origin_template
from quantized.routes._errors import CALC_ERRORS
from quantized.routes._uploadstream import UploadTooLargeError, stream_to_path

router = APIRouter(prefix="/api/import/template", tags=["import"])


@router.get("")
def import_template(path: str) -> dict[str, Any]:
    """Read a server-visible Origin graph template (``.otp``/``.otpu``) by
    path into a ``GraphTemplate``-shaped dict.

    The path is ``os.path.realpath``-normalized (collapsing ``..`` and
    symlinks) and confined to an allowed root (home / cwd / temp, widen via
    ``QZ_DATA_ROOTS``) before any filesystem access -- the same guard
    ``routes/parsers.py``'s ``/import`` uses.
    """
    if is_refused_network_path(path):  # lexical, before realpath touches it
        raise HTTPException(
            status_code=403,
            detail="path is outside the allowed roots (set QZ_DATA_ROOTS to widen)",
        )
    try:
        resolved = os.path.realpath(path)
    except (OSError, ValueError, ArithmeticError) as exc:
        raise HTTPException(status_code=400, detail="invalid path") from exc
    if not resolved.startswith(allowed_data_prefixes()):
        raise HTTPException(
            status_code=403,
            detail="path is outside the allowed roots (set QZ_DATA_ROOTS to widen)",
        )
    if not os.path.isfile(resolved):
        raise HTTPException(status_code=404, detail=f"file not found: {path}")
    try:
        return read_origin_template(Path(resolved))
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/upload")
async def upload_template(file: UploadFile) -> dict[str, Any]:
    """Import an uploaded Origin graph template (browser file-picker /
    drag-drop) into a ``GraphTemplate``-shaped dict.

    Streamed to disk in bounded chunks rather than read whole into memory
    (ROBUSTNESS_PLAN #3); an upload past
    ``_uploadstream.MAX_UPLOAD_BYTES`` is rejected with HTTP 413.

    ``read_origin_template`` is a synchronous, CPU-bound parse over a plain
    path, so it runs via ``run_in_threadpool`` (see ``routes/parsers.py``'s
    ``upload_file`` for the full rationale -- this handler mirrors it) rather
    than inline on the event loop. The temp directory is cleaned up only
    after that call is awaited, so the file is never removed while the parse
    is still reading it in the worker thread.
    """
    name = Path(file.filename or "template.otp").name or "template.otp"
    try:
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / name
            await stream_to_path(file, dest, filename=name)
            return await run_in_threadpool(read_origin_template, dest)
    except UploadTooLargeError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
