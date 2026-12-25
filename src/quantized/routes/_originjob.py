"""An Origin project import as a job on the poll queue (``routes/jobs_api``).

A big project takes seconds to minutes; one request that stays silent that long
gives the user nothing to tell "working" from "hung". ``?as_job=true`` on
``/api/parsers/upload`` (and ``as_job`` on ``/import``) runs the same import
(``_originimport.origin_import_payload``) on the interactive job pool and
reports its stage and fraction through the job's ordinary ``progress`` /
``message``; the SPA polls ``/api/jobs/{id}`` and reads the finished body from
``/api/jobs/{id}/result`` (byte-identical to the synchronous response, see
``_encoded``). Cancelling the job stops the decode at its next report.

A small project must still feel instant: the request waits ``INLINE_WAIT_S``
for the job and, if it finished, answers with the payload itself, exactly as the
synchronous route does. Only an import still running after that returns
``{"job_id": ...}``.
"""

from __future__ import annotations

import time
from pathlib import Path
from typing import Any

from fastapi import HTTPException
from fastapi.responses import JSONResponse, Response

from quantized.jobs import AbortFn, JobQueueFullError, ProgressFn, jobs
from quantized.routes._encoded import EncodedJson, Rejected
from quantized.routes._errors import CALC_ERRORS_IO
from quantized.routes._originimport import origin_import_payload
from quantized.routes._payload import DataStructResponse, dumps_payload
from quantized.routes._uploadcache import clear_in_flight

__all__ = ["INLINE_WAIT_S", "origin_import_job_response"]

INLINE_WAIT_S = 1.0
_POLL_S = 0.02
_TERMINAL = ("done", "error", "cancelled")


def origin_import_job_response(
    path: Path, upload_token: str | None, *, full_books: bool = False
) -> Response:
    """Queue the import of the Origin project at ``path``; the payload itself if
    it finishes within ``INLINE_WAIT_S``, else ``{"job_id": ...}``. ``upload_token``
    (a staged upload, pinned in flight) is released when the job ends, or when it is
    cancelled before it starts.

    Blocking (waits up to ``INLINE_WAIT_S``): call from a worker thread."""

    def release() -> None:
        if upload_token is not None:
            clear_in_flight(upload_token)

    def run(progress: ProgressFn, abort: AbortFn) -> object:
        try:
            payload = origin_import_payload(
                path, full_books=full_books, upload_token=upload_token, progress=progress
            )
            progress(0.97, "Encoding the result")
            return EncodedJson(dumps_payload(payload))
        except CALC_ERRORS_IO as exc:
            return Rejected(str(exc))
        finally:
            release()

    try:
        job_id = jobs.submit(
            run, interactive=True, on_discard=release, label="Origin project import"
        )
    except JobQueueFullError as exc:
        release()
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    deadline = time.monotonic() + INLINE_WAIT_S
    job = jobs.get(job_id)
    while job is not None and job.status not in _TERMINAL and time.monotonic() < deadline:
        time.sleep(_POLL_S)
    if job is None or job.status not in _TERMINAL:
        return JSONResponse({"job_id": job_id})
    snap: dict[str, Any] = job.snapshot(include_result=True)
    job.result = None  # served inline: nothing polls it, so the registry must not hold the body
    if snap["status"] == "done" and isinstance(snap["result"], Rejected):
        raise HTTPException(status_code=422, detail=snap["result"].message)
    if snap["status"] == "done":
        return DataStructResponse(snap["result"])
    raise HTTPException(status_code=500, detail=snap.get("error") or "import cancelled")
