"""Why a project file could not be written or locked, in words the page can
show: the bare ``OSError`` text names a temp file and an error number, and a
lock that could not be CREATED used to read as a lock someone else holds.

``cause`` is added beside the unchanged ``error`` text, so a page that does not
know it behaves as before. Stdlib only; no pywebview, no web stack.
"""

from __future__ import annotations

import errno
import os
import stat
from typing import Any

from quantized import desktop_project_lock as lockmod
from quantized.desktop_file_identity import SaveWouldOverwrite
from quantized.desktop_project_lock_record import _lock_path

__all__ = [
    "CANNOT_CREATE",
    "DISK_FULL",
    "FOLDER_MISSING",
    "IN_USE",
    "NO_ACCESS",
    "PATH_TOO_LONG",
    "READ_ONLY",
    "failed_write",
    "lock_result",
    "write_failure_cause",
]

READ_ONLY = "read only"  # the file carries the read-only mark
NO_ACCESS = "no access"  # open in another program, or the folder allows no changes
IN_USE = "in use"  # another program has it open
DISK_FULL = "disk full"
PATH_TOO_LONG = "path too long"
FOLDER_MISSING = "folder missing"
CANNOT_CREATE = "cannot create"  # no lock file is there, and none can be made

_WINDOWS_MAX_PATH = 260


def _errnos(*names: str) -> frozenset[int]:
    return frozenset(v for v in (getattr(errno, n, None) for n in names) if v is not None)


_FULL = _errnos("ENOSPC", "EDQUOT")
_BUSY = _errnos("EBUSY", "ETXTBSY")
_DENIED = _errnos("EACCES", "EPERM", "EROFS")
# winerror.h: HANDLE_DISK_FULL 39, DISK_FULL 112; SHARING_VIOLATION 32,
# LOCK_VIOLATION 33; WRITE_PROTECT 19; BUFFER_OVERFLOW 111, FILENAME_EXCED_RANGE 206.
_WIN_FULL = frozenset({39, 112})
_WIN_BUSY = frozenset({32, 33})
_WIN_TOO_LONG = frozenset({111, 206})


def _marked_read_only(path: str) -> bool:
    """Windows' read-only mark. Elsewhere a file's own mode never stops a
    replace (the folder's does), so nothing is called read-only there."""
    try:
        attributes = getattr(os.stat(path), "st_file_attributes", 0)
    except (OSError, ValueError):
        return False
    return bool(attributes & getattr(stat, "FILE_ATTRIBUTE_READONLY", 0))


def write_failure_cause(exc: OSError, path: str) -> str | None:
    """The plain cause of a failed write of ``path``, or ``None`` when the
    error says nothing this module is sure of. A refusal to overwrite
    (``SaveWouldOverwrite``) is not a failure and has no cause."""
    if isinstance(exc, SaveWouldOverwrite):
        return None
    winerror = getattr(exc, "winerror", None)
    if exc.errno in _FULL or winerror in _WIN_FULL:
        return DISK_FULL
    if exc.errno == errno.ENAMETOOLONG or winerror in _WIN_TOO_LONG:
        return PATH_TOO_LONG
    if exc.errno in _BUSY or winerror in _WIN_BUSY:
        return IN_USE
    if isinstance(exc, PermissionError) or exc.errno in _DENIED or winerror == 19:
        return READ_ONLY if _marked_read_only(path) else NO_ACCESS
    if isinstance(exc, FileNotFoundError):
        # The folder is there and still nothing could be made in it: Windows
        # reports a path past its limit as "not found".
        if os.path.isdir(os.path.dirname(path)):
            return PATH_TOO_LONG
        if os.name == "nt" and len(path) >= _WINDOWS_MAX_PATH:
            return PATH_TOO_LONG
        return FOLDER_MISSING
    return None


def failed_write(exc: OSError, path: str) -> dict[str, Any]:
    """``write_project_file``'s answer for a write that raised."""
    out: dict[str, Any] = {"ok": False, "error": str(exc)}
    cause = write_failure_cause(exc, path)
    if cause is not None:
        out["cause"] = cause
    return out


def lock_result(
    record: object, *, outcome_key: str, outcome_value: bool | None, path: str | None = None
) -> dict[str, Any]:
    """Shared JSON shape for every lock bridge method: the outcome
    under `outcome_key` (`None` for `project_lock_read`, which has no
    success/failure of its own — it only reports what's on disk), plus
    whatever record/reason is known. A `LockRecord` serializes to its
    fields; an `UnverifiableLock` OR a `Contended` (the OS lock is busy
    RIGHT NOW — see that class's doc) both serialize to
    `{"unverifiable": True, "error": ...}` — the SAME wire flag, since the
    frontend already treats it identically and conservatively either way
    ("cannot verify right now — read-only, never assume free"); the two
    are kept as DISTINCT Python types purely so `desktop_bridge.py` and
    `desktop_project_lock.py` can reason about them precisely (e.g.
    `project_lock_refresh`'s bespoke "soft success" mapping for
    `Contended`, which intercepts it BEFORE it ever reaches this shared
    helper). Anything else serializes to `"record": None`.

    ``path`` (an acquire only): when the lock could not be verified and NO
    lock file is there, nobody holds it: the file could not be made (a folder
    or drive that takes no new files). ``cause`` says so, so that is not
    reported as "open in another window"."""
    out: dict[str, Any] = {outcome_key: outcome_value}
    if isinstance(record, lockmod.LockRecord):
        out["record"] = {
            "version": record.version,
            "token": record.token,
            "instanceId": record.instance_id,
            "hostname": record.hostname,
            "pid": record.pid,
            # The page reads these as epoch ms (lib/lockState.ts); the file holds seconds.
            "acquiredAt": record.acquired_at * 1000,
            "heartbeatAt": record.heartbeat_at * 1000,
        }
    elif isinstance(record, (lockmod.UnverifiableLock, lockmod.Contended)):
        out["record"] = None
        out["unverifiable"] = True
        out["error"] = record.reason
        if (
            path is not None
            and isinstance(record, lockmod.UnverifiableLock)
            and _no_lock_file(path)
        ):
            out["cause"] = CANNOT_CREATE
    else:
        out["record"] = None
    return out


def _no_lock_file(path: str) -> bool:
    """Is it certain that no lock file exists for ``path``? Only a plain "not
    there" counts: a lock file that cannot be looked at may be someone's."""
    try:
        os.lstat(_lock_path(path))
    except FileNotFoundError:
        return True
    except (OSError, ValueError):
        return False
    return False
