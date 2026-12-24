"""How a project lock file comes into existence: the exclusive create, and the
compare-and-swap over a file that nobody holds (a release tombstone, or an
empty file left by a create that never finished).

Split from ``desktop_project_lock`` to keep that module under the 500-line
ceiling; see its docstring for the lock design.
"""

from __future__ import annotations

import json
import os
import stat
import sys

from quantized.desktop_project_lock_oslock import (
    _acquire_os_lock,
    _open_locked,
    _unlock,
)
from quantized.desktop_project_lock_record import (
    CasResult,
    Contended,
    LockRecord,
    UnverifiableLock,
    _parse_record,
    _record_to_dict,
)

__all__ = ["_abandoned_empty", "_create_new", "_replace_tombstone"]


def _create_new(lock_path: str, record: LockRecord) -> LockRecord | UnverifiableLock | None:
    """The atomic-creation fast path (`O_CREAT|O_EXCL`). `LockRecord` on
    success. `None` means the file already exists, or someone reclaimed our
    still-empty file before we could lock it: the caller reads and
    classifies it. `UnverifiableLock` means creation failed for another
    reason (e.g. an unwritable directory). A failed write removes the file
    again: nobody holds a token for it.

    The exclusive OS lock is held from just after the create until the
    record is on disk, and reclaiming an empty file needs that same lock, so
    a slow creator cannot be overtaken mid-write whatever the two clocks say
    about the file's age."""
    try:
        fd = os.open(lock_path, os.O_CREAT | os.O_EXCL | os.O_RDWR | getattr(os, "O_BINARY", 0))
    except FileExistsError:
        return None
    except (OSError, ValueError) as exc:
        return UnverifiableLock(str(exc))
    fh = os.fdopen(fd, "r+b", buffering=0)
    remove = False
    try:
        if not _acquire_os_lock(fh):
            return UnverifiableLock("could not lock the new lock file")
        try:
            if not _still_ours_and_empty(fh.fileno(), lock_path):
                return None
            try:
                view = memoryview(json.dumps(_record_to_dict(record)).encode("utf-8"))
                while view:
                    count = os.write(fh.fileno(), view)
                    if count <= 0:
                        raise OSError("short write on the lock file")
                    view = view[count:]
                os.fsync(fh.fileno())
            except (OSError, ValueError) as exc:
                remove = _discard_own_file(fh.fileno(), lock_path)
                return UnverifiableLock(str(exc))
        finally:
            _unlock(fh)
    except (OSError, ValueError) as exc:
        return UnverifiableLock(str(exc))
    finally:
        try:
            fh.close()
        except OSError:
            pass
        if remove:
            _remove_if_empty(lock_path)
    return record


def _still_ours_and_empty(fd: int, lock_path: str) -> bool:
    """Under the OS lock: is `fd` still the file at `lock_path`, unwritten?"""
    held, named = os.fstat(fd), os.stat(lock_path)
    return held.st_size == 0 and (held.st_dev, held.st_ino) == (named.st_dev, named.st_ino)


def _discard_own_file(fd: int, lock_path: str) -> bool:
    """Drop a half-written lock file, still under the OS lock. POSIX removes
    it at once (a waiter notices the orphaned inode); Windows cannot remove
    an open file, so it is emptied here and True asks for a removal after
    the close."""
    try:
        os.ftruncate(fd, 0)
        if sys.platform != "win32":
            os.remove(lock_path)
            return False
    except OSError:
        pass  # `_abandoned_empty` covers an empty leftover
    return True


def _remove_if_empty(lock_path: str) -> None:
    try:
        if os.lstat(lock_path).st_size == 0:
            os.remove(lock_path)
    except OSError:
        pass  # `_abandoned_empty` covers an empty leftover


def _abandoned_empty(lock_path: str, now: float, ttl_seconds: float) -> bool:
    """A zero-length regular file older than the TTL: the process that
    created it died before writing. No token can match it."""
    try:
        info = os.lstat(lock_path)
    except (OSError, ValueError):
        return False
    return (
        stat.S_ISREG(info.st_mode) and info.st_size == 0 and now - info.st_mtime > ttl_seconds
    )


def _replace_tombstone(
    lock_path: str, fresh: LockRecord, *, empty_ttl: float | None = None, now: float = 0.0
) -> CasResult:
    """CAS-replace a release tombstone with `fresh` under the exclusive OS
    lock. Wins only if the file still parses as released at write time; a
    concurrent winner's record is reported honestly instead. With
    `empty_ttl`, an abandoned empty file (re-checked under the lock) is
    replaced too."""
    state, fh, err = _open_locked(lock_path)
    if state == "absent":
        created = _create_new(lock_path, fresh)
        if isinstance(created, LockRecord):
            return True, created
        return False, created if isinstance(created, UnverifiableLock) else None
    if fh is None:
        if state == "contended":
            return False, Contended(err or "lock is currently held by another process/handle")
        return False, UnverifiableLock(err or "could not lock the lock file")
    try:
        try:
            fh.seek(0)
            current = _parse_record(fh.read().decode("utf-8"))
            if empty_ttl is None or not _abandoned_empty(lock_path, now, empty_ttl):
                if isinstance(current, UnverifiableLock):
                    return False, current
                if current is not None:
                    return False, current  # someone re-acquired first
            fh.seek(0)
            fh.write(json.dumps(_record_to_dict(fresh)).encode("utf-8"))
            fh.truncate()
            fh.flush()
            os.fsync(fh.fileno())
            return True, fresh
        finally:
            _unlock(fh)
    except (OSError, ValueError) as exc:
        return False, UnverifiableLock(str(exc))
    finally:
        fh.close()
