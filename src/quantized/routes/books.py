"""Thin route: fetch one Origin book's full data on demand (lazy per-book
transport, ORIGIN_FILE_DECODE_PLAN #38).

``/api/parsers/import``/``upload`` return the primary book's full data plus a
lightweight inventory + preview for every OTHER book
(``routes.parsers._import_with_books``'s default, non-``full_books`` path).
This route is where the frontend's first activation of one of those other
books fetches its full ``DataStruct``. A cache hit (the common case — the
import route already parsed the whole project and primed ``_bookcache`` with
the SAME book list) is a plain dict lookup; a miss (server restart, cache
eviction, or a book requested well after the cache's LRU bound was exceeded)
re-parses the source file once and re-primes the cache.
"""

from __future__ import annotations

import os
import struct
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel

from quantized.data_roots import is_refused_network_path
from quantized.desktop_consent import consented_path
from quantized.desktop_project_open import note_imported
from quantized.io.origin_dates import convert_project
from quantized.io.origin_project import (
    drop_empty_library_books,
    read_origin_project_all,
)
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.routes._bookcache import book_stamp, cache_project_books, get_cached_book
from quantized.routes._bookpayload import _book_payload
from quantized.routes._errors import CALC_ERRORS_IO
from quantized.routes._payload import DataStructResponse
from quantized.routes._uploadcache import get_cache, resolve_upload_token
from quantized.routes.parsers import _allowed_prefixes

router = APIRouter(prefix="/api/parsers", tags=["parsers"])

#: This route's re-parse can also hit a malformed Origin container's
#: ``struct.unpack`` calls (``struct.error`` is not a ``CALC_ERRORS``
#: member, and ``OriginProjectError`` -- also raised here -- already
#: subclasses ``ValueError``, which is), on top of the usual calc-shaped/IO
#: failures.
_CALC_ERRORS_ORIGIN: tuple[type[BaseException], ...] = (*CALC_ERRORS_IO, struct.error)


class BookDataRequest(BaseModel):
    book_id: str
    # Exactly one of these — mirrors the two ways a project got imported
    # (routes.parsers._book_source_ref): a path /import already validated, or
    # an /upload's staged-file token (_uploadcache).
    path: str | None = None
    token: str | None = None
    # The channels in the order the dataset records stand in the file (every release up to v0.46.0),
    # not the sheet's (F-590): what a book a saved workspace holds as an older preview asks for,
    # so its channel numbers keep meaning the same columns.
    file_order: bool = False
    # Read date columns as the reader keeps them, Origin day numbers (io/origin_dates.py): what a
    # preview a saved workspace made before dates were converted asks for, so its view stays right.
    raw_dates: bool = False


def _resolve_book_path(raw_path: str) -> Path:
    """The SAME realpath + prefix containment guard as
    ``routes.parsers.import_file`` (reusing its ``_allowed_prefixes``), kept
    inline here rather than factored into a shared function that both routes
    call: that function's own docstring notes the guard is deliberately
    inline so static analysis (CodeQL) can see the taint→sink path sit
    entirely within one function body — the same reasoning applies here.

    It also honours the SAME desktop-consent grant as ``/import``
    (``desktop_consent.consented_path``: that exact resolved file, picked in a
    native dialog, never its directory or siblings). Without it a multi-book
    project imported from outside the roots could not load its other books.
    As there, the path opened is the recorded one, not the request's string.
    """
    if is_refused_network_path(raw_path):  # lexical, before realpath touches it
        raise HTTPException(
            status_code=403,
            detail="path is outside the allowed roots (set QZ_DATA_ROOTS to widen)",
        )
    try:
        resolved = os.path.realpath(raw_path)
    except (OSError, ValueError, ArithmeticError) as exc:
        raise HTTPException(status_code=400, detail="invalid path") from exc
    if resolved.startswith(_allowed_prefixes()):
        safe_path = resolved
    else:
        granted = consented_path(resolved)
        if granted is None:
            raise HTTPException(
                status_code=403,
                detail="path is outside the allowed roots (set QZ_DATA_ROOTS to widen)",
            )
        safe_path = granted
    if not os.path.isfile(safe_path):
        raise HTTPException(status_code=404, detail=f"file not found: {raw_path}")
    note_imported([safe_path])  # a file imported from is never saved over
    return Path(safe_path)


@router.post("/books/data", response_model=dict[str, Any], response_class=DataStructResponse)
def book_data(req: BookDataRequest) -> Response:
    """One book's full DataStruct payload, by the id + source reference an
    import response's ``book_source``/lazy inventory entry gave the caller.

    Returns a ``DataStructResponse`` (see ``routes/parsers.py``'s
    ``_import_response``) instead of a plain dict -- a book's data can be as
    large as any other import payload, so it gets the same chunk-encoding
    treatment rather than one monolithic ``json.dumps``.
    """
    if not req.book_id:
        raise HTTPException(status_code=400, detail="book_id is required")
    if bool(req.path) == bool(req.token):
        raise HTTPException(
            status_code=400, detail="exactly one of path or token is required"
        )

    if req.token:
        resolved = resolve_upload_token(req.token)
        if resolved is None:
            raise HTTPException(
                status_code=404,
                detail="upload expired -- re-import the file to fetch this book",
            )
    else:
        assert req.path is not None
        resolved = _resolve_book_path(req.path)

    cached = get_cached_book(resolved, req.book_id, req.file_order, req.raw_dates)
    if cached is not None:
        return DataStructResponse(_book_payload(cached))

    # Cache miss: re-parse once and re-prime the cache for any sibling books
    # activated next.
    stamp = book_stamp(resolved)  # before the read: see _bookcache
    try:
        raw = resolved.read_bytes()
        _primary, all_books = read_origin_project_all(resolved, raw=raw, file_order=req.file_order)
    except _CALC_ERRORS_ORIGIN as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    books = drop_empty_library_books(all_books)
    if not req.raw_dates:  # the same decision the import made (io/origin_dates.py)
        ext = resolved.suffix.lower()
        figs, _fid = origin_figures_and_fidelity(raw, ext, books, primary=_primary)
        books = convert_project(raw, ext, _primary, books, figs).books
    cache_project_books(resolved, books, stamp, req.file_order, req.raw_dates)
    match = next(
        (b for b in books if str(b.metadata.get("origin_book", "")) == req.book_id),
        None,
    )
    if match is None:
        raise HTTPException(status_code=404, detail=f"book not found: {req.book_id}")
    return DataStructResponse(_book_payload(match))


@router.get("/upload-cache")
def upload_cache_info() -> dict[str, Any]:
    """Where staged Origin project uploads are kept and how much is there:
    ``{"path", "entries", "bytes", "max_bytes"}`` (``_uploadcache``)."""
    try:
        return get_cache().info()
    except OSError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.delete("/upload-cache")
def upload_cache_clear() -> dict[str, int]:
    """Delete every staged Origin project upload (privacy / disk space).
    Lazy books of a project opened from the file picker then need a
    re-import. Returns ``{"removed", "bytes", "kept"}`` -- ``kept`` counts
    uploads a running import is still reading."""
    try:
        return get_cache().clear()
    except OSError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
