"""The one atomic single-file write (temp file, fsync, ``os.replace``),
shared by the bundle publisher and the desktop project save."""

from __future__ import annotations

import os
import stat
import sys
import tempfile

__all__ = ["atomic_replace_file"]


def _with_destination_mode(fd: int, tmp_path: str, dest_path: str) -> int:
    """``mkstemp`` creates ``0o600``, which the rename would carry onto
    ``dest_path``. Give the temp file the existing file's mode, or for a new
    one reopen it so the process umask applies (without changing the umask,
    which other threads share). Returns the descriptor to write to."""
    try:
        mode: int | None = stat.S_IMODE(os.stat(dest_path).st_mode)
    except FileNotFoundError:
        mode = None
    if mode is None:
        os.close(fd)
        os.remove(tmp_path)
        return os.open(tmp_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o666)
    # POSIX only: Windows has no ``os.fchmod`` before Python 3.13, and its one
    # mode bit (read-only) on the temp file would block the cleanup of a
    # failed write.
    fchmod = getattr(os, "fchmod", None)
    if sys.platform != "win32" and fchmod is not None:
        try:
            fchmod(fd, mode)
        except OSError:
            pass  # a filesystem without modes keeps its own
    return fd


def _fsync_directory_best_effort(directory: str) -> None:
    """Best-effort ``fsync`` of ``directory`` after an ``os.replace`` lands
    a new file — POSIX only; there is no directory file descriptor to open
    on Windows, and NFS/some filesystems reject it regardless. Swallowed on
    purpose: the file's own ``fsync`` (before the replace, in
    :func:`atomic_replace_file`) is what makes the *content*
    durable-ordered — this only narrows the window in which the rename
    itself could still be lost to a crash, and a write must never be
    reported as failed over a step that is inherently unsupported on part
    of the fleet."""
    try:
        fd = os.open(directory, os.O_RDONLY)
    except (OSError, AttributeError):
        return
    try:
        os.fsync(fd)
    except (OSError, AttributeError):
        pass
    finally:
        os.close(fd)


def atomic_replace_file(directory: str, dest_path: str, content: str, *, temp_prefix: str) -> None:
    """Write ``content`` (str, UTF-8) to ``dest_path`` atomically: a temp
    file created with ``temp_prefix`` inside ``directory`` (which must be
    ``dest_path``'s own directory, so the final ``os.replace`` is a same-
    filesystem rename), flushed and ``fsync``ed before the replace, with a
    best-effort directory ``fsync`` after. On any failure the partial temp
    file is removed and the exception propagates — ``dest_path`` is left
    exactly as it was before this call."""
    tmp_path: str | None
    fd, tmp_path = tempfile.mkstemp(prefix=temp_prefix, dir=directory)
    try:
        if os.name != "nt":
            fd = _with_destination_mode(fd, tmp_path, dest_path)
        # `newline="\n"`: on Windows, Python's default text-mode newline
        # translation would rewrite every "\n" the caller supplies to
        # "\r\n" on write, breaking the canonical (LF-only) manifest bytes
        # `manifest_json`/`_dumps` produce -- a bundle packed on Windows
        # would then fail a byte-exact re-serialization check on any
        # platform. Universal-newline translation is for TEXT a human
        # might edit with a platform-native editor; this is a machine-
        # written, machine-read JSON document, so it always gets exactly
        # the bytes it was given.
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, dest_path)
        tmp_path = None  # replaced -- nothing left to clean up
        _fsync_directory_best_effort(directory)
    finally:
        if tmp_path is not None:
            try:
                os.remove(tmp_path)
            except OSError:
                pass
