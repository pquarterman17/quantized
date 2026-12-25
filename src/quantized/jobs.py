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
job that reports progress cancels promptly without extra plumbing. A job still
waiting for a worker is dropped outright: its callable is released unrun.

Finished results are retained only for a while (:meth:`JobStore.sweep`): by age,
and by number and total size. A result nobody has read yet is never dropped
before ``UNREAD_GRACE_S``; a dropped one answers :class:`Released`.
"""

from __future__ import annotations

import logging
import threading
import time
import uuid
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Any

__all__ = [
    "AbortFn", "Job", "JobCancelled", "JobQueueFullError", "JobStore", "ProgressFn", "Released",
    "jobs",
]

_log = logging.getLogger(__name__)

ProgressFn = Callable[[float, str], None]
AbortFn = Callable[[], bool]

_TERMINAL = ("done", "error", "cancelled")
_INTERACTIVE_WORKERS = 2
_PENDING_ADMISSION_BOUND = 32  # Reject new jobs if this many are already pending

# Retention of finished results. The SPA polls every second and fetches at once, but a
# hidden tab's timers are throttled to once a minute: status + result = two such ticks.
UNREAD_GRACE_S = 180.0  # an unread result is never dropped before this
READ_GRACE_S = 30.0  # a read one may be dropped (under count/size pressure) after this
RESULT_TTL_S = 3600.0  # every result is dropped after this
MAX_RETAINED_RESULTS = 20
MAX_RETAINED_BYTES = 256 * 1024 * 1024


class JobCancelled(Exception):
    """Raised inside a job body when cancellation was requested."""


class JobQueueFullError(Exception):
    """Raised when job admission is refused due to queue saturation."""


@dataclass(frozen=True)
class Released:
    """Stands in for a result the registry no longer holds (fetching it is a 410)."""

    reason: str = "job result already read"


def _approx_bytes(value: Any) -> int:
    """Rough in-memory size of a result. A long list is sized from its first item,
    so this stays cheap for a matrix of millions of samples."""
    if isinstance(value, (bytes, str)):
        return len(value)
    nbytes = getattr(value, "nbytes", None)
    if isinstance(nbytes, int):
        return nbytes
    if isinstance(value, dict):
        return 64 + sum(64 + _approx_bytes(v) for v in value.values())
    if isinstance(value, (list, tuple)):
        if len(value) > 64:
            return len(value) * (8 + _approx_bytes(value[0]))
        return 64 + sum(8 + _approx_bytes(v) for v in value)
    return 32


@dataclass
class Job:
    id: str
    status: str = "pending"  # pending | running | done | error | cancelled
    progress: float = 0.0
    message: str = ""
    result: Any = None
    error: str = ""
    finished_at: float | None = None  # time.monotonic() at terminal transition
    read_at: float | None = None  # when the result was first fetched
    result_bytes: int = 0  # approximate size of a retained result
    # What the desktop close prompt calls this job, and how many of what it does.
    label: str = ""
    total: int = 0
    unit: str = ""
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)
    _abort: threading.Event = field(default_factory=threading.Event, repr=False)
    # The queued callable and its cleanup; whoever takes them (worker or cancel) owns them.
    _fn: Callable[[ProgressFn, AbortFn], Any] | None = field(default=None, repr=False)
    _on_discard: Callable[[], None] | None = field(default=None, repr=False)
    _future: Future[None] | None = field(default=None, repr=False)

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
            if self.label:
                out["label"] = self.label
            if self.total:
                out["total"], out["unit"] = self.total, self.unit
            if self.status == "error":
                out["error"] = self.error
            if include_result and self.status == "done":
                out["result"] = self.result
            return out


class JobStore:
    """ThreadPoolExecutor-backed registry of polled background jobs."""

    def __init__(
        self, max_workers: int = 2, *, clock: Callable[[], float] | None = None
    ) -> None:
        self._clock = clock or time.monotonic
        self._jobs: dict[str, Job] = {}
        self._max_workers = max_workers
        self._pool = ThreadPoolExecutor(max_workers=max_workers, thread_name_prefix="qz-job")
        # Interactive lane: short, user-waiting jobs (a single fit) must never queue behind
        # a long DREAM/batch run holding every worker of the main pool.
        self._fast_pool = ThreadPoolExecutor(
            max_workers=_INTERACTIVE_WORKERS, thread_name_prefix="qz-job-fast")
        self._lock = threading.Lock()

    def submit(
        self,
        fn: Callable[[ProgressFn, AbortFn], Any],
        *,
        interactive: bool = False,
        on_discard: Callable[[], None] | None = None,
        label: str = "",
        total: int = 0,
        unit: str = "",
    ) -> str:
        """Run ``fn(progress, abort_check)`` in the pool; returns the id at once.

        ``progress(fraction, message)`` updates the polled snapshot (and raises
        :class:`JobCancelled` after a cancel request); ``abort_check()`` returns
        True once cancellation was requested, for bodies that poll the flag
        between iterations instead.

        ``interactive=True`` runs the job on a separate small pool, so a short job
        a user is waiting on never sits pending behind long jobs; every other job
        keeps the main pool exactly as before.

        ``label`` names the job for a person (the desktop close prompt). A job
        that counts ``total`` things (``unit``) reports done/total as progress.

        ``on_discard`` is called instead of ``fn`` if the job is cancelled before
        it starts, to release what ``fn`` would have released itself.

        Raises :class:`JobQueueFullError` if the number of pending jobs is
        already >= ``_PENDING_ADMISSION_BOUND`` (admission control).
        """
        job = Job(id=uuid.uuid4().hex[:12], _fn=fn, _on_discard=on_discard,
                  label=label, total=total, unit=unit)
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
                now = self._clock()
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
        self.sweep()

        def run() -> None:
            with job._lock:
                fn, job._fn, job._on_discard = job._fn, None, None
                if fn is None:  # cancelled while queued
                    return
                job.status = "running"
            try:
                result = fn(job.report, job.aborted)
                size = _approx_bytes(result)
                with job._lock:
                    if job._abort.is_set():
                        job.status = "cancelled"
                    else:
                        job.result = result
                        job.result_bytes = size
                        job.progress = 1.0
                        job.status = "done"
                    job.finished_at = self._clock()
            except JobCancelled:
                with job._lock:
                    job.status = "cancelled"
                    job.finished_at = self._clock()
            except Exception as e:  # noqa: BLE001 — surfaced to the polling client
                with job._lock:
                    job.error = str(e)
                    job.status = "error"
                    job.finished_at = self._clock()
            self.sweep()

        job._future = self._submit_to_pool(run, interactive)
        return job.id

    def _submit_to_pool(
        self, run: Callable[[], None], interactive: bool = False
    ) -> Future[None] | None:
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
                return pool.submit(run)
            except RuntimeError:
                if not getattr(pool, "_shutdown", False):
                    raise
            pool = ThreadPoolExecutor(max_workers=workers, thread_name_prefix=prefix)
            setattr(self, attr, pool)
            return pool.submit(run)

    def shutdown(self) -> None:
        """Stop accepting work on both pools (app lifespan teardown)."""
        with self._lock:
            queued = [j.id for j in self._jobs.values() if j.status == "pending"]
        for job_id in queued:
            try:
                self.cancel(job_id)
            except Exception:  # noqa: BLE001 — one failed release must not leave the pools open
                _log.warning("releasing queued job %s failed", job_id, exc_info=True)
        self._pool.shutdown(wait=False, cancel_futures=True)
        self._fast_pool.shutdown(wait=False, cancel_futures=True)

    def has_active(self) -> bool:
        """True while any job is queued or running (auto-shutdown waits for these)."""
        with self._lock:
            return any(j.status in ("pending", "running") for j in self._jobs.values())

    def has_running(self) -> bool:
        """True while a job body is executing. Queued ones are not counted: the
        app's shutdown drops them, and they stay "pending"."""
        with self._lock:
            return any(j.status == "running" for j in self._jobs.values())

    def has_uncancelled_running(self) -> bool:
        """True while a job nobody asked to stop is executing."""
        with self._lock:
            return any(
                j.status == "running" and not j._abort.is_set() for j in self._jobs.values()
            )

    def mark_read(self, job: Job) -> None:
        """Record that a client fetched ``job``'s result."""
        with job._lock:
            if job.read_at is None:
                job.read_at = self._clock()

    def sweep(self) -> None:
        """Drop retained results past ``RESULT_TTL_S``; then, while there are more
        than ``MAX_RETAINED_RESULTS`` or ``MAX_RETAINED_BYTES``, drop read ones
        and then unread ones, oldest first, but none inside its grace period."""
        now = self._clock()
        with self._lock:
            held = [
                (j, j.finished_at)
                for j in self._jobs.values()
                if j.status == "done"
                and j.finished_at is not None
                and j.result is not None
                and not isinstance(j.result, Released)
            ]
            count = len(held)
            total = sum(j.result_bytes for j, _ in held)
            held.sort(key=lambda item: (item[0].read_at is None, item[1]))
            for job, finished_at in held:
                expired = now - finished_at > RESULT_TTL_S
                over = count > MAX_RETAINED_RESULTS or total > MAX_RETAINED_BYTES
                if job.read_at is not None:
                    fair = now - job.read_at > READ_GRACE_S
                else:
                    fair = now - finished_at > UNREAD_GRACE_S
                if expired or (over and fair):
                    count -= 1
                    total -= job.result_bytes
                    with job._lock:
                        job.result = Released(
                            "job result expired (finished results are kept for a limited time)"
                        )
                        job.result_bytes = 0

    def get(self, job_id: str) -> Job | None:
        return self._jobs.get(job_id)

    def cancel(self, job_id: str) -> Job | None:
        """Request cancellation; returns the job (or None if unknown).

        Sets the abort flag checked by the job's callbacks. A still-pending
        job is marked cancelled and finished immediately and its callable dropped
        (its ``on_discard`` runs here); a finished job is left as-is.
        """
        job = self._jobs.get(job_id)
        if job is None:
            return None
        discard: Callable[[], None] | None = None
        with job._lock:
            if job.status in ("pending", "running"):
                job._abort.set()
                if job.status == "pending":
                    job.status = "cancelled"
                    job.finished_at = self._clock()
                    discard = job._on_discard
                    job._fn = job._on_discard = None
                    if job._future is not None:
                        job._future.cancel()
        if discard is not None:
            discard()
        return job

    def list(self) -> list[dict[str, Any]]:
        with self._lock:
            items = list(self._jobs.values())
        return [j.snapshot() for j in items]


jobs = JobStore()
"""Process-wide default job store."""
