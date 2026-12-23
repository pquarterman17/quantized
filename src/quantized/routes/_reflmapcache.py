"""Keeps the band-independent part of the last few detector maps (``calc.refl_map_prepare``), so
dragging a band does not read and search the whole map again. Keyed by the dataset handle (a hash
of the map's content and metadata) and every option the preparation reads."""

from __future__ import annotations

import threading
from collections import OrderedDict

from quantized.calc.refl_map_band import MapOptions
from quantized.calc.refl_map_prepare import Prepared, prepare_key, prepare_map
from quantized.datastruct import DataStruct

__all__ = ["MAX_ENTRIES", "cached_prepare", "clear"]

#: A large map's strips are about 30 MB.
MAX_ENTRIES = 3

_lock = threading.Lock()
_cache: OrderedDict[tuple[object, ...], Prepared] = OrderedDict()


def cached_prepare(handle: str | None, ds: DataStruct, opt: MapOptions) -> Prepared:
    """``prepare_map(ds, opt)``; not kept without a handle. A refusal raises and is not kept."""
    if handle is None:
        return prepare_map(ds, opt)
    key = (handle, *prepare_key(opt))
    with _lock:
        found = _cache.get(key)
        if found is not None:
            _cache.move_to_end(key)
            return found
    made = prepare_map(ds, opt)
    with _lock:
        _cache[key] = made
        while len(_cache) > MAX_ENTRIES:
            _cache.popitem(last=False)
    return made


def clear() -> None:
    with _lock:
        _cache.clear()
