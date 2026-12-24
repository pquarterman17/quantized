"""Small bounded LRU cache of one Origin project's per-book DataStructs, keyed
by ``(resolved path, change stamp)`` -- the lazy per-book transport's speed-up
(``ORIGIN_FILE_DECODE_PLAN`` #38).

``/api/parsers/import``/``upload`` already parse the WHOLE project once
(``read_origin_project_all``) to build the primary payload + the per-book
inventory; this module caches that same book list so a later
``/api/parsers/books/data`` fetch (a book's first activation in the UI) is a
plain dict lookup, not a second ~4s reparse of a 122-book / 8.5M-cell project.

Lives in ``routes/`` (not ``io/``): it is a transport-layer cache of HTTP
access patterns, not a parsing concern -- ``io/origin_project`` stays a pure
reader with no notion of "recently imported". Bounded (a handful of projects).

An edited file is never served stale: the stamp is
``io.live_text.source_stamp`` (mtime, size, inode, ctime), and the caller takes
it with :func:`book_stamp` BEFORE reading the file, so a rewrite during the
parse leaves the entry under the old stamp, where no lookup finds it. The
routes run in a threadpool, so every access to the dict holds ``_lock``.
"""

from __future__ import annotations

import os
import threading
from collections import OrderedDict
from pathlib import Path

from quantized.datastruct import DataStruct
from quantized.io.live_text import source_stamp

__all__ = ["book_stamp", "cache_project_books", "get_cached_book"]

_MAX_PROJECTS = 4
_cache: OrderedDict[tuple[str, str, bool, bool], dict[str, DataStruct]] = OrderedDict()
_lock = threading.Lock()


def _book_id(ds: DataStruct) -> str:
    return str(ds.metadata.get("origin_book", ""))


def book_stamp(path: Path) -> str | None:
    """The file's current change stamp, or ``None`` when it cannot be stat'ed."""
    try:
        return source_stamp(os.stat(path))
    except OSError:
        return None


def cache_project_books(
    path: Path,
    books: list[DataStruct],
    stamp: str | None,
    file_order: bool = False,
    raw_dates: bool = False,
) -> None:
    """Cache every book of one already-parsed project under ``stamp``, the
    :func:`book_stamp` taken before the file was read (``None``: not cached).
    A changed file lands under a new key; the old one ages out via the LRU
    bound.

    ``file_order``: the books were read with the numeric channels in the file's record order
    (F-590), another list of the same project with its own entry; so is the list read with
    ``raw_dates`` (day numbers, ``io/origin_dates.py``)."""
    if stamp is None:
        return
    key = (str(path), stamp, file_order, raw_dates)
    by_id = {_book_id(b): b for b in books}
    with _lock:
        _cache[key] = by_id
        _cache.move_to_end(key)
        while len(_cache) > _MAX_PROJECTS:
            _cache.popitem(last=False)


def get_cached_book(
    path: Path, book_id: str, file_order: bool = False, raw_dates: bool = False
) -> DataStruct | None:
    """The requested book if the project is cached at its CURRENT stamp, else
    ``None`` (cold cache, evicted, or the file changed on disk since caching)."""
    stamp = book_stamp(path)
    if stamp is None:
        return None
    key = (str(path), stamp, file_order, raw_dates)
    with _lock:
        by_id = _cache.get(key)
        if by_id is None:
            return None
        _cache.move_to_end(key)
    return by_id.get(book_id)
