"""Cross sections of the spin matrix engine kept for reuse between the evaluations of one fit.

Pure calc layer. One object belongs to a model and is shared by reference by every view of it (one
per data set, ``ReflStack.for_sample``), so its size is counted once for all of them: a count kept
on the views themselves saw only the first data set's arrays and never reached the limit. The keys
hold the values and the grid as bytes and weigh about as much as the arrays, so they count too.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = ["MAX_BYTES", "SectionCache"]

#: Most bytes (arrays and keys) kept; the oldest go first.
MAX_BYTES = 96 * 2**20


def _weight(key: tuple[Any, ...], value: NDArray[np.float64]) -> int:
    return value.nbytes + sum(len(part) for part in key if isinstance(part, bytes))


class SectionCache:
    """Insertion-ordered store of arrays with a limit on its total size."""

    def __init__(self, limit: int = MAX_BYTES) -> None:
        self._items: dict[tuple[Any, ...], NDArray[np.float64]] = {}
        self._limit = limit
        self.bytes = 0

    def __contains__(self, key: tuple[Any, ...]) -> bool:
        return key in self._items

    def __len__(self) -> int:
        return len(self._items)

    def get(self, key: tuple[Any, ...]) -> NDArray[np.float64] | None:
        return self._items.get(key)

    def keep(self, key: tuple[Any, ...], value: NDArray[np.float64]) -> None:
        """Store ``value``; drop the oldest entries while the total is over the limit (never the
        one just stored)."""
        old = self._items.pop(key, None)
        if old is not None:
            self.bytes -= _weight(key, old)
        self._items[key] = value
        self.bytes += _weight(key, value)
        while self.bytes > self._limit and len(self._items) > 1:
            first = next(iter(self._items))
            self.bytes -= _weight(first, self._items.pop(first))
