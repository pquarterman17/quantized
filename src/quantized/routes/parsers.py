"""Thin parser routes: import a file -> DataStruct JSON. No business logic.

Two ways in: ``/import`` reads a path the server can already see (desktop / CLI
use); ``/upload`` takes the file's bytes from the browser (the GUI file-picker
and drag-drop). Both auto-detect format via ``io.import_auto``.
"""

from __future__ import annotations

import os
import tempfile
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from pydantic import BaseModel

from quantized.data_roots import allowed_data_roots, is_refused_network_path
from quantized.desktop_consent import consented_path
from quantized.desktop_project_open import note_imported
from quantized.io.origin_project.opju_memo import import_scoped
from quantized.routes._datasetcache import cache_dataset
from quantized.routes._errors import CALC_ERRORS_IO
from quantized.routes._liveimport import live_import_response
from quantized.routes._originimport import origin_import_payload
from quantized.routes._originjob import origin_import_job_response
from quantized.routes._payload import DataStructResponse
from quantized.routes._plainimport import plain_import_payload
from quantized.routes._uploadcache import clear_in_flight, stage_upload_stream
from quantized.routes._uploadstream import UploadTooLargeError, stream_to_path

router = APIRouter(prefix="/api/parsers", tags=["parsers"])


class ImportRequest(BaseModel):
    path: str
    # Escape hatch (ORIGIN_FILE_DECODE_PLAN #38): request the pre-#38 full-
    # inline "books": [payload, ...] shape instead of the lazy inventory. Used
    # by tooling that reads every book's data immediately after import (e.g.
    # tools/visual/origin_figures.mjs) and has no fetch-on-activate flow.
    full_books: bool = False
    # The source watch's re-read (routes/_liveimport.py): one consistent byte
    # snapshot, 409 when the file changed during the read, baseline headers.
    live: bool = False
    # An Origin project import as a job on the poll queue (``_originjob``): the
    # payload itself when it is quick, else ``{"job_id"}`` with live progress.
    as_job: bool = False
    # Live only: cut a text file's unterminated last line (still being written).
    hold_partial: bool = True


def _allowed_roots() -> tuple[str, ...]:
    """Real (symlink-resolved) absolute paths ``/import`` may read from: the
    user's home, the system temp dir and the current working directory (unless
    it is a drive or filesystem root) — widen
    with the ``QZ_DATA_ROOTS`` env var (os.pathsep-separated). The list itself
    lives in ``quantized.data_roots`` so Pack Project shares it."""
    return allowed_data_roots()


def _allowed_prefixes() -> tuple[str, ...]:
    """``_allowed_roots`` as separator-terminated prefixes, so containment can
    be tested as ``resolved.startswith(_allowed_prefixes())``.

    Terminating each root with ``os.sep`` is what makes a prefix test a real
    containment test: bare ``startswith("/data")`` would also accept
    ``/data-other/secrets``, while ``startswith("/data/")`` accepts only true
    descendants. Roots are directories and every caller separately requires the
    resolved path to be a FILE, so ``resolved == root`` cannot arise and is
    deliberately not accepted.

    This computes the same containment ``os.path.commonpath`` did, in the form
    the static analyzer can actually verify: CodeQL's path-injection barrier
    (``Path::SafeAccessCheck``) models ``str.startswith`` and does not model
    ``commonpath``, so the old spelling left every downstream ``open`` reported
    as a reachable traversal sink. Being able to prove the guard is the point —
    a guard no tool can check is a guard nobody notices the loss of.
    """
    return tuple(root.rstrip(os.sep) + os.sep for root in _allowed_roots())


@import_scoped
def _import_with_books(
    path: Path,
    *,
    full_books: bool = False,
    upload_token: str | None = None,
    upload_name: str | None = None,
) -> tuple[dict[str, Any], str | None]:
    """``(payload, dataset handle)``: a single-DataStruct payload; Origin
    projects also carry every workbook.

    A non-Origin import is cached in ``_datasetcache`` (handle ``None`` when too
    large to stay resident), so the client's first plot references the dataset
    this parse just built instead of POSTing every row back (1M x 6: ~5 s). An
    Origin project gets no handle: its top-level payload is the slimmed primary
    book, not the DataStruct parsed here.

    A multi-book project adds ``"books": [...]`` so the Library still lists
    every workbook immediately (the locked import-all UX) — but, per
    ORIGIN_FILE_DECODE_PLAN #38, the PRIMARY book (the one this function also
    returns in full at the top level) gets a no-data MARKER entry
    (``_book_primary_marker`` — nothing to duplicate), and every OTHER entry
    is a lightweight inventory + downsampled preview (``_book_preview_payload``,
    never the full ``.time``/``.values``); ``"book_source"`` is the reference
    a later ``/api/parsers/books/data`` call uses to fetch one book's full
    data on its first activation in the UI. Importing PNR.opj (122 books,
    8.5M cells) this way shrinks the response from ~85 MB to ~2 MB (profiled
    2026-07-09 perf-quick-wins follow-up). Pass ``full_books=True`` (the
    pre-#38 behaviour, byte-for-byte: every book inline, no markers/preview)
    to get every book's data inline instead — used by tooling with no
    fetch-on-activate flow (see ``ImportRequest.full_books``'s docstring);
    other formats are untouched either way.

    Origin projects (``.opj``/``.opju``) are parsed ONCE via
    ``read_origin_project_all``: the primary dataset and the full book list
    used to come from two independent full-project parses (``import_auto`` ->
    ``read_origin_project``, then a separate ``read_origin_books``), each
    re-reading the file from disk and re-decoding every column; that
    redundant parse dominated the ~4s round-trip on a 121.56 MB / 8.5M-cell
    project (profiled 2026-07-09). The same already-read bytes are reused
    below for the figures scan too, instead of a third disk read. When lazy,
    the parsed book list is also handed to ``_bookcache`` so the common
    "activate a book right after import" path never re-parses.
    """
    if path.suffix.lower() in (".opj", ".opju"):
        # ``_originimport``: the whole Origin branch (also the job queue's body)
        payload = origin_import_payload(path, full_books=full_books, upload_token=upload_token)
        return payload, None

    payload, ds = plain_import_payload(path, upload_name)
    return payload, cache_dataset(ds)


def _payload_response(payload: dict[str, Any], handle: str | None) -> Response:
    """The import body, with ``X-Dataset-Handle`` (the plot routes' header)
    when the parsed dataset is resident in the cache."""
    return DataStructResponse(payload, headers={"X-Dataset-Handle": handle} if handle else None)


def _import_response(
    path: Path,
    *,
    full_books: bool = False,
    upload_token: str | None = None,
    upload_name: str | None = None,
) -> Response:
    """``_import_with_books`` plus its OWN JSON encoding, so both run off the
    event loop together.

    FastAPI's default response path for a plain ``dict`` return (no
    ``response_model`` -> ``fastapi.routing.serialize_response``'s
    ``jsonable_encoder`` branch, then ``JSONResponse.render``'s
    ``json.dumps``) runs on the EVENT LOOP regardless of which thread built
    the dict -- measured on the 300k-row CSV fixture in
    ``tests/test_upload_concurrency.py``: ``jsonable_encoder`` ~3.0s and
    ``json.dumps`` ~1.7s, versus ~3.3s for the parse itself. Wrapping only
    ``_import_with_books`` in ``run_in_threadpool`` (``upload_file``'s first
    revision) left this larger, un-offloaded-by-that-fix half of the
    blocking in place -- concurrent ``GET /api/health`` still stalled well
    past this module's latency budget. Building the ``Response`` HERE,
    inside the same ``run_in_threadpool`` call as the parse, makes FastAPI
    skip ``serialize_response`` entirely: it only runs when the returned
    value is not already a ``Response`` (``fastapi.routing``'s
    ``isinstance(raw_response, Response)`` check short-circuits it), so the
    whole path from bytes-on-disk to response-bytes-in-hand happens on the
    worker thread.

    ``DataStructResponse`` (not a plain ``Response(content=json.dumps(...))``)
    for the encoding itself: a single ``json.dumps``/``.tolist()`` over the
    whole "time"/"values" arrays is ALSO one uninterruptible C call, so it
    can hold the GIL -- and so still stall a concurrent request -- for its
    own multi-hundred-millisecond-plus duration regardless of which thread
    runs it. ``DataStructResponse.render`` (``dumps_payload``, in turn
    ``jsonify`` -- ``routes/_payload.py``) chunk exactly those two calls;
    see their docstrings for the profiled numbers. Its output is byte-for-
    byte what ``json.dumps(datastruct_payload(ds), ensure_ascii=False,
    allow_nan=False, separators=(",", ":"))`` (``starlette.responses.
    JSONResponse.render``'s exact kwargs) would produce.

    The ``CALC_ERRORS_IO`` -> 422 adapter wraps ONLY ``_import_with_books``
    (the parse), mirroring ``import_file``'s own adapter -- NOT the
    ``DataStructResponse(payload)`` construction below it. ``CALC_ERRORS_IO``
    includes ``TypeError``/``ValueError``, so a parser that leaves a
    non-JSON-native value in metadata (a numpy scalar, raw ``bytes``, a NaN
    hitting ``allow_nan=False``) would otherwise have its encoding failure
    caught by the very same adapter meant for bad INPUT, and misreported as
    HTTP 422 "invalid input" with no server traceback -- indistinguishable
    from a bad file, when it's actually a parser bug. Left uncaught here (and
    not re-wrapped by ``upload_file``'s own streaming-only adapter, see its
    docstring), it surfaces as the 500 it actually is.
    """
    try:
        payload, handle = _import_with_books(
            path, full_books=full_books, upload_token=upload_token, upload_name=upload_name
        )
    except CALC_ERRORS_IO as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _payload_response(payload, handle)


@router.post("/import", response_model=dict[str, Any], response_class=DataStructResponse)
def import_file(req: ImportRequest) -> Response:
    """Auto-detect format and import a local file path into a DataStruct.

    ``/import`` reads a path the server can already see (local desktop / CLI
    use). The path is ``os.path.realpath``-normalized (collapsing ``..`` and
    symlinks) and confined to an allowed root (home / cwd / temp, widen via
    ``QZ_DATA_ROOTS``) before any filesystem access, so the localhost API
    cannot be used to read system files (e.g. ``/etc/passwd``) through path
    traversal.

    Returns a pre-built ``DataStructResponse`` (why: ``_import_response``'s
    docstring); ``response_model`` only documents the body shape for OpenAPI.
    """
    if is_refused_network_path(req.path):  # lexical, before realpath touches it
        raise HTTPException(
            status_code=403,
            detail="path is outside the allowed roots (set QZ_DATA_ROOTS to widen)",
        )
    try:
        resolved = os.path.realpath(req.path)
    except (OSError, ValueError, ArithmeticError) as exc:
        raise HTTPException(status_code=400, detail="invalid path") from exc
    # Inline containment guard (kept in this function so the static analyzer can
    # see the path-traversal barrier sits between the taint and the sink).
    if resolved.startswith(_allowed_prefixes()):
        safe_path = resolved
    else:
        # MAIN_PLAN #31: a path the user physically picked in a NATIVE OS dialog
        # is explicitly consented, exactly as a browser file-picker upload is, so
        # it passes even from outside the roots. This is what makes a network
        # share or a second drive importable at all — the plan's headline pain
        # point. The containment check above still runs first and is unchanged;
        # consent is a narrow, additive second gate, never a replacement. Consent
        # is per EXACT resolved path and is only ever granted by the in-process
        # desktop bridge after a modal dialog returns. No HTTP route accepts a
        # path and grants it; a route may only ask for a dialog. See
        # quantized/desktop_consent.py.
        #
        # `consented_path`, not `is_consented`: the value opened below is the one
        # desktop_consent recorded when the dialog returned, so the request's own
        # string never reaches the filesystem on this branch.
        granted = consented_path(resolved)
        if granted is None:
            raise HTTPException(
                status_code=403,
                detail="path is outside the allowed roots (set QZ_DATA_ROOTS to widen)",
            )
        safe_path = granted
    if not os.path.isfile(safe_path):
        raise HTTPException(status_code=404, detail=f"file not found: {req.path}")
    note_imported([safe_path])  # a file imported from is never saved over
    if req.live:
        return live_import_response(
            Path(safe_path), hold_partial=req.hold_partial, parse=_import_with_books
        )
    if req.as_job and Path(safe_path).suffix.lower() in (".opj", ".opju"):
        return origin_import_job_response(Path(safe_path), None, full_books=req.full_books)
    try:
        payload, handle = _import_with_books(Path(safe_path), full_books=req.full_books)
    except CALC_ERRORS_IO as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _payload_response(payload, handle)


@router.post("/upload", response_model=dict[str, Any], response_class=DataStructResponse)
async def upload_file(
    file: UploadFile, full_books: bool = False, as_job: bool = False
) -> Response:
    """Import an uploaded data file (browser file-picker / drag-drop).

    ``response_model`` is documentation only (OpenAPI / ``schema.d.ts``): the
    pre-serialized ``Response`` returned below passes through unvalidated.

    The bytes are streamed to disk in bounded chunks (``_uploadstream``,
    ROBUSTNESS_PLAN #3) rather than read whole into memory, under the
    original *basename* (so the extension still drives format dispatch, and
    ``..`` path parts can't escape). An Origin project (``.opj``/``.opju``)
    is staged PERSISTENTLY (bounded LRU, see ``_uploadcache``) instead of in
    an ephemeral temp dir, because a lazy multi-book import (#38, the
    default — pass ``?full_books=true`` for the old inline-everything
    behaviour) needs the bytes to still be around when the browser later
    activates a non-primary book and fetches its full data
    (``/api/parsers/books/data``). Every other upload keeps the ephemeral
    temp dir: it's deleted before this handler returns, since nothing needs
    it afterwards. An upload past ``_uploadstream.MAX_UPLOAD_BYTES`` is
    rejected with HTTP 413 before it fully lands on disk.

    ``as_job`` (Origin projects only; ``_originjob``): run the import on the job
    queue so the client can show progress -- the payload itself if it finishes
    within a second, else ``{"job_id"}`` to poll. The staged file stays pinned
    until the job ends.

    The parse (``_import_with_books``) AND its JSON encoding (see
    ``_import_response``) are both synchronous, CPU-bound work over a plain
    path -- neither touches any event-loop-only state -- so both run via a
    single ``run_in_threadpool`` call rather than inline on the event loop.
    A plain ``def`` route (e.g. ``import_file`` above) already gets its OWN
    body run this way for free from Starlette's own dispatch (every sync
    path function is itself run through ``run_in_threadpool``), but its
    response is still encoded on the loop afterwards -- not this handler's
    concern, since the fix here only targets the two ``async def`` upload
    handlers where the encoding step was newly discovered to matter (see
    ``_import_response``'s docstring for the profiled numbers). This handler
    must stay ``async def`` for the streaming ``await``s above, so the
    threadpool call is made explicit. Skipping either half of it -- the
    parse OR the encoding -- leaves a large upload (measured: 16.8s parse
    for a 1M-row CSV, 15.5s of that spent blocking a concurrent GET
    /api/health) starving every other request on the event loop, including
    job-queue polling and other windows' plot requests, for effectively the
    whole upload. The temp directory's cleanup (the ephemeral ``with``
    block's ``__exit__``) is ordered strictly after the threadpool call
    finishes because that call is awaited before the ``with`` block exits,
    so the file is never unlinked out from under a parse still reading it in
    the worker thread.

    The ``CALC_ERRORS_IO``/``UploadTooLargeError`` adapter below covers only
    the STREAMING step (writing the uploaded bytes to disk) -- it deliberately
    does NOT wrap the ``run_in_threadpool(_import_response, ...)`` call.
    ``_import_response`` runs its own, narrower ``CALC_ERRORS_IO`` adapter
    around just the parse (see its docstring); if this handler's adapter also
    covered the threadpool call, a raw ``TypeError``/``ValueError`` escaping
    the ``DataStructResponse`` construction (a non-JSON-native metadata value)
    would be caught HERE instead and still misreported as a 422, defeating
    that narrower adapter entirely. Left unwrapped here, an encoding failure
    surfaces as the 500 it actually is.
    """
    name = Path(file.filename or "upload.dat").name or "upload.dat"
    suffix = Path(name).suffix.lower()
    if suffix in (".opj", ".opju"):
        try:
            # pinned=True marks the token in-flight atomically with its own
            # commit (see stage_upload_stream/_commit's docstrings) -- a
            # separate mark_in_flight call made only after staging returns
            # would leave a window where a concurrent upload's commit could
            # evict this file (deterministically so once enough older
            # tokens are already pinned) before it's ever protected.
            dest, token = await stage_upload_stream(name, file, pinned=True)
        except UploadTooLargeError as exc:
            raise HTTPException(status_code=413, detail=str(exc)) from exc
        except CALC_ERRORS_IO as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        if as_job:
            return await run_in_threadpool(
                origin_import_job_response, dest, token, full_books=full_books
            )
        try:
            return await run_in_threadpool(
                _import_response, dest, full_books=full_books, upload_token=token
            )
        finally:
            clear_in_flight(token)
    with tempfile.TemporaryDirectory() as tmp:
        dest = Path(tmp) / name
        try:
            await stream_to_path(file, dest, filename=name)
        except UploadTooLargeError as exc:
            raise HTTPException(status_code=413, detail=str(exc)) from exc
        except CALC_ERRORS_IO as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        return await run_in_threadpool(
            _import_response, dest, full_books=full_books, upload_name=name
        )
