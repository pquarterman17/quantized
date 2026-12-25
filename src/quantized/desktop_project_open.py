"""Which files a project save may go to, and which it must never touch.

**Opening a project** through the person's own Open dialog lets this window
save it again with Ctrl+S: a write grant for that one path, and the content
read recorded as what a save may replace (``desktop_file_identity``). Only for
a project: a ``.dwk``/``.json`` name, content that is a workspace, not a file
this session imported from. Nothing else grants it: a page may re-read a path
it was let read (``read_project_file``), and that never becomes a write unless
the person had opened that path as a project.

**A file imported from is never written**, nor any name that is not a project
file's, however the path is spelled.
"""

from __future__ import annotations

import os
import tempfile
from collections.abc import Iterable

from quantized import desktop_file_identity as identity
from quantized.desktop_consent import grant_write_path, on_clear
from quantized.desktop_project_file import parse_workspace_payload, payload_declares_source
from quantized.desktop_source_identity import matches_declared_source

__all__ = [
    "CANNOT_WRITE",
    "PROJECT_SUFFIXES",
    "clear",
    "note_imported",
    "opened",
    "refusal",
    "reopened",
    "unwritable",
]

PROJECT_SUFFIXES = (".dwk", ".json")
CANNOT_WRITE = "cannot write"

# Resolved paths of files this process imported data from.
_imported: set[str] = set()
# The same files by identity, which a later rename or move keeps.
_imported_files: set[tuple[int, int, int, int]] = set()
# Paths the person opened as a project (normcased, resolved).
_opened: set[str] = set()


def clear() -> None:
    _imported.clear()
    _imported_files.clear()
    _opened.clear()


on_clear(clear)


def _file_key(path: str) -> tuple[int, int, int, int] | None:
    try:
        st = os.stat(path)
    except (OSError, ValueError):
        return None
    return (st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns) if st.st_ino else None


def note_imported(paths: Iterable[str]) -> None:
    for path in paths:
        try:
            resolved = os.path.realpath(path)
            _imported.add(resolved)
            if (key := _file_key(resolved)) is not None:
                _imported_files.add(key)
        except (OSError, ValueError):
            pass  # a name that cannot be resolved was not read either


def _was_imported(resolved: str) -> bool:
    if _file_key(resolved) in _imported_files:
        return True
    imported = list(_imported)
    if matches_declared_source(resolved, imported):
        return True
    # The same file by another spelling: another case (macOS), or another root
    # (\\\\?\\, \\\\localhost\\C$), which the matcher above does not look across. Only
    # files of the same name are looked at, so an offline share is not asked.
    wanted = os.path.basename(resolved).casefold()
    for path in imported:
        if os.path.basename(path).casefold() == wanted:
            try:
                if os.path.samefile(path, resolved):
                    return True
            except OSError:
                pass  # one of them is not there: not the same file
    return False


def refusal(resolved: str) -> str | None:
    """Why a project must not be saved to ``resolved``, or ``None``."""
    name = os.path.basename(resolved)
    if _was_imported(resolved):
        return f"refusing to save — {name} is a file you imported from. Choose another name."
    if not name.lower().endswith(PROJECT_SUFFIXES):
        return (
            f"refusing to save — {name} is not a project "
            "file name (use .dwk). Choose another name."
        )
    return None


def opened(resolved: str, content: str) -> None:
    """The person opened ``resolved`` as their project and ``content`` was read."""
    payload, _invalid = parse_workspace_payload(content)
    if payload is None or refusal(resolved) is not None:
        return
    if payload_declares_source(payload, resolved, base_dir=os.path.dirname(resolved)):
        return
    granted = grant_write_path(resolved)
    if granted is not None:
        _opened.add(os.path.normcase(granted))
        identity.offer(granted)


def reopened(resolved: str) -> None:
    """A re-read with no dialog (the recent list): only a path the person had
    opened or saved here counts."""
    ours = os.path.normcase(resolved) in _opened or identity.was_written(resolved)
    if ours and refusal(resolved) is None:
        identity.offer(resolved)


def unwritable(path: str) -> bool:
    """True when a save of ``path`` could not land: the file is marked
    read-only, or its folder takes no new files (the save writes a temporary
    file beside it)."""
    if os.path.exists(path) and not os.access(path, os.W_OK):
        return True
    try:
        handle, probe = tempfile.mkstemp(prefix=".qz-probe-", dir=os.path.dirname(path) or ".")
        os.close(handle)
        os.remove(probe)
    except PermissionError:
        return True
    except OSError:
        return False  # anything else is for the save itself to name
    return False
