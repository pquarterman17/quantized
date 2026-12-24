"""Refuse an output path that would overwrite a file or an input.

"Raw source files are never rewritten" (P1.2 box 4, ``tests/test_write_sites.py``):
the headless writers that take a caller's output path -- ``qz convert``,
``quantized.api.save_table`` -- call :func:`check_target` before they write.

* An existing path (a dangling symlink included) is refused unless
  ``overwrite`` is set.
* With ``overwrite``, a read-only file or anything that is not a regular file
  is still refused, and a symlink is written through to its target.
* Even with ``overwrite``, a path that resolves to one of ``protected`` (the
  inputs), or inside one of them, is refused -- symlinks followed, compared
  case-insensitively where the file system is (``os.path.normcase``). So
  writing through a symlink that points at an input is refused too.

:func:`atomic_write` is the writer every converter output goes through: the
guard first, then the bytes into a hidden temp file beside the target, then a
rename, so a failure part-way (a reader crash, a full disk) never leaves a
partial output behind, and an output that appeared meanwhile is never
replaced. Because an overwrite is a rename, the output is a new file: other
hard links to the old one keep the old content, its owner and ACLs are not
carried over, its folder must be writable, and on Windows a program holding
the file open can block the replace (nothing is changed then).
"""

from __future__ import annotations

import contextlib
import os
import stat
import sys
import tempfile
from collections.abc import Callable, Iterable
from pathlib import Path

__all__ = ["WriteRefused", "atomic_write", "check_target"]


class WriteRefused(ValueError):
    """The output path was refused; the message says why."""


def _identity(path: str) -> tuple[int, int] | None:
    """``(st_dev, st_ino)``, or ``None`` when it says nothing: the path is
    absent, or the file system reports no file index (``st_ino`` 0, on some
    Windows, network and FUSE volumes, where every pair would look equal)."""
    try:
        info = os.stat(path)
    except (OSError, ValueError):
        return None
    return None if info.st_ino == 0 else (info.st_dev, info.st_ino)


def check_target(
    target: Path, *, overwrite: bool = False, protected: Iterable[Path | str] = ()
) -> None:
    """Raise :class:`WriteRefused` when ``target`` must not be written.

    An input is matched by resolved path (``os.path.normcase``) and by file
    identity, which catches a second hard link or a spelling the strings
    cannot match. The target and its folders are resolved and ``stat``-ed once
    per call, each input once: converters pass every input for every output."""
    resolved = target.resolve()
    key = os.path.normcase(str(resolved))
    held: set[tuple[int, int]] | None = None
    for item in protected:
        guarded = Path(item).resolve()
        guard = os.path.normcase(str(guarded))
        refused = key == guard or key.startswith(guard.rstrip(os.sep) + os.sep)
        if not refused:
            if held is None:
                chain = (resolved, *resolved.parents)
                held = {found for p in chain if (found := _identity(str(p))) is not None}
            refused = _identity(str(guarded)) in held
        if refused:
            raise WriteRefused(f"{target}: is an input (or inside one), never written")
    if (target.exists() or target.is_symlink()) and not overwrite:
        raise WriteRefused(f"{target}: exists, not overwritten")
    if target.exists():
        # The rename would replace these without a word; writing in place did not.
        if not target.is_file():
            raise WriteRefused(f"{target}: not a regular file, not overwritten")
        if not target.stat().st_mode & 0o222 or not os.access(target, os.W_OK):
            raise WriteRefused(f"{target}: read-only, not overwritten")


def _give_output_mode(tmp: Path, target: Path) -> None:
    """``mkstemp`` makes the file 0600. A replaced file keeps its mode; a new
    one follows the umask. POSIX only: the one mode bit Windows carries is
    read-only, which on the temp file would block both the rename over a
    read-only target and the cleanup after it."""
    if sys.platform == "win32":
        return
    mask = os.umask(0)
    os.umask(mask)
    mode = 0o666 & ~mask
    with contextlib.suppress(OSError):
        mode = stat.S_IMODE(os.stat(target).st_mode)
    with contextlib.suppress(OSError):
        os.chmod(tmp, mode)


def atomic_write(
    target: Path,
    produce: Callable[[Path], object],
    *,
    overwrite: bool = False,
    protected: Iterable[Path | str] = (),
) -> Path:
    """Write ``target`` through ``produce(temp_path)`` and publish it atomically.

    ``check_target`` runs first (:class:`WriteRefused`). ``produce`` writes the
    complete file to a temp path in the same directory (it keeps ``target``'s
    suffix, so writers that key on it behave); only when it returns is the file
    renamed into place. Any exception removes the temp file and leaves
    ``target`` untouched. Without ``overwrite`` the publish is a hard link,
    which fails if ``target`` appeared since the check (-> ``WriteRefused``);
    where hard links are unavailable it falls back to check-then-rename.
    """
    protected = list(protected)
    check_target(target, overwrite=overwrite, protected=protected)
    dest = target
    if target.is_symlink():  # write through the link, never replace it
        dest = Path(os.path.realpath(target))
        if dest.is_symlink():
            raise WriteRefused(f"{target}: a loop of links, not overwritten")
    fd, tmp_name = tempfile.mkstemp(
        prefix=f".{target.stem[:40]}.", suffix=f".part{target.suffix}", dir=dest.parent
    )
    os.close(fd)
    tmp = Path(tmp_name)
    try:
        produce(tmp)
        _give_output_mode(tmp, dest)
        if overwrite:
            os.replace(tmp, dest)
            return target
        try:
            os.link(tmp, target)
        except FileExistsError as exc:
            raise WriteRefused(f"{target}: exists, not overwritten") from exc
        except OSError:  # no hard links on this file system
            check_target(target, overwrite=False, protected=protected)
            os.replace(tmp, target)
    finally:
        with contextlib.suppress(OSError):
            tmp.unlink()
    return target
