"""Background job registry — poll-model long-op progress (GOTO #9).

Thread-pool execution with polled status, mirroring fermiviewer's ``jobs.py``:
routes submit a callable (usually a closure over a pure calc function) and
return a job id; the frontend GET-polls ``/api/jobs/{id}`` while the job is
live. No WebSocket — polling is the transport.

Lives at the package root: ``calc``/``io`` are pure libraries (no threading,
no long-op state), and ``routes`` are thin adapters (``routes/jobs_api.py``
adapts this store). Cancellation is cooperative: ``JobStore.cancel`` sets an
abort flag; the job body observes it through its ``abort_check`` callable, and
``Job.report`` (the progress callback) raises :class:`JobCancelled` so any
job that reports progress cancels promptly without extra plumbing.
"""

from __future__ import annotations

import threading
import time
import uuid
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Any

__all__ = ["AbortFn", "Job", "JobCancelled", "JobQueueFullError", "JobStore", "ProgressFn", "jobs"]

ProgressFn = Callable[[float, str], None]
AbortFn = Callable[[], bool]

_TERMINAL = ("done", "error", "cancelled")
_INTERACTIVE_WORKERS = 2
_PENDING_ADMISSION_BOUND = 32  # Reject new jobs if this many are already pending


class JobCancelled(Exception):
    """Raised inside a job body when cancellation was requested."""


class JobQueueFullError(Exception):
    """Raised when job admission is refused due to queue saturation."""


@dataclass
class Job:
    id: str
    status: str = "pending"  # pending | running | done | error | cancelled
    progress: float = 0.0
    message: str = ""
    result: Any = None
    error: str = ""
    finished_at: float | None = None  # time.monotonic() at terminal transition
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)
    _abort: threading.Event = field(default_factory=threading.Event, repr=False)

    def report(self, fraction: float, message: str = "") -> None:
        """Progress callback handed to the job body.

        Raises :class:`JobCancelled` when a cancel has been requested, so a
        job that reports progress honours cancellation with no extra checks.
        """
        if self._abort.is_set():
            raise JobCancelled(f"job {self.id} cancelled")
        with self._lock:
            self.progress = max(0.0, min(1.0, fraction))
            if message:
                self.message = message

    def aborted(self) -> bool:
        """Abort flag for job bodies that poll instead of report."""
        return self._abort.is_set()

    def snapshot(self, include_result: bool = False) -> dict[str, Any]:
        with self._lock:
            out: dict[str, Any] = {
                "id": self.id,
                "status": self.status,
                "progress": self.progress,
                "message": self.message,
            }
            if self.status == "error":
                out["error"] = self.error
            if include_result and self.status == "done":
                out["result"] = self.result
            return out


class JobStore:
    """ThreadPoolExecutor-backed registry of polled background jobs."""

    def __init__(self, max_workers: int = 2) -> None:
        self._jobs: dict[str, Job] = {}
        self._max_workers = max_workers
        self._pool = ThreadPoolExecutor(max_workers=max_workers, thread_name_prefix="qz-job")
        # Interactive lane: short, user-waiting jobs (a single fit) must never queue behind
        # a long DREAM/batch run holding every worker of the main pool.
        self._fast_pool = ThreadPoolExecutor(
            max_workers=_INTERACTIVE_WORKERS, thread_name_prefix="qz-job-fast")
        self._lock = threading.Lock()

    def submit(self, fn: Callable[[ProgressFn, AbortFn], Any], *, interactive: bool = False) -> str:
        """Run ``fn(progress, abort_check)`` in the pool; returns the id at once.

        ``progress(fraction, message)`` updates the polled snapshot (and raises
        :class:`JobCancelled` after a cancel request); ``abort_check()`` returns
        True once cancellation was requested, for bodies that poll the flag
        between iterations instead.

        ``interactive=True`` runs the job on a separate small pool, so a short job
        a user is waiting on never sits pending behind long jobs; every other job
        keeps the main pool exactly as before.

        Raises :class:`JobQueueFullError` if the number of pending jobs is
        already >= ``_PENDING_ADMISSION_BOUND`` (admission control).
        """
        job = Job(id=uuid.uuid4().hex[:12])
        with self._lock:
            # Admission control: reject if too many jobs are pending.
            pending_count = sum(1 for j in self._jobs.values() if j.status == "pending")
            if pending_count >= _PENDING_ADMISSION_BOUND:
                raise JobQueueFullError(
                    f"job queue full ({pending_count} pending >= {_PENDING_ADMISSION_BOUND})"
                )

            # Bound the registry: drop the oldest finished jobs past 100.
            if len(self._jobs) > 100:
                # Grace window (review 2026-07-11): the poll protocol is two
                # requests (status -> result); never evict a job that JUST
                # finished or its unread result 404s between the two.
                now = time.monotonic()
                finished = [
                    k
                    for k, j in self._jobs.items()
                    if j.status in _TERMINAL
                    and j.finished_at is not None
                    and now - j.finished_at > 30.0
                ]
                for k in finished[:50]:
                    del self._jobs[k]
            self._jobs[job.id] = job

        def run() -> None:
            with job._lock:
                if job._abort.is_set():
                    job.status = "cancelled"
                    job.finished_at = time.monotonic()
                    return
                job.status = "running"
            try:
                result = fn(job.report, job.aborted)
                with job._lock:
                    if job._abort.is_set():
                        job.status = "cancelled"
                    else:
                        job.result = result
                        job.progress = 1.0
                        job.status = "done"
                    job.finished_at = time.monotonic()
            except JobCancelled:
                with job._lock:
                    job.status = "cancelled"
                    job.finished_at = time.monotonic()
            except Exception as e:  # noqa: BLE001 — surfaced to the polling client
                with job._lock:
                    job.error = str(e)
                    job.status = "error"
                    job.finished_at = time.monotonic()

        self._submit_to_pool(run, interactive)
        return job.id

    def _submit_to_pool(self, run: Callable[[], None], interactive: bool = False) -> None:
        """Queue ``run``, replacing the executor if an app lifespan shut it down.

        ``jobs`` is a process-wide singleton but the app lifespan shuts its pools
        down on exit; without this, any later use of the same process (a second
        lifespan, or a client that never ran one) fails with ``cannot schedule
        new futures after shutdown`` for the rest of the process."""
        with self._lock:
            attr, workers, prefix = (
                ("_fast_pool", _INTERACTIVE_WORKERS, "qz-job-fast") if interactive
                else ("_pool", self._max_workers, "qz-job"))
            pool: ThreadPoolExecutor = getattr(self, attr)
            try:
                pool.submit(run)
                return
            except RuntimeError:
                if not getattr(pool, "_shutdown", False):
                    raise
            pool = ThreadPoolExecutor(max_workers=workers, thread_name_prefix=prefix)
            setattr(self, attr, pool)
            pool.submit(run)

    def shutdown(self) -> None:
        """Stop accepting work on both pools (app lifespan teardown)."""
        self._pool.shutdown(wait=False, cancel_futures=True)
        self._fast_pool.shutdown(wait=False, cancel_futures=True)

    def has_active(self) -> bool:
        """True while any job is queued or running (auto-shutdown waits for these)."""
        with self._lock:
            return any(j.status in ("pending", "running") for j in self._jobs.values())

    def get(self, job_id: str) -> Job | None:
        return self._jobs.get(job_id)

    def cancel(self, job_id: str) -> Job | None:
        """Request cancellation; returns the job (or None if unknown).

        Sets the abort flag checked by the job's callbacks. A still-pending
        job is marked cancelled immediately; a finished job is left as-is.
        """
        job = self._jobs.get(job_id)
        if job is None:
            return None
        with job._lock:
            if job.status in ("pending", "running"):
                job._abort.set()
                if job.status == "pending":
                    job.status = "cancelled"
        return job

    def list(self) -> list[dict[str, Any]]:
        with self._lock:
            items = list(self._jobs.values())
        return [j.snapshot() for j in items]


jobs = JobStore()
"""Process-wide default job store."""
