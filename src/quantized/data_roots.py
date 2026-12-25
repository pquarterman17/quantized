"""The allowed data folders: where the app may read user data from by path.

The user's home, the system temp dir and the current working directory
(unless it is a drive or filesystem root),
widened with the ``QZ_DATA_ROOTS`` env var (``os.pathsep``-separated). The
path-import routes (``routes/parsers.py`` and the routes that reuse its
``_allowed_prefixes``) gate every read on this list, and Pack Project flags
a declared source outside it before copying it into a shareable bundle.

Pure library: no fastapi/pydantic imports, so the desktop bridge can use it
without pulling in the HTTP layer.
"""

from __future__ import annotations

import ntpath
import os
import tempfile
from pathlib import Path

from quantized.desktop_consent import consented_path

__all__ = [
    "allowed_data_prefixes",
    "allowed_data_roots",
    "is_inside_data_roots",
    "is_refused_network_path",
]

_WINDOWS = os.name == "nt"
_DEVICE_PREFIXES = ("\\\\?\\", "\\\\.\\", "\\??\\")


def _configured_roots() -> list[Path]:
    """The allowed folders as configured, before symlink resolution. A working
    directory that is a filesystem or drive root (an app launched from ``/``)
    is left out: it would allow every file."""
    cwd = Path.cwd()
    real_cwd = os.path.realpath(cwd)
    raw = [Path.home()]
    if os.path.dirname(real_cwd) != real_cwd:
        raw.append(cwd)
    raw.append(Path(tempfile.gettempdir()))
    raw += [Path(p) for p in os.environ.get("QZ_DATA_ROOTS", "").split(os.pathsep) if p.strip()]
    return raw


def allowed_data_roots() -> tuple[str, ...]:
    """Real (symlink-resolved) absolute paths of the allowed data folders."""
    roots: list[str] = []
    for r in _configured_roots():
        try:
            roots.append(os.path.realpath(r))
        except OSError:
            continue
    return tuple(roots)


def is_refused_network_path(path: str) -> bool:
    """On Windows, True for a UNC or device-namespace path that must be refused
    BEFORE any filesystem call, because resolving it already contacts the named
    host or device.

    For the data routes, which judge a path meant for READING. The desktop
    bridge (``desktop_*.py``) does not call this on purpose: it must report an
    offline share and use the save destinations, folders and declared project
    sources the user picked, which this rule would refuse.

    Purely lexical on ``path``. Such a path passes only when the exact string
    was consented in a native dialog, or it lies under an allowed root that is
    itself such a path (a redirected home folder, a ``QZ_DATA_ROOTS`` share).
    Passing is not permission to read: the caller's containment check still
    runs on the resolved path."""
    if not _WINDOWS:
        return False
    text = path.replace("/", "\\")
    if not text.startswith(("\\\\", "\\??\\")):
        return False
    if consented_path(path) is not None:
        return False
    # Device-namespace paths are not normalized by Windows: no dot segments.
    if text.startswith(_DEVICE_PREFIXES) and {".", ".."} & set(text[4:].split("\\")):
        return True
    target = ntpath.normpath(text).casefold()
    for root in (*(str(r) for r in _configured_roots()), *allowed_data_roots()):
        base = ntpath.normpath(root).casefold().rstrip("\\")
        if base.startswith("\\\\") and (target == base or target.startswith(base + "\\")):
            return False
    return True


def allowed_data_prefixes() -> tuple[str, ...]:
    """``allowed_data_roots`` as separator-terminated prefixes, so
    ``startswith`` is a true containment test (``/data/`` never matches
    ``/data-other/``). See ``routes/parsers.py``'s ``_allowed_prefixes``."""
    return tuple(root.rstrip(os.sep) + os.sep for root in allowed_data_roots())


def is_inside_data_roots(path: str) -> bool:
    """True when ``path`` resolves (symlinks followed) inside an allowed root."""
    if is_refused_network_path(path):
        return False
    try:
        resolved = os.path.realpath(path)
    except (OSError, ValueError):
        return False
    return resolved.startswith(allowed_data_prefixes())
