"""Declared project sources, and which project content the page authored.

The state half of :mod:`quantized.desktop_consent`'s "declared sources"
(P1.7), split out for the 500-line module ceiling. ``desktop_consent`` owns
the dialog grants; callers reach the common names here through it.

**The rule: content the page authored in this process can never ADD read
eligibility.** A project file's dataset sources say which files
``grant_source_paths`` and Pack Project may read. That is trustworthy for a
project file the page did not write. For one it did write, the file only
repeats what the page asked for, so reading it may keep or narrow eligibility
and never widen it: each source it names stays eligible only if it already was
(read-consented, under a live directory grant, in the previous declared set,
inspected under a relink folder grant while this project was open, or a copy
Pack Project itself made).

A file counts as page-authored when this process wrote page-supplied content
to it (:func:`record_page_write`), matched by resolved path and filesystem
identity (hard links, aliases) or by exact content (a copy, move or rename).
The writers are ``write_project_file`` and ``pack_start``'s published project
file; both record BEFORE the write, so a failed or partial write stays marked.
Lock files carry nothing the page supplies. Any new bridge method that writes
page-supplied bytes must record them here.

Two sets come out of a read:

* ``_declared_sources``: read eligibility, narrowed by the rule above.
* ``_protected_sources``: every source the file names, used only to REFUSE
  overwriting. Narrowing eligibility must not narrow write protection.

Everything is process-local. After a restart, a project file written earlier
is treated like any other file the person opens.
"""

from __future__ import annotations

import hashlib
import os
import threading
from collections import OrderedDict
from collections.abc import Callable, Iterable

from quantized.desktop_source_identity import matches_declared_source

__all__ = [
    "clear_source_state",
    "declare_sources_from_read",
    "declared_source_count",
    "is_declared_source",
    "is_eligible_declared_source",
    "record_inspected_source",
    "record_packed_copies",
    "record_page_write",
    "set_declared_sources",
]

# HTTP serves bridge calls from several threads at once.
_lock = threading.Lock()

# Both are mutated in place only: `desktop_consent` re-exports the first.
_declared_sources: set[str] = set()
_protected_sources: set[str] = set()

# Never evicted: forgetting an entry would treat page content as the person's.
_written_paths: set[str] = set()
_written_digests: set[bytes] = set()

# Files probed while a relink folder grant covered them. The grant is revoked
# when the panel closes, before the relinked project is saved and reopened.
# Cleared on every project read, like the folder grant itself. Eviction only
# narrows, so this one is capped.
_MAX_INSPECTED = 4096
_inspected: OrderedDict[str, None] = OrderedDict()

# Copies Pack Project made of sources that were eligible at pack time.
_packed_copies: set[str] = set()


def _resolve(path: str) -> str | None:
    try:
        return os.path.realpath(path)
    except (OSError, ValueError):
        return None


def _resolve_all(paths: Iterable[str]) -> set[str]:
    return {r for p in paths if (r := _resolve(p)) is not None}


def set_declared_sources(paths: Iterable[str]) -> None:
    """Replace both sets with exactly ``paths``, unnarrowed. For a project
    file the page did not write; the bridge reads through
    :func:`declare_sources_from_read`, which decides that."""
    resolved = _resolve_all(paths)
    with _lock:
        _declared_sources.clear()
        _declared_sources.update(resolved)
        _protected_sources.clear()
        _protected_sources.update(resolved)


def record_page_write(path: str, data: bytes) -> None:
    """Mark ``path`` and ``data`` as page-authored. Call BEFORE writing."""
    resolved = _resolve(path) or path
    with _lock:
        _written_paths.add(resolved)
        _written_digests.add(hashlib.sha256(data).digest())


def record_inspected_source(resolved_path: str) -> None:
    """Note a file probed under a live relink folder grant."""
    with _lock:
        _inspected.pop(resolved_path, None)
        _inspected[resolved_path] = None
        while len(_inspected) > _MAX_INSPECTED:
            _inspected.popitem(last=False)


def record_packed_copies(paths: Iterable[str]) -> None:
    resolved = _resolve_all(paths)
    with _lock:
        _packed_copies.update(resolved)


def declare_sources_from_read(
    project_path: str,
    data: bytes,
    source_paths: Iterable[str],
    *,
    opened_by_person: bool,
    already_readable: Callable[[str], bool],
) -> None:
    """Replace the declared set after a successful project read.

    ``data`` is the bytes actually read. ``opened_by_person`` is false when
    only a SAVE dialog covers the path: choosing a destination is not choosing
    a project to open, so that read is narrowed too. ``already_readable`` must
    answer from the grants live BEFORE this read revokes any."""
    named = _resolve_all(source_paths)
    digest = hashlib.sha256(data).digest()
    with _lock:
        authored = digest in _written_digests or matches_declared_source(
            project_path, _written_paths
        )
        eligible = named
        if authored or not opened_by_person:
            eligible = {
                p
                for p in named
                if p in _declared_sources
                or p in _inspected
                or p in _packed_copies
                or already_readable(p)
            }
        _declared_sources.clear()
        _declared_sources.update(eligible)
        _protected_sources.clear()
        _protected_sources.update(named)
        _inspected.clear()


def is_declared_source(resolved_path: str) -> bool:
    """The OVERWRITE guard: does the open project name ``resolved_path`` as a
    source? Matches by filesystem identity and fails closed (see
    :mod:`quantized.desktop_source_identity`). Never use it to allow a read."""
    with _lock:
        named = _declared_sources | _protected_sources
    return resolved_path in named or matches_declared_source(resolved_path, named)


def is_eligible_declared_source(resolved_path: str) -> bool:
    """READ eligibility: is ``resolved_path`` one of the open project's
    eligible sources? Unlike the overwrite guard, uncertainty answers no."""
    with _lock:
        declared = set(_declared_sources)
    if resolved_path in declared:
        return True
    drive = os.path.normcase(os.path.splitdrive(resolved_path)[0])
    for candidate in declared:
        if os.path.normcase(os.path.splitdrive(candidate)[0]) != drive:
            continue  # no alias crosses volumes; do not stat an offline share
        try:
            if os.path.samefile(resolved_path, candidate):
                return True
        except (OSError, ValueError):
            continue
    return False


def declared_source_count() -> int:
    return len(_declared_sources)


def clear_source_state() -> None:
    """Forget everything here; only :func:`desktop_consent.clear_consent`,
    which drops every grant with it, should call this."""
    with _lock:
        _declared_sources.clear()
        _protected_sources.clear()
        _written_paths.clear()
        _written_digests.clear()
        _inspected.clear()
        _packed_copies.clear()
