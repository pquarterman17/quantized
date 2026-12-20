"""A seeded random source that gives every test its own generator.

A module-level ``np.random.default_rng(seed)`` that several tests draw from
hands each test whatever the previous tests left in the stream, so the data
depends on test order and on how xdist splits the file (this failed a release
gate in ``test_map_wavelet.py``). ``per_test_rng(seed)`` returns an object that
quacks like a ``Generator`` but keeps one generator per running test, seeded
from ``(seed, test id)``: the same test sees the same data alone, in reverse
order, or on any xdist worker, and a second draw inside one test still
differs from the first.

Draws made at import time (module-level constants) use one more stream, seeded
from ``seed`` alone, which no test touches.
"""

from __future__ import annotations

import os
import zlib
from typing import Any

import numpy as np


class PerTestRng:
    """Proxy for ``numpy.random.Generator`` keyed by the running test id."""

    def __init__(self, seed: int) -> None:
        self._seed = seed
        self._streams: dict[str, np.random.Generator] = {}

    def _current(self) -> np.random.Generator:
        # "tests/x.py::test_a[p] (call)" -> "tests/x.py::test_a[p]": setup,
        # call and teardown of one test share a stream.
        test_id = os.environ.get("PYTEST_CURRENT_TEST", "").rsplit(" (", 1)[0]
        stream = self._streams.get(test_id)
        if stream is None:
            entropy = [self._seed, zlib.crc32(test_id.encode())] if test_id else self._seed
            stream = np.random.default_rng(entropy)
            self._streams[test_id] = stream
        return stream

    def __getattr__(self, name: str) -> Any:
        return getattr(self._current(), name)


def per_test_rng(seed: int) -> PerTestRng:
    return PerTestRng(seed)
